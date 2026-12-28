import express from 'express';
import pdfParse from 'pdf-parse';
import { dbQuery } from '../database.js';
import { callLLMWithFailover, startBackendProgressTimer, updateProgress, globalPreferredModel, resolveStageModel } from '../services/aiService.js';
import { healLatexFormulas, healQuizQuestionObject, parseLlmJson, LATEX_PROMPT_INSTRUCTIONS, LATEX_CHAT_PROMPT_INSTRUCTIONS } from '../utils/latexUtils.js';
import * as fileUtils from '../utils/fileUtils.js';
import { GENERATION_STANDARDS } from '../plugins/generationStandards.js';
import { ENGINEERING_STANDARDS } from '../plugins/engineeringStandards.js';
import { getWikipediaKnowledge } from '../services/wikipediaService.js';
import { getKcscVerificationContext } from '../services/kcscService.js';
import { fetchStandardGrounding } from '../services/groundingService.js';
import { LOCAL_FORMULA_DICTIONARY } from '../services/examGeneratorService.js';
import { sleep, cleanQuizQuestion, sanitizeJsonControlChars, extractJsonArray, validateAndHealQuestion } from '../utils/quizJsonUtils.js';

const router = express.Router();

// POST /api/exam/all
router.post('/exam/all', async (req, res) => {
  const progressId = req.query.progressId || req.body.progressId;
  const targetModel = (req.body && req.body.preferredModel) || req.query.preferredModel || globalPreferredModel || 'gemini-3.5-flash-lite';
  let progressTimer = null;
if (progressId) {
    updateProgress(progressId, 1, '1단계: 데이터 분석 및 평가 지침 로드 중...', 15);
}
  try {
    let count = parseInt(req.query.count || req.body.count || 40, 10);
    if (isNaN(count) || count <= 0) count = 40;

    const customFormulasLimit = Math.min(3, Math.floor(count * 0.08));
    const customTheoriesLimit = Math.min(2, Math.floor(count * 0.05));
    const customSubjsCount = customFormulasLimit + customTheoriesLimit;
    const poolTarget = Math.max(1, count - customSubjsCount);

    const countGaeyo = Math.round(poolTarget * 0.15);
    const countGongsik = Math.round(poolTarget * 0.15);
    const countTable = Math.round(poolTarget * 0.15);
    const countDandap = Math.round(poolTarget * 0.15);
    const countMC = Math.max(1, poolTarget - (countGaeyo + countGongsik + countTable + countDandap));

    if (progressId) {
      updateProgress(progressId, 2, '2단계: 출제 가이드 정렬 및 소스 텍스트 병합 중...', 40);
    }
    const hasAnyAiKey = !!(
      process.env.GEMINI_API_KEY ||
      process.env.GEMINI_API_KEY_SECONDARY ||
      process.env.GEMINI_API_KEY_TERTIARY ||
      process.env.ANTHROPIC_API_KEY ||
      process.env.OPENAI_API_KEY
    );
    if (!hasAnyAiKey) return res.status(400).json({ error: '등록된 AI API 키가 존재하지 않습니다.' });

    // Fetch all topics with extracted_text (fallback to pdf_data if empty)
    const topics = await dbQuery.all(`SELECT id, title, keywords, pdf_name, extracted_text, (CASE WHEN extracted_text IS NULL OR extracted_text = '' THEN pdf_data ELSE NULL END) AS pdf_data FROM topics ORDER BY created_at DESC`);
    if (!topics || topics.length === 0) {
      return res.status(400).json({ error: '등록된 토픽이 없습니다. 먼저 학습 자료를 등록해주세요.' });
    }

    const topicTextMap = {};
    // Extract text from each topic in parallel to avoid timeouts
    const topicTexts = await Promise.all(topics.map(async (topic) => {
      let fileText = '';
      if (topic.extracted_text) {
        fileText = topic.extracted_text;
      } else if (topic.pdf_data) {
        const isHtml = topic.pdf_name && (
          topic.pdf_name.toLowerCase().endsWith('.html') ||
          topic.pdf_name.toLowerCase().endsWith('.htm') ||
          fileUtils.isBufferHtml(topic.pdf_data)
        );
        try {
          if (isHtml) {
            fileText = fileUtils.htmlToPlainText(fileUtils.decodeHtmlBuffer(topic.pdf_data));
          } else {
            const parsed = await pdfParse(topic.pdf_data);
            fileText = parsed.text || '';
          }
        } catch (e) {
          console.warn(`Topic ${topic.id} parse error:`, e.message);
        }
        fileText = fileUtils.mergeVerticalText(fileText);
      }
      fileText = fileUtils.smartTruncate(fileText, 10000);
      topicTextMap[topic.id] = fileText;
      return `<Topic id="${topic.id}" title="${topic.title}" keywords="${topic.keywords || '없음'}">\n${fileText || '소스 없음'}\n</Topic>`;
    }));

    const combinedText = topicTexts.join('\n\n---\n\n');
    const topicTitles = topics.map(t => t.title).join(', ');

    // Fetch all user feedbacks (upvoted / downvoted) to adjust frequency in exam prompt
    let feedbackPrompt = '';
    try {
      const feedbacks = await dbQuery.all(
        `SELECT t.title, qf.question_text, qf.feedback_type 
         FROM question_feedback qf 
         JOIN topics t ON qf.topic_id = t.id`
      );
      if (feedbacks.length > 0) {
        const upvotes = feedbacks.filter(f => f.feedback_type === 'upvote');
        const downvotes = feedbacks.filter(f => f.feedback_type === 'downvote');
        
        feedbackPrompt = `
[사용자 피드백 지침 - 출제 빈도 조정에 반영 필수]:
- 아래 질문들과 연관된 주제/개념의 문제를 적극 출제해 주십시오 (출제 빈도 증가 대상):
${upvotes.map((f, idx) => `  * [토픽: ${f.title}] ${f.question_text}`).join('\n')}

- 아래 질문들과 동일하거나 유사한 문제는 절대 출제하지 말고 출제 빈도를 대폭 낮추거나 다른 문제로 대체해 주십시오 (출제 빈도 감소/제외 대상):
${downvotes.map((f, idx) => `  * [토픽: ${f.title}] ${f.question_text}`).join('\n')}
`;
      }
    } catch (fbErr) {
      console.warn('종합평가 피드백 로드 실패 (무시하고 진행):', fbErr);
    }

    let adjustmentsPrompt = '';
    try {
      const adjustments = await dbQuery.all(
        `SELECT t.title, qa.question_text, qa.adjusted_text, qa.user_feedback 
         FROM question_adjustments qa 
         JOIN topics t ON qa.topic_id = t.id 
         ORDER BY qa.created_at DESC LIMIT 15`
      );
      if (adjustments.length > 0) {
        adjustmentsPrompt = `
[사용자 이전 문제 조정(피드백) 내역 - 출제 시 반드시 참고하여 반영하십시오]:
사용자가 이전에 종합평가/복습 시 문제를 다음과 같이 조정 요청하여 반영된 이력이 있습니다. 향후 출제 시 아래 피드백 경향을 분석하여 반영해 주십시오:
${adjustments.map((a, idx) => `
조정 이력 ${idx + 1} [토픽: ${a.title}]:
- 기존 문제: "${a.question_text}"
- 사용자의 피드백 요구사항: "${a.user_feedback}"
- 반영된 최종 문제: "${a.adjusted_text}"
`).join('\n')}
`;
      }
    } catch (adjErr) {
      console.warn('종합평가 문제 조정 이력 로드 실패:', adjErr);
    }

    // Collect past questions from app_session
    let pastQuestionsPool = [];
    try {
      const sessionRows = await dbQuery.all(
        `SELECT value FROM app_session 
         WHERE key LIKE 'review_questions_schedule_%' 
            OR key LIKE 'review_questions_topic_%' 
            OR key LIKE 'completed_review_schedule_%'`
      );
      for (const row of sessionRows) {
        if (row.value) {
          try {
            const parsed = JSON.parse(row.value);
            const qs = parsed.questions || parsed.examQuestions || (Array.isArray(parsed) ? parsed : []);
            if (Array.isArray(qs)) {
              for (const q of qs) {
                if (q && q.question) {
                  pastQuestionsPool.push(q);
                }
              }
            }
          } catch (e) {
            // Ignore parse errors
          }
        }
      }
      console.log(`[종합평가] 수집된 기존 복습 문항 수: ${pastQuestionsPool.length}개`);
    } catch (dbErr) {
      console.warn('[종합평가] 기존 문항 로드 실패:', dbErr);
    }

    const uniqueQuestionsMap = new Map();
    for (const q of pastQuestionsPool) {
      if (q && q.question) {
        const cleanedText = q.question.replace(/\s+/g, ' ').trim();
        uniqueQuestionsMap.set(cleanedText, q);
      }
    }
    const uniquePastQuestions = Array.from(uniqueQuestionsMap.values());
    console.log(`[종합평가] 중복 제거 후 고유 기존 복습 문항 수: ${uniquePastQuestions.length}개`);



    // Generate new AI questions dynamically based on count (4 batches of 5 max)
    let aggregatedAiQuestions = [];
    const TOTAL_BATCHES = Math.min(4, Math.max(1, Math.ceil(count / 10)));
    console.log(`[종합평가 병렬 생성 가동] TPM 초과 방지를 위해 5문제씩 총 ${TOTAL_BATCHES}회 병렬 요청을 시작합니다.`);
    if (progressId) {
      progressTimer = startBackendProgressTimer(progressId, 3, '3단계: AI 엔진이 예상 문제를 심층 분석 및 생성하는 중...', 90, 1800, 3);
    }

    const batchPromises = Array.from({ length: TOTAL_BATCHES }).map(async (_, idx) => {
      const randomSeed = Math.floor(Math.random() * 10000);
      let wikiGrounding = '';
      let kcscGrounding = '';
      try {
        const bTopic1 = topics[(idx * 2) % topics.length];
        const bTopic2 = topics[(idx * 2 + 1) % topics.length];
        const batchQuery = [bTopic1, bTopic2].filter(Boolean).map(t => t.title).join(' ');
        const [wRes, kRes] = await Promise.allSettled([
          getWikipediaKnowledge(batchQuery, 3500),
          getKcscVerificationContext(batchQuery)
        ]);
        if (wRes.status === 'fulfilled') wikiGrounding = wRes.value || '';
        if (kRes.status === 'fulfilled') kcscGrounding = kRes.value || '';
      } catch (gErr) {
        console.warn(`[종합평가 배치 ${idx + 1}] Grounding lookup warning:`, gErr.message);
      }

      const batchPrompt = `
당신은 국가기술자격 기술사 시험 출제위원입니다.
아래 범위 토픽 소스 자료를 참고하여, 다른 문제들과 절대 중복되지 않는 고난도 종합평가 문제 **정확히 5개**를 생성하십시오.
(현재 분할 출제 회차: ${idx + 1} / ${TOTAL_BATCHES}, 랜덤 시드: ${randomSeed})

🚨 [출제 출처 한정 및 문맥 격리 규칙 (Topic Isolation) - 극도로 중요!]:
1. 반드시 아래 제공된 **[평가 범위 토픽 목록]** 및 **[통합 소스 텍스트]**의 각 '<Topic>...</Topic>' 태그에 직접 기술되어 있는 구체적인 개념, 공식, 이론 및 지식의 범위 안에서만 시험 문제를 생성하십시오.
2. 각 문제를 출제할 때 해당 문제의 출처가 되는 단 하나의 토픽의 범위로 한정하여 문제를 구성하십시오. 절대 특정 토픽에 관한 문제를 낼 때 다른 토픽에 적힌 단어, 수치, 공학적 조건이나 공식들을 혼합(Cross-contamination)하여 보기(options)나 지문을 만드는 '문맥 교차 오염'을 저지르지 마십시오. 각 문제는 소스 상의 독립된 개별 토픽 내용에 완전히 부합해야 합니다.
3. 제공된 소스 자료 텍스트에 **직접 등장하지 않는 외부의 타 공학/역학 이론이나 일반 상식(예: 지문에 직접 기재되지 않은 동역학, 구조역학, 진동학, 임계감쇠, 단자유도 시스템, 고유진동수, 또는 그 외 외부 임의 주제 등)은 절대로 지문에 주입하거나 날조하여 문제를 만들지 마십시오.**
4. 오직 제공된 소스 본문 텍스트 내에 **단어 및 수식으로 명시되어 있는 범위 내로만 출제 범위를 100% 철저히 한정**하십시오. 소스에 없는 타분야 내용을 엮거나 상상하여 문제를 구성할 경우 심각한 출제 오류로 간주됩니다.
5. 객관식 모든 보기(options) 및 해설 역시 오직 소스 문서 내용의 문장과 지식들을 변형/결합하여 만들어야 하며, 본문과 아예 무관한 엉뚱한 외부 용어나 가상의 기술적 지식을 보기에 혼합하는 것을 절대 금지합니다.

[평가 범위 토픽 목록]: ${topicTitles}
[통합 소스 텍스트]:
${combinedText}
${wikiGrounding ? `\n${wikiGrounding}\n` : ''}
${kcscGrounding ? `\n${kcscGrounding}\n` : ''}

${feedbackPrompt}

${adjustmentsPrompt}

[출제 규칙]:
1. 이번 회차에서는 **정확히 5개의 문제**만 반환하되 다음 유형별로 각각 정확히 1문제씩 골고루 구성하여 비율을 사수하십시오:
   - 주관식 (type: "주관식", subtype: "개요"): 1문제 (정의 및 특징을 3~5줄 내외의 깊이 있고 전문적인 서술형 개요 및 개념 설명 모범답안)
   - 주관식 (type: "주관식", subtype: "공식"): 1문제 (해당 토픽의 대표적인 공학적 수식 및 물리적 관계식을 제시하고 수식을 구성하는 기호들의 정의를 나열하는 공식 문제)
   - 주관식 (type: "주관식", subtype: "표채우기"): 1문제 (비교 대상이 없는 단일 토픽은 '상태/단계 비교' 또는 '1행(Single-row) 테이블'로 구성하여 동일 열 내 답안 중복을 철저히 배제하고, 아래 "tableData" 필드에 <table> 태그 대신 표 데이터 객체 구조를 채워넣는 칸채우기 주관식 문제)
   - 주관식 (type: "주관식", subtype: "단답형"): 1문제 (구체적인 실무 문제점/시나리오를 질문으로 제시하고 핵심 키워드 강조가 들어간 1줄 서술형 모범답안으로 답하는 단답형 문제)
   - 주관식 (type: "주관식 (그래프해석)"): 1문제 (기술사 시험에 도움이 될 수 있도록 토픽의 공학적 거동이나 상관관계를 꿰뚫어 보여주는 분석적 인터랙티브 차트(Chart Plugin) JSON 블록(\`\`\`chart ... \`\`\`)을 질문(question) 텍스트의 **맨 마지막**에 반드시 포함하고, 수험생이 이 그래프를 분석하여 서술형으로 답하게 하는 고품격 그래프 해석 주관식 문제)
2. 그래프 해석 주관식 출제 지침 (극도로 중요):
   - 해당 토픽의 핵심을 가장 잘 보여줄 수 있는 유의미한 변수 간의 관계를 동적 인터랙티브 차트로 도출하십시오.
   - 🚨 [데이터 조밀도 2배 증가 지침]: 차트 데이터 배열(data)을 생성할 때 X축의 간격을 2배 이상 촘촘하게(조밀하게) 쪼개어 구성하십시오. 점(Data point)의 개수를 최소 8개 이상으로 생성하여, 곡선의 경향성이 훨씬 부드럽고 정밀하게 표현되도록 하십시오.
   - 차트 작성 시 Chart Plugin의 마크다운 블록 문법(\`\`\`chart JSON... \`\`\`)을 정확히 준수하여 "question" 필드 내용의 마지막에 삽입하십시오.
   - 모범답안(answer)은 단순 수치 나열이 아닌, 그래프가 시사하는 공학적 의미나 설계/시공 시 주의사항을 기술사 수준으로 서술해야 합니다.
   
   - **🚨 [공식 및 공식 수치 범위 노출 절대 금지 규칙 - 극도로 중요!]**: 문제 질문(question) 본문 내에 **문제를 해결하는 데 필요한 공학 수식 자체나 수식의 특정 수치 범위, 비례 관계 식 등을 절대로 직접 텍스트로 적어 제공하지 마십시오.** 수식이나 경험적 수치 범위를 지문에 미리 주면 학생의 암기 및 연상 능력을 평가할 수 없습니다. 대신 공식의 명칭이나 변수들의 명칭만을 제시하고, 학생이 스스로 공식과 범위를 떠올려서 해결하도록 하십시오. (단, 해설(explanation)에서는 학생의 학습을 위해 공식을 상세히 명시하고 계산 과정을 설명해야 합니다.)
   - 특히 **수치 해석법이나 가설 구조물 해석과 같이 정량적 분석이 필요한 토픽의 경우, 제공된 소스 문서 내에 명시적인 수치나 파라미터가 존재한다면 이를 활용하여 정량적인 그래프(차트)를 구성하십시오. 단, 문서에 수치나 수식이 없다면 임의로 비현실적인 수치를 가상 부여하지 말고 정성적인 거동 경향 차트로 대체하십시오.**
   - **⚠️ [비교/특성 표 출제 규칙 - 극도로 중요!]**: 질문에 비교/특성 표가 필요한 경우, 절대 <table> 등 HTML 태그로 표를 직접 작성하지 말고 일반 텍스트로만 질문을 작성한 뒤 아래의 "tableData" 필드에 표 데이터를 객체 구조로 작성하십시오. 비교표(표채우기) 출제 시, '이론/해석 공식'과 '시공/현장 품질관리'처럼 범주와 층위가 다른 개념을 대등한 비교 대상으로 묶는 행위를 엄격히 금지함 (반드시 이론 vs 이론, 또는 공법 vs 공법 등 동일 범주끼리만 비교할 것).
3. 소스 텍스트의 숨겨진 공학적 개념과 실무 기전을 포착하여 고품격 질문을 던지십시오.

[환각 방지 철칙 (Anti-Hallucination Constraints)]:
1. 제공된 소스 문서 텍스트(<Source_Document>) 내에 명시적 수치, 허용 안전율, 설계기준(KDS/KCS) 조항 번호나 공식이 없는 경우, 임의로 수식을 유도하거나 외부 시방서 수치 한계를 날조(Hallucination)하지 마십시오.
2. 문서 범위를 벗어나는 역학적 수치나 비물리적 수치를 창작하여 모순을 발생시키면 안 됩니다. 수치가 부족하다면 정량 계산 문제 출제를 즉시 우회하고 개념 이해형 문제로 대체하십시오.

${LATEX_PROMPT_INSTRUCTIONS}
${GENERATION_STANDARDS}
${ENGINEERING_STANDARDS}
4. 반드시 추가 텍스트 없이 순수 JSON 배열만 반환하십시오.

[JSON 포맷]:
[
  {
    "type": "주관식",
    "subtype": "개요",
    "topic_title": "이 문제의 출제 근거가 되는 토픽 목록 내의 정확한 토픽명",
    "question": "질문 내용",
    "answer": "3~5줄 내외의 깊이 있고 전문적인 서술형 개요 및 개념 설명 모범답안",
    "concept": "핵심 개념 1줄 요약"
  },
  {
    "type": "주관식 (그래프해석)",
    "topic_title": "이 문제의 출제 근거가 되는 토픽 목록 내의 정확한 토픽명",
    "question": "공학적 현상 분석 질문 텍스트\\n\\n\`\`\`chart\\n{ \\\"type\\\": \\\"line\\\", ... }\\n\`\`\`",
    "tableData": null,
    "options": [],
    "answer": "그래프에 대한 기술사급 분석 및 공학적 의미 서술 모범답안",
    "explanation": "관련 메커니즘, 상세 해설 등 (📚 참조 문헌: [🏛️ 국가건설기준(KCSC)] 또는 [원보고서]에 실제 KDS/KCS 코드가 명시된 경우에만 해당 정식 코드를 표기하고, 제공되지 않은 경우 절대로 가짜 KDS/KCS 코드 번호를 임의 창작하지 말고 '원보고서 본문 및 지반공학 표준 이론'으로만 표기할 것)"
  }
] (※ 만약 표가 필요한 질문이라면 "tableData": {"headers": ["구분", "비교대상 A", "비교대상 B"], "rows": [["항목 1", "내용 A", "내용 B"]]} 처럼 구조화된 표 객체를 작성하고, 그렇지 않은 일반 질문이면 "tableData": null 로 설정하십시오.)
`;
      try {
        console.log(`[종합평가 병렬 생성] #${idx + 1}번째 배치 전송 시작...`);
        const enrichedPrompt = batchPrompt;
        const batchMeta = {};
        const rawText = await callLLMWithFailover(null, enrichedPrompt, null, 'question', { temperature: 1.0, stage: 'question', preferredModel: resolveStageModel('question', { stage: 'question', stageModels: req.body?.stageModels, preferredModel: targetModel }), hybridRole: 'deep', metaOut: batchMeta });
        let text = rawText.trim();
        if (text.startsWith('```')) {
          text = text.replace(/^```json/, '').replace(/^```/, '').replace(/```$/, '').trim();
        }
        let parsedList = null;
        try {
          parsedList = parseLlmJson(sanitizeJsonControlChars(text));
        } catch {
          parsedList = extractJsonArray(rawText);
        }
        if (parsedList && Array.isArray(parsedList)) {
          return parsedList.map(item => (item && typeof item === 'object' ? { ...item, modelUsed: item.modelUsed || batchMeta.modelUsed || null } : item));
        }
      } catch (err) {
        console.warn(`[종합평가 병렬 생성 실패] #${idx + 1}번째 배치 에러:`, err.message);
      }
      return [];
    });

    const results = await Promise.all(batchPromises);
    for (const r of results) {
      if (r) aggregatedAiQuestions.push(...r);
    }
    console.log(`[종합평가 병렬 생성 완료] AI 신규 문항 수: ${aggregatedAiQuestions.length}개`);

    // Merge all pools (AI questions, unique past study questions, fallback questions)
    const uniquePoolMap = new Map();
    // Priority 1: Newly generated AI questions
    for (const q of aggregatedAiQuestions) {
      if (q && q.question) {
        const cleanedText = q.question.replace(/\s+/g, ' ').trim();
        uniquePoolMap.set(cleanedText, q);
      }
    }
    // Priority 2: Past study questions from DB sessions
    for (const q of uniquePastQuestions) {
      if (q && q.question) {
        const cleanedText = q.question.replace(/\s+/g, ' ').trim();
        if (!uniquePoolMap.has(cleanedText)) {
          uniquePoolMap.set(cleanedText, q);
        }
      }
    }


    const finalQuestionPool = Array.from(uniquePoolMap.values());
    console.log(`[종합평가 풀 구축 완료] 전체 후보 풀 문항 수: ${finalQuestionPool.length}개`);

    // Select up to 13 questions from the pool with exact type combination:
    // - 개요: 2개
    // - 공식: 2개
    // - 표채우기: 2개
    // - 단답형: 2개
    // - 객관식: 5개
    const poolGaeyo = [];
    const poolGongsik = [];
    const poolTable = [];
    const poolDandap = [];
    const poolMC = [];

    for (const q of finalQuestionPool) {
      if (q.type === '주관식') {
        if (q.subtype === '개요') poolGaeyo.push(q);
        else if (q.subtype === '공식') poolGongsik.push(q);
        else if (q.subtype === '표채우기') poolTable.push(q);
        else if (q.subtype === '단답형' || !q.subtype) poolDandap.push(q);
      } else if (q.type === '객관식') {
        poolMC.push(q);
      }
    }

    console.log(`[종합평가 분류] 개요: ${poolGaeyo.length}, 공식: ${poolGongsik.length}, 표채우기: ${poolTable.length}, 단답형: ${poolDandap.length}, 객관식: ${poolMC.length}`);

    const shuffleArray = (arr) => [...arr].sort(() => 0.5 - Math.random());
    const shufGaeyo = shuffleArray(poolGaeyo);
    const shufGongsik = shuffleArray(poolGongsik);
    const shufTable = shuffleArray(poolTable);
    const shufDandap = shuffleArray(poolDandap);
    const shufMC = shuffleArray(poolMC);

    const selectedQuestions = [];
    const take = (arr, n) => {
      const result = arr.slice(0, n);
      arr.splice(0, n);
      return result;
    };

    selectedQuestions.push(...take(shufGaeyo, countGaeyo));
    selectedQuestions.push(...take(shufGongsik, countGongsik));
    selectedQuestions.push(...take(shufTable, countTable));
    selectedQuestions.push(...take(shufDandap, countDandap));
    selectedQuestions.push(...take(shufMC, countMC));

    // If total selected is less than poolTarget, fill from remaining questions in other pools
    const remainingPool = [...shufGaeyo, ...shufGongsik, ...shufTable, ...shufDandap, ...shufMC];
    const shufRemaining = shuffleArray(remainingPool);
    const needed = Math.max(0, poolTarget - selectedQuestions.length);
    selectedQuestions.push(...take(shufRemaining, needed));

    console.log(`[종합평가 선택 완료] 최종 선택 문항 수: ${selectedQuestions.length}개`);

    // Clean selected questions & Map topic_title to topic_id
    const topicMap = {};
    topics.forEach(t => {
      topicMap[t.title.toLowerCase().trim()] = t.id;
    });

    const cleanedQuestions = selectedQuestions.map(q => {
      let topicId = q.topic_id || null;
      if (q.topic_title && typeof q.topic_title === 'string') {
        const cleanedTitle = q.topic_title.toLowerCase().trim();
        if (topicMap[cleanedTitle]) {
          topicId = topicMap[cleanedTitle];
        } else {
          const matchedKey = Object.keys(topicMap).find(k => k.includes(cleanedTitle) || cleanedTitle.includes(k));
          if (matchedKey) topicId = topicMap[matchedKey];
        }
      }
      const qText = String(q.question || '');
      if (!topicId && topics.length > 0) {
        // Try to guess from question text
        const matchedTopic = topics.find(t => {
          const tTitle = t.title || '';
          const tKeywords = t.keywords || '';
          return (tTitle && qText.includes(tTitle)) || 
                 (tKeywords && tKeywords.split(',').some(k => qText.includes(k.trim())));
        });
        topicId = matchedTopic ? matchedTopic.id : topics[Math.floor(Math.random() * topics.length)].id;
      }
      return {
        type: q.type || "객관식",
        subtype: q.subtype || null,
        question: cleanQuizQuestion(qText),
        tableData: q.tableData || null,
        options: q.options || [],
        answer: q.answer,
        explanation: q.explanation || '',
        concept: q.concept || '',
        flowchartIntuitive: q.flowchartIntuitive || null,
        topic_id: topicId,
        ...(q.modelUsed ? { modelUsed: q.modelUsed } : {})
      };
    });

    // Retrieve custom formula questions from database
    let customFormulas = [];
    try {
      const formulaRows = await dbQuery.all('SELECT value FROM app_session WHERE key = ?', ['formula_questions']);
      if (formulaRows.length > 0 && formulaRows[0].value) {
        const parsed = JSON.parse(formulaRows[0].value);
        if (Array.isArray(parsed.formulaQuestions)) {
          customFormulas = parsed.formulaQuestions.filter(q => q && !q.isNewEmptyCard && (q.title || q.formula));
        }
      }
    } catch (dbErr) {
      console.warn('Error reading formula sessions for comprehensive exam:', dbErr);
    }

    // If database is empty, load defaults so that the user always has them
    if (customFormulas.length === 0) {
      customFormulas = LOCAL_FORMULA_DICTIONARY.map(d => ({
        title: d.title,
        formula: d.formula || d.structure || '',
        concept: d.concept || ''
      }));
    }

    // Retrieve custom theory questions from database
    let customTheories = [];
    try {
      const theoryRows = await dbQuery.all('SELECT value FROM app_session WHERE key = ?', ['theory_questions']);
      if (theoryRows.length > 0 && theoryRows[0].value) {
        const parsed = JSON.parse(theoryRows[0].value);
        if (Array.isArray(parsed.theoryQuestions)) {
          customTheories = parsed.theoryQuestions.filter(q => q && !q.isNewEmptyCard && (q.title || q.formula));
        }
      }
    } catch (dbErr) {
      console.warn('Error reading theory sessions for comprehensive exam:', dbErr);
    }

    // Do not inject hardcoded fallback theories when DB theory_questions is empty

    // Shuffle and select formula questions and theory questions based on limits
    const shuffledFormulas = [...customFormulas].sort(() => 0.5 - Math.random());
    const shuffledTheories = [...customTheories].sort(() => 0.5 - Math.random());
    
    const selectedFormulas = shuffledFormulas.slice(0, customFormulasLimit).map(f => {
      if (!f) return null;
      const fTitle = String(f.title || f.question || '');
      const matchedTopic = topics.find(t => {
        const tTitle = t.title || '';
        return fTitle && tTitle && (tTitle.includes(fTitle) || fTitle.includes(tTitle));
      });
      return {
        type: "주관식",
        subtype: "공식",
        topic_id: matchedTopic ? matchedTopic.id : (topics[0] ? topics[0].id : null),
        question: `[필수공식] ${fTitle || '공식'} 공식을 제시하고, 각 기호의 정의를 서술하시오.`,
        answer: f.formula || '',
        concept: f.concept || ''
      };
    }).filter(Boolean);

    const selectedTheories = shuffledTheories.slice(0, customTheoriesLimit).map(t => {
      if (!t) return null;
      const tTitle = String(t.title || '');
      const matchedTopic = topics.find(topic => {
        const topicTitle = topic.title || '';
        return tTitle && topicTitle && (topicTitle.includes(tTitle) || tTitle.includes(topicTitle));
      });
      return {
        type: "주관식",
        subtype: "서술",
        topic_id: matchedTopic ? matchedTopic.id : (topics[0] ? topics[0].id : null),
        question: `[이론유도] ${tTitle || '이론유도'}의 이론 유도 과정 및 핵심 공학적 전제조건을 기술하시오.`,
        answer: t.formula || '',
        concept: t.concept || ''
      };
    }).filter(Boolean);

    const customSubjs = [...selectedFormulas, ...selectedTheories];

    // Merge local DB core 10 questions + split mined AI questions
    const finalQuestions = [...customSubjs, ...cleanedQuestions];

    const healedFinalQuestions = finalQuestions.map(q => healQuizQuestionObject(q));
    const validatedFinalQuestions = await Promise.all(
      healedFinalQuestions.map(async (q) => {
        const matchedTopic = topics.find(t => t.id === Number(q.topic_id));
        const title = matchedTopic ? matchedTopic.title : '';
        const keywords = matchedTopic ? matchedTopic.keywords : '';
        const text = matchedTopic ? (topicTextMap[matchedTopic.id] || '') : '';
        const res = await validateAndHealQuestion(q, callLLMWithFailover, title, keywords, text);
        return healQuizQuestionObject({ ...res, question: cleanQuizQuestion(res ? res.question : '') });
      })
    );
    res.json({ questions: validatedFinalQuestions, total: validatedFinalQuestions.length, topicCount: topics.length });

  } catch (err) {
    console.error('Exam route error:', err);
    res.status(500).json({ error: err.message || '서버 오류가 발생했습니다.' });
  } finally {
    if (progressTimer) clearInterval(progressTimer);
    if (progressId) {
      updateProgress(progressId, 3, '3단계: 종합평가 예상 문제 출제와 수학 공식 검증 완료!', 100);
    }
  }
});


// POST /api/exam/additional
router.post('/exam/additional', async (req, res) => {
  const progressId = req.query.progressId || req.body.progressId;
  const targetModel = (req.body && req.body.preferredModel) || req.query.preferredModel || globalPreferredModel || 'gemini-3.5-flash-lite';
  let progressTimer = null;
  try {
    if (progressId) {
      updateProgress(progressId, 1, '1단계: 추가 시험 문항 구성 분석 중...', 20);
    }
    const hasAnyAiKey = !!(
      process.env.GEMINI_API_KEY ||
      process.env.GEMINI_API_KEY_SECONDARY ||
      process.env.GEMINI_API_KEY_TERTIARY ||
      process.env.ANTHROPIC_API_KEY ||
      process.env.OPENAI_API_KEY
    );
    if (!hasAnyAiKey) return res.status(400).json({ error: '등록된 AI API 키가 존재하지 않습니다.' });

    // Fetch all topics with extracted_text (fallback to pdf_data if empty)
    const topics = await dbQuery.all(`SELECT id, title, keywords, pdf_name, extracted_text, (CASE WHEN extracted_text IS NULL OR extracted_text = '' THEN pdf_data ELSE NULL END) AS pdf_data FROM topics ORDER BY created_at DESC`);
    if (!topics || topics.length === 0) {
      return res.status(400).json({ error: '등록된 토픽이 없습니다. 먼저 학습 자료를 등록해주세요.' });
    }

    const topicTextMap = {};
    // Extract text from each topic in parallel to avoid timeouts
    const topicTexts = await Promise.all(topics.map(async (topic) => {
      let fileText = '';
      if (topic.extracted_text) {
        fileText = topic.extracted_text;
      } else if (topic.pdf_data) {
        const isHtml = topic.pdf_name && (
          topic.pdf_name.toLowerCase().endsWith('.html') ||
          topic.pdf_name.toLowerCase().endsWith('.htm') ||
          fileUtils.isBufferHtml(topic.pdf_data)
        );
        try {
          if (isHtml) {
            fileText = fileUtils.htmlToPlainText(fileUtils.decodeHtmlBuffer(topic.pdf_data));
          } else {
            const parsed = await pdfParse(topic.pdf_data);
            fileText = parsed.text || '';
          }
        } catch (e) {
          console.warn(`Topic ${topic.id} parse error:`, e.message);
        }
        fileText = fileUtils.mergeVerticalText(fileText);
      }
      fileText = fileUtils.smartTruncate(fileText, 10000);
      topicTextMap[topic.id] = fileText;
      return `<Topic id="${topic.id}" title="${topic.title}" keywords="${topic.keywords || '없음'}">\n${fileText || '소스 없음'}\n</Topic>`;
    }));

    const combinedText = topicTexts.join('\n\n---\n\n');
    const topicTitles = topics.map(t => t.title).join(', ');

    // Retrieve custom formula questions from database
    let customFormulas = [];
    try {
      const formulaRows = await dbQuery.all('SELECT value FROM app_session WHERE key = ?', ['formula_questions']);
      if (formulaRows.length > 0 && formulaRows[0].value) {
        const parsed = JSON.parse(formulaRows[0].value);
        if (Array.isArray(parsed.formulaQuestions)) {
          customFormulas = parsed.formulaQuestions.filter(q => q && !q.isNewEmptyCard && (q.title || q.formula));
        }
      }
    } catch (dbErr) {
      console.warn('Error reading formula sessions for comprehensive exam refresh:', dbErr);
    }

    // Load defaults if empty, exactly like /api/exam/all
    if (customFormulas.length === 0) {
      customFormulas = LOCAL_FORMULA_DICTIONARY.map(d => ({
        title: d.title,
        formula: d.formula || d.structure || '',
        concept: d.concept || ''
      }));
    }

    // Retrieve custom theory questions from database
    let customTheories = [];
    try {
      const theoryRows = await dbQuery.all('SELECT value FROM app_session WHERE key = ?', ['theory_questions']);
      if (theoryRows.length > 0 && theoryRows[0].value) {
        const parsed = JSON.parse(theoryRows[0].value);
        if (Array.isArray(parsed.theoryQuestions)) {
          customTheories = parsed.theoryQuestions.filter(q => q && !q.isNewEmptyCard && (q.title || q.formula));
        }
      }
    } catch (dbErr) {
      console.warn('Error reading theory sessions for comprehensive exam refresh:', dbErr);
    }

    // Do not inject hardcoded fallback theories when DB theory_questions is empty

    // Select 1 formula and 1 theory randomly
    const shuffledFormulas = [...customFormulas].sort(() => 0.5 - Math.random());
    const shuffledTheories = [...customTheories].sort(() => 0.5 - Math.random());

    const selectedFormulas = shuffledFormulas.slice(0, 1).map(f => {
      if (!f) return null;
      const fTitle = String(f.title || f.question || '');
      const matchedTopic = topics.find(t => {
        const tTitle = t.title || '';
        return fTitle && tTitle && (tTitle.includes(fTitle) || fTitle.includes(tTitle));
      });
      return {
        type: "주관식",
        subtype: "공식",
        topic_id: matchedTopic ? matchedTopic.id : (topics[0] ? topics[0].id : null),
        question: `[필수공식] ${fTitle || '공식'} 공식을 제시하고, 각 기호의 정의를 서술하시오.`,
        answer: f.formula || '',
        concept: f.concept || ''
      };
    }).filter(Boolean);

    const selectedTheories = shuffledTheories.slice(0, 1).map(t => {
      if (!t) return null;
      const tTitle = String(t.title || '');
      const matchedTopic = topics.find(topic => {
        const topicTitle = topic.title || '';
        return tTitle && topicTitle && (topicTitle.includes(tTitle) || tTitle.includes(topicTitle));
      });
      return {
        type: "주관식",
        subtype: "서술",
        topic_id: matchedTopic ? matchedTopic.id : (topics[0] ? topics[0].id : null),
        question: `[이론유도] ${tTitle || '이론유도'}의 이론 유도 과정 및 핵심 공학적 전제조건을 기술하시오.`,
        answer: t.formula || '',
        concept: t.concept || ''
      };
    }).filter(Boolean);

    const customSubjs = [...selectedFormulas, ...selectedTheories];

    // Format formulas and theories text for LLM context
    const formulasText = customFormulas.map((f, idx) => `[필수공식 ${idx+1}] 제목: ${f.title}\n공식 및 설명:\n${f.formula}\n개념: ${f.concept}`).join('\n\n');
    const theoriesText = customTheories.map((t, idx) => `[이론유도 ${idx+1}] 제목: ${t.title}\n개념: ${t.concept}\n내용/수식:\n${t.formula}`).join('\n\n');

    let aggregatedAiQuestions = [];
    const TOTAL_BATCHES = 3; // 3 batches (4 + 4 + 5) = 13 AI questions

    console.log(`[종합평가 추가 생성 가동] TPM 초과 방지를 위해 총 ${TOTAL_BATCHES}회 연속 분할 요청을 시작합니다.`);
    if (progressId) {
      progressTimer = startBackendProgressTimer(progressId, 3, '3단계: AI 엔진이 추가 문제를 출제하고 있습니다...', 90, 1800, 5);
    }

    for (let i = 0; i < TOTAL_BATCHES; i++) {
      const randomSeed = Math.floor(Math.random() * 10000);
      const countToGenerate = i === 2 ? 5 : 4;
      const mcCount = i === 2 ? 4 : 3;

      let wikiGrounding = '';
      let kcscGrounding = '';
      try {
        const bTopic1 = topics[(i * 2) % topics.length];
        const bTopic2 = topics[(i * 2 + 1) % topics.length];
        const batchQuery = [bTopic1, bTopic2].filter(Boolean).map(t => t.title).join(' ');
        const [wRes, kRes] = await Promise.allSettled([
          getWikipediaKnowledge(batchQuery, 3500),
          getKcscVerificationContext(batchQuery)
        ]);
        if (wRes.status === 'fulfilled') wikiGrounding = wRes.value || '';
        if (kRes.status === 'fulfilled') kcscGrounding = kRes.value || '';
      } catch (gErr) {
        console.warn(`[종합평가 추가 배치 ${i + 1}] Grounding lookup warning:`, gErr.message);
      }
      
      const batchPrompt = `
당신은 국가기술자격 기술사 시험 출제위원입니다.
아래 제공된 [평가 범위 토픽 소스], [필수공식 목록], [이론유도 목록]에 해당하는 공식과 공학적 지식 내용만을 참고하여, 다른 문제들과 절대 중복되지 않는 고난도 종합평가 추가 문제 **정확히 ${countToGenerate}개**를 생성하십시오.
(현재 분할 출제 회차: ${i + 1} / ${TOTAL_BATCHES}, 랜덤 시드: ${randomSeed})

🚨 [출제 출처 한정 및 문맥 격리 규칙 (Topic Isolation) - 극도로 중요!]:
1. 반드시 아래 제공된 **[평가 범위 토픽 목록 및 본문]**의 '<Topic>...</Topic>' 태그, **[인용된 필수공식 목록]**, **[인용된 이론유도 목록]**에서 직접 다루는 구체적인 개념, 공식 및 물리적 기전의 범위 안에서만 시험 문제를 생성하십시오.
2. 각 문제를 출제할 때 해당 문제의 출처가 되는 단 하나의 토픽의 범위로 한정하여 문제를 구성하십시오. 절대 특정 토픽에 관한 문제를 낼 때 다른 토픽에 적힌 단어, 수치, 공학적 조건이나 공식들을 혼합(Cross-contamination)하여 보기(options)나 지문을 만드는 '문맥 교차 오염'을 저지르지 마십시오. 각 문제는 소스 상의 독립된 개별 토픽 내용에 완전히 부합해야 합니다.
3. 제공된 소스 자료 및 인용된 내용에 **직접 등장하지 않는 외부의 타 공학/역학 분야 이론(예: 텍스트에 언급되지 않은 동역학 구조해석, 진동학, 설계감쇠, 고유진동수 등)은 절대로 지문에 주입하거나 날조하여 문제를 만들지 마십시오.**
4. 오직 제공된 소스 본문 텍스트 내에 **단어 및 수식으로 명시되어 있는 범위 내로만 출제 범위를 100% 철저히 한정**하십시오. 소스에 없는 타분야 내용을 엮거나 상상하여 문제를 구성할 경우 심각한 출제 오류로 간주됩니다.
5. 객관식 모든 보기(options) 및 해설 역시 오직 소스 문서 내용의 문장과 지식들을 변형/결합하여 만들어야 하며, 본문과 아예 무관한 엉뚱한 외부 용어나 가상의 기술적 지식을 보기에 혼합하는 것을 절대 금지합니다.

[평가 범위 토픽 목록 및 본문]:
${combinedText}
${wikiGrounding ? `\n${wikiGrounding}\n` : ''}
${kcscGrounding ? `\n${kcscGrounding}\n` : ''}

[인용된 필수공식 목록]:
${formulasText || '인용된 내용 없음'}

[인용된 이론유도 목록]:
${theoriesText || '인용된 내용 없음'}

[출제 규칙]:
1. 이번 회차에서는 **정확히 ${countToGenerate}개의 문제**만 반환하되 다음 비율을 사수할 것:
   - 주관식 (type: "주관식", subtype: "개요"): 1문제 (정의 및 특징을 3~5줄 내외로 깊이 있고 전문적인 서술형 개요 및 개념 설명 모범답안 (\\n 구분))
   - 객관식 (type: "객관식"): ${mcCount}문제 (4지선다형)
2. 객관식 문제의 유형 및 구성 비율 지침 (극도로 중요):
   - 출제되는 객관식 문항들은 반드시 아래 비율을 준수하여 구성하십시오:
     * **기본 기초 개념 문제 (40%, 약 2문제)**: 토픽의 기본 정의, 핵심 개념, 기초 원리를 직접적으로 묻는 기초 수준 문제. (예: "○○○의 정의로 가장 옳은 것은?", "○○○의 특징이 아닌 것은?"). 기사 수준의 핵심 개념 확인 문제로 출제.
     * **정량 계산 문제 (30%, 약 1문제)**: 구체적인 조건 수치를 대입하여 최종 값을 계산해내거나 정량 결과를 묻는 수치 계산 문제.
     * **심화 원리·비교 문제 (30%, 약 1문제)**: 공학적 메커니즘, 장단점, 비교, 실무 시공 유의사항 등 응용 이해형 문제.
   
   - **🚨 [공식 및 공식 수치 범위 노출 절대 금지 규칙 - 극도로 중요!]**: 문제 질문(question) 본문 내에 **문제를 해결하는 데 필요한 공학 수식 자체나 수식의 특정 수치 범위, 비례 관계 식 등을 절대로 직접 텍스트로 적어 제공하지 마십시오.** 수식이나 경험적 수치 범위를 지문에 미리 주면 학생의 암기 및 연상 능력을 평가할 수 없습니다. 대신 공식의 명칭이나 변수들의 명칭만을 제시하고, 학생이 스스로 공식과 범위를 떠올려서 해결하도록 하십시오. (단, 해설(explanation)에서는 학생의 학습을 위해 공식을 상세히 명시하고 계산 과정을 설명해야 합니다.)
   - 특히 **수치 해석법이나 가설 구조물 해석과 같이 정량적 분석이 필요한 토픽의 경우, 제공된 소스 문서 내에 명시적인 수치나 파라미터가 존재한다면 이를 활용하여 정량 계산 문제를 구성하십시오. 단, 문서에 수치나 수식이 없다면 임의로 비현실적인 수치를 가상 부여하지 마십시오.**
   - 만약 전형적인 비계산형/정성적 토픽(예: 단순 품질 시험 절차, 단순 행정 제도 등)인 경우에만 일반적인 서술형/이해형 객관식 문제로 출제하되, 이 경우에도 가급적 물리적 변수의 영향도를 묻는 등 최대한 정량화에 가깝게 문제의 수준을 높여 출제하십시오.
   - **⚠️ [비교/특성 표 출제 규칙 - 극도로 중요!]**: 질문에 비교/특성 표가 필요한 경우, 절대 <table> 등 HTML 태그로 표를 직접 작성하지 말고 일반 텍스트로만 질문을 작성한 뒤 아래의 "tableData" 필드에 표 데이터를 객체 구조로 작성하십시오.
3. 오답 보기 구성 주의사항 (매우 중요):
   - 오답 보기(options) 구성 시 **절대로 터무니없거나 극단적인 표현, 혹은 비현실적인 공학적 가정(예: '무한대로 상승시킴', '실시간으로 기하급수적으로 증가함', '영원히 변하지 않음', '아예 발생하지 않음', '폭발함' 등)은 절대로 사용하지 마십시오**. 
   - 실제 전공 서적이나 실무 기술 기준에 부합하는 **고도로 타당성 있고 그럴듯한 오답(plausible engineering distractors)**으로 구성해 주십시오. 모든 보기는 반드시 원본 소스 및 공학적 상식선에 긴밀히 결합되어야 합니다.
- **🚨 [객관식 정밀성 및 CoT-First 정답 일치 조건 - 극도로 중요!]**: 모든 객관식(4지선다형) 문제를 출제할 때는 반드시 "explanation"(해설) 필드를 가장 먼저 작성하여 공식 대입과 수치/논리 검증을 끝까지 완료한 후, 그 최종 결론과 100% 일치하는 보기를 "options", "answer", "correctIndex"에 배치하십시오. 계산으로 도출된 정확한 정답 수치나 조건이 4개의 보기(options) 중 반드시 정확히 1개로 존재해야 하며, 해설에서 '실제 계산값은 XX이나 보기 중 가장 가까운 YY를 선택합니다'와 같은 변명을 적는 출제 오류를 절대 범하지 마십시오.
    4. 소스 텍스트의 숨겨진 공학적 개념과 실무 기전을 포착하여 고품격 질문을 던지십시오.

[환각 방지 철칙 (Anti-Hallucination Constraints)]:
1. 제공된 소스 문서 텍스트(<Source_Document>) 내에 명시적 수치, 허용 안전율, 설계기준(KDS/KCS) 조항 번호나 공식이 없는 경우, 임의로 수식을 유도하거나 외부 시방서 수치 한계를 날조(Hallucination)하지 마십시오.
2. 문서 범위를 벗어나는 역학적 수치나 비물리적 수치를 창작하여 모순을 발생시키면 안 됩니다. 수치가 부족하다면 정량 계산 문제 출제를 즉시 우회하고 개념 이해형 문제로 대체하십시오.

${LATEX_PROMPT_INSTRUCTIONS}
${GENERATION_STANDARDS}
${ENGINEERING_STANDARDS}
4. 반드시 추가 텍스트 없이 순수 JSON 배열만 반환하십시오.

[JSON 포맷]:
[
  {
    "type": "주관식",
    "subtype": "개요",
    "topic_title": "이 문제의 출제 근거가 되는 토픽 목록 내의 정확한 토픽명",
    "question": "질문 내용",
    "answer": "3~5줄 내외의 깊이 있고 전문적인 서술형 개요 및 개념 설명 모범답안\\n\\n💡 **직관적 의미**: 핵심 거동의 직관적 의미 1~2문장",
    "concept": "핵심 개념 1줄 요약"
  },
  {
    "type": "객관식",
    "topic_title": "이 문제의 출제 근거가 되는 토픽 목록 내의 정확한 토픽명",
    "question": "공학적 현상 분석 질문",
    "tableData": null,
    "explanation": "이유와 오답 정밀 해설\n\n💡 **직관적 의미**: 정답의 핵심 직관적 설명 1~2문장\n\n📚 참조 문헌(Standards & Literature): [🏛️ 국가건설기준(KCSC)] 또는 [원보고서]에 실제 KDS/KCS 코드가 명시된 경우에만 해당 정식 코드를 표기하고, 제공되지 않은 경우 절대로 가짜 KDS/KCS 코드 번호를 임의 창작하지 말고 '원보고서 본문 및 지반공학 표준 이론'으로만 표기할 것",
    "options": ["보기1", "보기2", "보기3", "보기4"],
    "answer": "보기1",
    "correctIndex": 0
  }
] (※ 만약 표가 필요한 질문이라면 "tableData": {"headers": ["구분", "비교대상 A", "비교대상 B"], "rows": [["항목 1", "내용 A", "내용 B"]]} 처럼 구조화된 표 객체를 작성하고, 그렇지 않은 일반 질문이면 "tableData": null 로 설정하십시오.)
`;
      try {
        console.log(`[종합평가 추가 생성] (${i + 1}/${TOTAL_BATCHES}) 회차 프롬프트 전송 시작...`);
        const batchMeta = {};
        const rawText = await callLLMWithFailover(null, batchPrompt, null, 'question', { temperature: 1.0, stage: 'question', preferredModel: resolveStageModel('question', { stage: 'question', stageModels: req.body?.stageModels, preferredModel: (req.body && req.body.preferredModel) || req.query.preferredModel }), hybridRole: 'deep', metaOut: batchMeta });
        let text = rawText.trim();
        if (text.startsWith('```')) {
          text = text.replace(/^```json/, '').replace(/^```/, '').replace(/```$/, '').trim();
        }

        let batchQuestions = null;
        try {
          batchQuestions = parseLlmJson(sanitizeJsonControlChars(text));
        } catch {
          batchQuestions = extractJsonArray(rawText);
        }

        if (batchQuestions && Array.isArray(batchQuestions)) {
          aggregatedAiQuestions.push(...batchQuestions.map(item => (item && typeof item === 'object' ? { ...item, modelUsed: item.modelUsed || batchMeta.modelUsed || null } : item)));
          console.log(`[종합평가 추가 배치 성공] (${i + 1}/${TOTAL_BATCHES}) 회차 완료. 누적 문항 수: ${aggregatedAiQuestions.length}`);
        }

        if (i < TOTAL_BATCHES - 1) {
          await sleep(1200);
        }
      } catch (batchError) {
        console.warn(`[추가 배치 조회 경고] ${i + 1}회차 생성 중 에러 발생:`, batchError.message);
      }
    }

    // Do not inject hardcoded consolidation fallback questions when AI generation returns empty

    const topicMap = {};
    topics.forEach(t => {
      topicMap[t.title.toLowerCase().trim()] = t.id;
    });

    const cleanedQuestions = aggregatedAiQuestions.map(q => {
      let topicId = q.topic_id || null;
      if (q.topic_title && typeof q.topic_title === 'string') {
        const cleanedTitle = q.topic_title.toLowerCase().trim();
        if (topicMap[cleanedTitle]) {
          topicId = topicMap[cleanedTitle];
        } else {
          const matchedKey = Object.keys(topicMap).find(k => k.includes(cleanedTitle) || cleanedTitle.includes(k));
          if (matchedKey) topicId = topicMap[matchedKey];
        }
      }
      const qText = String(q.question || '');
      if (!topicId && topics.length > 0) {
        const matchedTopic = topics.find(t => {
          const tTitle = t.title || '';
          const tKeywords = t.keywords || '';
          return (tTitle && qText.includes(tTitle)) || 
                 (tKeywords && tKeywords.split(',').some(k => qText.includes(k.trim())));
        });
        topicId = matchedTopic ? matchedTopic.id : topics[Math.floor(Math.random() * topics.length)].id;
      }
      return {
        type: q.type || "객관식",
        subtype: q.subtype || null,
        question: cleanQuizQuestion(qText),
        tableData: q.tableData || null,
        options: q.options || [],
        answer: q.answer,
        explanation: q.explanation || '',
        concept: q.concept || '',
        flowchartIntuitive: q.flowchartIntuitive || null,
        topic_id: topicId,
        ...(q.modelUsed ? { modelUsed: q.modelUsed } : {})
      };
    });

    const healedFinalQuestions = cleanedQuestions.map(q => healQuizQuestionObject(q));
    
    // Combine 2 custom questions and 8 AI questions
    const finalQuestions = [...customSubjs, ...healedFinalQuestions];

    // Fisher-Yates shuffle the final 10 questions to perfectly mix them
    for (let i = finalQuestions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [finalQuestions[i], finalQuestions[j]] = [finalQuestions[j], finalQuestions[i]];
    }

    const validatedFinalQuestions = await Promise.all(
      finalQuestions.map(async (q) => {
        const matchedTopic = topics.find(t => t.id === Number(q.topic_id));
        const title = matchedTopic ? matchedTopic.title : '';
        const keywords = matchedTopic ? matchedTopic.keywords : '';
        const text = matchedTopic ? (topicTextMap[matchedTopic.id] || '') : '';
        const res = await validateAndHealQuestion(q, callLLMWithFailover, title, keywords, text);
        return healQuizQuestionObject(res);
      })
    );

    res.json({ questions: validatedFinalQuestions });

  } catch (err) {
    console.error('Exam additional route error:', err);
    res.status(500).json({ error: err.message || '서버 오류가 발생했습니다.' });
  } finally {
    if (progressTimer) clearInterval(progressTimer);
    if (progressId) {
      updateProgress(progressId, 3, '3단계: 추가 문제 출제 및 검증 완료!', 100);
    }
  }
});

// POST /api/exam/detailed-answer
router.post('/exam/detailed-answer', async (req, res) => {
  const progressId = req.body.progressId || req.query.progressId;
  const preferredModel = resolveStageModel('tutor', { stage: 'tutor', stageModels: req.body?.stageModels, preferredModel: (req.body && req.body.preferredModel) || req.query.preferredModel });
  const localCallLLM = (sys, prompt, img, scenario, opts) => 
    callLLMWithFailover(sys, prompt, img, scenario, { ...opts, stage: 'tutor', preferredModel, progressId });

  let progressTimer = null;
  if (progressId) {
    progressTimer = startBackendProgressTimer(progressId, 1, '1단계: AI 심층 해설 생성 중...', 90, 800, 5);
  }

  try {
    const { question, answer, topicId, topicTitle, category } = req.body;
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

    const gQuery = `${topicTitle || ''} ${question || ''} ${answer || ''}`.trim();
    const { groundingBlock } = await fetchStandardGrounding(gQuery, {
      topicId,
      category,
      maxChars: 4500,
      logTag: 'detailed-answer'
    });

    const prompt = `
당신은 대한민국 국가기술자격 기술사 시험 출제위원 및 최고 권위자입니다.
수험생이 종합평가를 풀던 중 다음 문제에 대해 '답안 전문보기(심층 해설)'를 요청했습니다.
${groundingBlock ? `\n[🔍 공학 표준 근거 자료 (원보고서 · KCSC 국가건설기준 · Wikipedia)]:\n${groundingBlock}\n` : ''}
[문제]: ${question}
[기존 간략 정답/해설]: ${answer || '없음'}

위 내용과 제공된 [공학 표준 근거 자료]를 바탕으로, 이 문제와 관련된 기술적 배경, 핵심 메커니즘, 그리고 실무적 시사점을 포함하여 완벽한 기술사 모범 답안(또는 심층 해설)을 작성해 주십시오.
다음 규칙을 엄격히 따르십시오:
1. 보기 편한 Markdown 형식(적절한 굵은 글씨, 글머리 기호 등)을 사용하되, 마크다운 코드블록(\`\`\`markdown)으로 전체를 감싸지 말고 바로 텍스트로 출력하십시오.
2. 제공된 [공학 표준 근거 자료]에 명시된 공식·수치·기준을 최우선으로 준수하며, 존재하지 않는 가상의 공식이나 허위 KDS 번호를 날조하지 마십시오.

${ENGINEERING_STANDARDS}
${LATEX_CHAT_PROMPT_INSTRUCTIONS}
`;

    try {
      const responseText = await localCallLLM(null, prompt);
      const healedText = healLatexFormulas(responseText.trim()); // 대화 수식 정정 결합
      if (progressId) {
        updateProgress(progressId, 1, '1단계: 해설 생성 완료!', 100);
      }
      res.json({ text: healedText });
    } catch (err) {
      console.error('Detailed answer route error:', err);
      if (progressId) {
        updateProgress(progressId, 1, '오류 발생으로 해설 생성 실패', 100);
      }
      res.status(500).json({ error: err.message || '서버 오류가 발생했습니다.' });
    }
  } catch (err) {
    console.error('Detailed answer route error:', err);
    if (progressId) {
      updateProgress(progressId, 1, '오류 발생으로 해설 생성 실패', 100);
    }
    res.status(500).json({ error: '서버 오류가 발생했습니다.' });
  } finally {
    if (progressTimer) clearInterval(progressTimer);
  }
});

// DELETE /api/session/exam
router.delete('/session/exam', async (req, res) => {
  try {
    await dbQuery.run('DELETE FROM app_session WHERE key = ?', ['exam_session']);
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/session/exam error:', err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
