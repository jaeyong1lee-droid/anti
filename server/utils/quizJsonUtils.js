import { dbQuery } from '../database.js';
import { healQuizQuestionObject, parseLlmJson } from './latexUtils.js';
import { verifyAndHealSingleQuestionGrounding } from '../services/quoteVerifierService.js';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Parse a single LLM quiz batch response (raw JSON, fenced JSON, trailing commas,
 * wrapper object, or malformed text fallback) into an array of question objects.
 */
export function parseBatchQuestions(responseText, batchName = 'batch', batchModelUsed = null) {
  if (!responseText || typeof responseText !== 'string') return [];
  let text = responseText.trim();
  if (text.startsWith('```')) {
    text = text.replace(/^```json/i, '').replace(/^```/, '').replace(/```$/, '').trim();
  }
  // Sanitize trailing commas before } or ] which causes JSON.parse syntax error
  text = text.replace(/,(\s*[}\]])/g, '$1');
  let parsed = null;
  try {
    parsed = parseLlmJson(sanitizeJsonControlChars(text));
  } catch (parseErr) {
    console.warn(`[Batch ${batchName}] parseLlmJson failed, trying regex extraction:`, parseErr?.message || parseErr);
    try {
      parsed = extractJsonArray(responseText);
    } catch (extractErr) {
      console.warn(`[Batch ${batchName}] extractJsonArray failed:`, extractErr?.message || extractErr);
      parsed = [];
    }
  }
  if (parsed && !Array.isArray(parsed) && typeof parsed === 'object') {
    const arrayProp =
      parsed.questions ||
      parsed.items ||
      parsed.problems ||
      parsed.mcqs ||
      parsed.data ||
      Object.values(parsed).find((v) => Array.isArray(v));
    if (Array.isArray(arrayProp)) {
      parsed = arrayProp;
    }
  }
  if (!Array.isArray(parsed)) return [];
  return batchModelUsed
    ? parsed.map((item) => (item && typeof item === 'object' ? { ...item, modelUsed: item.modelUsed || batchModelUsed } : item))
    : parsed;
}

export function normalizeQuestionTypeAndAnswer(q, topicCategory) {
  const type = String(q.type || '').trim();
  const subtype = String(q.subtype || '').trim();

  let newType = type;
  let newSubtype = subtype;

  if (type === '주관식') {
    if (subtype === '개요') { newType = '주관식 (개요)'; }
    else if (subtype === '공식') { newType = '주관식 (공식)'; }
    else if (subtype === '표채우기') { newType = '주관식 (표채우기)'; newSubtype = '표채우기'; }
    else if (subtype === '단답형') { newType = '주관식 (단답형)'; }
    else if (subtype === '서술') { newType = '주관식 (서술)'; newSubtype = '서술'; }
    else if (subtype === '그래프해석') { newType = '주관식 (그래프해석)'; newSubtype = '그래프해석'; }
  } else if (type === '개요') {
    newType = '주관식 (개요)';
    newSubtype = '개요';
  } else if (type === '공식') {
    newType = '주관식 (공식)';
    newSubtype = '공식';
  } else if (type === '표채우기') {
    newType = '주관식 (표채우기)';
    newSubtype = '표채우기';
  } else if (type === '단답형') {
    newType = '주관식 (단답형)';
    newSubtype = '단답형';
  } else if (type === '서술') {
    newType = '주관식 (서술)';
    newSubtype = '서술';
  } else if (type === '그래프해석') {
    newType = '주관식 (그래프해석)';
    newSubtype = '그래프해석';
  } else if (type === '객관식' || type === '객관식 (4지선다)') {
    newType = '객관식 (4지선다)';
  }

  // AI Hallucination Fix: If AI outputs '주관식 (계산)' or similar for a normal topic, force it back to intended types
  if (newType.includes('계산') && topicCategory !== '계산') {
    if (newSubtype === '표채우기' || (q.question && (q.question.includes('┌') || q.question.includes('흐름도') || q.question.includes('플로우차트')))) {
      newType = '주관식 (표채우기)';
      newSubtype = '표채우기';
    } else if (q.options && q.options.length > 0) {
      newType = '객관식 (4지선다)';
    } else {
      newType = '주관식 (단답형)';
      newSubtype = '단답형';
    }
  }

  return {
    ...q,
    type: newType,
    subtype: newSubtype
  };
}

// Helper function to deduplicate AI questions
export const deduplicateQuestions = (questions) => {
  if (!Array.isArray(questions)) return [];
  const seen = new Set();
  const result = [];

  for (const q of questions) {
    if (!q) continue;
    const titleKey = (q.question || q.title || '').trim().toLowerCase();
    if (!titleKey) {
      result.push(q);
      continue;
    }
    if (seen.has(titleKey)) continue;
    seen.add(titleKey);
    result.push(q);
  }

  return result;
};

export function cleanQuizQuestion(q) {
  if (!q) return q;
  const cleanText = typeof q === 'string' ? q : String(q || '');
  const isFlowchart = cleanText.includes('┌──') || cleanText.includes('▼') || cleanText.includes('```') || cleanText.includes('흐름도') || cleanText.includes('플로우차트');
  if (isFlowchart) return cleanText.trim();
  return cleanText.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
}

export function getCoreSubjectFromTitle(title) {
  if (!title) return '';
  let core = title.trim();
  // Remove file extensions if any
  core = core.replace(/\.(pdf|hwp|docx?|txt|xlsx?|pptx?)$/i, '');
  // Remove document-like suffixes (e.g. 공학 해석 보고서, 공부노트, 요약본 등)
  const suffixPattern = /(?:\s+|_|-)?(?:공학\s*)?(?:해석\s*)?(?:보고서|보고|노트|요약본|요약|정리|공부노트|공부|자료|파일|본|텍스트|StudyNote|studynote|Study|study|문제|과제|질문)$/i;
  core = core.replace(suffixPattern, '');
  
  // Remove trailing definition, concept, occurrence, method, theory terms to keep it pure engineering subject
  const conceptPattern = /(?:\s*및\s*|\s+)?(?:정의\s*및\s*발생\s*조건|정의\s*및\s*발생조건|정의\s*및\s*발생\s*메커니즘|정의|발생\s*조건|발생조건|개념|이론|공법)$/i;
  core = core.replace(conceptPattern, '');
  
  return core.trim();
}

export function normalizeMcText(text) {
  if (!text) return '';
  return text
    .replace(/^[①②③④⑤1-5][\s\.\)\:\s]*/, '')
    .replace(/\s+/g, '')
    .replace(/[.~,`'"'']/g, '')
    .toLowerCase();
}


export function sanitizeMultipleChoiceAnswer(q) {
  if (!q || !q.options || q.options.length === 0) return q;

  const cleanedQ = { ...q };
  // 찌꺼기 필드 제거 (mathContext 등)
  if (cleanedQ.mathContext !== undefined) {
    delete cleanedQ.mathContext;
  }

  const options = cleanedQ.options;
  const exp = cleanedQ.explanation || '';
  let currentAns = (cleanedQ.answer || '').trim();

  // 만약 answer가 없고 correctIndex가 주어진 경우 1차 복구
  if (!currentAns && typeof cleanedQ.correctIndex === 'number' && options[cleanedQ.correctIndex]) {
    currentAns = String(options[cleanedQ.correctIndex]).trim();
  }

  // 만약 answer가 동그라미 기호나 숫자 1글자인 경우 보기 내용으로 변환
  const circleMap = { '①': 0, '②': 1, '③': 2, '④': 3, '⑤': 4, '1': 0, '2': 1, '3': 2, '4': 3, '5': 4 };
  if (circleMap[currentAns] !== undefined && options[circleMap[currentAns]]) {
    currentAns = String(options[circleMap[currentAns]]).trim();
  }

  // 1. 이미 currentAns가 options 중 하나와 일치하는지 확인 (정확 일치 또는 normalizeMcText 일치)
  let matchedIndex = options.findIndex(opt => opt === currentAns);
  if (matchedIndex === -1 && currentAns) {
    const normCurrent = normalizeMcText(currentAns);
    matchedIndex = options.findIndex(opt => normalizeMcText(opt) === normCurrent);
  }

  // 1-1. 해설(explanation) 결론부에 명시된 보기 지칭이나 correctIndex와의 충돌(자기모순) 교차 검증
  if (exp) {
    const ordinalPatterns = [
      { idx: 0, regex: /(?:첫\s*번째\s*보기|1번\s*보기|①번?\s*보기)\s*\)*\s*(?:가|이)\s*정답/i },
      { idx: 1, regex: /(?:두\s*번째\s*보기|2번\s*보기|②번?\s*보기)\s*\)*\s*(?:가|이)\s*정답/i },
      { idx: 2, regex: /(?:세\s*번째\s*보기|3번\s*보기|③번?\s*보기)\s*\)*\s*(?:가|이)\s*정답/i },
      { idx: 3, regex: /(?:네\s*번째\s*보기|4번\s*보기|④번?\s*보기)\s*\)*\s*(?:가|이)\s*정답/i }
    ];
    for (const pat of ordinalPatterns) {
      if (pat.idx < options.length && pat.regex.test(exp)) {
        matchedIndex = pat.idx;
        break;
      }
    }

    const cIdx = (typeof cleanedQ.correctIndex === 'number' && cleanedQ.correctIndex >= 0 && cleanedQ.correctIndex < options.length)
      ? cleanedQ.correctIndex
      : -1;
    if (cIdx !== -1 && matchedIndex !== -1 && cIdx !== matchedIndex) {
      const expTail = normalizeMcText(exp.slice(Math.floor(exp.length * 0.4)));
      const normOptC = normalizeMcText(options[cIdx]);
      const normOptM = normalizeMcText(options[matchedIndex]);
      const cInTail = normOptC && normOptC.length >= 3 && expTail.includes(normOptC);
      const mInTail = normOptM && normOptM.length >= 3 && expTail.includes(normOptM);
      if (cInTail && !mInTail) {
        matchedIndex = cIdx;
      }
    }
  }

  // 만약 currentAns가 보기 중 하나와 정상 일치한다면, 그 정답을 그대로 신뢰하고 유지 (단어 중복 점수 등에 의한 하이재킹 원천 차단)
  if (matchedIndex !== -1) {
    return {
      ...cleanedQ,
      answer: options[matchedIndex],
      correctIndex: matchedIndex
    };
  }

  // 2. answer가 누락되었거나 보기와 전혀 매칭되지 않는 비정상적인 경우에만 해설 기반 복구 수행
  // (1) 해설 내 명시적 정답 기호(예: "[정답: ④번]", "정답은 ③") 감지
  const explicitAnswerPattern = exp.match(/(?:\[최종\s*정답\s*산출\]\s*|\[정답\s*[:는은]?\s*|정답\s*[:는은]\s*|정답은\s*)([①②③④⑤]|[1-5])\s*번?/i);
  if (explicitAnswerPattern && circleMap[explicitAnswerPattern[1]] !== undefined) {
    const idx = circleMap[explicitAnswerPattern[1]];
    if (options[idx]) {
      console.log(`[MC Answer Recovered] Recovered from explicit explanation pattern '${explicitAnswerPattern[0]}': '${options[idx]}'`);
      return {
        ...cleanedQ,
        answer: options[idx],
        correctIndex: idx
      };
    }
  }

  // (2) 해설 내 특정 보기 문장이 온전히 포함(Verbatim)되어 있는지 검사
  const normalizedExp = normalizeMcText(exp);
  for (let i = 0; i < options.length; i++) {
    const normOpt = normalizeMcText(options[i]);
    if (normOpt && normOpt.length >= 5 && normalizedExp.includes(normOpt)) {
      console.log(`[MC Answer Recovered] Recovered from verbatim explanation match: '${options[i]}'`);
      return {
        ...cleanedQ,
        answer: options[i],
        correctIndex: i
      };
    }
  }

  // (3) correctIndex가 유효 범위 내에 있다면 해당 보기 채택
  if (typeof cleanedQ.correctIndex === 'number' && cleanedQ.correctIndex >= 0 && cleanedQ.correctIndex < options.length) {
    return {
      ...cleanedQ,
      answer: options[cleanedQ.correctIndex],
      correctIndex: cleanedQ.correctIndex
    };
  }

  // (4) 최종 최후의 폴백: 첫 번째 보기 채택
  console.warn(`[MC Answer Recovered] Fallback to first option for unresolved answer`);
  return {
    ...cleanedQ,
    answer: options[0],
    correctIndex: 0
  };
}

export function shuffleMultipleChoice(q) {
  if (!q || !q.options || q.options.length === 0) return q;
  const sanitized = sanitizeMultipleChoiceAnswer(q);
  const originalAnswer = sanitized.answer || sanitized.options[0];
  const shuffledOptions = [...sanitized.options];
  for (let i = shuffledOptions.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledOptions[i], shuffledOptions[j]] = [shuffledOptions[j], shuffledOptions[i]];
  }
  const normalize = (s) => (s || '').replace(/^\d+\.(?!\d)\s*/, '').trim();
  let matchedOption = shuffledOptions.find(opt => normalize(opt) === normalize(originalAnswer));
  if (!matchedOption) {
    matchedOption = shuffledOptions.find(opt => normalizeMcText(opt) === normalizeMcText(originalAnswer)) || shuffledOptions[0];
  }
  const finalCorrectIndex = shuffledOptions.indexOf(matchedOption);
  return {
    ...sanitized,
    options: shuffledOptions,
    answer: matchedOption,
    correctIndex: finalCorrectIndex !== -1 ? finalCorrectIndex : 0
  };
}



export function shuffleArray(arr) {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}


export function mergeSplitFlowchartQuestions(questions) {
  if (!Array.isArray(questions)) return [];
  const merged = [];
  let skipNext = false;
  
  for (let i = 0; i < questions.length; i++) {
    if (skipNext) {
      skipNext = false;
      continue;
    }
    
    const curr = questions[i];
    const next = questions[i + 1];
    
    // Check if curr has flowchart and next is table quiz with empty/undefined/short question
    if (
      curr &&
      typeof curr === 'object' &&
      next &&
      typeof next === 'object' &&
      typeof curr.question === 'string' &&
      (curr.question.includes('┌') || curr.question.includes('▼') || curr.question.includes('흐름도')) &&
      (curr.type === '주관식 (단답형)' || curr.type === '주관식 (표채우기)') &&
      (next.type === '주관식 (표채우기)' || next.subtype === '표채우기') &&
      (!next.question || 
       next.question === 'undefined' || 
       (typeof next.question === 'string' && 
        (next.question.trim().length < 20 || 
         next.question.includes('빈칸 구분') || 
         next.question.includes('입력 답안'))
       )
      )
    ) {
      console.log(`[Flowchart Merger] Merging split flowchart question at index ${i} and ${i + 1}`);
      const mergedQuestion = {
        ...next,
        type: '주관식 (표채우기)',
        subtype: '표채우기',
        question: curr.question // Use the flowchart diagram and prompt from curr
      };
      merged.push(mergedQuestion);
      skipNext = true; // Skip next since we merged it
    } else {
      merged.push(curr);
    }
  }
  
  return merged;
}

export function assembleFinalQuestions(questions, topic, carryOverQuestions, fileText) {
  // Merge split flowchart questions first to prevent separate render cards
  questions = mergeSplitFlowchartQuestions(questions);

  const coreSubject = getCoreSubjectFromTitle(topic.title);

  let qIntro = questions.find(q => q.type === '주관식 (개요)');
  if (qIntro) {
    qIntro = { ...qIntro };
    qIntro.type = '주관식 (개요)';
    delete qIntro.tableData;
    delete qIntro.answers;
    delete qIntro.subtype;
  }

  let qFormula = questions.find(q => q.type === '주관식 (공식)');
  if (qFormula) {
    qFormula = { ...qFormula };
    qFormula.type = '주관식 (공식)';
    delete qFormula.tableData;
    delete qFormula.answers;
    delete qFormula.subtype;
  }

  const carryOverShorts = (carryOverQuestions || []).filter(q => (q.type || '').includes('단답형') && q !== qIntro && q !== qFormula);
  const carryOverTables = (carryOverQuestions || []).filter(q => ((q.type || '').includes('표채우기') || q.subtype === '표채우기') && q !== qIntro && q !== qFormula);
  const carryOverMcs = (carryOverQuestions || []).filter(q => ((q.type || '').includes('객관식') || (q.options && q.options.length > 0)) && q !== qIntro && q !== qFormula);
  const carryOverGraph = (carryOverQuestions || []).filter(q => q.type === '주관식 (그래프해석)' && q !== qIntro && q !== qFormula);

  const subjsShort = [...questions.filter(q => q.type === '주관식 (단답형)' && q !== qIntro && q !== qFormula), ...carryOverShorts];
  const subjsTable = [...questions.filter(q => (q.type === '주관식 (표채우기)' || q.subtype === '표채우기') && q !== qIntro && q !== qFormula), ...carryOverTables];
  const mcs = [...questions.filter(q => (q.type === '객관식 (4지선다)' || (q.options && q.options.length > 0)) && q !== qIntro && q !== qFormula), ...carryOverMcs];
  const graphs = [...questions.filter(q => q.type === '주관식 (그래프해석)' && q !== qIntro && q !== qFormula), ...carryOverGraph];

  // AI-generated short subjectives (remove duplicates)
  let finalSubjsShort = [];
  const shortSeen = new Set();
  subjsShort.forEach(q => {
    const qText = (q.question || '').trim();
    if (qText && !shortSeen.has(qText)) {
      shortSeen.add(qText);
      finalSubjsShort.push(q);
    }
  });

  // Separate concept questions and field problem questions
  const fieldKeywords = ["하자", "대책", "문제점", "시나리오", "현장", "문제 상황", "대처", "countermeasure", "solution", "scenario"];
  const fieldQs = [];
  const conceptQs = [];

  finalSubjsShort.forEach(q => {
    const qText = q.question || '';
    const isField = fieldKeywords.some(kw => qText.includes(kw));
    if (isField) {
      fieldQs.push(q);
    } else {
      conceptQs.push(q);
    }
  });

  // Collect concept questions first, then field questions
  const finalShorts4 = [...conceptQs, ...fieldQs];

  // Extract flowchart and comparison tables
  const flowcharts = subjsTable.filter(q => q && q.question && (
    q.question.includes('┌') || q.question.includes('▼') || q.question.includes('흐름도') || q.question.includes('플로우차트')
  ));
  const compTables = subjsTable.filter(q => q && !flowcharts.includes(q));

  // Flowchart Table slot (exactly 1)
  const finalFlowchart = flowcharts[0] || subjsTable.find(q => q !== qIntro && q !== qFormula);

  // Comparison Tables slot (exactly 2)
  const finalCompTables = compTables.filter(q => q !== finalFlowchart);

  // MCQs slot (exactly 4)
  let finalMcs = [];
  const uniqueMcQuestions = new Set();
  mcs.forEach(q => {
    const cleanQ = (q.question || '').trim();
    if (cleanQ && !uniqueMcQuestions.has(cleanQ)) {
      uniqueMcQuestions.add(cleanQ);
      finalMcs.push(shuffleMultipleChoice(q));
    }
  });

  const shuffledMcs = shuffleArray([...finalMcs]);
  const finalGraph = graphs[0];

  // Fixed 13 questions returned list layout
  const slotList = [
    qIntro,                     // 1번 주관식 (index 0)
    qFormula,                   // 2번 주관식 (index 1)
    shuffledMcs[0],             // 3번 객관식 (index 2)
    finalCompTables[0],         // 4번 표채우기 1 (index 3) -> Comparison Table 1
    finalGraph,                 // 5번 주관식 (그래프해석) (index 4)
    finalShorts4[0],            // 6번 주관식 (index 5) -> Short Subjective 1 (Concept 1)
    finalFlowchart,             // 7번 표채우기 (index 6) -> Flowchart Table
    finalCompTables[1],         // 8번 표채우기 2 (index 7) -> Comparison Table 2
    shuffledMcs[1],             // 9번 객관식 (index 8)
    finalShorts4[1],            // 10번 주관식 (index 9) -> Short Subjective 2 (Concept 2)
    shuffledMcs[2],             // 11번 객관식 (index 10)
    finalShorts4[2],            // 12번 주관식 (index 11) -> Short Subjective 3 (Concept 3)
    finalShorts4[3]             // 13번 주관식 (index 12) -> Short Subjective 4 (Field/Countermeasure)
  ];

  // Backfill any missing slot from remaining questions pool to guarantee 13 questions
  const usedSet = new Set(slotList.filter(Boolean));
  const remainingPool = (questions || []).filter(q => q && !usedSet.has(q));

  const filledSlots = slotList.map(slot => {
    if (slot) return slot;
    if (remainingPool.length > 0) {
      const fallbackQ = remainingPool.shift();
      usedSet.add(fallbackQ);
      return fallbackQ;
    }
    return null;
  }).filter(Boolean);

  while (filledSlots.length < 13 && remainingPool.length > 0) {
    const extraQ = remainingPool.shift();
    if (!usedSet.has(extraQ)) {
      usedSet.add(extraQ);
      filledSlots.push(extraQ);
    }
  }

  return filledSlots;
}

export async function getFormattedTopicInstructions(topicId) {
  if (!topicId) return '';
  try {
    const key = 'topic_instructions_' + topicId;
    const row = await dbQuery.get("SELECT value FROM app_session WHERE key = ?", [key]);
    if (row && row.value) {
      const list = JSON.parse(row.value);
      if (Array.isArray(list) && list.length > 0) {
        const formatted = list.map((item, idx) => (idx + 1) + '. **' + item.title + '**:\n   - ' + item.content).join('\n');
        return '\n[🚨 이 토픽(' + topicId + ')의 전용 문제 출제 및 변환 지침 - 반드시 반영하십시오]:\n' + formatted + '\n';
      }
    }
  } catch (e) {
    console.warn('[getFormattedTopicInstructions] parse failed:', e?.message || e);
  }
  return '';
}

export function sanitizeJsonControlChars(str) {
  if (!str || typeof str !== 'string') return str;
  let result = '';
  let inString = false;
  let isEscaped = false;

  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    
    if (isEscaped) {
      result += char;
      isEscaped = false;
      continue;
    }
    
    if (char === '\\') {
      result += char;
      isEscaped = true;
      continue;
    }
    
    if (char === '"') {
      inString = !inString;
      result += char;
      continue;
    }
    
    if (inString && char.charCodeAt(0) < 32) {
      if (char === '\n') result += '\\n';
      else if (char === '\r') result += '\\r';
      else if (char === '\t') result += '\\t';
      else if (char === '\b') result += '\\b';
      else if (char === '\f') result += '\\f';
      else {
        result += '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0');
      }
      continue;
    }
    
    result += char;
  }
  return result;
}

export function extractJsonArray(str) {
  if (!str) return null;
  const startIdx = str.indexOf('[');
  if (startIdx === -1) return null;

  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = startIdx; i < str.length; i++) {
    const char = str[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (char === '\\') {
      escape = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (char === '[') {
        depth++;
      } else if (char === ']') {
        depth--;
        if (depth === 0) {
          const jsonSub = str.substring(startIdx, i + 1);
          try {
            return parseLlmJson(sanitizeJsonControlChars(jsonSub));
          } catch (e) {
            console.warn('Failed parsing extracted JSON substring via bracket matching:', e.message);
          }
        }
      }
    }
  }

  // Fallback to original lastIndexOf method if bracket matching didn't close properly
  const endIdx = str.lastIndexOf(']');
  if (endIdx > startIdx) {
    const jsonSub = str.substring(startIdx, endIdx + 1);
    try {
      return parseLlmJson(sanitizeJsonControlChars(jsonSub));
    } catch (e) {
      console.warn('Failed parsing extracted JSON substring via extractJsonArray fallback:', e.message);
    }
  }
  return null;
}

export async function validateAndHealQuestion(question, callLLMWithFailover, topicTitle = '', topicKeywords = '', fileText = '', kcscGrounding = '', wikiGrounding = '') {
  if (!question || typeof question !== 'object') return question;
  return verifyAndHealSingleQuestionGrounding(healQuizQuestionObject(question), { topicTitle, topicKeywords, fileText, kcscGrounding, wikiGrounding });
}
