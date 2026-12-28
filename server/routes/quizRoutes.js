import express from 'express';
import pdfParse from 'pdf-parse';
import { dbQuery } from '../database.js';
import { callLLMWithFailover, searchSourceDocumentWithGeminiLite, saveSessionValue, getTopicText, startBackendProgressTimer, updateProgress, resolveStageModel } from '../services/aiService.js';
import { healLatexFormulas, healQuizQuestionObject, LATEX_PROMPT_INSTRUCTIONS } from '../utils/latexUtils.js';
import * as fileUtils from '../utils/fileUtils.js';
import { GENERATION_STANDARDS, generationStandardsList } from '../plugins/generationStandards.js';
import { ENGINEERING_STANDARDS, standardsList as engineeringStandardsList } from '../plugins/engineeringStandards.js';
import { FLOWCHART_QUIZ_GENERATION_PROMPT } from '../plugins/flowchartQuizPlugin.js';
import * as ocrPlugin from '../plugins/calculationPlugin.js';
import { generateCalcTopicQuiz } from '../plugins/calculationPlugin.js';
import { getWikipediaKnowledge } from '../services/wikipediaService.js';
import { getKcscVerificationContext } from '../services/kcscService.js';
import { fetchStandardGrounding } from '../services/groundingService.js';
import { getNotebookLmGroundedPromptBlock, verifyQuizQuestionsGrounding } from '../services/quoteVerifierService.js';
import { parseBatchQuestions, normalizeQuestionTypeAndAnswer, deduplicateQuestions, cleanQuizQuestion, getCoreSubjectFromTitle, shuffleMultipleChoice, assembleFinalQuestions, getFormattedTopicInstructions } from '../utils/quizJsonUtils.js';
import { deleteTopicOnlyCacheKeys } from '../utils/sessionKeyUtils.js';

const router = express.Router();

