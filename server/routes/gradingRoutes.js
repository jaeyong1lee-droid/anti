import express from 'express';
import { dbQuery } from '../database.js';
import { callLLMWithFailover, getMatchingTopicContent, startBackendProgressTimer, stopBackendProgressTimer, globalAllowGradingFallback, resolveStageModel } from '../services/aiService.js';
import { parseLlmJson } from '../utils/latexUtils.js';
import { gradeSubjective, GRADING_STANDARDS, gradingStandardsList } from '../plugins/gradingPlugin.js';
import { ENGINEERING_STANDARDS, standardsList as engineeringStandardsList } from '../plugins/engineeringStandards.js';
import { getKcscVerificationContext } from '../services/kcscService.js';
import { getWikipediaKnowledge } from '../services/wikipediaService.js';
import { fetchStandardGrounding } from '../services/groundingService.js';
import { verifyQuote, detectMultipleCandidates, verifyGroundedGradingResult, buildFactDossier } from '../services/quoteVerifierService.js';


const router = express.Router();








// POST /api/grade-subjective -> AI Subjective Grading
router.post('/grade-subjective', async (req, res) => {
  const { question, correctAnswer, userAnswer, rowHeader, colHeader, explanation, category, temperature, isReevaluation } = req.body;
  const progressId = req.body.progressId || req.query.progressId;
  const suppressSharedProgress = Boolean(req.body?.suppressSharedProgress || req.body?.isBatchCell);
  const resolvedGradingModel = resolveStageModel('grading', {
    stage: 'grading',
    stageModels: req.body?.stageModels,
    preferredModel: req.body?.preferredModel || req.query?.preferredModel
  });
  const allowGradingFallback = (typeof req.body?.allowGradingFallback === 'boolean')
    ? req.body.allowGradingFallback
    : globalAllowGradingFallback;
  const isReeval = !!isReevaluation || (typeof temperature === 'number' && temperature > 0.75);

  const dynamicGradingStandards = gradingStandardsList && gradingStandardsList.length > 0
    ? gradingStandardsList.map(s => s.content).join('\n\n')
    : GRADING_STANDARDS;
  const dynamicEngineeringStandards = engineeringStandardsList && engineeringStandardsList.length > 0
    ? engineeringStandardsList.map(s => s.content).join('\n\n')
    : ENGINEERING_STANDARDS;

  let progressTimer = null;
  if (progressId && !suppressSharedProgress) {
    const modelUpper = resolvedGradingModel.toUpperCase();
    progressTimer = startBackendProgressTimer(progressId, 1, `1단계: ${modelUpper} 엔진으로 제출 답안 채점 중...`, 85, 800, 4);
  }

  const requestDeadlineAt = Date.now() + 38000;
  const localCallLLM = (sys, prompt, img, scenario, opts) => {
    const targetTemp = typeof temperature === 'number' ? temperature : 0.2;
    const finalTemp = (opts && typeof opts.temperature === 'number') ? opts.temperature : targetTemp;
    return callLLMWithFailover(sys, prompt, img, scenario, {
      ...opts,
      stage: 'grading',
      preferredModel: (opts && typeof opts.preferredModel === 'string' && opts.preferredModel.trim())
        ? opts.preferredModel.trim()
        : resolvedGradingModel,
      allowFallback: (opts && typeof opts.allowFallback === 'boolean') ? opts.allowFallback : allowGradingFallback,
      temperature: finalTemp,
      deadlineAt: opts?.deadlineAt || requestDeadlineAt,
      progressId: suppressSharedProgress ? null : progressId,
      skipProgressUpdate: suppressSharedProgress
    });
  };

  let attempt = 0;
  const maxAttempts = 2;
  let delay = 300;
  let lastError = null;

  let activeExplanation = explanation || '';
  const topicId = req.body.topicId || req.body.topic_id;
  let topicGrounding = '';
  let kcscContext = '';
  let wikiGrounding = '';

  try {
    const searchQuery = `${question || ''} ${rowHeader || ''} ${activeExplanation ? activeExplanation.substring(0, 300) : ''}`.trim();
    const [topicRes, kcscRes, wikiRes] = await Promise.allSettled([
      getMatchingTopicContent(`${question || ''} ${rowHeader || ''}`, topicId, 5000),
      getKcscVerificationContext(searchQuery, category),
      getWikipediaKnowledge(searchQuery)
    ]);
    if (topicRes.status === 'fulfilled' && topicRes.value) {
      topicGrounding = topicRes.value;
      if (!activeExplanation) {
        activeExplanation = topicGrounding;
      } else if (!activeExplanation.includes(topicGrounding.substring(0, 80))) {
        activeExplanation = `${activeExplanation}\n\n${topicGrounding}`;
      }
    }
    if (kcscRes.status === 'fulfilled') kcscContext = kcscRes.value || '';
    if (wikiRes.status === 'fulfilled') wikiGrounding = wikiRes.value || '';
  } catch (searchErr) {
    console.warn('[gradingRoutes] Verification, wiki & topic context warning:', searchErr.message);
  }

  try {
    while (attempt < maxAttempts) {
      try {
        const result = await gradeSubjective({
          question,
          correctAnswer,
          userAnswer,
          rowHeader,
          colHeader,
          explanation: activeExplanation,
          category,
          callLLMWithFailover: localCallLLM,
          gradingStandards: dynamicGradingStandards,
          engineeringStandards: dynamicEngineeringStandards,
          isReevaluation: isReeval,
          kcscContext,
          wikiGrounding,
          preferredModel: resolvedGradingModel,
          allowGradingFallback,
          deadlineAt: requestDeadlineAt
        });
        if (progressId && !suppressSharedProgress) {
          stopBackendProgressTimer(progressId, 90, '1단계: 제출 답안 AI 정밀 분석 완료', true, progressTimer);
        } else if (progressTimer) {
          clearInterval(progressTimer);
        }
        return res.json({
          ...result,
          wikiGrounding,
          kcscGrounding: kcscContext,
          topicGrounding
        });
      } catch (err) {
        lastError = err;
        attempt++;
        const remainingMs = requestDeadlineAt - Date.now();
        if (attempt < maxAttempts && remainingMs >= 12000) {
          console.warn(`[AI grading retry] Attempt ${attempt} failed (${remainingMs}ms left). Retrying...`, err.message);
          await new Promise(resolve => setTimeout(resolve, delay));
          delay *= 2;
        } else {
          if (attempt < maxAttempts) {
            console.warn(`[AI grading retry skipped] Remaining budget ${remainingMs}ms < 12000ms:`, err.message);
          }
          break;
        }
      }
    }

    const normalize = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, '');
    const localCorrect = normalize(userAnswer) === normalize(correctAnswer);
    if (progressId && !suppressSharedProgress) {
      stopBackendProgressTimer(progressId, 90, '1단계: 답안 비교 완료 (로컬)', true, progressTimer);
    } else if (progressTimer) {
      clearInterval(progressTimer);
    }
    res.json({
      isCorrect: localCorrect,
      score: localCorrect ? 10 : null,
      isError: !localCorrect,
      modelRequested: resolvedGradingModel,
      modelUsed: null,
      failoverOccurred: false,
      reason: localCorrect 
        ? '로컬 단순 비교로 정답 판정' 
        : 'AI 채점 일시 지연 (재평가 버튼을 눌러주세요)',
      wikiGrounding,
      kcscGrounding: kcscContext,
      topicGrounding
    });
  } catch (outerErr) {
    console.error('Outer AI grading error:', outerErr);
    res.status(500).json({ error: '서버 오류로 채점을 수행하지 못했습니다.' });
  }
});

