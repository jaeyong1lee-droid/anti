import express from 'express';
import { dbQuery } from '../database.js';
import { saveSessionValue, callLLMWithFailover, getMatchingTopicContent, globalAllowGradingFallback, resolveStageModel } from '../services/aiService.js';
import { 
  loadAllPastExamQuestions,
  getActiveLockscreenAssignment,
  selectActiveLockscreenAssignment,
  updateActiveLockscreenAnswer,
  getRecentLockscreenSubmissions,
  saveRecentLockscreenSubmission
} from '../services/pastExamService.js';
import { gradeSubjective, getOrGenerateVerifiedModelAnswer, GRADING_STANDARDS, gradingStandardsList } from '../plugins/gradingPlugin.js';
import { ENGINEERING_STANDARDS, engineeringStandardsList } from '../plugins/engineeringStandards.js';
import { healLatexFormulas } from '../utils/latexUtils.js';
import { getWikipediaKnowledge } from '../services/wikipediaService.js';
import { getKcscVerificationContext } from '../services/kcscService.js';

const router = express.Router();

function getResolvedLockscreenPreferredModel(req, stage = 'grading') {
  return resolveStageModel(stage, {
    stage,
    stageModels: req?.body?.stageModels,
    preferredModel: req && (req.body?.preferredModel || req.query?.preferredModel)
  });
}

function getResolvedAllowGradingFallback(req) {
  return (req && typeof req.body?.allowGradingFallback === 'boolean')
    ? req.body.allowGradingFallback
    : globalAllowGradingFallback;
}

function getCallLLM(req, defaultStage = 'grading') {
  const progressId = req && (req.query?.progressId || req.body?.progressId);
  const allowGradingFallback = getResolvedAllowGradingFallback(req);
  return (sys, prompt, img, scenario, opts) => {
    const stage = (opts && opts.stage) || defaultStage;
    const resolvedModel = getResolvedLockscreenPreferredModel(req, stage);
    return callLLMWithFailover(sys, prompt, img, scenario, {
      ...opts,
      stage,
      preferredModel: (opts && typeof opts.preferredModel === 'string' && opts.preferredModel.trim())
        ? opts.preferredModel.trim()
        : resolvedModel,
      allowFallback: (opts && typeof opts.allowFallback === 'boolean')
        ? opts.allowFallback
        : (stage === 'grading' ? allowGradingFallback : undefined),
      progressId
    });
  };
}

// In-memory Grounding LRU Cache + Single-Flight Coalescing for Lockscreen Questions
const LOCKSCREEN_GROUNDING_CACHE_MAX = 200;
const LOCKSCREEN_GROUNDING_TTL_MS = 30 * 60 * 1000;
export const lockscreenGroundingCache = new Map();
const singleFlightGroundingMap = new Map();

export async function getCachedLockscreenGrounding(questionText) {
  const key = (questionText || '').trim();
  if (!key) return { wikiGrounding: '', kcscContext: '', topicGrounding: '' };
  const cached = lockscreenGroundingCache.get(key);
  if (cached && (Date.now() - cached.cachedAt) < LOCKSCREEN_GROUNDING_TTL_MS) {
    lockscreenGroundingCache.delete(key);
    lockscreenGroundingCache.set(key, cached);
    return cached.data;
  }
  if (cached) lockscreenGroundingCache.delete(key);
  if (singleFlightGroundingMap.has(key)) {
    return await singleFlightGroundingMap.get(key);
  }
  const flight = (async () => {
    let wikiGrounding = '';
    let kcscContext = '';
    let topicGrounding = '';
    try {
      const [wRes, kRes, tRes] = await Promise.allSettled([
        getWikipediaKnowledge(key),
        getKcscVerificationContext(key),
        getMatchingTopicContent(key, null, 5000)
      ]);
      if (wRes.status === 'fulfilled') wikiGrounding = wRes.value || '';
      if (kRes.status === 'fulfilled') kcscContext = kRes.value || '';
      if (tRes.status === 'fulfilled') topicGrounding = tRes.value || '';
    } catch (gErr) {
      console.warn('[lockscreenRoutes] Grounding lookup error:', gErr.message);
    }
    const data = { wikiGrounding, kcscContext, topicGrounding };
    if (lockscreenGroundingCache.size >= LOCKSCREEN_GROUNDING_CACHE_MAX) {
      const oldest = lockscreenGroundingCache.keys().next().value;
      if (oldest !== undefined) lockscreenGroundingCache.delete(oldest);
    }
    lockscreenGroundingCache.set(key, { data, cachedAt: Date.now() });
    return data;
  })();
  singleFlightGroundingMap.set(key, flight);
  try {
    return await flight;
  } finally {
    singleFlightGroundingMap.delete(key);
  }
}

