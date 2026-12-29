import express from 'express';
import pdfParse from 'pdf-parse';
import { dbQuery } from '../database.js';
import { callLLMWithFailover, getTopicText, startBackendProgressTimer, updateProgress, stopBackendProgressTimer, resolveStageModel } from '../services/aiService.js';
import { parseOverviewContentServer, parseAnyTableServer, parseMarkdownTableServer } from '../utils/tableOverviewParser.js';
import { healQuizQuestionObject, parseLlmJson, LATEX_PROMPT_INSTRUCTIONS } from '../utils/latexUtils.js';
import { validateAndHealQuestion } from '../utils/quizJsonUtils.js';
import * as fileUtils from '../utils/fileUtils.js';
import { ENGINEERING_STANDARDS, standardsList as engineeringStandardsList } from '../plugins/engineeringStandards.js';
import { GENERATION_STANDARDS, generationStandardsList } from '../plugins/generationStandards.js';
import { FLOWCHART_QUIZ_GENERATION_PROMPT } from '../plugins/flowchartQuizPlugin.js';
import * as ocrPlugin from '../plugins/calculationPlugin.js';
import { getKcscVerificationContext } from '../services/kcscService.js';
import { getWikipediaKnowledge } from '../services/wikipediaService.js';

const router = express.Router();

function getActiveGenerationStandards() {
  return generationStandardsList && generationStandardsList.length > 0
    ? generationStandardsList.map((std, idx) => `${idx + 1}. **${std.title}**:\n   - ${std.content}`).join('\n')
    : GENERATION_STANDARDS;
}

function getActiveEngineeringStandards() {
  return engineeringStandardsList && engineeringStandardsList.length > 0
    ? engineeringStandardsList.map((std, idx) => `${idx + 1}. **${std.title}**:\n   - ${std.content}`).join('\n')
    : ENGINEERING_STANDARDS;
}
function cleanQuestionJunk(qText) {
  if (!qText || typeof qText !== 'string') return qText;
  let cleaned = qText;

  // 1. Delete [A]부터 [D]에 / (A)부터 (D)에 range junk
  cleaned = cleaned.replace(/표의\s*빈칸\s*\[?[A-Z]\]?\s*(부터|~)\s*\[?[A-Z]\]?에\s*들어갈/gi, '표의 빈칸에 들어갈');
  cleaned = cleaned.replace(/빈칸\s*\[?[A-Z]\]?\s*(부터|~)\s*\[?[A-Z]\]?에\s*들어갈/gi, '빈칸에 들어갈');

  // 2. Delete noun ending guideline & example junk
  cleaned = cleaned.replace(/명사형\s*종결\s*어미\s*\([^)]*\)/gi, '');
  cleaned = cleaned.replace(/명사형\s*종결\s*어미/gi, '');
  cleaned = cleaned.replace(/빈칸\s*(\([A-Z]\)\s*,\s*){2,}\([A-Z]\)에\s*들어갈/gi, '빈칸에 들어갈');
  cleaned = cleaned.replace(/빈칸\s*(\([A-Z]\)\s*,\s*)+\([A-Z]\)/gi, '빈칸');

  // 3. Delete trailing particle junk ("설명을 로 작성" -> "설명을 작성")
  cleaned = cleaned.replace(/(설명|내용|답)을\s*로\s*(작성|서술)/gi, '$1을 $2');
  cleaned = cleaned.replace(/\s+로\s*(작성|서술)하십시오/gi, ' $1하십시오');

  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  return cleaned;
}