// POST /api/verify-grounding -> NotebookLM 방식 원문 1:1 인용 검증기 (Option B - Mobile/Cloud Native)
router.post('/verify-grounding', async (req, res) => {
  try {
    const {
      quote = '',
      targetText = '',
      question = '',
      correctAnswer = '',
      explanation = '',
      topicId = null,
      category = ''
    } = req.body || {};

    const searchQuery = `${question || ''} ${quote || targetText || ''}`.trim();
    const [topicRes, kcscRes, wikiRes] = await Promise.allSettled([
      topicId ? getMatchingTopicContent(searchQuery, topicId, 5000) : Promise.resolve(''),
      getKcscVerificationContext(searchQuery, category),
      getWikipediaKnowledge(searchQuery)
    ]);

    const topicGrounding = topicRes.status === 'fulfilled' ? (topicRes.value || '') : '';
    const kcscContext = kcscRes.status === 'fulfilled' ? (kcscRes.value || '') : '';
    const wikiGrounding = wikiRes.status === 'fulfilled' ? (wikiRes.value || '') : '';
    const combinedExplanation = [explanation, topicGrounding].filter(Boolean).join('\n\n');

    const dossier = buildFactDossier({
      explanation: combinedExplanation,
      kcscContext,
      wikiGrounding
    });

    const directQuoteCheck = quote ? verifyQuote(quote, dossier.fullText) : null;
    const multiCandidateCheck = quote ? detectMultipleCandidates(quote, dossier.fullText) : null;
    const fullGradingCheck = verifyGroundedGradingResult({
      question,
      correctAnswer,
      authoritativeModelAnswer: targetText || quote,
      explanation: combinedExplanation,
      kcscContext,
      wikiGrounding
    });

    return res.json({
      success: true,
      directQuoteCheck,
      multiCandidateCheck,
      groundingVerification: fullGradingCheck.groundingVerification,
      sanitizedText: fullGradingCheck.sanitizedModelAnswer
    });
  } catch (err) {
    console.error('POST /api/verify-grounding error:', err);
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/topics/:id/question-feedback -> Retrieve question feedbacks
router.get('/topics/:id/question-feedback', async (req, res) => {
  const topicId = Number(req.params.id);
  try {
    const rows = await dbQuery.all(
      'SELECT question_text, feedback_type FROM question_feedback WHERE topic_id = ?',
      [topicId]
    );
    res.json({ success: true, feedback: rows });
  } catch (err) {
    console.error('GET question-feedback error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/topics/:id/question-feedback -> Save question feedback
router.post('/topics/:id/question-feedback', async (req, res) => {
  const topicId = Number(req.params.id);
  const { question_text, feedback_type } = req.body;
  if (!question_text || !feedback_type) {
    return res.status(400).json({ error: 'question_text와 feedback_type은 필수입니다.' });
  }

  try {
    const trimmedQ = question_text.trim();
    await dbQuery.run(
      'DELETE FROM question_feedback WHERE topic_id = ? AND question_text = ?',
      [topicId, trimmedQ]
    );
    if (feedback_type === 'upvote' || feedback_type === 'downvote') {
      await dbQuery.run(
        'INSERT INTO question_feedback (topic_id, question_text, feedback_type) VALUES (?, ?, ?)',
        [topicId, trimmedQ, feedback_type]
      );
    }
    res.json({ success: true });
  } catch (err) {
    console.error('POST question-feedback error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/question-feedback/all -> Get all feedbacks
router.get('/question-feedback/all', async (req, res) => {
  try {
    const rows = await dbQuery.all(
      'SELECT topic_id, question_text, feedback_type FROM question_feedback'
    );
    res.json({ success: true, feedback: rows });
  } catch (err) {
    console.error('GET all question-feedback error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Question regenerate/adjust routes extracted to ./questionEditRoutes.js (Wave 2 Phase 5-B)

// ============================================================================
// POST /api/grading/evaluate-answer (Just-In-Time Exact Evaluation & Verification API)
// ============================================================================
// 안전한 순수 산술 수식 연산자 (Evaluate Math Expression)
function evaluateMathExpression(expr) {
  if (!expr || typeof expr !== 'string') return null;
  try {
    const sanitized = expr.replace(/[^0-9.\-+\/*()eE]/g, '');
    if (!sanitized) return null;
    const result = new Function(`"use strict"; return (${sanitized});`)();
    if (typeof result === 'number' && !isNaN(result) && isFinite(result)) {
      return result;
    }
  } catch (e) {
    return null;
  }
  return null;
}

router.post('/evaluate-answer', async (req, res) => {
  try {
    const { questionText, options, userSelectedOption, category = '', topicTitle = '', topicId = null } = req.body;
    if (!questionText) {
      return res.status(400).json({ error: 'questionText is required' });
    }

    const gQuery = `${topicTitle || ''} ${questionText} ${Array.isArray(options) ? options.join(' ') : ''}`.trim();
    const { groundingBlock } = await fetchStandardGrounding(gQuery, {
      topicId,
      category,
      maxChars: 4500,
      logTag: 'evaluate-answer'
    });

    const isCalc = (category !== '믹스' && category !== '일반' && category !== '이론' && category !== '서술') && (category === '계산' || questionText.includes('계산') || questionText.includes('구하시오') || questionText.includes('값은'));
    const prompt = `
[🚨 공학 문제 및 정답/해설 정밀 분석 튜터 🚨]
당신은 국가기술자격(토목기사, 건축기사, 기술사 등) 및 공학 시험의 문제 분석 및 정답 검증 전문가입니다.

아래 제공된 [공학 표준 근거 자료]와 문제의 질문 지문 및 보기를 정밀 분석하여, 올바른 정답을 도출하고 해설을 작성하십시오.
${groundingBlock ? `\n[🔍 공학 표준 근거 자료 (원보고서 · KCSC 국가건설기준 · Wikipedia)]:\n${groundingBlock}\n` : ''}
[문제 정보]:
- 토픽/분야: ${topicTitle || category || '공학 퀴즈'}
- 질문 지문: ${questionText}
- 보기 (Options): ${JSON.stringify(options || [])}
- 사용자가 선택한 답: ${userSelectedOption || '미선택'}

[검증 및 연산 수칙]:
1. 문제를 분석하여 제시된 보기 중 가장 적절한 정답을 찾으십시오.
${isCalc ? `2. 지문의 모든 단위를 정확히 환산하여 대입하고, "mathExpression" 필드에 최종 계산할 순수 사칙연산 수식 문자열을 작성하십시오.` : ''}
3. 반드시 "explanation"(해설) 필드를 가장 먼저 작성하여 공식 대입과 수치 계산을 끝까지 완료한 후, 그 최종 결론과 100% 일치하는 보기를 "correctIndex"와 "correctAnswer"로 지정하십시오. 해설 내에 '잠시 계산을 검토합니다'와 같은 독백이나 자기모순 문구를 절대 출력하지 마십시오.
4. 해설(explanation) 작성 시, 절대 "0번 보기", "1번 보기", "네 번째 보기"와 같이 보기 번호나 순번을 지칭하지 말고 보기의 수식/내용 자체를 직접 인용하여 설명하십시오. 해설 하단에는 줄바꿈 후 '💡 **직관적 의미**: [핵심 공학적 의미 1~2문장]'을 포함하십시오.

[반환 JSON 응답 규격 (필드 순서 엄수: explanation -> correctIndex -> correctAnswer)]:
{
  "explanation": "LaTeX 수식이 포함된 명확하고 수려한 정밀 풀이 해설\\n\\n💡 **직관적 의미**: 정답이 내포하는 핵심 공학적 본질 1~2문장",
  ${isCalc ? `"mathExpression": "순수 사칙연산 수식 문자열",` : ''}
  "correctIndex": 0,
  "correctAnswer": "제시된 보기(Options) 배열 중 정답에 해당하는 항목의 전체 문자열 그대로"
}
`;

    let finalCorrectAnswer = null;
    let finalCorrectIndex = -1;
    let explanation = '';
    const evalMeta = {};

    try {
      const llmResult = await callLLMWithFailover(
        "Strict JSON evaluator. Output valid JSON only.",
        prompt,
        null,
        'formula',
        {
          stage: 'grading',
          preferredModel: resolveStageModel('grading', { stage: 'grading', stageModels: req.body?.stageModels, preferredModel: req.body?.preferredModel }),
          allowFallback: (typeof req.body?.allowGradingFallback === 'boolean') ? req.body.allowGradingFallback : globalAllowGradingFallback,
          metaOut: evalMeta
        }
      );
      const parsed = parseLlmJson(llmResult);
      if (parsed) {
        explanation = parsed.explanation || '';

        // 1. AI가 직접 지정한 correctIndex 및 correctAnswer를 1차 채택
        if (typeof parsed.correctIndex === 'number' && parsed.correctIndex >= 0 && parsed.correctIndex < (options || []).length) {
          finalCorrectIndex = parsed.correctIndex;
          finalCorrectAnswer = options[parsed.correctIndex];
        } else if (parsed.correctAnswer) {
          finalCorrectAnswer = parsed.correctAnswer;
          if (Array.isArray(options)) {
            const idx = options.findIndex(o => String(o).trim() === String(parsed.correctAnswer).trim());
            if (idx >= 0) finalCorrectIndex = idx;
          }
        }

        // 1-1. 해설(explanation) 결론부와 correctIndex/correctAnswer 간의 정합성 교차 검증
        if (explanation && Array.isArray(options) && options.length > 0) {
          const ordinalPatterns = [
            { idx: 0, regex: /(?:첫\s*번째\s*보기|1번\s*보기|①번?\s*보기)\s*\)*\s*(?:가|이)\s*정답/i },
            { idx: 1, regex: /(?:두\s*번째\s*보기|2번\s*보기|②번?\s*보기)\s*\)*\s*(?:가|이)\s*정답/i },
            { idx: 2, regex: /(?:세\s*번째\s*보기|3번\s*보기|③번?\s*보기)\s*\)*\s*(?:가|이)\s*정답/i },
            { idx: 3, regex: /(?:네\s*번째\s*보기|4번\s*보기|④번?\s*보기)\s*\)*\s*(?:가|이)\s*정답/i }
          ];
          for (const pat of ordinalPatterns) {
            if (pat.idx < options.length && pat.regex.test(explanation)) {
              finalCorrectIndex = pat.idx;
              finalCorrectAnswer = options[pat.idx];
              break;
            }
          }
        }

        // 2. AI가 correctIndex/correctAnswer를 제공하지 못했을 때만 mathCalculatedValue 수치 비교 fallback 가동
        if (finalCorrectIndex < 0 && parsed.mathExpression && Array.isArray(options) && options.length > 0) {
          const mathCalculatedValue = evaluateMathExpression(parsed.mathExpression);
          if (mathCalculatedValue !== null) {
            let minDiff = Infinity;
            let bestIdx = -1;
            options.forEach((opt, idx) => {
              const num = parseFloat(String(opt).replace(/[^0-9.-]/g, ''));
              if (!isNaN(num)) {
                const diff = Math.abs(num - mathCalculatedValue);
                if (diff < minDiff) {
                  minDiff = diff;
                  bestIdx = idx;
                }
              }
            });
            if (bestIdx >= 0 && minDiff < 100.0) {
              finalCorrectIndex = bestIdx;
              finalCorrectAnswer = options[bestIdx];
              console.log(`[JIT Math Evaluator Fallback] Math Expr "${parsed.mathExpression}" evaluated to ${mathCalculatedValue} -> Fallback Option [${bestIdx}]: ${options[bestIdx]}`);
            }
          }
        }
      }
    } catch (llmErr) {
      console.warn('[JIT Evaluator] LLM call failed:', llmErr);
    }

    // Option index matching fallback
    let correctIndex = finalCorrectIndex;
    if (correctIndex < 0 && Array.isArray(options) && finalCorrectAnswer) {
      correctIndex = options.findIndex(opt => {
        if (opt === finalCorrectAnswer) return true;
        const cleanOpt = String(opt).replace(/[^a-z0-9가-힣.]/gi, '');
        const cleanAns = String(finalCorrectAnswer).replace(/[^a-z0-9가-힣.]/gi, '');
        return cleanOpt === cleanAns;
      });
    }

    const isCorrect = userSelectedOption 
      ? (String(userSelectedOption).trim() === String(finalCorrectAnswer).trim() || correctIndex === options.findIndex(o => String(o).trim() === String(userSelectedOption).trim()))
      : false;

    return res.json({
      isCorrect,
      correctAnswer: finalCorrectAnswer,
      correctIndex,
      explanation: explanation || '',
      score: isCorrect ? 8 : 0,
      modelRequested: evalMeta.modelRequested || null,
      modelUsed: evalMeta.modelUsed || null,
      failoverOccurred: Boolean(evalMeta.failoverOccurred)
    });

  } catch (err) {
    console.error('[POST /evaluate-answer Error]:', err);
    return res.status(500).json({ error: err.message });
  }
});

export default router;