function buildLockscreenExplanation(questionText, topicGrounding) {
  return `본 문제는 대한민국 토질및기초기술사 제1교시 10점 만점 단답/서술형 문항입니다.
문항: "${questionText}"
채점관 평가 수칙:
1. 사용자가 문제 제목이나 제시된 단어를 단순히 되묻거나(예: '?'), 문제 단어만 앵무새처럼 반복한 경우 반드시 0점~1점으로 엄격히 오답 처리하십시오.
2. 1교시 기술사 문제에 걸맞게 해당 토픽의 정의(개념), 발생 메커니즘(원인 및 지반 거동 특성), 관련 공식(해당 토픽에 수식이 본질적으로 존재하는 경우), 판정 기준/설계 고려사항 중 유효한 공학적 설명이 실질적으로 포함되어 있는지를 엄격하게 평가하십시오.
3. 고도화된 완성형 모범 답안(suggestedModelAnswer)에는 개념의 정의, 공학적 메커니즘(해당 토픽에 본질적 수식이 존재하는 경우에만 정확한 LaTeX 수식을 포함하며, 무관한 타 공법 수식 환각은 절대 금지), 그리고 실무/판정 기준을 체계적으로 서술하십시오.${topicGrounding ? `\n\n${topicGrounding}` : ''}`;
}

export async function prewarmLockscreenQuestion(question, req = null) {
  const questionText = typeof question === 'string' ? question : (question?.question || question?.fullTitle || '');
  if (!questionText || !questionText.trim()) return null;
  const sessionInfo = question?.sessionName || '';
  const numberInfo = question?.number ? `${question.number}번` : '';
  const dynamicGradingStandards = gradingStandardsList && gradingStandardsList.length > 0
    ? gradingStandardsList.map(s => s.content).join('\n\n')
    : GRADING_STANDARDS;
  const dynamicEngineeringStandards = engineeringStandardsList && engineeringStandardsList.length > 0
    ? engineeringStandardsList.map(s => s.content).join('\n\n')
    : ENGINEERING_STANDARDS;
  const callLLM = getCallLLM(req);
  const preferredModel = getResolvedLockscreenPreferredModel(req);
  const { wikiGrounding, kcscContext, topicGrounding } = await getCachedLockscreenGrounding(questionText);
  return await getOrGenerateVerifiedModelAnswer({
    question: `[토질및기초기술사 기출문제 ${sessionInfo} 제1교시 ${numberInfo}] ${questionText}`,
    correctAnswer: '',
    rowHeader: sessionInfo || '기술사 기출문제',
    colHeader: '기술사 제1교시 단답/서술형 (10점 만점)',
    explanation: buildLockscreenExplanation(questionText, topicGrounding),
    category: '일반',
    callLLMWithFailover: callLLM,
    gradingStandards: dynamicGradingStandards,
    engineeringStandards: dynamicEngineeringStandards,
    kcscContext,
    wikiGrounding,
    preferredModel,
    allowGradingFallback: getResolvedAllowGradingFallback(req)
  });
}