// POST /api/question/regenerate -> Regenerate a single question
router.post('/question/regenerate', async (req, res) => {
  const { mode, topicId, currentQuestion, questionIdx, allQuestions, targetTypeSelection, latestTableContent, formulaTables } = req.body;
  const progressId = req.query.progressId || req.body.progressId;
  let progressTimer = null;
  const localCallLLM = (sys, prompt, img, scenario, opts) => {
    const resolvedModel = resolveStageModel('question', { stage: 'question', stageModels: req.body?.stageModels, preferredModel: req.body?.preferredModel || req.query?.preferredModel });
    return callLLMWithFailover(sys, prompt, img, scenario, { ...opts, stage: 'question', preferredModel: resolvedModel, progressId, hybridRole: 'deep' });
  };
  if (progressId) {
    progressTimer = startBackendProgressTimer(progressId, 1, '1단계: AI 문항 재생성 시작...', 50, 1500, 5);
  }

  try {
    let mixedType = currentQuestion?.mixedType;
    const isMixedId = topicId && String(topicId).startsWith('mixed_');
    const isFlowchartQ = !!(
      (currentQuestion?.question || '').includes('┌──') ||
      (currentQuestion?.question || '').includes('▼') ||
      (currentQuestion?.question || '').includes('플로우차트') ||
      (currentQuestion?.question || '').includes('흐름도')
    );

    // 믹스복습이든 일반 복습이든 해당 문항의 실제 원본 토픽 ID 구하기 및 교재 텍스트 조회
    let finalTopicId = (isMixedId && currentQuestion?.originalTopicId) ? currentQuestion.originalTopicId : topicId;
    if (isMixedId && !finalTopicId && currentQuestion?.topic_id) {
      finalTopicId = currentQuestion.topic_id;
    }

    let fileText = '';
    let topicTitle = '';

    // finalTopicId가 정수형 숫자일 때만 안전하게 DB 조회 수행 (PostgreSQL 형변환 에러 방지)
    const isNumericId = finalTopicId && !isNaN(Number(finalTopicId));
    let isCalcQ1 = false;
    if (isNumericId) {
      const topic = await dbQuery.get(
        `SELECT id, title, keywords, pdf_name, category, pdf_url, extracted_text, pdf_data FROM topics WHERE id = ?`, 
        [Number(finalTopicId)]
      );
      if (topic) {
        topicTitle = topic.title;
        fileText = await getTopicText(topic, fileUtils, ocrPlugin, pdfParse);
        fileText = fileUtils.smartTruncate(fileText, 25000);
        
        if (topic.category === '계산' && Number(questionIdx) === 0) {
          isCalcQ1 = true;
        }
      }
    }

    if (!isCalcQ1 && ((topicId && String(topicId).startsWith('mixed_')) || currentQuestion?.mixedType)) {
      mixedType = currentQuestion?.mixedType;
      const qText = currentQuestion?.question || '';
      
      // Robust auto-detect or heal mixedType based on title prefix or unique fields
      if (qText.startsWith('[개요 복습]')) {
        mixedType = 'overview';
      } else if (qText.startsWith('[그림 암기 복습]') || qText.startsWith('[그림 복습]')) {
        mixedType = 'image';
      } else if (qText.startsWith('[앞글자 복습]')) {
        mixedType = 'acronym';
      } else if (qText.startsWith('[표 복습]')) {
        mixedType = 'table';
      } else if (currentQuestion?.acronym || currentQuestion?.sentence || currentQuestion?.correctRows) {
        mixedType = 'acronym';
      } else if (currentQuestion?.answers) {
        mixedType = 'table';
      }

      if (!mixedType) {
        mixedType = currentQuestion?.acronym ? 'acronym' : 'table';
      }

      if ((mixedType === 'image' || mixedType === 'overview') && !isFlowchartQ) {
        if (progressTimer) {
          clearInterval(progressTimer);
          stopBackendProgressTimer(progressId, 100, '성공적으로 재출제했습니다!', true);
        }

        let healedQuestion = { ...currentQuestion, mixedType };
        
        // Auto-heal previously corrupted overview questions back to 주관식 (표채우기) TableQuiz layout
        if (mixedType === 'overview') {
          healedQuestion.type = '주관식 (표채우기)';
          healedQuestion.subtype = '표채우기';

          // Retrieve raw content from formula_overviews session store in database to ensure clean markdown pipes
          const ovSession = await dbQuery.get("SELECT value FROM app_session WHERE key = 'formula_overviews'");
          let originalContent = healedQuestion.explanation || '';
          if (ovSession && ovSession.value) {
            try {
              const parsedSession = JSON.parse(ovSession.value);
              const overviewsList = parsedSession.formulaOverviews || [];
              const cleanTitle = healedQuestion.question.replace(/^\[.*?\]\s*/, '').trim();
              const matchedOv = overviewsList.find(ov => ov.id === healedQuestion.originalId || ov.title === cleanTitle);
              if (matchedOv && matchedOv.content) {
                originalContent = matchedOv.content;
              }
            } catch (err) {
              console.error('Error parsing formula_overviews session:', err);
            }
          }

          // Extract original definition, mechanism, and comparison table text from parsed content
          const parsed = parseOverviewContentServer(originalContent);
          const answers = {};
          const rows = [];
          
          if (parsed.definition) {
            answers['INPUT_0_1'] = parsed.definition;
            rows.push(['학술적 정의', '[INPUT_0_1]']);
          }
          if (parsed.mechanism) {
            const rowIdx = rows.length;
            answers[`INPUT_${rowIdx}_1`] = parsed.mechanism;
            rows.push(['공학적 작동 메커니즘', `[INPUT_${rowIdx}_1]`]);
          }

          let comparisonTableData = null;
          if (parsed.comparison) {
            let normalizedComparison = parsed.comparison;
            normalizedComparison = normalizedComparison.split('\n').map(line => {
              let l = line.trim();
              if (l && l.includes('|')) {
                if (!l.startsWith('|')) l = '| ' + l;
                if (!l.endsWith('|')) l = l + ' |';
              }
              return l;
            }).join('\n');

            const parsedComp = parseMarkdownTableServer(normalizedComparison);
            if (parsedComp && parsedComp.headers && parsedComp.rows) {
              const compRows = parsedComp.rows.map((row, rIdx) => {
                return row.map((cell, cIdx) => {
                  if (cIdx === 0) return cell;
                  const inputId = `INPUT_${rows.length + rIdx}_${cIdx}`;
                  answers[inputId] = cell;
                  return `[${inputId}]`;
                });
              });
              comparisonTableData = {
                headers: parsedComp.headers,
                rows: compRows
              };
            }
          }

          let explanationHtml = '';
          if (parsed.definition) {
            explanationHtml += `📖 **학술적 정의**\n${parsed.definition}\n\n`;
          }
          if (parsed.mechanism) {
            explanationHtml += `⚙️ **공학적 작동 메커니즘**\n${parsed.mechanism}\n\n`;
          }
          if (parsed.comparison) {
            explanationHtml += `⚖️ **비교표 / 장단점**\n${parsed.comparison}\n\n`;
          }

          healedQuestion.tableData = {
            headers: ['구분', '내용'],
            rows: rows
          };
          healedQuestion.comparisonTableData = comparisonTableData;
          healedQuestion.answers = answers;
          healedQuestion.explanation = explanationHtml;

          delete healedQuestion.acronym;
          delete healedQuestion.sentence;
          delete healedQuestion.correctRows;
          delete healedQuestion.concept;
          delete healedQuestion.formula;
        }

        return res.json({
          question: healedQuestion,
          isFallback: false
        });
      }
      
      const content = latestTableContent || currentQuestion.explanation || '';
      let systemPrompt = "당신은 지반공학 기술사 시험 전문 출제위원 및 튜터입니다.";
      let userPrompt = "";

      if (isFlowchartQ) {
        const prevAnswers = Object.values(currentQuestion?.answers || {}).join(', ');
        const flowchartDuplicationPrompt = `
[🚨 흐름도 문제 재생성 특수 철칙 (기존 빈칸 복원 및 새 빈칸 셔플링)]:
1. 기존 문제의 빈칸 정답 단어들은 다음과 같습니다: [ ${prevAnswers || '없음'} ]
2. 이번 재생성에서는 기존에 뚫려 있던 위 단계(단어들)를 절대로 다시 뚫어서는 안 됩니다.
3. 이전 문제에서 빈칸(A), (B), (C), (D) 등으로 비어 있던 상자들은 이번 문제에서는 텍스트 설명 및 단계명을 100% 온전하게 글자 하나 안 빼놓고 다 채워서 복원해 두고, 이전 문제에서 빈칸이 아니었던 다른 상자들 중에서 새롭게 빈칸을 골라 뚫으십시오.
`;

        systemPrompt = `당신은 기술사 시험 출제위원입니다.
${flowchartDuplicationPrompt}
[출제 요구사항]:
반드시 기초 문제를 변형/응용하여 새로운 문제를 출제하십시오.
[주관식 (표채우기) 유형으로 아스키 흐름도 문제를 생성하십시오]
${getActiveGenerationStandards()}
${LATEX_PROMPT_INSTRUCTIONS}
${getActiveEngineeringStandards()}
${FLOWCHART_QUIZ_GENERATION_PROMPT}

오직 순수 JSON 데이터만 반환하십시오.`;

        userPrompt = `[토픽 원본 학습자료]:
${fileText || '없음'}

[기초 소스 문제]:
- 질문: ${currentQuestion?.question}
- 유형: 주관식 (표채우기)
- 기존 정답: ${prevAnswers || ''}

위 데이터를 바탕으로 JSON 포맷으로 재출제해 주십시오.
[🚨 재생성 필수 요구사항]:
기존 소스 문제에서 비워두었던 정답 단어([ ${prevAnswers || '없음'} ])들이 위치한 상자 단계는 텍스트를 그대로 다 복원하여 채워두십시오. 그리고 기존 소스 문제에서 빈칸이 아니었던 다른 상자들을 새로 골라 (A), (B), (C) 등의 빈칸으로 뚫어 완전히 다른 위치의 흐름도 빈칸 문제를 출제하십시오.`;
      } else if (mixedType === 'table') {
        systemPrompt = `당신은 지반공학 기술사 시험 전문 튜터이자 출제위원입니다.
제시된 비교/대비 표 데이터를 기반으로, 수험생이 학습할 수 있는 참신한 표 빈칸 채우기(Table Quiz) 문항을 새로 구성하여 출제해 주십시오.
${getActiveGenerationStandards()}
${getActiveEngineeringStandards()}
제시된 HTML 테이블 소스를 성실히 반영하여 JSON 포맷으로 재출제해 주십시오.`;
        userPrompt = `[원본 비교 표 HTML (사용자가 행/열을 추가하거나 수정한 최신 표 데이터)]:\n${content}\n\n[기존 문제 질문]:\n${currentQuestion.question || ''}\n\n위 최신 수정 표 데이터를 100% 원본 소스로 삼아, 새로 추가된 행과 열을 모두 반영한 신규 표 빈칸 문제(Table Quiz)로 JSON 포맷 재출제해 주십시오.`;
      } else {
        systemPrompt = `당신은 지반공학 기술사 시험 전문 튜터이자 출제위원입니다.
제시된 앞글자(두문자) 암기법 데이터를 기반으로 새롭게 두문자 조합 및 연상문장을 반환해 주십시오.
${getActiveGenerationStandards()}`;
        userPrompt = `[원본 두문자 암기법 정보]:\n${content}\n\n위 데이터를 바탕으로 JSON 포맷으로 재출제해 주십시오.`;
      }

      const response = await localCallLLM(systemPrompt, userPrompt, null, isFlowchartQ ? 'flowchart_quiz_gen' : (mixedType === 'table' ? 'mixed_table_regen' : 'mixed_acronym_regen'), { temperature: 1.0 });
      let parsed = {};
      try {
        const cleanJson = response.replace(/```json/g, '').replace(/```/g, '').trim();
        parsed = JSON.parse(cleanJson);
      } catch (err) {
        throw new Error('AI 응답 파싱 실패');
      }

      if (isFlowchartQ) {
        parsed.type = '주관식 (표채우기)';
        parsed.subtype = '표채우기';
        parsed.explanation = content;
        parsed.mixedType = 'table';
        if (parsed.question && parsed.question.includes('[(A)]')) {
          parsed.question = parsed.question.replace(/다음\s*\[?\(A\)\]?\s*흐름도/g, '다음 절차 흐름도');
        }
      } else if (mixedType === 'table') {
        parsed.type = '주관식 (표채우기)';
        parsed.subtype = '표채우기';
        parsed.explanation = content;
        parsed.mixedType = 'table';
      } else {
        parsed.type = '주관식 (앞글자)';
        parsed.explanation = content;
        parsed.mixedType = 'acronym';
        if (parsed.correctRows) {
          parsed.tableData = {
            headers: ['두문자', '내용 (암기단어 : 설명)'],
            rows: parsed.correctRows.map(() => ['', ''])
          };
        }
      }

      // Preserve metadata and title/question from the current question
      const finalQuestion = {
        ...currentQuestion,
        ...parsed,
        question: cleanQuestionJunk(parsed.question || currentQuestion.question),
        mixedType: isFlowchartQ ? 'table' : mixedType
      };

      // Clean up mismatched properties & overwrite pre-existing cached comparisonTableData with latest table structure
      if (isFlowchartQ || mixedType === 'table') {
        delete finalQuestion.acronym;
        delete finalQuestion.sentence;
        delete finalQuestion.correctRows;

        // If latestTableContent was provided by client, parse it and forcefully update tableData / comparisonTableData
        if (latestTableContent) {
          const parsedLatest = parseAnyTableServer(latestTableContent);
          if (parsedLatest && parsedLatest.headers && parsedLatest.rows && parsedLatest.headers.length > 0) {
            const newAnswers = {};
            const compRows = parsedLatest.rows.map((row, rIdx) => {
              return row.map((cell, cIdx) => {
                if (cIdx === 0) return cell;
                const inputId = `INPUT_${rIdx}_${cIdx}`;
                newAnswers[inputId] = cell;
                return `[${inputId}]`;
              });
            });

            const newTableObj = {
              headers: parsedLatest.headers,
              rows: compRows
            };

            finalQuestion.tableData = newTableObj;
            finalQuestion.comparisonTableData = null; // Prevent duplicate rendering in TableQuiz
            finalQuestion.answers = { ...(finalQuestion.answers || {}), ...newAnswers };
            console.log('[Table Regenerate] Forcefully updated finalQuestion tableData headers:', parsedLatest.headers);
          }
        }
      } else if (mixedType === 'acronym') {
        delete finalQuestion.subtype;
      }

      if (progressTimer) clearInterval(progressTimer);
      if (progressId) stopBackendProgressTimer(progressId, 100, '성공적으로 재출제했습니다!', true);

      return res.json({
        question: finalQuestion,
        isFallback: false
      });
    }

    let duplicatePreventionPrompt = '';
    if (Array.isArray(allQuestions) && allQuestions.length > 0) {
      const otherQs = allQuestions.filter((_, i) => i !== questionIdx);
      if (otherQs.length > 0) {
        duplicatePreventionPrompt = `
[🚨 중복 출제 금지 규칙 - 극도로 중요!]:
현재 이 문제 세트 내에 아래 문제들이 이미 출제되어 있습니다. 새로 생성하는 문제는 아래 기존 문제들(질문 내용, 공식, 표의 구분 항목, 정답 등)과 **절대 중복되거나 유사해서는 안 됩니다.**:
${otherQs.map((q, i) => `기존 문제 ${i + 1}: ${q.question || '없음'}`).join('\n\n')}
`;
      }
    }

    const hasAnyAiKey = !!(
      process.env.GEMINI_API_KEY ||
      process.env.GEMINI_API_KEY_SECONDARY ||
      process.env.GEMINI_API_KEY_TERTIARY ||
      process.env.ANTHROPIC_API_KEY ||
      process.env.OPENAI_API_KEY
    );

    if (mode === 'review') {
      const finalTopicId = (isMixedId && currentQuestion?.originalTopicId) ? currentQuestion.originalTopicId : topicId;
      if (!finalTopicId) {
        return res.status(400).json({ error: '토픽 ID가 제공되지 않았습니다.' });
      }
      const topic = await dbQuery.get(`SELECT id, title, keywords, pdf_name, category, pdf_url, extracted_text, pdf_data FROM topics WHERE id = ?`, [finalTopicId]);
      if (!topic) {
        return res.status(404).json({ error: '토픽을 찾을 수 없습니다.' });
      }

      let fileText = '';
      if (topic.pdf_data || topic.pdf_url || topic.extracted_text) {
        fileText = await getTopicText(topic, fileUtils, ocrPlugin, pdfParse);
        fileText = fileUtils.smartTruncate(fileText, 25000);
      }

      let targetType = '객관식 (4지선다)';
      let targetSubtype = '';
      const currentType = currentQuestion?.type || '';
      const idx = typeof questionIdx !== 'undefined' ? Number(questionIdx) : -1;
      const isFlowchartQ = !!(
        (currentQuestion?.question || '').includes('┌──') ||
        (currentQuestion?.question || '').includes('▼') ||
        (currentQuestion?.question || '').includes('플로우차트') ||
        (currentQuestion?.question || '').includes('흐름도') ||
        (currentQuestion?.question || '').includes('메커니즘') ||
        (currentQuestion?.question || '').includes('절차') ||
        (currentQuestion?.question || '').includes('순서') ||
        (currentQuestion?.question || '').includes('과정')
      );

      if (targetTypeSelection === 'mc') {
        targetType = '객관식 (4지선다)';
      } else if (targetTypeSelection === 'subj') {
        targetType = '주관식 (단답형)';
        if (idx === 12) {
          targetSubtype = '13번형태';
        } else if (idx === 11 || idx === 5 || idx === 9) {
          targetSubtype = '12번형태';
        } else {
          const qText = currentQuestion?.question || '';
          const fieldKeywords = ["하자", "대책", "문제점", "시나리오", "현장", "문제 상황", "대처", "countermeasure", "solution", "scenario"];
          const isField = fieldKeywords.some(kw => qText.includes(kw));
          targetSubtype = isField ? '13번형태' : '12번형태';
        }
      } else if (targetTypeSelection === 'table') {
        targetType = '주관식 (표채우기)';
      } else {
        if (topic?.category === '계산' && Number(questionIdx) === 0) {
          targetType = '주관식 (표채우기)';
        } else if (isFlowchartQ) {
          targetType = '주관식 (표채우기)';
        } else if (currentType.includes('개요')) targetType = '주관식 (개요)';
        else if (currentType.includes('공식')) targetType = '주관식 (공식)';
        else if (currentType.includes('표채우기') || currentQuestion?.tableData) targetType = '주관식 (표채우기)';
        else if (currentType.includes('단답형') || currentType.includes('단답')) {
          targetType = '주관식 (단답형)';
          if (idx === 12) {
            targetSubtype = '13번형태';
          } else if (idx === 11 || idx === 5 || idx === 9) {
            targetSubtype = '12번형태';
          } else {
            const qText = currentQuestion?.question || '';
            const fieldKeywords = ["하자", "대책", "문제점", "시나리오", "현장", "문제 상황", "대처", "countermeasure", "solution", "scenario"];
            const isField = fieldKeywords.some(kw => qText.includes(kw));
            targetSubtype = isField ? '13번형태' : '12번형태';
          }
        } else {
          targetType = '객관식 (4지선다)';
        }
      }

      if (!hasAnyAiKey) {
        if (progressTimer) clearInterval(progressTimer);
        return res.status(400).json({
          error: 'AI API 키가 설정되지 않아 문제를 출제할 수 없습니다. 모든 문제는 100% 실시간 AI(API)를 통해 출제되어야 합니다.'
        });
      }

      let typeRequirement = '';
      let formatRequirement = '';
      if (isFlowchartQ) {
        typeRequirement = `[주관식 (표채우기) 유형으로 아스키 흐름도 문제를 생성하십시오]`;
        formatRequirement = '';
      } else if (targetType === '주관식 (개요)') {
        typeRequirement = `[주관식 (개요) 유형으로 생성하십시오]`;
        formatRequirement = `{"type": "주관식 (개요)", "question": "질문", "concept": "개요", "formula": "", "structure": ""}`;
      } else if (targetType === '주관식 (공식)') {
        typeRequirement = `[주관식 (공식) 유형으로 생성하십시오]`;
        formatRequirement = `{"type": "주관식 (공식)", "question": "질문", "concept": "요약", "formula": "$공식$", "structure": "- $기호$: 설명"}`;
      } else if (targetType === '주관식 (표채우기)') {
        const isCalcTable = (topic?.category === '계산' && Number(questionIdx) === 0) || 
                            (currentQuestion?.tableData?.headers && currentQuestion.tableData.headers[0] === '구하는 항목');
                            
        if (isCalcTable) {
          typeRequirement = `[수치 계산용 2열 표채우기 유형으로 생성하십시오]
- 🚨 **[기계적 파서 철칙]**: AI는 임의로 공학적 분석이나 새로운 지문을 창작하지 마십시오. 오직 첨부된 이미지/지문에서 "구하시오" 또는 "나타내시오"로 요구한 항목들만 있는 그대로 각각의 행과 \`[INPUT_N]\`으로 분리하십시오. 지문에 없는 용어를 절대로 지어내지 마십시오.`;
          formatRequirement = `{"type": "주관식 (표채우기)", "question": "실제 문제 지문 그대로 복사", "tableData": {"headers": ["구하는 항목", "계산 결과 및 답안"], "rows": [["(1) 지문에서 요구한 첫번째 항목명", "[INPUT_1]"], ["(2) 지문에서 요구한 두번째 항목명", "[INPUT_2]"]]}, "answers": {"INPUT_1": "정답 풀이 1", "INPUT_2": "정답 풀이 2"}, "explanation": "해설 (📚 참조 문헌: [🏛️ 국가건설기준(KCSC)] 또는 [원보고서]에 실제 KDS/KCS 코드가 명시된 경우에만 해당 정식 코드를 표기하고, 제공되지 않은 경우 절대로 가짜 KDS/KCS 코드 번호를 임의 창작하지 말고 '원보고서 본문 및 지반공학 표준 이론'으로만 표기할 것)"}`;
        } else {
          typeRequirement = `[주관식 (표채우기) 비교용 다열 표 유형으로 생성하십시오]
- 🚨 [데이터 셀 100% 빈칸 강제 철칙]: 행 제목(첫 번째 열)을 제외한 모든 데이터 셀을 100% 전부 빈칸([INPUT_1], [INPUT_2]...)으로 뚫어내야 합니다. 비교 대상이 3개 이상이어서 열이 늘어나더라도 예외 없이 모든 칸을 비우십시오. 일부 칸만 비우고 나머지를 텍스트로 채우는 행위는 절대 금지합니다.`;
          formatRequirement = `{"type": "주관식 (표채우기)", "question": "질문", "tableData": {"headers": ["구분 항목", "비교대상 1", "비교대상 2", "(비교 대상 3이 있다면 추가)"], "rows": [["항목 1", "[INPUT_1]", "[INPUT_2]", "[INPUT_3]"], ["항목 2", "[INPUT_4]", "[INPUT_5]", "[INPUT_6]"]]}, "answers": {"INPUT_1": "답1", "INPUT_2": "답2", "INPUT_3": "답3", "INPUT_4": "답4", "INPUT_5": "답5", "INPUT_6": "답6"}, "explanation": "해설 (📚 참조 문헌: [🏛️ 국가건설기준(KCSC)] 또는 [원보고서]에 실제 KDS/KCS 코드가 명시된 경우에만 해당 정식 코드를 표기하고, 제공되지 않은 경우 절대로 가짜 KDS/KCS 코드 번호를 임의 창작하지 말고 '원보고서 본문 및 지반공학 표준 이론'으로만 표기할 것)"}`;
        }
      } else if (targetType === '주관식 (단답형)') {
        let subtypeInstruction = '';
        if (targetSubtype === '12번형태') {
          subtypeInstruction = `
- **12번형태 (개념 및 거동원리 중심)**:
  * 토픽의 핵심적인 공학적 정의, 역학적 거동 메커니즘, 장단점 비교, 타 공법/이론과의 공학적 차이점 등 학술적/이론적 개념에 대해 심층 분석을 요구하는 서술형 질문으로 출제해야 합니다.
  * 지문에 현장 위해 상황이나 문제 대책 수립을 요구하지 마시고, 이론적/역학적 거동 원리에 온전히 집중하여 출제하십시오.
  * 🚨 [서술형 질문 구성 필수 규칙 - 극도로 중요!]: 단순히 단어/명칭을 단답식으로 묻는 질문(예: "~ 조건은?", "~ 공법 명칭은?", "~ 조건이라 하는가?")은 절대로 출제하지 마십시오. 반드시 "~하는 역학적 기전을 설명하시오", "~하는 거동 특성을 서술하십시오"와 같이 문장 형태의 서술형 답변을 유도하는 질문으로 구성하십시오.
  * 🚨 [정답(answer) 서술형 작성 필수 규칙 - 극도로 중요!]: 정답(answer)은 단답형 단어나 명칭이 될 수 없으며, 반드시 50자~120자 내외의 구체적이고 전문적인 지반공학 메커니즘이 포함된 완성된 서술형 문장이어야 합니다.`;
        } else {
          subtypeInstruction = `
- **13번형태 (현장 하자/위해 시나리오 및 실무 대책 중심)**:
  * 해당 공법/이론 적용 시 현장에서 발생할 수 있는 구체적인 시공 하자, 지반 붕괴, 균열 등의 위해/하자 문제 상황(시나리오)을 지문으로 제시하십시오.
  * 이를 해결하거나 예방하기 위한 기술사 관점의 구체적이고 실무적인 공학적 대책/대처 방안 수립을 요구하는 질문으로 출제해야 합니다.
  * 🚨 [서술형 질문 구성 필수 규칙 - 극도로 중요!]: 단순히 단어/명칭을 단답식으로 묻는 질문은 절대로 금지하며, 반드시 "~한 대책을 기술하십시오", "~한 대처 방안을 수립하여 설명하시오"와 같이 구체적인 서술을 요구하는 질문으로 구성하십시오.
  * 🚨 [정답(answer) 서술형 작성 필수 규칙 - 극도로 중요!]: 정답(answer)은 단답형 단어가 아닌, 현장 대책과 공학적 원리가 포함된 50자~120자 내외의 완성된 서술형 문장이어야 합니다.`;
        }
        typeRequirement = `[주관식 (단답형) ${targetSubtype} 유형으로 생성하십시오]${subtypeInstruction}`;
        formatRequirement = `{"type": "주관식 (단답형)", "question": "질문", "answer": "답안", "explanation": "해설 (📚 참조 문헌: [🏛️ 국가건설기준(KCSC)] 또는 [원보고서]에 실제 KDS/KCS 코드가 명시된 경우에만 해당 정식 코드를 표기하고, 제공되지 않은 경우 절대로 가짜 KDS/KCS 코드 번호를 임의 창작하지 말고 '원보고서 본문 및 지반공학 표준 이론'으로만 표기할 것)"}`;
      } else {
        typeRequirement = `[객관식 4지선다 유형으로 생성하십시오]
- 🚨 [CoT-First 정답 일관성 철칙]: 반드시 "explanation"(해설) 필드를 가장 먼저 작성하여 수식 대입 및 논리 검증을 끝까지 완료한 뒤, 그 결론과 100% 일치하는 보기를 "options", "answer", "correctIndex"에 배치하십시오.`;
        formatRequirement = `{"type": "객관식 (4지선다)", "question": "질문", "tableData": null, "explanation": "해설 (📚 참조 문헌: [🏛️ 국가건설기준(KCSC)] 또는 [원보고서]에 실제 KDS/KCS 코드가 명시된 경우에만 해당 정식 코드를 표기하고, 제공되지 않은 경우 절대로 가짜 KDS/KCS 코드 번호를 임의 창작하지 말고 '원보고서 본문 및 지반공학 표준 이론'으로만 표기할 것)", "options": ["보기1", "보기2", "보기3", "보기4"], "answer": "보기1", "correctIndex": 0}`;
      }

      let flowchartDuplicationPrompt = '';
      if (isFlowchartQ) {
        const prevAnswers = Object.values(currentQuestion?.answers || {}).join(', ');
        flowchartDuplicationPrompt = `
[🚨 흐름도 문제 재생성 특수 철칙 (기존 빈칸 복원 및 새 빈칸 셔플링)]:
1. 기존 문제의 빈칸 정답 단어들은 다음과 같습니다: [ ${prevAnswers || '없음'} ]
2. 이번 재생성에서는 기존에 뚫려 있던 위 단계(단어들)를 절대로 다시 뚫어서는 안 됩니다.
3. 이전 문제에서 빈칸(A), (B), (C), (D) 등으로 비어 있던 상자들은 이번 문제에서는 텍스트 설명 및 단계명을 100% 온전하게 글자 하나 안 빼놓고 다 채워서 복원해 두고, 이전 문제에서 빈칸이 아니었던 다른 상자들 중에서 새롭게 빈칸을 골라 뚫으십시오.
`;
      }

      const isCalcQuestion = topic?.category === '계산';
      let wikiGrounding = '';
      let kcscGrounding = '';
      if (!isCalcQuestion) {
        try {
          const gQuery = `${topic.title} ${topic.keywords || ''} ${currentQuestion?.question || ''}`.trim();
          const [wRes, kRes] = await Promise.allSettled([
            getWikipediaKnowledge(gQuery),
            getKcscVerificationContext(gQuery, topic.category)
          ]);
          if (wRes.status === 'fulfilled') wikiGrounding = wRes.value || '';
          if (kRes.status === 'fulfilled') kcscGrounding = kRes.value || '';
        } catch (gErr) {
          console.warn('[Regen] Grounding lookup warning:', gErr.message);
        }
      }

      const prompt = `당신은 기술사 시험 출제위원입니다.
${duplicatePreventionPrompt}
${flowchartDuplicationPrompt}
[토픽 제목]: ${topic.title}
${(!isCalcQuestion && fileText) ? `[토픽 원본 본문 (Source Document)]:\n${fileText}\n` : ''}
${wikiGrounding ? `${wikiGrounding}\n` : ''}
${kcscGrounding ? `${kcscGrounding}\n` : ''}
[기초 소스 문제]:
- 질문: ${currentQuestion?.question}
- 유형: ${targetType}
- 기존 정답: ${currentQuestion?.answer || ''}

[출제 요구사항]:
${(topic.category === '계산' && Number(questionIdx) === 0) ? '🚨 **[절대 규칙]**: 본 문제는 첨부된 이미지에 종속된 수치 계산 문제입니다. 절대로 질문(question)의 텍스트나 수치를 변형/응용하지 말고 기존 텍스트를 100% 동일하게 유지하십시오! 오직 표(tableData)의 구조만 지침에 맞게 재구성하십시오.' : '반드시 기초 문제를 변형/응용하여 새로운 문제를 출제하십시오.'}
${typeRequirement}
${getActiveGenerationStandards()}
${LATEX_PROMPT_INSTRUCTIONS}
${getActiveEngineeringStandards()}

${isFlowchartQ ? FLOWCHART_QUIZ_GENERATION_PROMPT : ''}

오직 순수 JSON 데이터만 반환하십시오.
${formatRequirement ? `[응답 포맷]:\n${formatRequirement}` : ''}`;

      let imagePayload = null;
      if (topic?.category === '계산' && Number(questionIdx) === 0) {
        let calcImageBase64 = null;
        let calcImageMime = 'image/jpeg';
        let rawBuffer = null;

        if (topic.pdf_url) {
          try {
            const headers = {};
            if (process.env.BLOB_READ_WRITE_TOKEN) {
              headers['Authorization'] = `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`;
            }
            const imgRes = await fetch(topic.pdf_url, { headers });
            if (imgRes.ok) {
              const ct = imgRes.headers.get('content-type') || '';
              const buf = Buffer.from(await imgRes.arrayBuffer());
              if (ct.startsWith('image/')) {
                calcImageMime = ct;
                calcImageBase64 = buf.toString('base64');
              } else {
                rawBuffer = buf;
              }
            }
          } catch (e) {
            console.warn('[Regen] Could not fetch pdf_url:', e.message);
          }
        }

        if (!calcImageBase64 && (topic.pdf_data || rawBuffer)) {
          const targetBuf = rawBuffer || topic.pdf_data;
          let pdfDataStr = Buffer.isBuffer(targetBuf) ? targetBuf.toString('utf8') : String(targetBuf || '');
          const imgMatch = pdfDataStr.match(/<img[^>]+src="data:(image\/[^;]+);base64,([^"]+)"/i);
          if (imgMatch && imgMatch[2]) {
            calcImageMime = imgMatch[1];
            calcImageBase64 = imgMatch[2];
          } else {
            const srcMatch = pdfDataStr.match(/<img[^>]+src="([^">]+)"/i);
            if (srcMatch && srcMatch[1] && srcMatch[1].startsWith('http')) {
              try {
                const nestedRes = await fetch(srcMatch[1]);
                if (nestedRes.ok) {
                  calcImageMime = nestedRes.headers.get('content-type') || 'image/jpeg';
                  calcImageBase64 = Buffer.from(await nestedRes.arrayBuffer()).toString('base64');
                }
              } catch (err) {
                console.warn('[gradingRoutes] Nested calc image fetch failed:', err?.message || err);
              }
            }
          }
        }

        if (calcImageBase64) {
          imagePayload = { data: calcImageBase64, mimeType: calcImageMime };
        }
      }

      const llmMeta = {};
      const responseText = await localCallLLM(null, prompt, imagePayload, 'question', { temperature: (topic?.category === '계산' && Number(questionIdx) === 0) ? 0.1 : 1.0, metaOut: llmMeta });
      let text = responseText.trim();
      if (text.startsWith('```')) {
        text = text.replace(/^```json/, '').replace(/^```/, '').replace(/```$/, '').trim();
      }

      let parsedQuestion = parseLlmJson(text);
      const healedQ = healQuizQuestionObject({
        ...parsedQuestion,
        question: (parsedQuestion.question || '').trim(),
        ...(llmMeta.modelUsed ? { modelUsed: llmMeta.modelUsed } : {})
      });

      if (progressTimer) clearInterval(progressTimer);
      if (progressId) {
        updateProgress(progressId, 2, '2단계: 생성 문제 정합성 검토 중...', 50);
      }
      const validatedQ = await validateAndHealQuestion(healedQ, localCallLLM, topic.title, topic.keywords, fileText, kcscGrounding, wikiGrounding);
      const finalValidatedQ = healQuizQuestionObject({
        ...validatedQ,
        topic_id: Number(finalTopicId),
        category: topic.category
      });
      if (progressId) {
        updateProgress(progressId, 2, '2단계: 문제 생성 및 검증 완료!', 100);
      }

      return res.json({
        question: finalValidatedQ,
        isFallback: false
      });

    } else if (mode === 'exam') {
      const topics = await dbQuery.all(`SELECT id, title, keywords, pdf_name FROM topics ORDER BY created_at DESC`);
      if (!topics || topics.length === 0) {
        return res.status(400).json({ error: '등록된 토픽이 없습니다.' });
      }
      const targetTopics = topics.slice(0, 8);
      const targetIds = targetTopics.map(t => t.id);

      const pdfDataRows = await dbQuery.all(
        `SELECT id, extracted_text, (CASE WHEN extracted_text IS NULL OR extracted_text = '' THEN pdf_data ELSE NULL END) AS pdf_data FROM topics WHERE id IN (${targetIds.map(() => '?').join(',')})`,
        targetIds
      );
      const pdfDataMap = {};
      const extractedTextMap = {};
      for (const row of pdfDataRows) {
        pdfDataMap[row.id] = row.pdf_data;
        extractedTextMap[row.id] = row.extracted_text;
      }
      for (const topic of targetTopics) {
        topic.pdf_data = pdfDataMap[topic.id] || null;
        topic.extracted_text = extractedTextMap[topic.id] || null;
      }

      const topicTexts = await Promise.all(targetTopics.map(async (topic) => {
        let fileText = '';
        if (topic.extracted_text) fileText = topic.extracted_text;
        else if (topic.pdf_data) {
          const isHtml = topic.pdf_name && (
            topic.pdf_name.toLowerCase().endsWith('.html') ||
            topic.pdf_name.toLowerCase().endsWith('.htm') ||
            fileUtils.isBufferHtml(topic.pdf_data)
          );
          try {
            if (isHtml) fileText = fileUtils.htmlToPlainText(fileUtils.decodeHtmlBuffer(topic.pdf_data));
            else {
              const parsed = await pdfParse(topic.pdf_data);
              fileText = parsed.text || '';
            }
          } catch (e) {
            console.warn('Failed to extract text from file buffer in mixed pool:', e);
          }
          fileText = fileUtils.mergeVerticalText(fileText);
        }
        if (fileText.length > 1000) fileText = fileText.substring(0, 1000);
        return `[토픽: ${topic.title}]\n${fileText}`;
      }));

      const combinedText = topicTexts.join('\n\n---\n\n');
      const topicTitles = topics.map(t => t.title).join(', ');

      const qType = currentQuestion?.type || '객관식';
      const qSubtype = currentQuestion?.subtype || '';

      let wikiGrounding = '';
      let kcscGrounding = '';
      try {
        const gQuery = `${currentQuestion?.topic_title || ''} ${currentQuestion?.question || ''}`.trim() || (targetTopics[0]?.title || '');
        const [wRes, kRes] = await Promise.allSettled([
          getWikipediaKnowledge(gQuery),
          getKcscVerificationContext(gQuery)
        ]);
        if (wRes.status === 'fulfilled') wikiGrounding = wRes.value || '';
        if (kRes.status === 'fulfilled') kcscGrounding = kRes.value || '';
      } catch (gErr) {
        console.warn('[Regen Exam] Grounding lookup warning:', gErr.message);
      }

      const prompt = `당신은 기술사 시험 출제위원입니다.
${duplicatePreventionPrompt}
[평가 범위 토픽 목록]: ${topicTitles}
[통합 소스 텍스트]:
${combinedText}
${wikiGrounding ? `\n${wikiGrounding}\n` : ''}
${kcscGrounding ? `\n${kcscGrounding}\n` : ''}

[기초 소스 문제]:
- 질문: ${currentQuestion?.question}
- 유형: ${qType} (하위 유형: ${qSubtype})

[출제 요구사항]:
반드시 기초 문제를 변형/응용하여 새로운 문제를 출제하십시오.
${getActiveGenerationStandards()}
${LATEX_PROMPT_INSTRUCTIONS}
${getActiveEngineeringStandards()}
오직 순수 JSON 데이터만 반환하십시오.`;

      const llmMeta = {};
      const responseText = await localCallLLM(null, prompt, null, 'question', { temperature: 1.0, metaOut: llmMeta });
      let text = responseText.trim();
      if (text.startsWith('```')) {
        text = text.replace(/^```json/, '').replace(/^```/, '').replace(/```$/, '').trim();
      }

      let parsedQuestion = parseLlmJson(text);
      const finalTopicId = topicId || currentQuestion?.topic_id || (topics && topics[0] ? topics[0].id : null);
      const activeTopic = topics.find(t => t.id === Number(finalTopicId));
      const activeTopicTitle = activeTopic ? activeTopic.title : '';
      const activeTopicKeywords = activeTopic ? activeTopic.keywords : '';
      const activeTopicFileText = activeTopic ? (extractedTextMap[activeTopic.id] || '') : '';

      const healedQ = healQuizQuestionObject({
        ...parsedQuestion,
        topic_id: finalTopicId ? Number(finalTopicId) : null,
        question: (parsedQuestion.question || '').trim(),
        ...(llmMeta.modelUsed ? { modelUsed: llmMeta.modelUsed } : {})
      });

      if (progressTimer) clearInterval(progressTimer);
      if (progressId) {
        updateProgress(progressId, 2, '2단계: 생성 문제 정합성 검토 중...', 50);
      }
      const validatedQ = await validateAndHealQuestion(healedQ, localCallLLM, activeTopicTitle, activeTopicKeywords, activeTopicFileText, kcscGrounding, wikiGrounding);
      const finalValidatedQ = healQuizQuestionObject(validatedQ);
      if (progressId) {
        updateProgress(progressId, 2, '2단계: 문제 생성 및 검증 완료!', 100);
      }

      return res.json({
        question: finalValidatedQ,
        isFallback: false
      });
    }

  } catch (error) {
    console.error('Regeneration error:', error);
    res.status(500).json({ error: error.message });
  } finally {
    if (progressTimer) clearInterval(progressTimer);
  }
});

// POST /api/question/adjust -> Adjust a single question based on user feedback
router.post('/question/adjust', async (req, res) => {
  const { mode, topicId, currentQuestion, questionIdx, userFeedback } = req.body;
  const progressId = req.query.progressId || req.body.progressId;
  const localCallLLM = (sys, prompt, img, scenario, opts) => {
    const resolvedModel = resolveStageModel('question', { stage: 'question', stageModels: req.body?.stageModels, preferredModel: req.body?.preferredModel || req.query?.preferredModel });
    return callLLMWithFailover(sys, prompt, img, scenario, { ...opts, stage: 'question', preferredModel: resolvedModel, progressId, hybridRole: 'deep' });
  };

  let progressTimer = null;
  if (progressId) {
    progressTimer = startBackendProgressTimer(progressId, 1, '1단계: AI 의견 반영 조절 시작...', 50, 1500, 5);
  }

  if (!userFeedback || !userFeedback.trim()) {
    if (progressTimer) clearInterval(progressTimer);
    return res.status(400).json({ error: '의견이 입력되지 않았습니다.' });
  }

  try {
    const hasAnyAiKey = !!(
      process.env.GEMINI_API_KEY ||
      process.env.GEMINI_API_KEY_SECONDARY ||
      process.env.GEMINI_API_KEY_TERTIARY ||
      process.env.ANTHROPIC_API_KEY ||
      process.env.OPENAI_API_KEY
    );

    if (!hasAnyAiKey) {
      if (progressTimer) clearInterval(progressTimer);
      return res.status(400).json({ error: '의견을 반영할 AI API 키가 설정되어 있지 않습니다.' });
    }

    if (mode === 'review') {
      const resolvedTopicId = (topicId && topicId !== 'mixed') ? topicId : (currentQuestion?.originalTopicId || currentQuestion?.topic_id || topicId);
      const topic = await dbQuery.get(`SELECT id, title, keywords, pdf_name, category, pdf_url, extracted_text, pdf_data FROM topics WHERE id = ?`, [resolvedTopicId]);
      if (!topic) {
        if (progressTimer) clearInterval(progressTimer);
        return res.status(404).json({ error: '토픽을 찾을 수 없습니다.' });
      }

      let fileText = '';
      if (topic.pdf_data || topic.pdf_url || topic.extracted_text) {
        fileText = await getTopicText(topic, fileUtils, ocrPlugin, pdfParse);
        fileText = fileUtils.smartTruncate(fileText, 25000);
      }

      const isCalcQuestion = topic?.category === '계산';
      let wikiGrounding = '';
      let kcscGrounding = '';
      if (!isCalcQuestion) {
        try {
          const gQuery = `${topic.title} ${topic.keywords || ''} ${currentQuestion?.question || ''} ${userFeedback || ''}`.trim();
          const [wRes, kRes] = await Promise.allSettled([
            getWikipediaKnowledge(gQuery),
            getKcscVerificationContext(gQuery, topic.category)
          ]);
          if (wRes.status === 'fulfilled') wikiGrounding = wRes.value || '';
          if (kRes.status === 'fulfilled') kcscGrounding = kRes.value || '';
        } catch (gErr) {
          console.warn('[Adjust] Grounding lookup warning:', gErr.message);
        }
      }

      let targetType = '객관식 (4지선다)';
      const currentType = currentQuestion?.type || '';
      if (currentType.includes('개요')) targetType = '주관식 (개요)';
      else if (currentType.includes('공식')) targetType = '주관식 (공식)';
      else if (currentType.includes('표채우기') || currentQuestion?.tableData) targetType = '주관식 (표채우기)';
      else if (currentType.includes('단답형') || currentType.includes('단답')) targetType = '주관식 (단답형)';
      else targetType = '객관식 (4지선다)';

      const prompt = `당신은 기술사 시험 출제위원입니다.
[토픽 제목]: ${topic.title}
${(!isCalcQuestion && fileText) ? `[토픽 원본 본문 (Source Document)]:\n${fileText}\n` : ''}
${wikiGrounding ? `${wikiGrounding}\n` : ''}
${kcscGrounding ? `${kcscGrounding}\n` : ''}
[사용자 조정 요청]: "${userFeedback}"
[기초 소스 문제]:
- 질문: ${currentQuestion?.question}
- 유형: ${targetType}
- 기존 정답: ${currentQuestion?.answer || ''}

반드시 사용자 요구사항을 100% 반영하여 수정, 보완, 응용 또는 전면 개편된 새로운 문제 1개를 반환하십시오.
${getActiveGenerationStandards()}
${LATEX_PROMPT_INSTRUCTIONS}
${getActiveEngineeringStandards()}
오직 JSON 객체만 반환하십시오.`;

      const llmMeta = {};
      const responseText = await localCallLLM(null, prompt, null, 'question', { temperature: 1.0, metaOut: llmMeta });
      let text = responseText.trim();
      if (text.startsWith('```')) {
        text = text.replace(/^```json/, '').replace(/^```/, '').replace(/```$/, '').trim();
      }

      let parsedQuestion = parseLlmJson(text);
      const finalTopicId = Number(resolvedTopicId || currentQuestion?.topic_id);
      if (finalTopicId) {
        try {
          await dbQuery.run(
            `INSERT INTO question_adjustments (topic_id, question_text, adjusted_text, user_feedback) 
             VALUES (?, ?, ?, ?)`,
            [finalTopicId, currentQuestion?.question.trim(), parsedQuestion.question.trim(), userFeedback.trim()]
          );
          // Prune: keep only the 20 most recent adjustment records per topic to prevent unbounded growth
          try {
            await dbQuery.run(
              `DELETE FROM question_adjustments
               WHERE topic_id = ? AND id NOT IN (
                 SELECT id FROM question_adjustments WHERE topic_id = ? ORDER BY id DESC LIMIT 20
               )`,
              [finalTopicId, finalTopicId]
            );
          } catch (pruneErr) {
            console.error('Failed to prune question_adjustments:', pruneErr);
          }
        } catch (e) {
          console.error('Failed to insert question_adjustments:', e);
        }
      }

      const healedQ = healQuizQuestionObject({
        ...parsedQuestion,
        topic_id: finalTopicId,
        question: (parsedQuestion.question || '').trim(),
        ...(llmMeta.modelUsed ? { modelUsed: llmMeta.modelUsed } : {})
      });

      if (progressTimer) clearInterval(progressTimer);
      if (progressId) {
        updateProgress(progressId, 2, '2단계: 생성 문제 정합성 검토 중...', 50);
      }
      const validatedQ = await validateAndHealQuestion(healedQ, localCallLLM, topic.title, topic.keywords, fileText, kcscGrounding, wikiGrounding);
      const finalValidatedQ = healQuizQuestionObject({
        ...validatedQ,
        topic_id: finalTopicId,
        category: topic.category
      });
      if (progressId) {
        updateProgress(progressId, 2, '2단계: 문제 생성 및 검증 완료!', 100);
      }

      return res.json({
        question: finalValidatedQ
      });

    } else if (mode === 'exam') {
      const topics = await dbQuery.all(`SELECT id, title, keywords, pdf_name FROM topics ORDER BY created_at DESC`);
      if (!topics || topics.length === 0) {
        if (progressTimer) clearInterval(progressTimer);
        return res.status(400).json({ error: '등록된 토픽이 없습니다.' });
      }
      const targetTopics = topics.slice(0, 8);
      const targetIds = targetTopics.map(t => t.id);

      const pdfDataRows = await dbQuery.all(
        `SELECT id, extracted_text, (CASE WHEN extracted_text IS NULL OR extracted_text = '' THEN pdf_data ELSE NULL END) AS pdf_data FROM topics WHERE id IN (${targetIds.map(() => '?').join(',')})`,
        targetIds
      );
      const pdfDataMap = {};
      const extractedTextMap = {};
      for (const row of pdfDataRows) {
        pdfDataMap[row.id] = row.pdf_data;
        extractedTextMap[row.id] = row.extracted_text;
      }
      for (const topic of targetTopics) {
        topic.pdf_data = pdfDataMap[topic.id] || null;
        topic.extracted_text = extractedTextMap[topic.id] || null;
      }

      const topicTexts = await Promise.all(targetTopics.map(async (topic) => {
        let fileText = '';
        if (topic.extracted_text) fileText = topic.extracted_text;
        else if (topic.pdf_data) {
          const isHtml = topic.pdf_name && (
            topic.pdf_name.toLowerCase().endsWith('.html') ||
            topic.pdf_name.toLowerCase().endsWith('.htm') ||
            fileUtils.isBufferHtml(topic.pdf_data)
          );
          try {
            if (isHtml) fileText = fileUtils.htmlToPlainText(fileUtils.decodeHtmlBuffer(topic.pdf_data));
            else {
              const parsed = await pdfParse(topic.pdf_data);
              fileText = parsed.text || '';
            }
          } catch (e) {
            console.warn('Failed to extract text from file buffer in single adjust:', e);
          }
          fileText = fileUtils.mergeVerticalText(fileText);
        }
        if (fileText.length > 1000) fileText = fileText.substring(0, 1000);
        return `[토픽: ${topic.title}]\n${fileText}`;
      }));

      const combinedText = topicTexts.join('\n\n---\n\n');
      const topicTitles = topics.map(t => t.title).join(', ');

      const qType = currentQuestion?.type || '객관식';
      const qSubtype = currentQuestion?.subtype || '';

      let wikiGrounding = '';
      let kcscGrounding = '';
      try {
        const gQuery = `${currentQuestion?.topic_title || ''} ${currentQuestion?.question || ''} ${userFeedback || ''}`.trim() || (targetTopics[0]?.title || '');
        const [wRes, kRes] = await Promise.allSettled([
          getWikipediaKnowledge(gQuery),
          getKcscVerificationContext(gQuery)
        ]);
        if (wRes.status === 'fulfilled') wikiGrounding = wRes.value || '';
        if (kRes.status === 'fulfilled') kcscGrounding = kRes.value || '';
      } catch (gErr) {
        console.warn('[Adjust Exam] Grounding lookup warning:', gErr.message);
      }

      const prompt = `당신은 기술사 시험 출제위원입니다.
[사용자 조정 요청]: "${userFeedback}"
[기초 소스 문제]:
- 질문: ${currentQuestion?.question}
- 유형: ${qType} (하위 유형: ${qSubtype})
[평가 범위 토픽 목록]: ${topicTitles}
[통합 소스 텍스트]:
${combinedText}
${wikiGrounding ? `\n${wikiGrounding}\n` : ''}
${kcscGrounding ? `\n${kcscGrounding}\n` : ''}

반드시 사용자 요구사항을 100% 반영하여 수정, 보완, 응용 또는 전면 개편된 새로운 문제 1개를 반환하십시오.
${getActiveGenerationStandards()}
${LATEX_PROMPT_INSTRUCTIONS}
${getActiveEngineeringStandards()}
오직 JSON 객체만 반환하십시오.`;

      const llmMeta = {};
      const responseText = await localCallLLM(null, prompt, null, 'question', { temperature: 1.0, metaOut: llmMeta });
      let text = responseText.trim();
      if (text.startsWith('```')) {
        text = text.replace(/^```json/, '').replace(/^```/, '').replace(/```$/, '').trim();
      }

      let parsedQuestion = parseLlmJson(text);
      const finalTopicId = Number(topicId || currentQuestion?.topic_id || (topics && topics[0] ? topics[0].id : null));
      const activeTopic = topics.find(t => t.id === Number(finalTopicId));
      const activeTopicTitle = activeTopic ? activeTopic.title : '';
      const activeTopicKeywords = activeTopic ? activeTopic.keywords : '';
      const activeTopicFileText = activeTopic ? (extractedTextMap[activeTopic.id] || '') : '';

      if (finalTopicId) {
        try {
          await dbQuery.run(
            `INSERT INTO question_adjustments (topic_id, question_text, adjusted_text, user_feedback) 
             VALUES (?, ?, ?, ?)`,
            [finalTopicId, currentQuestion?.question.trim(), parsedQuestion.question.trim(), userFeedback.trim()]
          );
          // Prune: keep only the 20 most recent adjustment records per topic to prevent unbounded growth
          try {
            await dbQuery.run(
              `DELETE FROM question_adjustments
               WHERE topic_id = ? AND id NOT IN (
                 SELECT id FROM question_adjustments WHERE topic_id = ? ORDER BY id DESC LIMIT 20
               )`,
              [finalTopicId, finalTopicId]
            );
          } catch (pruneErr) {
            console.warn('[gradingRoutes] Old grading history prune failed:', pruneErr?.message || pruneErr);
          }
        } catch (dbErr) {
          console.warn('[gradingRoutes] Grading history persist failed:', dbErr?.message || dbErr);
        }
      }

      const healedQ = healQuizQuestionObject({
        ...parsedQuestion,
        topic_id: finalTopicId,
        question: (parsedQuestion.question || '').trim(),
        ...(llmMeta.modelUsed ? { modelUsed: llmMeta.modelUsed } : {})
      });

      if (progressTimer) clearInterval(progressTimer);
      if (progressId) {
        updateProgress(progressId, 2, '2단계: 생성 문제 정합성 검토 중...', 50);
      }
      const validatedQ = await validateAndHealQuestion(healedQ, localCallLLM, activeTopicTitle, activeTopicKeywords, activeTopicFileText, kcscGrounding, wikiGrounding);
      const finalValidatedQ = healQuizQuestionObject(validatedQ);
      if (progressId) {
        updateProgress(progressId, 2, '2단계: 문제 생성 및 검증 완료!', 100);
      }

      return res.json({
        question: finalValidatedQ
      });
    }

  } catch (error) {
    console.error('Adjust error:', error);
    res.status(500).json({ error: error.message });
  } finally {
    if (progressTimer) clearInterval(progressTimer);
  }
});

export default router;