// POST /api/topics/:id/ai-questions -> Generate AI review questions
router.post('/topics/:id/ai-questions', async (req, res) => {
  const routeStartedAt = Date.now();
  const topicId = Number(req.params.id) || req.params.id;
  let resolvedScheduleId;
  let topic = null;

  try {
    const topicSql = `SELECT id, title, keywords, pdf_name, category, pdf_url, extracted_text, pdf_data FROM topics WHERE id = ?`;
    topic = await dbQuery.get(topicSql, [topicId]);
    if (!topic) {
      return res.status(404).json({ error: '토픽을 찾을 수 없습니다.' });
    }
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }

  let isCacheHit = false;
  let cachedResponseData = null;

  try {
    const scheduleId = req.query.scheduleId;
    const isPractice = req.query.isPractice === 'true';
    resolvedScheduleId = scheduleId;

    if (!resolvedScheduleId || resolvedScheduleId === '9999' || resolvedScheduleId === 'null' || resolvedScheduleId === 'undefined' || resolvedScheduleId === 9999) {
      const existingPending = await dbQuery.get(
        `SELECT id FROM schedules WHERE topic_id = ? AND (status = 'pending' OR status = 'practice') ORDER BY id DESC LIMIT 1`,
        [topicId]
      );
      if (existingPending) {
        resolvedScheduleId = existingPending.id;
      } else {
        const today = fileUtils.getLocalDateString();
        const initialStatus = isPractice ? 'practice' : 'pending';
        const insertRes = await dbQuery.run(
          `INSERT INTO schedules (topic_id, review_round, planned_date, status) VALUES (?, 99, ?, ?)`,
          [topicId, today, initialStatus]
        );
        resolvedScheduleId = insertRes.id;
      }
    }

    const rawSid = String(req.query.sessionId || '').trim();
    let cleanSid = rawSid;
    if (cleanSid.startsWith('sess_')) cleanSid = cleanSid.substring(5);
    const isValidScheduleId = resolvedScheduleId && resolvedScheduleId !== '9999' && resolvedScheduleId !== 'null' && resolvedScheduleId !== 'undefined';
    
    // Canonical key lookup
    const primaryKey = isValidScheduleId
      ? `review_questions_schedule_${resolvedScheduleId}`
      : (cleanSid ? `review_questions_topic_${topicId}_sess_${cleanSid}` : `review_questions_topic_${topicId}`);

    // 1. Direct Lookup (Canonical O(1) Path)
    let cached = await dbQuery.get('SELECT key, value FROM app_session WHERE key = ?', [primaryKey]);

    // 2. Exact match with cleanSid if provided
    if (!cached && isValidScheduleId && cleanSid) {
      cached = await dbQuery.get('SELECT key, value FROM app_session WHERE key = ? OR key = ?', [
        `review_questions_schedule_${resolvedScheduleId}_sess_${cleanSid}`,
        `review_questions_schedule_${resolvedScheduleId}_sess_${rawSid}`
      ]);
    }

    // 3. Fallback to pending schedule canonical key if no valid schedule was resolved
    if (!cached && !isValidScheduleId) {
      const existingPending = await dbQuery.get(
        `SELECT id FROM schedules WHERE topic_id = ? AND (status = 'pending' OR status = 'practice') ORDER BY id DESC LIMIT 1`,
        [topicId]
      );
      if (existingPending) {
        cached = await dbQuery.get('SELECT key, value FROM app_session WHERE key = ?', [
          `review_questions_schedule_${existingPending.id}`
        ]);
      }
    }

    if (cached && cached.value) {
      try {
        const parsedVal = JSON.parse(cached.value);
        if (cached.key && cached.key.includes('_sess_')) {
          const parts = cached.key.split('_sess_');
          const extractedSid = parts[parts.length - 1];
          if (extractedSid && parsedVal) {
            parsedVal.sessionId = extractedSid;
            cached.value = JSON.stringify(parsedVal);
          }
        }
      } catch (e) {
        console.warn('[ai-questions] cache parse warning:', e?.message || e);
      }
    }

    if (cached && cached.value) {
      const parsed = JSON.parse(cached.value);
      let cachedQuestions = null;
      let cachedMeta = {};
      if (Array.isArray(parsed) && parsed.length > 0) {
        cachedQuestions = parsed;
      } else if (parsed && Array.isArray(parsed.questions)) {
        cachedQuestions = parsed.questions;
        cachedMeta = {
          selectedAnswers: parsed.selectedAnswers || {},
          revealedQuestions: parsed.revealedQuestions || {},
          tableAnswers: parsed.tableAnswers || {},
          tableGradingResults: parsed.tableGradingResults || {},
          tutorAnswers: parsed.tutorAnswers || {},
          tutorInputText: parsed.tutorInputText || {},
          chatHistory: parsed.chatHistory || [],
          savedQuizScroll: parsed.savedQuizScroll || 0
        };
      }

      const expectedQuestionCount = (topic.category === '계산') ? 4 : 13;
      if (cachedQuestions && cachedQuestions.length > 0) {
        if (cachedQuestions.length === expectedQuestionCount) {
          const healed = cachedQuestions.map(q => ({ ...q, category: topic.category }));
          isCacheHit = true;
          cachedResponseData = {
            questions: healed,
            ...cachedMeta,
            sessionId: parsed.sessionId || cleanSid,
            isFallback: false,
            isCached: true,
            scheduleId: resolvedScheduleId
          };
        } else {
          // Incomplete cache: does not have expected question count (e.g. 10 instead of 13), discard cache so full 13 questions are generated
          console.log(`[Quiz Cache] Incomplete question set (${cachedQuestions.length}/${expectedQuestionCount}) for topic ${topicId}. Discarding stale cache to ensure full ${expectedQuestionCount} questions.`);
          const staleKey = cached.key || primaryKey;
          await dbQuery.run('DELETE FROM app_session WHERE key = ?', [staleKey]);
        }
      }
    }
  } catch (e) {
    console.warn('Failed to parse cached review questions:', e);
  }

  if (isCacheHit && cachedResponseData) {
    return res.json(cachedResponseData);
  }

  let progressTimer = null;
  try {
    const progressId = req.query.progressId || req.body.progressId;
    const targetModel = resolveStageModel('question', { stage: 'question', stageModels: req.body?.stageModels, preferredModel: (req.body && req.body.preferredModel) || req.query.preferredModel });
const localCallLLM = (sys, prompt, img, scenario, opts) => {
      const enrichedPrompt = prompt;
      return callLLMWithFailover(sys, enrichedPrompt, img, scenario, { allowCrossProviderFallback: true, ...opts, stage: 'question', preferredModel: targetModel, progressId });
    };

    if (progressId) {
      progressTimer = startBackendProgressTimer(progressId, 1, '1단계: AI 예상 문제 생성 시작...', 50, 1500, 5);
}

    let carryOverQuestions = [];
    let incorrectQuestions = [];
    try {
      const prevSchedule = await dbQuery.get(
        `SELECT id FROM schedules WHERE topic_id = ? AND (status = 'completed' OR status = 'failed') ORDER BY completed_at DESC LIMIT 1`,
        [topicId]
      );
      if (prevSchedule) {
        const prevSessionKey = `completed_review_schedule_${prevSchedule.id}`;
        const prevSession = await dbQuery.get('SELECT value FROM app_session WHERE key = ?', [prevSessionKey]);
        if (prevSession && prevSession.value) {
          const parsed = JSON.parse(prevSession.value);
          if (parsed && Array.isArray(parsed.questions)) {
            parsed.questions.forEach((q, qIdx) => {
              if (q.options && q.options.length > 0) {
                const selected = parsed.selectedAnswers?.[qIdx];
                const normalizeAns = (s) => (s || '').replace(/^\d+\.(?!\d)\s*/, '').trim();
                if (normalizeAns(selected) !== normalizeAns(q.answer)) {
                  incorrectQuestions.push(q);
                }
              }
            });
          }
        }
      }
    } catch (err) {
      console.warn('이전 오답 로딩 실패:', err);
    }

    const carryOverCount = Math.min(incorrectQuestions.length, 5);
    carryOverQuestions = incorrectQuestions.slice(0, carryOverCount);

    let fileText = '';
    if (topic.pdf_data || topic.pdf_url || topic.extracted_text) {
      fileText = await getTopicText(topic, fileUtils, ocrPlugin, pdfParse);
      fileText = fileUtils.smartTruncate(fileText, 30000);
    }

    const cleanTitle = (topic.title || '').toLowerCase();
    const cleanKeywords = (topic.keywords || '').toLowerCase();
    const searchTarget = `${cleanTitle} ${cleanKeywords}`;

    const hasAnyAiKey = !!(
      process.env.GEMINI_API_KEY ||
      process.env.GEMINI_API_KEY_SECONDARY ||
      process.env.GEMINI_API_KEY_TERTIARY ||
      process.env.ANTHROPIC_API_KEY ||
      process.env.OPENAI_API_KEY
    );
    if (!hasAnyAiKey) {
      if (progressTimer) clearInterval(progressTimer);
      return res.status(400).json({
        error: 'AI API 키가 설정되지 않아 문제를 출제할 수 없습니다. 모든 문제는 100% 실시간 AI(API)를 통해 출제되어야 합니다 (로컬 폴백/백업 출제 비활성화).'
      });
    }

    let specialInstructions = '';

    let weaknessPrompt = '';
    if (carryOverQuestions.length > 0) {
      weaknessPrompt = `
[이전 회차 오답 정보 및 출제 지침]:
아래 오답들은 사용자가 이전 회차에서 틀린 문제입니다.
이번에 생성할 4개의 객관식 문제 중 앞의 ${carryOverQuestions.length}개 문제(5번부터 ${4 + carryOverQuestions.length}번)는 반드시 아래 오답의 변형 문제로 출제하십시오:
${carryOverQuestions.map((q, idx) => `
오답 문제 ${idx + 1}:
- 질문: ${q.question}
- 보기: ${JSON.stringify(q.options)}
- 정답: ${q.answer}
`).join('\n')}
`;
    }

    const totalAiQuestionsCount = topic.category === '계산' ? 4 : 13;
    let feedbackPrompt = '';
    try {
      const feedbacks = await dbQuery.all(
        'SELECT question_text, feedback_type FROM question_feedback WHERE topic_id = ?',
        [topicId]
      );
      if (feedbacks.length > 0) {
        const upvotes = feedbacks.filter(f => f.feedback_type === 'upvote').map(f => f.question_text);
        const downvotes = feedbacks.filter(f => f.feedback_type === 'downvote').map(f => f.question_text);
        feedbackPrompt = `
[사용자 피드백 지침 - 출제 빈도 반영 및 조정 필수]:
1. 추천 질문 목록:
${upvotes.map((q, i) => `   - 추천 질문 ${i + 1}: ${q}`).join('\n')}
2. 비추천 질문 목록 (절대 유사문제 출제 금지):
${downvotes.map((q, i) => `   - 비추천 질문 ${i + 1}: ${q}`).join('\n')}
`;
      }
    } catch (fbErr) {
        console.warn('[ai-questions] feedback load warning:', fbErr?.message || fbErr);
      }

    let adjustmentsPrompt = '';
    try {
      const adjustments = await dbQuery.all(
        'SELECT question_text, adjusted_text, user_feedback FROM question_adjustments WHERE topic_id = ? ORDER BY created_at DESC LIMIT 10',
        [topicId]
      );
      if (adjustments.length > 0) {
        adjustmentsPrompt = `
[사용자 이전 문제 조정(피드백) 내역]:
${adjustments.map((a, idx) => `
조정 이력 ${idx + 1}:
- 기존 문제: "${a.question_text}"
- 사용자의 피드백 요구사항: "${a.user_feedback}"
- 반영된 최종 문제: "${a.adjusted_text}"
`).join('\n')}
`;
      }
    } catch (adjErr) {
        console.warn('[ai-questions] adjustments load warning:', adjErr?.message || adjErr);
      }

    const coreSubject = getCoreSubjectFromTitle(topic.title);
    const topicInstructionsPrompt = await getFormattedTopicInstructions(topicId);

    // 📚 문제 출제 전 위키피디아 사전 지식 및 KCSC 국가건설기준 공식 기준값 조회 (환각 차단 및 기준 일치)
    let wikiGrounding = '';
    let kcscGrounding = '';
    try {
      const [wikiRes, kcscRes] = await Promise.allSettled([
        getWikipediaKnowledge(`${topic.title} ${topic.keywords || ''}`),
        getKcscVerificationContext(`${topic.title} ${topic.keywords || ''}`, topic.category)
      ]);
      if (wikiRes.status === 'fulfilled') wikiGrounding = wikiRes.value || '';
      if (kcscRes.status === 'fulfilled') kcscGrounding = kcscRes.value || '';
    } catch (wErr) {
      console.warn('[Quiz Gen] Knowledge lookup error:', wErr.message);
    }

    const activeGenerationStandards = generationStandardsList && generationStandardsList.length > 0
      ? generationStandardsList.map((std, idx) => `${idx + 1}. **${std.title}**:\n   - ${std.content}`).join('\n')
      : GENERATION_STANDARDS;
    const activeEngineeringStandards = engineeringStandardsList && engineeringStandardsList.length > 0
      ? engineeringStandardsList.map((std, idx) => `${idx + 1}. **${std.title}**:\n   - ${std.content}`).join('\n')
      : ENGINEERING_STANDARDS;

    const systemInstruction = `당신은 대한민국 국가건설기준설계코드(KDS) 및 지반공학 기술사 시험 출제위원입니다.
JSON 배열 형식으로만 문제를 출력하십시오.
${getNotebookLmGroundedPromptBlock('quiz')}`;

    const flowchartSpecificInstruction = "이번 흐름도 문제 출제 시, [1번 상자 채우기 지침]: 1번 상자는 설명 텍스트를 채워서 노출하고, 빈칸은 2번 상자부터 시작하여 (A), (B), (C), (D) 순서대로 1개씩 비우십시오. 상자 우측이나 바깥에 (A)~(F) 전체 목록을 덧붙이는 행위는 절대 금지됩니다.";

    // Batch prompts for standard topics (non-calculation) to ensure high-quality technical questions
    const promptBatch1 = `
[🚨 최우선 절대 준수 법규 (Constitutional Guidelines) - 작업을 시작하기 전에 가장 먼저 확인하고 100% 준수하십시오]:
당신은 대한민국 국가기술자격 기술사(Professional Engineer) 시험 출제위원으로서 문제를 출제하기 전, 아래 명시된 **문제생성 절대 지침들**과 **공학적 이론 기준**을 헌법의 제1조 철칙으로 삼아 이를 먼저 완벽하게 숙지하고 절대적으로 복종하여 문제를 설계 및 출제해야 합니다. 지침을 위반하여 출제된 문제는 시스템 검증 단계에서 즉시 폐기됩니다.

[🚨 문제 생성 절대 준수 지침]:
${activeGenerationStandards}

[🚨 지반공학 표준 이론 및 계산 기준]:
${activeEngineeringStandards}

${FLOWCHART_QUIZ_GENERATION_PROMPT}

[🚨 이번 회차 흐름도 문제 빈칸 지정 명령 - 매우 중요]:
${flowchartSpecificInstruction}

---------------------------------------------------------
[문제 생성 태스크 시작]:
위의 절대 지침과 기준 법규를 완전히 숙지한 상태에서, 아래 제공되는 [토픽 핵심 주제], [핵심 키워드], [첨부파일 본문 텍스트]를 심층 분석하여, 총 **정확히 8개**의 예상문제(주관식 개요 1개, 주관식 공식 1개, 주관식 표채우기(흐름도) 1개, 주관식 그래프해석 1개, 주관식 단답형 4개)를 생성해 주십시오.

[토픽 핵심 주제]: ${coreSubject}
[토픽 원본 제목]: ${topic.title}
[핵심 키워드]: ${topic.keywords || '제공되지 않음'}
[핵심 소스 텍스트]: ${fileText || '제공되지 않음'}
${wikiGrounding ? `\n${wikiGrounding}\n` : ''}
${kcscGrounding ? `\n${kcscGrounding}\n` : ''}

[🚨 토픽 범위 엄격 제한 및 사료(Fact Dossier) 그라운딩 철칙 — 최우선 준수사항]:
- **반드시 위 제공된 [핵심 소스 텍스트(원보고서)], [🏛️ 국가건설기준(KCSC)], [🌐 위키피디아]의 3대 사료 번들(Fact Dossier) 내에 명시된 사실·공식·수치 범위 내에서만 철저히 출제하십시오.**
- 사료에 직접 기재되지 않은 외부 지식, 임의 수식, 가상 수치 또는 검증되지 않은 KDS/KCS 코드 번호를 임의로 창작·주입하는 행위를 엄격히 금지합니다.
- 단, 다른 대주제 토픽의 개념이나 수식으로 완전히 넘어가 출제하는 것은 여전히 **절대 금지**이며, 모든 질문/정답/해설은 오직 현재 **[토픽 핵심 주제]** 범위 내에 머물러야 합니다.
- **🚨 [토픽 명칭 정제 및 찌꺼기 제거 철칙]**: 문제를 출제할 때 질문 지문에 "공학 해석 보고서", "공부노트", "요약본" 같은 문서 형태를 가리키는 군더되기 찌꺼기 명칭을 그대로 주어로 사용하지 마십시오. 문제 지문에는 오직 순수한 공학 핵심 주제인 **"${coreSubject}"** 명칭만을 활용하여 질문 문장을 다듬으십시오. (예: "~~ 보고서의 장단점을..." (X) -> "~~ 이론의 장단점을..." (O))

[출제 요구사항]:
반드시 총 8개의 문제를 다음과 같이 구성하여 출제하십시오:

[1번 문제] 주관식 (개요):
- 목적: 토픽의 핵심 정의(개요)를 명확하고 짜임새 있게 묻는 질문.
- "type" 값: 반드시 "주관식 (개요)"
- "question": 제공된 본문 텍스트 전체를 아우를 수 있는 핵심 공학적 대주제(대제목)를 도출하고, 그 주제에 관한 개요, 원리, 개념적 정의를 깊이 있게 묻는 자연스럽고 전문적인 서술형 질문 문장.
- "concept": 질문에 정확히 부합하며, 최소 4줄에서 최대 6줄 사이의 분량으로 아주 전문적이고 직관적인 개요 및 개념 설명을 서술. 설명 내에서 채점관이 식별해야 할 핵심 공학적 키워드들은 반드시 일반 마크다운 강조 기호인 **키워드** 형태로 감싸서 작성해 주십시오.
- "formula": (선택사항) 개요 설명에 수식이 필요할 때만 작성하십시오.
- "structure": 🚨 **[필수사항]** 개요 설명 및 공식에 등장하는 모든 기호의 정의를 반드시 작성하십시오. 기호가 전혀 없는 경우에는 빈 문자열("")로 작성하십시오.

[2번 문제] 주관식 (공식):
- 목적: 토픽에 적용되는 가장 대표적이고 단순한 공식만 묻는 질문.
- "type" 값: 반드시 "주관식 (공식)"
- "question": 토픽을 대표하는 가장 핵심적인 공식의 공식명칭 자체나 핵심 질문 문구만 간결하게 작성.
- "concept": 공식에 대한 1줄짜리 매우 컴팩트한 요약 설명.
- "formula": 오직 해당 토픽의 대표 LaTeX 공식 1개만 순수하게 작성. 문자열이나 설명 기호는 절대 넣지 마십시오.
- "structure": 🚨 **[필수사항]** 위 formula에서 사용된 모든 기호의 정의를 장황하지 않게 최소한의 명사형 위주로 반드시 작성하십시오.

[3번 문제] 주관식 (표채우기) (아스키 흐름도):
- 목적: 토픽의 시공/설계 절차, 시험 순서, 또는 단계별 거동 메커니즘을 도식화한 플로우차트 빈칸 채우기 질문.
- "type" 값: 반드시 "주관식 (표채우기)"
- 출제 원칙: 
  * 모든 토픽에 대하여 반드시 아스키 플로우차트 다이어그램(백틱 \`\`\`으로 감싸여진 다이어그램)을 포함한 주관식 (표채우기) 문제로 100% 무조건 출제하십시오.
  * tableData와 answers 객체 구조를 100% 갖춘 형태로 작성하십시오.
  * [🚨 이번 회차 흐름도 문제 빈칸 지정 명령 - 매우 중요]: ${flowchartSpecificInstruction}
  * answers 객체의 각 INPUT 키("INPUT_1"부터 "INPUT_2*M"까지)에는 15자 단답이나 '[...]' 괄호만 적지 말고, 핵심 단계명/활동 + 원문 사료에 근거한 공학적 메커니즘·기준 설명(1~2문장) + '\\n\\n💡 **직관적 의미**: [1~2문장 요약]'을 포함한 완성형 모범답안으로 작성하십시오.

[4번 문제] 주관식 (그래프해석):
- 목적: 토픽의 공학적 거동이나 상관관계를 그래프로 분석하는 고품격 문제.
- "type" 값: 반드시 "주관식 (그래프해석)"
- "question": 토픽과 관련된 핵심 상관관계 그래프 질문 텍스트 아래에 그래프 차트 JSON 삽입 (\`\`\`chart {...}\`\`\`).
  * 🚨 [데이터 조밀도 2배 증가 지침]: 차트 데이터 배열(data)을 생성할 때 X축의 간격을 2배 이상 촘촘하게(조밀하게) 쪼개어 구성하십시오. 점(Data point)의 개수를 최소 8개 이상으로 생성하여, 곡선의 경향성이 훨씬 부드럽고 정밀하게 표현되도록 하십시오.
- "answer": 그래프가 시사하는 공학적 의미나 설계/시공 시 주의사항을 기술사 수준으로 서술.
- "explanation": 그래프 해석의 상세 논리 설명.

[주관식 (단답형) 문제들 (5, 6, 7, 8번 문제)]:
- 개수: 반드시 정확히 4문제를 출제하십시오.
- "type" 값: 반드시 "주관식 (단답형)"
- 🚨 [객관식/선택형 옵션(보기) 제공 절대 금지 규칙 - 극도로 중요!]: 주관식(개요, 공식, 단답형, 표채우기, 그래프해석)의 그 어떤 문항에서도 객관식용 보기(options, 예: ①, ②, ③, ④ 등 또는 "options" 필드)를 절대로 설계하거나 기입하여 제공하지 마십시오. 모든 주관식 문항은 오직 서술형 정답만을 요구해야 합니다.
- 출제 원칙:
  * **[🚨 간결하고 핵심을 찌르는 질문 설계]**: 문제를 출제할 때 지문(question) 안에 정답을 유추할 수 있는 너무 상세한 현장 상황이나 공학적 기전, 조건들을 장황하게 전부 나열하여 정답을 스포일러(유출)하는 행위를 엄격히 금지합니다.
  * **[출제 유형 예시]**:
    1. 핵심 공학적 원리나 한계점을 묻는 질문 (예: "~~ 이론의 기본 가정이 내포하는 실무적 한계는 무엇인가?")
    2. 실무 적용 시 주요 단점이나 대책을 묻는 질문 (예: "~~ 공법 적용 시 지반 침하를 방지하기 위한 핵심 대책은 무엇인가?")
    - 지문(question)은 2~3줄 이내로 간결명료하게 작성하여, 수험생이 스스로 현장 상황과 역학적 원리를 떠올려 답안(answer)에 상세히 서술할 수 있도록 유도하십시오.
  * **정답("answer")**: 모범 답안은 단순히 한 단어 키워드가 아니라, 구체적인 공학적 거동 메커니즘과 설계/시공 시 인과관계 대책이 논리적으로 상세히 포함된 서술형(최소 50자에서 최대 120자 내외)으로 명료하게 작성하십시오. 또한, 이 정답 문장 내에서 채점에 중요도가 가장 높은 필수 공학 키워드들은 반드시 역슬래시 없이 일반 마크다운 강조 기호인 **키워드** 형태로 감싸서 작성해 주십시오.
  * **[🚨 정답 하단 직관적 의미 필수 추가 철칙 - 극도로 중요!]**: 모든 주관식 모범 답안(answer) 맨 하단에는 반드시 줄바꿈 후 '💡 **직관적 의미**: [해당 공학적 거동의 핵심 본질이나 실무적 의미를 한눈에 직관적으로 단번에 이해할 수 있도록 쉽게 비유하거나 요약한 1~2문장]'을 필수로 포함하십시오.
  * "explanation": 왜 이 답안이 올바른 공학적 대책/이론인지 상세히 설명하십시오.

${topicInstructionsPrompt}
${LATEX_PROMPT_INSTRUCTIONS}

[응답 JSON 포맷]:
반드시 아래 지정된 JSON 배열 포맷으로만 정확히 반환하십시오. 마크다운의 \`\`\`json 코드 블록이나 추가적인 텍스트 설명은 배제하고 순수한 JSON 데이터만 제공해 주십시오.
[
  {
    "type": "주관식 (개요)",
    "question": "토픽의 기본 정의와 핵심 개념을 묻는 질문 내용",
    "concept": "개요 설명",
    "formula": "",
    "structure": ""
  },
  {
    "type": "주관식 (공식)",
    "question": "토픽의 대표 공식명칭 (사족 배제)",
    "concept": "공식에 대한 한 줄 요약",
    "formula": "$LaTeX공식$",
    "structure": "- $기호1$: 간단한 명사형 의미"
  },
  {
    "type": "주관식 (단답형)",
    "question": "토픽의 가장 중요하고 핵심적인 공학적 정의, 기본 가정, 또는 주요 공학적 의미를 묻는 서술형 질문 1",
    "answer": "핵심 개념이나 거동 특성을 요약한 1줄 서술형 답안 문구 1",
    "explanation": "해당 개념의 학술적/공학적 의미에 대한 상세 설명 1 (📚 참조 문헌: [🏛️ 국가건설기준(KCSC)] 또는 [원보고서]에 실제 KDS/KCS 코드가 명시된 경우에만 해당 정식 코드를 표기하고, 제공되지 않은 경우 절대로 가짜 KDS/KCS 코드 번호를 임의 창작하지 말고 '원보고서 본문 및 지반공학 표준 이론'으로만 표기할 것)"
  },
  {
    "type": "주관식 (단답형)",
    "question": "토픽의 가장 중요하고 핵심적인 공학적 정의, 기본 가정, 또는 주요 공학적 의미를 묻는 서술형 질문 2",
    "answer": "핵심 개념이나 거동 특성을 요약한 1줄 서술형 답안 문구 2",
    "explanation": "해당 개념의 학술적/공학적 의미에 대한 상세 설명 2 (📚 참조 문헌: [🏛️ 국가건설기준(KCSC)] 또는 [원보고서]에 실제 KDS/KCS 코드가 명시된 경우에만 해당 정식 코드를 표기하고, 제공되지 않은 경우 절대로 가짜 KDS/KCS 코드 번호를 임의 창작하지 말고 '원보고서 본문 및 지반공학 표준 이론'으로만 표기할 것)"
  },
  {
    "type": "주관식 (단답형)",
    "question": "토픽의 또 다른 중요 세부 개념, 원리 또는 장단점을 묻는 서술형 질문 3",
    "answer": "세부 개념이나 거동 특성을 요약한 1줄 서술형 답안 문구 3",
    "explanation": "해당 개념의 학술적/공학적 의미에 대한 상세 설명 3 (📚 참조 문헌: [🏛️ 국가건설기준(KCSC)] 또는 [원보고서]에 실제 KDS/KCS 코드가 명시된 경우에만 해당 정식 코드를 표기하고, 제공되지 않은 경우 절대로 가짜 KDS/KCS 코드 번호를 임의 창작하지 말고 '원보고서 본문 및 지반공학 표준 이론'으로만 표기할 것)"
  },
  {
    "type": "주관식 (단답형)",
    "question": "실무 적용 시 주요 단점, 대책, 또는 현장 한계점을 묻는 서술형 질문 4",
    "answer": "해당 대책이나 한계점을 명료하게 제시한 1줄 서술형 답안 문구 4",
    "explanation": "해당 대책의 학술적/공학적 근거에 대한 상세 설명 4 (📚 참조 문헌: [🏛️ 국가건설기준(KCSC)] 또는 [원보고서]에 실제 KDS/KCS 코드가 명시된 경우에만 해당 정식 코드를 표기하고, 제공되지 않은 경우 절대로 가짜 KDS/KCS 코드 번호를 임의 창작하지 말고 '원보고서 본문 및 지반공학 표준 이론'으로만 표기할 것)"
  },
  {
    "type": "주관식 (그래프해석)",
    "question": "공학적 현상 분석 질문 텍스트\\n\\n\`\`\`chart\\n{ \\\"type\\\": \\\"line\\\", ... }\\n\`\`\`",
    "answer": "그래프에 대한 기술사급 분석 및 공학적 의미 서술 모범답안",
    "explanation": "관련 메커니즘, 상세 해설 등 (📚 참조 문헌: [🏛️ 국가건설기준(KCSC)] 또는 [원보고서]에 실제 KDS/KCS 코드가 명시된 경우에만 해당 정식 코드를 표기하고, 제공되지 않은 경우 절대로 가짜 KDS/KCS 코드 번호를 임의 창작하지 말고 '원보고서 본문 및 지반공학 표준 이론'으로만 표기할 것)"
  },
  {
    "type": "주관식 (표채우기)",
    "question": "다음 [OOO 분석/설계 절차] 흐름도를 보고 빈칸에 들어갈 올바른 단계를 입력하시오 (마크다운 고정폭 코드블록으로 감싼 아스키 흐름도 포함)",
    "tableData": {
      "headers": ["빈칸 구분", "입력 답안"],
      "rows": [
        ["(1)", "[INPUT_1]"],
        ["(2)", "[INPUT_2]"],
        ["(3)", "[INPUT_3]"],
        ["(4)", "[INPUT_4]"]
      ]
    },
    "answers": {
      "INPUT_1": "(1) 핵심 단계명 및 공학적 목적·판정 원리 1~2문장\n\n💡 **직관적 의미**: 해당 단계의 실무적 의의 1문장",
      "INPUT_2": "(2) 핵심 세부 활동 및 수리·역학적 기법·기준 1~2문장\n\n💡 **직관적 의미**: 해당 활동의 실무적 의의 1문장",
      "INPUT_3": "(3) 핵심 단계명 및 공학적 목적·판정 원리 1~2문장\n\n💡 **직관적 의미**: 해당 단계의 실무적 의의 1문장",
      "INPUT_4": "(4) 핵심 세부 활동 및 수리·역학적 기법·기준 1~2문장\n\n💡 **직관적 의미**: 해당 활동의 실무적 의의 1문장"
    },
    "explanation": "전체 흐름도의 공학적 해설 및 각 단계별 상세 설명"
  }
]
`;

    const promptBatch2 = `
[🚨 최우선 절대 준수 법규 (Constitutional Guidelines) - 작업을 시작하기 전에 가장 먼저 확인하고 100% 준수하십시오]:
당신은 대한민국 국가기술자격 기술사(Professional Engineer) 시험 출제위원으로서 문제를 출제하기 전, 아래 명시된 **문제생성 절대 지침들**과 **공학적 이론 기준**을 헌법의 제1조 철칙으로 삼아 이를 먼저 완벽하게 숙지하고 절대적으로 복종하여 문제를 설계 및 출제해야 합니다. 지침을 위반하여 출제된 문제는 시스템 검증 단계에서 즉시 폐기됩니다.

[🚨 문제 생성 절대 준수 지침]:
${activeGenerationStandards}

[🚨 지반공학 표준 이론 및 계산 기준]:
${activeEngineeringStandards}

---------------------------------------------------------
[문제 생성 태스크 시작]:
위의 절대 지침과 기준 법규를 완전히 숙지한 상태에서, 아래 제공되는 [토픽 핵심 주제], [핵심 키워드], [첨부파일 본문 텍스트]를 심층 분석하여, 총 **정확히 2개**의 예상문제(주관식 표채우기 2개)를 생성해 주십시오.

[토픽 핵심 주제]: ${coreSubject}
[토픽 원본 제목]: ${topic.title}
[핵심 키워드]: ${topic.keywords || '제공되지 않음'}
[첨부파일 본문 텍스트]: ${fileText || '제공되지 않음'}
${wikiGrounding ? `\n${wikiGrounding}\n` : ''}
${kcscGrounding ? `\n${kcscGrounding}\n` : ''}

[출제 요구사항]:
반드시 총 2개의 주관식 (표채우기) 문제를 다음과 같이 구성하여 출제하십시오:
🚨 **[2개 문항 다각화 원칙 - 극도로 중요!]**: 2개의 표채우기 문제는 반드시 **서로 완전히 다른 비교 대상, 다른 관점, 다른 공학적 측면**을 다루어야 합니다. 동일한 비교 대상을 두 문제에 걸쳐 반복 출제하는 것은 절대 금지합니다. 두 문제 모두 반드시 제공된 [토픽 핵심 주제]와 [첨부파일 본문 텍스트]의 범위 내에서만 출제하십시오.
- **🚨 [토픽 명칭 정제 및 찌꺼기 제거 철칙]**: 문제를 출제할 때 질문 지문에 "공학 해석 보고서", "공부노트", "요약본" 같은 문서 형태를 가리키는 군더더기 찌꺼기 명칭을 그대로 주어로 사용하지 마십시오. 문제 지문에는 오직 순수한 공학 핵심 주제인 **"${coreSubject}"** 명칭만을 활용하여 질문 문장을 다듬으십시오. (예: "~~ 보고서의 장단점을..." (X) -> "~~ 이론의 장단점을..." (O))

[주관식 (표채우기) 문제 2개]:
- 목적: 해당 [토픽 핵심 주제]와 밀접하게 연관된 **대표적인 기법 비교, 공법 비교, 이론 비교** 등 서로 대비되는 핵심 대상을 선정하고, 이들의 역학적 특징, 거동 기전, 또는 장단점을 명확하게 대조하는 유기적인 비교표(Table) 채우기 질문을 출제해 주십시오.
  - 🚨 **[동일 층위/범주 비교 철칙 - 극도로 중요!]**: 비교표(표채우기) 출제 시, '이론/해석 공식'과 '시공/현장 품질관리'처럼 범주와 층위가 다른 개념을 대등한 비교 대상으로 묶는 행위를 엄격히 금지함 (반드시 이론 vs 이론, 또는 공법 vs 공법 등 동일 범주끼리만 비교할 것).
  - 구성 형태: 열(Column)에 비교 대상들을 배치하고, 행(Row)의 첫 번째 열에는 구분/평가 기준(구분 항목)을 둡니다.
  - 🚨 **[구분 항목(행 제목) 명확화 원칙 - 극도로 중요!]**: 구분 항목(행 제목)은 **그것만 읽어도 이 표가 무슨 주제/토픽에 대한 비교인지, 이 행에 어떤 종류의 답을 써야 하는지 직관적으로 이해할 수 있어야** 합니다. 너무 추상적이거나 무조건 길게 쓰지 마십시오. 사용자가 작성해야 하는 답변 범주(메커니즘, 관리 대책, 특징 등)를 정확히 단순하고 직관적인 단어 또는 명사형 어구로 지시하십시오.
  - 🚨 **[데이터 셀 100% 빈칸 강제 철칙 - 극도로 중요!]**: 행 제목(첫 번째 열)을 제외한 모든 데이터 셀을 100% 전부 빈칸([INPUT_1], [INPUT_2]...)으로 뚫어내야 합니다. 일부 칸만 비우고 나머지를 텍스트로 채우는 행위는 절대 금지합니다. 
  - 🚨 **[모범 답안-구분항목 범주 일치 원칙 - 극도로 중요!]**: 각 INPUT의 모범 답안은 반드시 **해당 행의 구분 항목(행 제목)이 요구하는 답변 범주**에 정확히 부합하는 내용이어야 합니다. 예를 들어 구분 항목이 '실무 활용처 및 적용 사례'이면 모범 답안도 '어디에 쓰이는지(활용처)'를 기술해야 하고, '시공 시 유의사항 및 한계'이면 '주의해야 할 점(유의사항)'을 기술해야 합니다. 구분 항목이 묻는 범주와 전혀 다른 범주의 답(예: 유의점을 물었는데 활용처를 답안으로 작성)은 **출제 오류**이므로 절대 발생시키지 마십시오.
  - 🚨 **[각 빈칸 정답 하단 직관적 의미 필수 추가 철칙 - 극도로 중요!]**: 각 INPUT의 모범 답안 끝에는 반드시 줄바꿈 후 '💡 **직관적 의미**: [해당 셀 항목의 핵심 거동이나 실무적 본질을 한눈에 알기 쉽게 요약한 1~2문장]'을 필수로 포함하십시오.
  - "explanation": 표 전체 내용 및 각 빈칸에 대한 공학적 상세 해설.

${topicInstructionsPrompt}
${LATEX_PROMPT_INSTRUCTIONS}

[응답 JSON 포맷]:
반드시 아래 지정된 JSON 배열 포맷으로만 정확히 반환하십시오. 마크다운의 \`\`\`json 코드 블록이나 추가적인 텍스트 설명은 배제하고 순수한 JSON 데이터만 제공해 주십시오. 비교 대상이 3개 이상일 경우 반드시 예시처럼 모든 데이터 칸을 [INPUT_N]으로 뚫어내야 합니다.
[
  {
    "type": "주관식 (표채우기)",
    "question": "다음 (비교 대상 공법명) 공법들의 주요 공학적 특징 비교표 빈칸에 들어갈 내용을 알맞게 서술하시오.",
    "tableData": {
      "headers": ["구분 항목", "비교대상 1", "비교대상 2", "(비교 대상 3이 있다면 추가)"],
      "rows": [
        ["평가 항목 명칭", "[INPUT_1]", "[INPUT_2]", "[INPUT_3]"],
        ["평가 항목 명칭", "[INPUT_4]", "[INPUT_5]", "[INPUT_6]"]
      ]
    },
    "answers": {
      "INPUT_1": "비교대상 1 서술 (한글 문장·괄호 안의 모든 수식·변수는 반드시 $a = b \\cdot c$, $x'$ 형태로 $로 감쌈)\n\n💡 **직관적 의미**: 해당 셀 거동의 핵심 직관 1~2문장",
      "INPUT_2": "비교대상 2 서술\n\n💡 **직관적 의미**: 해당 셀 거동의 핵심 직관 1~2문장",
      "INPUT_3": "비교대상 3 서술\n\n💡 **직관적 의미**: 해당 셀 거동의 핵심 직관 1~2문장",
      "INPUT_4": "비교대상 1 두번째 서술",
      "INPUT_5": "비교대상 2 두번째 서술",
      "INPUT_6": "비교대상 3 두번째 서술"
    },
    "explanation": "표 내용 및 빈칸에 대한 공학적 상세 해설 (📚 참조 문헌: [🏛️ 국가건설기준(KCSC)] 또는 [원보고서]에 실제 KDS/KCS 코드가 명시된 경우에만 해당 정식 코드를 표기하고, 제공되지 않은 경우 절대로 가짜 KDS/KCS 코드 번호를 임의 창작하지 말고 '원보고서 본문 및 지반공학 표준 이론'으로만 표기할 것)"
  },
  {
    "type": "주관식 (표채우기)",
    "question": "다음 (다른 비교 대상명) 비교표 빈칸에 들어갈 내용을 서술하시오.",
    "tableData": {
      "headers": ["구분 항목", "비교대상 A", "비교대상 B"],
      "rows": [
        ["평가 항목 명칭", "[INPUT_1]", "[INPUT_2]"],
        ["평가 항목 명칭", "[INPUT_3]", "[INPUT_4]"]
      ]
    },
    "answers": {
      "INPUT_1": "비교대상 1의 공학적 메커니즘을 설명하는 40~80자 서술형 문장",
      "INPUT_2": "비교대상 2의 공학적 메커니즘을 설명하는 40~80자 서술형 문장"
    },
    "explanation": "표 내용 및 빈칸에 대한 공학적 상세 해설 (📚 참조 문헌: [🏛️ 국가건설기준(KCSC)] 또는 [원보고서]에 실제 KDS/KCS 코드가 명시된 경우에만 해당 정식 코드를 표기하고, 제공되지 않은 경우 절대로 가짜 KDS/KCS 코드 번호를 임의 창작하지 말고 '원보고서 본문 및 지반공학 표준 이론'으로만 표기할 것)"
  }
]
`;

    const promptBatch3 = `
[🚨 최우선 절대 준수 법규 (Constitutional Guidelines) - 작업을 시작하기 전에 가장 먼저 확인하고 100% 준수하십시오]:
당신은 대한민국 국가기술자격 기술사(Professional Engineer) 시험 출제위원으로서 문제를 출제하기 전, 아래 명시된 **문제생성 절대 지침들**과 **공학적 이론 기준**을 헌법의 제1조 철칙으로 삼아 이를 먼저 완벽하게 숙지하고 절대적으로 복종하여 문제를 설계 및 출제해야 합니다. 지침을 위반하여 출제된 문제는 시스템 검증 단계에서 즉시 폐기됩니다.

[🚨 문제 생성 절대 준수 지침]:
${activeGenerationStandards}

[🚨 지반공학 표준 이론 및 계산 기준]:
${activeEngineeringStandards}

---------------------------------------------------------
[문제 생성 태스크 시작]:
위의 절대 지침과 기준 법규를 완전히 숙지한 상태에서, 아래 제공되는 [토픽 핵심 주제], [핵심 키워드], [첨부파일 본문 텍스트], [이전 회차 오답 정보], [사용자 피드백 지침] 그리고 [사용자 문제 조정 내역]을 심층 분석하여, 총 **정확히 3개**의 예상문제(객관식 4지선다 3개)를 생성해 주십시오.
${specialInstructions}
${weaknessPrompt}
${feedbackPrompt}
${adjustmentsPrompt}

[토픽 핵심 주제]: ${coreSubject}
[토픽 원본 제목]: ${topic.title}
[핵심 키워드]: ${topic.keywords || '제공되지 않음'}
[첨부파일 본문 텍스트]: ${fileText || '제공되지 않음'}
${wikiGrounding ? `\n${wikiGrounding}\n` : ''}
${kcscGrounding ? `\n${kcscGrounding}\n` : ''}

- **🚨 [토픽 명칭 정제 및 찌꺼기 제거 철칙]**: 문제를 출제할 때 질문 지문에 "공학 해석 보고서", "공부노트", "요약본" 같은 문서 형태를 가리키는 군더더기 찌꺼기 명칭을 그대로 주어로 사용하지 마십시오. 문제 지문에는 오직 순수한 공학 핵심 주제인 **"${coreSubject}"** 명칭만을 활용하여 질문 문장을 다듬으십시오.

[🚨 시험 결과 및 실험 데이터 수치 제시 원칙 — 매우 중요]:
- 만약 문제가 특정 심도별 시험 결과나 실험 데이터 수치를 해석/분석하여 답안을 채우거나 계산/추론해야 하는 문제인 경우, 분석의 대상이 되는 원본 시험 결과 데이터 테이블을 질문(question) 텍스트 본문 안에 마크다운 표 형태로 반드시 함께 기입하여 보여주십시오.


[출제 요구사항]:
반드시 총 3개의 객관식 문제를 다음과 같이 구성하여 출제하십시오:

- 목적: 토픽의 상세한 원리, 메커니즘, 장단점 등을 다각도로 평가하는 고난도 4지선다형 질문.
- "type" 값: 반드시 "객관식 (4지선다)"
- [계산문제 비중 조건 - 매우 중요]: 전체 3개의 객관식 문제 중, 반드시 정확히 1개의 문제는 공학적 수치 판단이나 정량적 분석 능력을 평가하는 문제로 출제하십시오. 단, 질문 지문에 공식이나 수치를 미리 제시한 뒤 "이 값을 대입하여 계산하시오" 식의 기계적 계산 문제는 절대로 출제하지 마십시오.
- [핵심 관통 질문 원칙]: 모든 객관식 문제는 해당 토픽의 가장 본질적인 공학적 메커니즘, 거동 원리, 설계 판단 근거를 관통하는 질문이어야 합니다.
- 🚨 [객관식 정밀성 및 선(先) 해설 계산 · 후(後) 보기/정답 확정 철칙 - 극도로 중요!]: 모든 객관식 계산 문제나 수치/공학적 판단 문제를 출제할 때는 반드시 "explanation"(해설) 필드를 먼저 작성하여 지문의 단위 환산(예: $\\text{cm/sec} \\leftrightarrow \\text{m/sec}$ 등)과 수식 대입 계산을 끝까지 완료한 뒤, 그 최종 계산 결과와 100% 일치하는 수치를 "options" 및 "answer", "correctIndex"에 배치하십시오. 해설에 '잠시 계산을 검토합니다', '오기를 감안하여' 같은 자기모순/변명 문구를 적거나, 화면에서 보기가 무작위로 섞이는데도 해설 본문에 '첫 번째 보기', '네 번째 보기'처럼 보기 순번을 지칭하는 행위를 절대 금지합니다.
- 🚨 [공식 및 공식 수치 범위 노출 절대 금지 규칙 - 극도로 중요!]: 문제 질문(question) 본문 내에 문제를 해결하는 데 필요한 공학 수식 자체나 수식의 특정 수치 범위를 **절대로 직접 텍스트로 적어 제공하지 마십시오.**
- 🚨 [유사/중복 질문 출제 절대 금지 - 매우 중요!]: 하나의 공식이나 거동 특성에서 파생되는 변수만 바꾼 형태의 유사한 비례/반비례 질문은 **절대로 중복하여 출제하지 마십시오.**
- 🚨 [해설 하단 직관적 의미 필수 표기 철칙 - 극도로 중요!]: 모든 객관식 문제의 "explanation"(해설) 본문 맨 아래(📚 참조 문헌 바로 앞)에 반드시 줄을 바꾼 뒤 다음 형식으로 직관적 의미를 1~2문장으로 필수 기재하십시오:
  💡 **직관적 의미**: [정답이 내포하는 물리적/공학적 본질이나 실무적 의미를 한눈에 직관적으로 이해할 수 있는 명쾌하고 쉬운 비유나 설명 1~2문장]
- 🚨 [객관식 answer 및 correctIndex 필드 필수 포함 철칙 - 극도로 중요!]: 모든 객관식 문항에는 "options" 배열 중 정답 텍스트와 100% 일치하는 문자열을 "answer" 필드에 반드시 기재하고, 0부터 시작하는 해당 정답의 보기 인덱스를 "correctIndex" 필드에 반드시 기재하십시오. (mathContext 등 스키마 외 임의 찌꺼기 필드 생성 엄금)
- 🚨 [보기 수식 표기 절대 철칙 - 극도로 중요!]: 보기(options)와 정답(answer) 항목이 **순수 공학 수식이나 공식 전체**인 경우에만 '$수식$'으로 감싸고, 한글 문장 안에 일부 변수 기호만 포함될 때는 해당 기호만 감싸십시오(예: "기초폭 $B$의 영향"). **수식이 없는 일반 한글 서술형 보기 전체를 '$...$'로 감싸는 행위는 절대 금지**하며, 날것의 LaTeX 명령어(\\\\frac, \\\\gamma, \\\\sigma 등)를 달러 기호 없이 노출하는 것도 금지합니다.

${topicInstructionsPrompt}
${LATEX_PROMPT_INSTRUCTIONS}

[응답 JSON 포맷]:
반드시 아래 지정된 JSON 배열 포맷(필드 순서: type -> question -> explanation -> options -> answer -> correctIndex)으로만 정확히 반환하십시오. 마크다운의 \`\`\`json 코드 블록이나 추가적인 텍스트 설명은 배제하고 순수한 JSON 데이터만 제공해 주십시오.
[
  {
    "type": "객관식 (4지선다)",
    "question": "질문 내용",
    "explanation": "상세한 공학적 해설 (단위 환산 및 단계별 수식 계산을 먼저 수행하여 최종 정답 확정)...\n\n💡 **직관적 의미**: 정답의 핵심 직관적 설명 1~2문장\n\n📚 참조 문헌(Standards & Literature): [🏛️ 국가건설기준(KCSC)] 또는 [원보고서]에 실제 KDS/KCS 코드가 명시된 경우에만 해당 정식 코드를 표기하고, 제공되지 않은 경우 절대로 가짜 KDS/KCS 코드 번호를 임의 창작하지 말고 '원보고서 본문 및 지반공학 표준 이론'으로만 표기할 것",
    "options": ["보기 1", "보기 2", "보기 3", "보기 4"],
    "answer": "보기 1",
    "correctIndex": 0
  }
]
`;

    
let parsedArray = null;

    if (topic.category === '계산') {
      console.log('[QuizRoute] Delegating calc topic quiz generation to calculationPlugin');
      const cleanedCalcQuestions = await generateCalcTopicQuiz(
        topic,
        fileText,
        coreSubject,
        activeGenerationStandards,
        activeEngineeringStandards,
        topicInstructionsPrompt,
        localCallLLM
      );
      // Attach topic metadata and save directly - skip the normalizedParsedArray pipeline
      const finalCalcQuestions = cleanedCalcQuestions.map(q => ({
        ...q,
        topic_id: Number(topicId),
        category: topic.category,
      }));
      // Save to session and return - clear old cached keys first to prevent orphaned _q keys
      await deleteTopicOnlyCacheKeys(dbQuery, topicId);
      await saveSessionValue(`review_questions_topic_${topicId}`, JSON.stringify({ questions: finalCalcQuestions }));
      return res.json({
        success: true,
        questions: finalCalcQuestions,
        wikiGrounding,
        kcscGrounding
      });
    } else {
      const b1Meta = {};
      const b2Meta = {};
      const b3Meta = {};
      const [batch1Text, batch2Text, batch3Text] = await Promise.all([
        localCallLLM(systemInstruction, promptBatch1, null, 'question', { temperature: 1.0, stage: 'question', hybridRole: 'deep', metaOut: b1Meta }),
        localCallLLM(systemInstruction, promptBatch2, null, 'question', { temperature: 1.0, stage: 'question', hybridRole: 'fast', metaOut: b2Meta }),
        localCallLLM(systemInstruction, promptBatch3, null, 'question', { temperature: 1.0, stage: 'question', hybridRole: 'deep', metaOut: b3Meta })
      ]);

      let q1 = parseBatchQuestions(batch1Text, '1 (주관식 개요/공식/단답)', b1Meta.modelUsed);
      let q2 = parseBatchQuestions(batch2Text, '2 (주관식 표채우기)', b2Meta.modelUsed);
      let q3 = parseBatchQuestions(batch3Text, '3 (객관식)', b3Meta.modelUsed);

      // 🚨 [객관식 누락 방지]: 만약 Batch 3(객관식) 결과가 3개 미만이면 즉시 단독 재시도 보충 (남은 예산 가드)
      if (q3.length < 3) {
        const retryRemainingMs = 108000 - (Date.now() - routeStartedAt);
        if (retryRemainingMs >= 12000) {
          console.warn(`[Quiz Gen] Batch 3 (객관식) 부족 감지 (${q3.length}/3). 단독 보충 호출 시작 (budget=${Math.min(54000, retryRemainingMs)}ms)...`);
          try {
            const retryB3Meta = {};
            const retryBatch3Text = await localCallLLM(systemInstruction, promptBatch3, null, 'question', {
              temperature: 0.7,
              preferredModel: targetModel,
              metaOut: retryB3Meta,
              timeoutBudgetMs: Math.min(54000, retryRemainingMs)
            });
            const retryQ3 = parseBatchQuestions(retryBatch3Text, '3 (객관식 보충)', retryB3Meta.modelUsed);
            if (Array.isArray(retryQ3) && retryQ3.length > 0) {
              q3 = [...q3, ...retryQ3];
            }
          } catch (retryErr) {
            console.warn('[Quiz Gen] Batch 3 retry failed:', retryErr.message);
          }
        } else {
          console.warn(`[Quiz Gen] Batch 3 재시도 생략 (잔여 예산 부족: ${retryRemainingMs}ms).`);
        }
      }

      parsedArray = [...q1, ...q2, ...q3];
    }

    if (!Array.isArray(parsedArray) || parsedArray.length === 0) {
      throw new Error('AI output is not a valid JSON array.');
    }

    const normalizedParsedArray = (parsedArray || []).map((q) => normalizeQuestionTypeAndAnswer(q, topic.category));

    const finalQuestions = assembleFinalQuestions(normalizedParsedArray, topic, carryOverQuestions, fileText);

    const cleanedQuestions = finalQuestions.map(q => healQuizQuestionObject({
      ...q,
      topic_id: Number(topicId),
      category: topic.category,
      question: cleanQuizQuestion(q.question)
    }));

    let deduplicated = verifyQuizQuestionsGrounding(
      deduplicateQuestions(cleanedQuestions),
      { fileText, kcscGrounding, wikiGrounding }
    );

    // 🚨 [13문제 완결 보장 검증]: 만약 일반 토픽인데 최종 문항 수가 13문항에 미달하는 경우, 남은 예산 가드 하에 보충 생성 + 동일 품질 파이프라인 적용
    if (topic.category !== '계산' && deduplicated.length < 13) {
      const missingCount = 13 - deduplicated.length;
      const bfRemainingMs = 108000 - (Date.now() - routeStartedAt);
      if (bfRemainingMs >= 12000) {
        console.warn(`[Quiz Gen] 최종 문항 수 미달 (${deduplicated.length}/13). 부족한 ${missingCount}문항 보충 생성 시작 (budget=${Math.min(54000, bfRemainingMs)}ms)...`);
        try {
          const backfillPrompt = `
[문제 보충 생성 태스크]:
현재 토픽 [${topic.title}]에 대한 13개 문제 세트 중 ${missingCount}개 문제가 부족합니다.
아래 핵심 주제에 관해 다른 문제와 중복되지 않는 새로운 주관식 단답형 또는 객관식 문제 ${missingCount}개를 정확히 생성하십시오.
[토픽 핵심 주제]: ${coreSubject}
반드시 아래 JSON 배열 형식으로만 응답하십시오:
[
  {
    "type": "주관식 (단답형)",
    "question": "핵심 공학 질문...",
    "answer": "서술형 모범 답안...\\n\\n💡 **직관적 의미**: 직관적 설명",
    "explanation": "상세 해설...\\n\\n📚 참조 문헌(Standards & Literature): 출처"
  }
]
`;
          const bfMeta = {};
          const backfillRaw = await localCallLLM(systemInstruction, backfillPrompt, null, 'question', {
            temperature: 0.7,
            preferredModel: targetModel,
            metaOut: bfMeta,
            timeoutBudgetMs: Math.min(54000, bfRemainingMs)
          });
          const backfillList = parseBatchQuestions(backfillRaw, '보충 문항', bfMeta.modelUsed);
          const processedBackfill = backfillList
            .map((bq) => normalizeQuestionTypeAndAnswer(bq, topic.category))
            .map((bq) => (Array.isArray(bq.options) && bq.options.length > 0 ? shuffleMultipleChoice(bq) : bq))
            .map((bq) => healQuizQuestionObject({
              ...bq,
              topic_id: Number(topicId),
              category: topic.category,
              question: cleanQuizQuestion(bq.question)
            }));
          if (processedBackfill.length > 0) {
            const groundedBackfill = verifyQuizQuestionsGrounding(
              processedBackfill,
              { fileText, kcscGrounding, wikiGrounding }
            );
            deduplicated = deduplicateQuestions([...deduplicated, ...groundedBackfill]).slice(0, 13);
          }
        } catch (bfErr) {
          console.warn('[Quiz Gen] 문항 보충 생성 실패:', bfErr.message);
        }
      } else {
        console.warn(`[Quiz Gen] 보충 생성 생략 (잔여 예산 부족: ${bfRemainingMs}ms). 현재 ${deduplicated.length}문항으로 저장합니다.`);
      }
    }

    const rawSid = String(req.query.sessionId || '').trim();
    let cleanSid = rawSid;
    if (cleanSid.startsWith('sess_')) cleanSid = cleanSid.substring(5);

    const key = resolvedScheduleId
      ? `review_questions_schedule_${resolvedScheduleId}`
      : (cleanSid ? `review_questions_topic_${topicId}_sess_${cleanSid}` : `review_questions_topic_${topicId}`);

    await saveSessionValue(key, JSON.stringify(deduplicated));
    if (resolvedScheduleId && cleanSid) {
      await saveSessionValue(`review_questions_schedule_${resolvedScheduleId}_sess_${cleanSid}`, JSON.stringify(deduplicated));
    }
    if (progressTimer) clearInterval(progressTimer);

    res.json({
      questions: deduplicated,
      isFallback: false,
      scheduleId: resolvedScheduleId,
      wikiGrounding,
      kcscGrounding
    });

  } catch (err) {
    if (progressTimer) clearInterval(progressTimer);
    console.error('Error generating AI questions:', err);
    return res.status(500).json({
      error: `AI 문제 출제 실패: ${err.message || 'API 서버 응답 오류'}. (로컬 폴백/백업 출제 금지 - 100% 실시간 AI 출제 의무)`,
      scheduleId: resolvedScheduleId
    });
  }
});