// GET /api/lockscreen/recent -> Return recent 10 lockscreen questions with submissions & grades
router.get('/recent', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const list = await getRecentLockscreenSubmissions();
    res.json({ success: true, count: list.length, recent: list });
  } catch (err) {
    console.error('GET /api/lockscreen/recent error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lockscreen/random -> Retrieve synchronized active lockscreen assignment with LOCK{YYMMDD}_{seq} ID
router.get('/random', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

    const forceNew = req.query.forceNew === 'true' || req.query.force === 'true';
    const assignment = await getActiveLockscreenAssignment(forceNew);
    if (assignment?.question && !assignment?.gradingResult) {
      prewarmLockscreenQuestion(assignment.question, req).catch((err) => {
        console.warn('[lockscreenRoutes] Prewarm failed:', err?.message || err);
      });
    }
    return res.json({ 
      success: true, 
      question: assignment.question,
      assignment 
    });
  } catch (err) {
    console.error('GET /api/lockscreen/random error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lockscreen/sync -> Backward-compatible endpoint returning synchronized assignment
router.get('/sync', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

    const assignment = await getActiveLockscreenAssignment(false);
    return res.json({ success: true, question: assignment.question, assignment, questions: [assignment.question] });
  } catch (err) {
    console.error('GET /api/lockscreen/sync error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lockscreen/active -> Real-time sync of answer / grading result across PC & mobile
router.post('/active', async (req, res) => {
  try {
    const { userAnswer, gradingResult, hint, question } = req.body;
    const updated = await updateActiveLockscreenAnswer(userAnswer, gradingResult, hint, question);
    if (question && (userAnswer || gradingResult)) {
      saveRecentLockscreenSubmission({
        question,
        userAnswer: userAnswer || '',
        gradingResult: gradingResult || null,
        hint: hint || ''
      }).catch((err) => {
        console.warn('[lockscreenRoutes] Cache update failed:', err?.message || err);
      });
    }
    res.json({ success: true, assignment: updated });
  } catch (err) {
    console.error('POST /api/lockscreen/active error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lockscreen/select -> Set a selected/previous question as the active lockscreen assignment
router.post('/select', async (req, res) => {
  try {
    const { question, userAnswer, gradingResult, hint } = req.body;
    if (!question) {
      return res.status(400).json({ success: false, error: 'Question is required' });
    }
    const assignment = await selectActiveLockscreenAssignment(question, userAnswer, gradingResult, hint);
    res.json({ success: true, assignment });
  } catch (err) {
    console.error('POST /api/lockscreen/select error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lockscreen/pool -> Return list of all available past exam questions
router.get('/pool', async (req, res) => {
  try {
    const all = await loadAllPastExamQuestions();
    res.json({ success: true, total: all.length, pool: all });
  } catch (err) {
    console.error('GET /api/lockscreen/pool error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lockscreen/prewarm -> Pre-warm Grounding + Phase 1 Model Answer in background while user types answer
router.post('/prewarm', async (req, res) => {
  try {
    const { question } = req.body || {};
    if (!question) {
      return res.json({ success: false });
    }
    const prewarmed = await prewarmLockscreenQuestion(question, req);
    return res.json({
      success: true,
      cacheStatus: prewarmed?.cacheStatus || 'prewarmed'
    });
  } catch (err) {
    return res.json({ success: false, error: err.message });
  }
});

// POST /api/lockscreen/hint -> Generate intuitive, easy-to-understand explanation & hint for lockscreen past exam question
router.post('/hint', async (req, res) => {
  try {
    const { question, questionText } = req.body;
    const text = questionText || (typeof question === 'string' ? question : (question?.question || question?.fullTitle || ''));
    if (!text || !text.trim()) {
      return res.status(400).json({ success: false, error: '문제 정보가 제공되지 않았습니다.' });
    }

    const sessionInfo = question?.sessionName || '';
    const numberInfo = question?.number ? `${question.number}번` : '';

    const dynamicEngineeringStandards = engineeringStandardsList && engineeringStandardsList.length > 0
      ? engineeringStandardsList.map(s => s.content).join('\n\n')
      : ENGINEERING_STANDARDS;

    const callLLM = getCallLLM(req);

    let wikiGrounding = '';
    let kcscContext = '';
    let topicGrounding = '';
    try {
      const [wRes, kRes, tRes] = await Promise.allSettled([
        getWikipediaKnowledge(text),
        getKcscVerificationContext(text),
        getMatchingTopicContent(text, null, 5000)
      ]);
      if (wRes.status === 'fulfilled') wikiGrounding = wRes.value || '';
      if (kRes.status === 'fulfilled') kcscContext = kRes.value || '';
      if (tRes.status === 'fulfilled') topicGrounding = tRes.value || '';
    } catch (gErr) {
      console.warn('[lockscreenRoutes/hint] Grounding lookup error:', gErr.message);
    }

    const groundingBlock = [topicGrounding, wikiGrounding, kcscContext].filter(Boolean).join('\n\n');

    const systemInstruction = `당신은 대한민국 최고의 토목/지반공학 기술사 전문 튜터입니다.
수험생이 풀고 있는 기술사 1교시 단답형 기출문제에 대해 **비전공자나 초보자도 한눈에 직관적으로 이해할 수 있도록 '아주 쉽고 명쾌한 설명과 핵심 힌트'**를 제공해 주십시오.

[힌트 작성 지침]:
1. **아주 쉬운 직관적 개념 설명**: 어려운 전문용어만 나열하지 말고, 일상생활의 친숙한 비유나 직관적인 물리 현상으로 문제의 본질(개념)을 아주 쉽게 설명해 주십시오.
2. **답안 작성 착안점(핵심 키워드 힌트)**: 답안에 반드시 포함해야 할 핵심 포인트(1. 정의의 핵심, 2. 발생 메커니즘/원인, 3. 주요 공식이나 판단 기준)에 대한 결정적 힌트를 짚어 주십시오.
3. **스스로 풀도록 유도**: 완성된 전체 모범답안을 그대로 나열하지 말고, 수험생이 무릎을 탁 치며 스스로 답안을 적을 수 있도록 가이드해 주십시오.
4. **분량 및 톤앤매너**: 3~5문장 내외로 명확하고 깔끔하게 작성하며, 친절하고 든든한 튜터의 말투를 사용하십시오.
5. 수식이 필요한 경우 LaTeX($...$) 문법을 올바르게 사용하십시오.
${dynamicEngineeringStandards}`;

    const userPrompt = `${groundingBlock ? `${groundingBlock}\n\n` : ''}다음 기술사 기출문제에 대해 아주 쉽고 직관적인 힌트와 핵심 설명을 작성해 주십시오:

[문제]
${sessionInfo ? `[${sessionInfo} ${numberInfo}] ` : ''}${text}`;

    const responseText = await callLLM(systemInstruction, userPrompt, null, 'general', { stage: 'tutor' });
    const healedText = typeof healLatexFormulas === 'function' ? healLatexFormulas(responseText) : responseText;

    res.json({
      success: true,
      hint: healedText,
      wikiGrounding,
      kcscGrounding: kcscContext,
      topicGrounding
    });
  } catch (err) {
    console.error('POST /api/lockscreen/hint error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lockscreen/grade -> Grade user subjective answer using AI grading plugin
router.post('/grade', async (req, res) => {
  try {
    const { question, userAnswer, questionId } = req.body;
    if (!userAnswer || !userAnswer.trim()) {
      return res.json({
        success: true,
        result: {
          isCorrect: false,
          score: 0,
          reason: '답안이 입력되지 않았습니다.',
          suggestedModelAnswer: '문제를 읽고 핵심 공학적 원리와 기준을 작성해 주십시오.'
        }
      });
    }

    const questionText = typeof question === 'string' ? question : (question?.question || question?.fullTitle || '');
    const sessionInfo = question?.sessionName || '';
    const numberInfo = question?.number ? `${question.number}번` : '';

    const dynamicGradingStandards = gradingStandardsList && gradingStandardsList.length > 0
      ? gradingStandardsList.map(s => s.content).join('\n\n')
      : GRADING_STANDARDS;
    const dynamicEngineeringStandards = engineeringStandardsList && engineeringStandardsList.length > 0
      ? engineeringStandardsList.map(s => s.content).join('\n\n')
      : ENGINEERING_STANDARDS;

    const callLLM = getCallLLM(req);

    const { wikiGrounding, kcscContext, topicGrounding } = await getCachedLockscreenGrounding(questionText);
    const preferredModel = getResolvedLockscreenPreferredModel(req);
    const existingModelAnswer = req.body?.existingModelAnswer || '';
    const requestDeadlineAt = Date.now() + 38000;

    const gradingResult = await gradeSubjective({
      question: `[토질및기초기술사 기출문제 ${sessionInfo} 제1교시 ${numberInfo}] ${questionText}`,
      correctAnswer: '',
      existingModelAnswer,
      userAnswer: userAnswer.trim(),
      rowHeader: sessionInfo || '기술사 기출문제',
      colHeader: '기술사 제1교시 단답/서술형 (10점 만점)',
      explanation: buildLockscreenExplanation(questionText, topicGrounding),
      category: '일반',
      callLLMWithFailover: callLLM,
      gradingStandards: dynamicGradingStandards,
      engineeringStandards: dynamicEngineeringStandards,
      kcscContext,
      wikiGrounding,
      preferredModel,
      allowGradingFallback: getResolvedAllowGradingFallback(req),
      deadlineAt: requestDeadlineAt
    });

    if (gradingResult) {
      if (gradingResult.suggestedModelAnswer) {
        let ans = (gradingResult.suggestedModelAnswer || '').trim();
        // Unwrap JSON if present (handles suggestedModelAnswer, suggestgedModelAnswer, modelAnswer, etc.)
        if (ans.startsWith('{') || ans.includes('suggestedModelAnswer') || ans.includes('suggestgedModelAnswer') || ans.includes('"answer"')) {
          const match = ans.match(/"(?:suggestedModelAnswer|suggestgedModelAnswer|modelAnswer|answer|response|content)"\s*:\s*"([\s\S]*?)"\s*(?:,\s*"|\}$)/i);
          if (match && match[1]) {
            ans = match[1]
              .replace(/\\"/g, '"')
              .replace(/(?:\\r\\n|\\n(?!u\b|abla|eq\b|eg\b|otin|geq|leq|sim|cong|parallel|oindent|ot\b|ewline))/g, '\n')
              .trim();
          }
        }
        ans = ans.replace(/([^\n])\s*(💡\s*(?:\*\*)?직관적\s*의미(?:\*\*)?\s*[:：])/g, '$1\n\n$2');
        if (typeof healLatexFormulas === 'function') {
          ans = healLatexFormulas(ans);
        }
        gradingResult.suggestedModelAnswer = ans;
      }
      if (gradingResult.reason && typeof healLatexFormulas === 'function') {
        gradingResult.reason = healLatexFormulas(gradingResult.reason);
      }
    }

    // 🚨 gradingUnavailable일 경우 DB에 임시 실패 상태를 동기화/저장하지 않음
    if (gradingResult && !gradingResult.gradingUnavailable) {
      // Synchronize grading result across all devices only for this specific question
      updateActiveLockscreenAnswer(userAnswer.trim(), gradingResult, '', question).catch(err => {
        console.warn('Failed to update active lockscreen assignment answer:', err);
      });

      // Save to recent questions list
      if (question) {
        saveRecentLockscreenSubmission({
          question: typeof question === 'object' ? question : { question: questionText },
          userAnswer: userAnswer.trim(),
          gradingResult,
          hint: ''
        }).catch(err => {
          console.warn('Failed to save recent lockscreen submission:', err);
        });
      }
    }

    res.json({
      success: true,
      result: gradingResult,
      wikiGrounding,
      kcscGrounding: kcscContext,
      topicGrounding
    });
  } catch (err) {
    console.error('POST /api/lockscreen/grade error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lockscreen/solve -> Mark question as completed and advance to next assignment
router.post('/solve', async (req, res) => {
  try {
    const { id, question, userAnswer, gradingResult, hint } = req.body;

    const isSolved = gradingResult && typeof gradingResult.score === 'number' && !(gradingResult.score === 0 && gradingResult.reason?.includes('입력되지 않았습니다'));

    if (id && isSolved) {
      let history = {};
      try {
        const historyRow = await dbQuery.get("SELECT value FROM app_session WHERE key = 'lockscreen_past_exam_history'");
        if (historyRow && historyRow.value) {
          history = JSON.parse(historyRow.value) || {};
        }
      } catch (e) {
        console.warn('Failed to parse lockscreen past exam history:', e);
      }
      history[id] = Date.now();
      await saveSessionValue('lockscreen_past_exam_history', JSON.stringify(history));
    }

    if (question && isSolved) {
      await saveRecentLockscreenSubmission({
        question,
        userAnswer: userAnswer || '',
        gradingResult: gradingResult || null,
        hint: hint || ''
      }).catch((err) => {
        console.warn('[lockscreenRoutes] Cache save failed:', err?.message || err);
      });
    }

    // Only if solved AND it matches the currently active assignment, advance to next lockscreen assignment
    let nextAssignment;
    if (isSolved) {
      const updated = await updateActiveLockscreenAnswer(userAnswer || '', gradingResult, hint || '', question).catch(() => null);
      nextAssignment = await getActiveLockscreenAssignment(Boolean(updated));
    } else {
      nextAssignment = await getActiveLockscreenAssignment(false);
    }

    res.json({ success: true, nextAssignment });
  } catch (err) {
    console.error('POST /api/lockscreen/solve error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