// GET /api/mixed/random-flow-question -> Get a random flowchart question from active review topics
router.get('/mixed/random-flow-question', async (req, res) => {
  try {
    
    // 1. Get active review schedules (status = 'pending')
    const pendingSchedules = await dbQuery.all(
      `SELECT id, topic_id FROM schedules WHERE status = 'pending'`
    );
    const pendingTopicIds = new Set(pendingSchedules.map(s => Number(s.topic_id)));
    const pendingScheduleIds = new Set(pendingSchedules.map(s => Number(s.id)));
    
    // 2. Fetch all stored review sessions
    const allSessions = await dbQuery.all(
      `SELECT key, value FROM app_session WHERE (key LIKE 'review_questions_topic_%' OR key LIKE 'review_questions_schedule_%') AND (value LIKE '%┌──%' OR value LIKE '%▼%' OR value LIKE '%흐름도%' OR value LIKE '%플로우차트%')`
    );
    
    let flowQuestions = [];
    
    const extractFlowQuestions = (valueStr, topicId) => {
      try {
        let parsed = JSON.parse(valueStr);
        let questions = [];
        if (Array.isArray(parsed)) {
          questions = parsed;
        } else if (parsed && Array.isArray(parsed.questions)) {
          questions = parsed.questions;
        }
        
        return questions.filter(q => {
          const qText = q.question || '';
          const isFlow = qText.includes('┌──') || qText.includes('▼') || qText.includes('플로우차트') || qText.includes('흐름도');
          if (isFlow && topicId) {
            q.originalTopicId = topicId;
          }
          return isFlow;
        });
      } catch (e) {
        return [];
      }
    };
    
    // 3. Filter for sessions that belong to pending review topics or schedules
    for (const session of allSessions) {
      if (!session.value) continue;
      
      let isPending = false;
      let associatedTopicId = null;
      
      const topicMatch = session.key.match(/review_questions_topic_(\d+)/);
      const schedMatch = session.key.match(/review_questions_schedule_(\d+)/);
      
      if (topicMatch) {
        associatedTopicId = Number(topicMatch[1]);
        if (pendingTopicIds.has(associatedTopicId)) {
          isPending = true;
        }
      } else if (schedMatch) {
        const scheduleId = Number(schedMatch[1]);
        if (pendingScheduleIds.has(scheduleId)) {
          isPending = true;
          const schedObj = pendingSchedules.find(s => Number(s.id) === scheduleId);
          if (schedObj) {
            associatedTopicId = Number(schedObj.topic_id);
          }
        }
      }
      
      if (isPending) {
        const extracted = extractFlowQuestions(session.value, associatedTopicId);
        if (extracted.length > 0) {
          flowQuestions.push(...extracted);
        }
      }
    }
    
    // 4. Return a random flow question from active review topics if found
    if (flowQuestions.length > 0) {
      const randIdx = Math.floor(Math.random() * flowQuestions.length);
      return res.json({ success: true, question: flowQuestions[randIdx] });
    }
    
    // 5. Fallback: Search all sessions regardless of pending status (batched schedule lookup, no N+1)
    const fallbackSchedIds = new Set();
    for (const session of allSessions) {
      const m = session?.key?.match(/review_questions_schedule_(\d+)/);
      if (m) fallbackSchedIds.add(Number(m[1]));
    }
    const fallbackSchedToTopic = new Map();
    if (fallbackSchedIds.size > 0) {
      const idArr = [...fallbackSchedIds];
      const ph = idArr.map(() => '?').join(',');
      const schedRows = await dbQuery.all(`SELECT id, topic_id FROM schedules WHERE id IN (${ph})`, idArr);
      for (const sr of schedRows || []) fallbackSchedToTopic.set(Number(sr.id), Number(sr.topic_id));
    }
    for (const session of allSessions) {
      if (!session.value) continue;
      let topicId = null;
      const topicMatch = session.key.match(/review_questions_topic_(\d+)/);
      const schedMatch = session.key.match(/review_questions_schedule_(\d+)/);
      if (topicMatch) {
        topicId = Number(topicMatch[1]);
      } else if (schedMatch) {
        const sid = Number(schedMatch[1]);
        if (fallbackSchedToTopic.has(sid)) topicId = fallbackSchedToTopic.get(sid);
      }
      const extracted = extractFlowQuestions(session.value, topicId);
      if (extracted.length > 0) {
        flowQuestions.push(...extracted);
      }
    }
    
    if (flowQuestions.length > 0) {
      const randIdx = Math.floor(Math.random() * flowQuestions.length);
      return res.json({ success: true, question: flowQuestions[randIdx] });
    }
    return res.status(404).json({ success: false, error: '저장된 흐름도 문제를 찾을 수 없습니다.' });
  } catch (err) {
    console.error('GET /api/mixed/random-flow-question error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/hint
router.post('/hint', async (req, res) => {
  const progressId = req.body.progressId || req.query.progressId;
  const preferredModel = resolveStageModel('tutor', { stage: 'tutor', stageModels: req.body?.stageModels, preferredModel: (req.body && req.body.preferredModel) || req.query.preferredModel });
  const localCallLLM = (sys, prompt, img, scenario, opts) => 
    callLLMWithFailover(sys, prompt, img, scenario, { ...opts, stage: 'tutor', preferredModel, progressId });

  let progressTimer = null;
  if (progressId) {
    progressTimer = startBackendProgressTimer(progressId, 1, '1단계: AI 힌트 생성 중...', 90, 800, 10);
  }

  try {
    const { questionText, topicId, topicTitle, category } = req.body;
    if (!questionText) {
      if (progressTimer) clearInterval(progressTimer);
      return res.status(400).json({ error: '질문(문제) 텍스트가 제공되지 않았습니다.' });
    }

    const hasAnyAiKey = !!(
      process.env.GEMINI_API_KEY ||
      process.env.GEMINI_API_KEY_SECONDARY ||
      process.env.GEMINI_API_KEY_TERTIARY ||
      process.env.ANTHROPIC_API_KEY ||
      process.env.OPENAI_API_KEY
    );
    if (!hasAnyAiKey) {
      if (progressTimer) clearInterval(progressTimer);
      return res.status(400).json({ error: '등록된 AI API 키가 존재하지 않습니다.' });
    }

    const gQuery = `${topicTitle || ''} ${questionText}`.trim();
    const { groundingBlock } = await fetchStandardGrounding(gQuery, {
      topicId,
      category,
      maxChars: 3500,
      logTag: 'hint'
    });

    const systemInstruction = `당신은 대한민국 기술사 시험 전문 튜터입니다.
수험생이 풀고 있는 주관식 또는 객관식 문제에 대해 아래 제공된 [공학 표준 근거 자료]에 기반하여 **매우 쉽고 직관적이며 간단한 힌트**를 한 문단(3줄 이내)으로 제공해 주십시오.

[지침]:
1. 복잡한 공식이나 유도 과정을 설명하지 말고, 이 문제를 해결하기 위해 가장 핵심적으로 생각해야 하는 개념이나 물리적 거동을 일상적이고 직관적인 비유로 설명하십시오.
2. 수험생이 스스로 문제를 풀 수 있도록 유도해야 하며, 직접적인 해답이나 최종 정답 수치를 제공해서는 절대 안 됩니다.
3. 제공된 [공학 표준 근거 자료]와 모순되는 물리적 거동이나 가상의 개념을 환각으로 설명하지 마십시오.
4. 친절하고 부드러운 튜터의 말투를 사용하십시오.
${ENGINEERING_STANDARDS}`;
    const userPrompt = `${groundingBlock ? `[🔍 공학 표준 근거 자료 (원보고서 · KCSC 국가건설기준 · Wikipedia)]:\n${groundingBlock}\n\n` : ''}다음 문제에 대한 쉽고 직관적인 힌트를 간단히 적어주세요:\n\n[문제 본문]\n${questionText}`;
    
    const responseText = await localCallLLM(systemInstruction, userPrompt, null, 'question');
    const healedText = healLatexFormulas(responseText);
    if (progressId) {
      updateProgress(progressId, 1, '1단계: 힌트 생성 완료!', 100);
    }
    res.json({ hint: healedText });
  } catch (err) {
    console.error('Hint generation error:', err);
    if (progressId) {
      updateProgress(progressId, 1, '오류 발생으로 힌트 생성 실패', 100);
    }
    res.status(500).json({ error: err.message || '힌트를 생성하는 데 실패했습니다.' });
  } finally {
    if (progressTimer) clearInterval(progressTimer);
  }
});

// POST /api/formula/generate-quiz-question
router.post('/formula/generate-quiz-question', async (req, res) => {
  try {
    const { formulaTitle, formula, concept, assumptions } = req.body;
    if (!formulaTitle || !formula) {
      return res.status(400).json({ error: '공식 정보가 부족합니다.' });
    }

    let topicTitle = formulaTitle;
    let topicKeywords = '';
    let fileText = '';
    try {
      const matchedTopic = await dbQuery.get(
        `SELECT id, title, keywords, pdf_name, extracted_text, (CASE WHEN extracted_text IS NULL OR extracted_text = '' THEN pdf_data ELSE NULL END) AS pdf_data FROM topics WHERE ? LIKE '%' || title || '%' OR title LIKE '%' || ? || '%' LIMIT 1`,
        [formulaTitle, formulaTitle]
      );
      if (matchedTopic) {
        topicTitle = matchedTopic.title;
        topicKeywords = matchedTopic.keywords || '';
        if (matchedTopic.extracted_text) {
          fileText = matchedTopic.extracted_text;
        } else if (matchedTopic.pdf_data) {
          const isHtml = matchedTopic.pdf_name && (
            matchedTopic.pdf_name.toLowerCase().endsWith('.html') ||
            matchedTopic.pdf_name.toLowerCase().endsWith('.htm') ||
            fileUtils.isBufferHtml(matchedTopic.pdf_data)
          );
          try {
            if (isHtml) fileText = fileUtils.htmlToPlainText(fileUtils.decodeHtmlBuffer(matchedTopic.pdf_data));
            else {
              const parsed = await pdfParse(matchedTopic.pdf_data);
              fileText = parsed.text || '';
            }
          } catch (e) {
            console.warn('[formula/generate-quiz-question] PDF/HTML parse warning:', e?.message || e);
          }
          fileText = fileUtils.mergeVerticalText(fileText);
        }
      }
    } catch (dbErr) {
      console.warn('Failed to find matching topic for formula validation:', dbErr);
    }

    const finalValidated = await ocrPlugin.generateCalculationQuizQuestion(
      formulaTitle,
      formula,
      concept,
      assumptions,
      callLLMWithFailover,
      topicTitle,
      topicKeywords,
      fileText
    );
    res.json(finalValidated);
  } catch (err) {
    console.error('generate-quiz-question error:', err);
    res.status(500).json({ error: err.message || '계산 문제 생성에 실패했습니다.' });
  }
});

// POST /api/search-source -> Dedicated Source Search API using active stage model
router.post('/search-source', async (req, res) => {
  try {
    const { query, topicTitle, topicId, category, documentText, progressId } = req.body;
    const gQuery = `${topicTitle || ''} ${query || ''}`.trim();

    const { topicGrounding, kcscGrounding, wikiGrounding } = await fetchStandardGrounding(gQuery, {
      topicId,
      category,
      maxChars: 4500,
      skipTopic: Boolean(documentText),
      logTag: 'search-source'
    });

    const groundingBlock = [
      documentText ? `[📄 전달된 원문 텍스트]:\n${documentText}` : '',
      topicGrounding,
      kcscGrounding,
      wikiGrounding
    ].filter(Boolean).join('\n\n');

    const sysPrompt = `당신은 대한민국 국가설계기준(KDS/KCS) 및 국토교통부 설계시공지침, 원보고서 출처 전문 검색 AI입니다.
제공된 [실제 조회된 표준 근거 자료 (원보고서·KCSC·Wikipedia)]를 최우선 근거로 삼아 정확한 출처 문헌, 실제 존재하는 조항 번호 및 핵심 규정 수치 데이터를 찾아 반환하십시오.
🚨 [환각 방지 철칙]: 제공된 근거 자료에 명시되지 않은 가짜 KDS/KCS 6자리 번호(예: KDS 11 10 00, KDS 11 34 00 등 실존하지 않는 번호)를 절대로 임의 창작하거나 날조하지 마십시오.`;
    const userPrompt = `[출처 검색 질의]: ${query || topicTitle || '국가 건설기준 KDS/KCS 및 원보고서 지침'}\n[실제 조회된 표준 근거 자료]:\n${groundingBlock || (topicTitle ? `KDS / KCS 국가 건설기준 및 원보고서: ${topicTitle}` : '국가 건설기준 및 원보고서 지침')}`;
    
    const searchMeta = {};
    const result = await searchSourceDocumentWithGeminiLite(sysPrompt, userPrompt, null, { progressId, metaOut: searchMeta });
    return res.json({ success: true, model: searchMeta.modelUsed || resolveStageModel('source-search'), result });
  } catch (err) {
    console.error('POST /api/search-source error:', err);
    return res.status(500).json({ error: err.message });
  }
});

export default router;
