import { API_BASE } from '../utils/config';
import { getModelDisplayName, getSanitizedMcAnswer } from '../utils/appHelpers';
import { getAnswerValue, getCanonicalModelAnswer, getCorrectAnswerForInput, isOverviewReview } from '../utils/renderingHelpers';
import { healQuizQuestionObject } from '../utils/latexUtils';
import { useState } from 'react';
import { matchUserRowsToCorrectRows } from '../utils/tableParsers';

export function useGradingEngine({
  aiQuestions,
  allTopics,
  buildGradingRequestPayload,
  examAnswers,
  examQuestions,
  examTableAnswersRef,
  examTableGradingResults,
  examTableGradingResultsRef,
  examTopic,
  forceSaveActiveSessions,
  getEffectiveGradingModel,
  lastSyncStateRef,
  loadingExam,
  recordStickyGradingModel,
  revealedQuestionsRef,
  selectedAnswers,
  selectedTopic,
  setAiProgressMessage,
  setAiProgressPercent,
  setAiQuestions,
  setExamQuestions,
  setExamTableGradingResults,
  setGradingLoading,
  setTableGradingResults,
  showExam,
  startProgressPolling,
  stopProgressPolling,
  summarizeBatchGradingTelemetry,
  tableAnswersRef,
  tableGradingResults,
  tableGradingResultsRef,
  todayReviews
}) {
  const gradeAcronymQuestion = async (qIdx, q, isReevaluation = false) => {
    setGradingLoading(prev => ({ ...prev, [qIdx]: true }));
    
    const activeAnswersRef = showExam ? examTableAnswersRef : tableAnswersRef;
    const activeSetGradingResults = showExam ? setExamTableGradingResults : setTableGradingResults;
    const activeGradingRef = showExam ? examTableGradingResultsRef : tableGradingResultsRef;

    const rowCount = q.tableData?.rows?.length || q.correctRows?.length || 0;
    const userAcronym = Array.from({ length: rowCount })
      .map((_, rIdx) => (activeAnswersRef.current[`${qIdx}_ROW_${rIdx}_ACRONYM`] || '').trim())
      .join('');
    const correctAcronym = (q.acronym || '').trim();
    
    const clean = (s) => [...(s || '')].map(c => c.trim()).filter(Boolean).sort().join('');
    const isAcronymCorrect = clean(userAcronym) === clean(correctAcronym);
    
    const results = {};
    results[`${qIdx}_ACRONYM_COMB`] = {
      isCorrect: isAcronymCorrect,
      score: isAcronymCorrect ? 10 : 0,
      reason: isAcronymCorrect ? '두문자 조합이 올바릅니다.' : `두문자 조합이 올바르지 않습니다. (모범답안: ${correctAcronym})`
    };
    
    const userRows = Array.from({ length: rowCount }).map((_, rIdx) => {
      return {
        acronym: (activeAnswersRef.current[`${qIdx}_ROW_${rIdx}_ACRONYM`] || '').trim(),
        combined: (activeAnswersRef.current[`${qIdx}_ROW_${rIdx}_COMB`] || '').trim()
      };
    });
    
    const progressId = 'grade_acronym_' + Math.random().toString(36).substring(2, 9);
    const activeGradingModel = getEffectiveGradingModel();
    const isBatchAcronym = userRows.filter(r => !!r.acronym).length > 1;
    startProgressPolling(progressId, null, activeGradingModel, { suppressServerPoll: isBatchAcronym });
    
    const userLetters = userRows.map(r => r.acronym);
    const mappedCorrectRows = matchUserRowsToCorrectRows(userLetters, q.correctRows);
    const cellResponses = [];
    const acronymQueue = userRows.map((userRow, rIdx) => ({ userRow, rIdx }));
    let completedAcronymCount = 0;
    const totalAcronymTargets = acronymQueue.filter(item => !!item.userRow.acronym).length;

    const processAcronymRow = async ({ userRow, rIdx }) => {
      const userLetter = userRow.acronym;
      const userContent = userRow.combined;
      
      const correctRow = mappedCorrectRows[rIdx] || {};
      
      if (!userLetter) {
        results[`${qIdx}_ROW_${rIdx}_ACRONYM`] = { isCorrect: false, score: 0, reason: '두문자 미입력' };
        results[`${qIdx}_ROW_${rIdx}_COMB`] = { isCorrect: false, score: 0, reason: '내용 미입력' };
        return;
      }
      
      const isLetterCorrect = correctRow.acronym === userLetter;
      results[`${qIdx}_ROW_${rIdx}_ACRONYM`] = {
        isCorrect: isLetterCorrect,
        score: isLetterCorrect ? 10 : 0,
        reason: isLetterCorrect ? `두문자 매칭 성공` : `두문자 불일치 (입력: ${userLetter}, 모범답안: ${correctRow.acronym})`
      };
      
      const correctAnswer = correctRow.word ? `${correctRow.word} : ${correctRow.description}` : (q.explanation || '');
      
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 45000);

        const res = await fetch(`${API_BASE}/api/grade-subjective`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify(buildGradingRequestPayload({
            question: `${q.question} (두문자: ${userLetter})`,
            correctAnswer,
            userAnswer: userContent,
            rowHeader: userLetter,
            colHeader: '암기단어 및 설명',
            explanation: correctAnswer,
            category: '앞글자',
            temperature: isReevaluation ? 0.55 : 0.2,
            isReevaluation: !!isReevaluation,
            progressId,
            suppressSharedProgress: isBatchAcronym
          }))
        });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        cellResponses.push(data);
        results[`${qIdx}_ROW_${rIdx}_COMB`] = {
          isCorrect: data.isCorrect,
          score: data.score,
          isError: Boolean(data.isError || data.score === null),
          reason: data.reason,
          suggestedModelAnswer: data.suggestedModelAnswer,
          modelUsed: data.modelUsed,
          modelRequested: data.modelRequested,
          failoverOccurred: Boolean(data.failoverOccurred)
        };
      } catch (err) {
        console.error('Acronym grading error:', err);
        const normalize = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, '');
        const isCorrect = normalize(userContent) === normalize(correctAnswer);
        results[`${qIdx}_ROW_${rIdx}_COMB`] = {
          isCorrect,
          score: isCorrect ? 10 : null,
          isError: !isCorrect,
          reason: isCorrect ? '단순 일치(로컬 채점)' : 'AI 채점 일시 지연 (재평가 버튼을 눌러주세요)'
        };
      } finally {
        completedAcronymCount++;
        if (isBatchAcronym && totalAcronymTargets > 1) {
          const pct = Math.min(95, Math.floor(15 + (completedAcronymCount / totalAcronymTargets) * 80));
          setAiProgressPercent(pct);
          setAiProgressMessage(`1단계: [${getModelDisplayName(activeGradingModel)}] 앞글자 주관식 채점 중... (${completedAcronymCount}/${totalAcronymTargets} 완료)`);
        }
      }
    };

    const acronymWorkers = Array.from({ length: Math.min(3, acronymQueue.length) }).map(async () => {
      while (acronymQueue.length > 0) {
        const nextItem = acronymQueue.shift();
        if (nextItem) await processAcronymRow(nextItem);
      }
    });
    await Promise.all(acronymWorkers);

    const acronymTelemetry = summarizeBatchGradingTelemetry(cellResponses, activeGradingModel);
    recordStickyGradingModel(acronymTelemetry);
    stopProgressPolling('앞글자 채점 완료!', 100, true, acronymTelemetry);
    setGradingLoading(prev => ({ ...prev, [qIdx]: false }));
    
    const updatedGrading = { ...activeGradingRef.current, ...results };
    activeSetGradingResults(updatedGrading);
    activeGradingRef.current = updatedGrading;
    
    if (!showExam && selectedTopic && selectedTopic.id && aiQuestions.length > 0 && !selectedTopic.isReadOnly) {
      lastSyncStateRef.current.revealedQuestions = { ...revealedQuestionsRef.current, [qIdx]: true };
      lastSyncStateRef.current.tableGradingResults = updatedGrading;
      forceSaveActiveSessions(false, false, { tableGradingResults: updatedGrading, revealedQuestions: { ...revealedQuestionsRef.current, [qIdx]: true } });
    }
    
    return results;
  };

  const resolveFlowchartCellHeaders = (q, inputId) => {
    const qText = q?.question || '';
    const isFlowchart = qText && (qText.includes('┌──') || qText.includes('▼') || qText.includes('플로우차트') || qText.includes('흐름도'));
    if (!isFlowchart) return null;
    const match = String(inputId || '').match(/INPUT_(\d+)/);
    if (!match) return null;
    const index = parseInt(match[1], 10);
    const letter = String.fromCharCode(65 + index - 1);

    const rawLines = qText.split('\n');
    const lines = rawLines.flatMap(rawLine =>
      (rawLine.includes('┌') && (rawLine.includes('│') || rawLine.includes('└')))
        ? rawLine
            .replace(/([^\n])([┌└])/g, '$1\n$2')
            .replace(/([┐┘])\s+/g, '$1\n')
            .replace(/([│┃])\s+([│┃])/g, '$1\n$2')
            .split('\n')
        : [rawLine]
    );
    let boxCount = 0;
    let currentRowBase = 0;
    let currentRowBoxes = 0;
    let inBox = false;
    let foundBoxNum = null;
    let isTitle = false;
    let isBullet = false;
    const escapedLetter = letter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const titleMarkerRegex = new RegExp(`\\[\\s*(?:\\(\\s*)?${escapedLetter}(?:\\s*\\))?\\s*\\]`);

    for (const l of lines) {
      if (l.includes('┌')) {
        // 분기 연결선(┌──┴──┐ 등)은 단계 상자가 아니므로 카운트에서 제외
        if (l.includes('┴')) continue;
        const openings = (l.match(/┌/g) || []).length;
        currentRowBase = boxCount;
        currentRowBoxes = openings;
        boxCount += openings;
        inBox = true;
      } else if (l.includes('└')) {
        inBox = false;
        currentRowBoxes = 0;
      } else if (inBox && l.includes(`(${letter})`)) {
        const segments = l.split(/[│┃]/).map(s => s.trim()).filter(Boolean);
        const matchedSeg = segments.find(seg => seg.includes(`(${letter})`)) || l.trim();
        let slotIdx = 0;
        if (currentRowBoxes > 1 && segments.length > 1) {
          const segIdx = segments.findIndex(seg => seg.includes(`(${letter})`));
          if (segIdx !== -1) slotIdx = Math.min(segIdx, currentRowBoxes - 1);
        }
        foundBoxNum = currentRowBase + 1 + slotIdx;
        if (titleMarkerRegex.test(matchedSeg)) {
          isTitle = true;
        }
        if (/^[-•]/.test(matchedSeg) || matchedSeg.includes(`- (${letter})`) || matchedSeg.includes(`-(${letter})`)) {
          isBullet = true;
        }
        break;
      }
    }

    const roleName = isTitle ? '단계 제목(명칭)' : (isBullet ? '세부 활동/대책 내용' : '세부 활동');
    const stepLabel = foundBoxNum ? `${foundBoxNum}단계` : '';
    return {
      rowHeader: stepLabel ? `(${letter}) [${stepLabel} 상자의 ${roleName}]` : `(${letter}) [${roleName}]`,
      colHeader: isTitle ? '단계 제목 답안' : '세부 활동 답안'
    };
  };

  const gradeTableQuestion = async (qIdx, q, targetInputs = null, isReevaluation = false) => {
    if (targetInputs && Array.isArray(targetInputs) && targetInputs.length === 1) {
      const singleInputKey = `${qIdx}_${targetInputs[0]}`;
      setGradingLoading(prev => ({ ...prev, [singleInputKey]: true }));
    } else {
      setGradingLoading(prev => ({ ...prev, [qIdx]: true }));
    }

    let inputs = targetInputs;
    if (!inputs || (Array.isArray(inputs) && inputs.length === 0)) {
      if (isOverviewReview(q)) {
        const firstTableInputs = [];
        const secondTableInputs = [];
        if (q.tableData && q.tableData.rows) {
          q.tableData.rows.forEach(row => {
            row.forEach(cell => {
              if (typeof cell === 'string' && cell.includes('[INPUT_')) {
                firstTableInputs.push(cell.replace('[', '').replace(']', '').trim());
              }
            });
          });
        }
        if (q.comparisonTableData && q.comparisonTableData.rows) {
          q.comparisonTableData.rows.forEach(row => {
            row.forEach(cell => {
              if (typeof cell === 'string' && cell.includes('[INPUT_')) {
                secondTableInputs.push(cell.replace('[', '').replace(']', '').trim());
              }
            });
          });
        }
        const currentGrading = showExam ? examTableGradingResultsRef.current : tableGradingResultsRef.current;
        const isFirstGraded = (firstTableInputs.length > 0 && firstTableInputs.every(
          id => currentGrading && currentGrading[`${qIdx}_${id}`] !== undefined
        ));
        if (!isFirstGraded) {
          inputs = firstTableInputs.length > 0 ? firstTableInputs : Object.keys(q.answers || {});
        } else {
          inputs = secondTableInputs.length > 0 ? secondTableInputs : Object.keys(q.answers || {});
        }
      } else {
        const healedQ = healQuizQuestionObject(q);
        if (healedQ.calcItems && Array.isArray(healedQ.calcItems) && healedQ.calcItems.length > 0) {
          inputs = healedQ.calcItems.map(it => it.id);
        } else if (healedQ.answers && Object.keys(healedQ.answers).length > 0) {
          inputs = Object.keys(healedQ.answers);
        } else if (q.answers && Object.keys(q.answers).length > 0) {
          inputs = Object.keys(q.answers);
        } else {
          const isFlowchart = q.question && (q.question.includes('┌──') || q.question.includes('▼') || q.question.includes('플로우차트') || q.question.includes('흐름도'));
          if (isFlowchart) {
            const matches = q.question.match(/\(([A-F])\)/g);
            if (matches) {
              const ids = matches.map(m => {
                const letter = m.match(/\(([A-F])\)/)[1];
                const idx = letter.charCodeAt(0) - 65;
                return `INPUT_${idx + 1}`;
              });
              inputs = Array.from(new Set(ids));
            } else {
              inputs = [];
            }
          } else {
            inputs = [];
          }
        }
      }
    }
    const activeAnswers = showExam ? examTableAnswersRef.current : tableAnswersRef.current;
    const activeSetGradingResults = showExam ? setExamTableGradingResults : setTableGradingResults;
    
    const currentGrading = showExam 
      ? { ...examTableGradingResultsRef.current, ...examTableGradingResults } 
      : { ...tableGradingResultsRef.current, ...tableGradingResults };
    const nextGrading = { ...currentGrading };
    
    const progressId = 'grade_' + Math.random().toString(36).substring(2, 9);
    const activeGradingModel = getEffectiveGradingModel();
    const isBatchTable = inputs.length > 1;
    startProgressPolling(progressId, null, activeGradingModel, { suppressServerPoll: isBatchTable });

    let lastWikiGrounding = null;
    let lastKcscGrounding = null;
    const cellResponses = [];

    const processSingleInput = async (inputId) => {
      const userAnswer = getAnswerValue(activeAnswers, qIdx, inputId) || activeAnswers[`${qIdx}_${inputId}`] || '';
      const correctAnswer = getCorrectAnswerForInput(q, inputId);
      
      const cleanUser = userAnswer.trim();
      const cleanCorrect = correctAnswer.trim();
      const normalize = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, '');

      if (!cleanUser) {
        nextGrading[`${qIdx}_${inputId}`] = {
          isCorrect: false,
          score: 0,
          reason: '미입력 답안입니다.',
          suggestedModelAnswer: cleanCorrect
        };
        return;
      }

      // 정확 일치도 서버로 보내서 풍부한 모범 답안을 생성 (서버에서 채점 LLM 스킵 최적화 적용됨)
      
      let rowHeader = '';
      let colHeader = '';
      const resolveCalcItem = (items, targetId) => {
        if (!Array.isArray(items) || items.length === 0 || !targetId) return null;
        const strId = String(targetId).trim();
        let hit = items.find(it => String(it.id || '').trim() === strId);
        if (hit) return hit;

        const numMatch = strId.match(/\d+/);
        const targetNum = numMatch ? parseInt(numMatch[0], 10) : null;

        let targetLetter = null;
        const letterMatch = strId.match(/_([A-F])\b/i) || strId.match(/^([A-F])$/i) || strId.match(/([A-F])$/i);
        if (letterMatch) {
          targetLetter = letterMatch[1].toUpperCase();
        }
        const targetLetterIdx = targetLetter ? targetLetter.charCodeAt(0) - 65 + 1 : null;
        const targetIndex = targetNum || targetLetterIdx;

        if (targetIndex) {
          return items.find((it, idx) => {
            const itemStr = String(it.id || '').trim();
            const itemNum = (itemStr.match(/\d+/) || [])[0];
            const itemLetterMatch = itemStr.match(/_([A-F])\b/i) || itemStr.match(/^([A-F])$/i) || (it.label || '').match(/\(([A-F])\)/i);
            const itemLetter = itemLetterMatch ? itemLetterMatch[1].toUpperCase() : null;
            const itemLetterIdx = itemLetter ? itemLetter.charCodeAt(0) - 65 + 1 : null;

            const itemIdx = (itemNum ? parseInt(itemNum, 10) : null) || itemLetterIdx || (idx + 1);
            return itemIdx === targetIndex;
          }) || (targetIndex <= items.length ? items[targetIndex - 1] : null);
        }
        return null;
      };

      if (q.calcItems && Array.isArray(q.calcItems)) {
        const calcItem = resolveCalcItem(q.calcItems, inputId);
        if (calcItem && calcItem.label) {
          rowHeader = calcItem.label;
          colHeader = '수치 계산 답안';
        }
      }
      if (!rowHeader) {
        const healed = healQuizQuestionObject(q);
        if (healed.calcItems && Array.isArray(healed.calcItems)) {
          const calcItem = resolveCalcItem(healed.calcItems, inputId);
          if (calcItem && calcItem.label) {
            rowHeader = calcItem.label;
            colHeader = '수치 계산 답안';
          }
        }
      }
      if (!rowHeader) {
        const flowchartHeaders = resolveFlowchartCellHeaders(q, inputId);
        if (flowchartHeaders) {
          rowHeader = flowchartHeaders.rowHeader;
          colHeader = flowchartHeaders.colHeader;
        }
      }
      if (!rowHeader && q.tableData && q.tableData.rows && q.tableData.headers) {
        q.tableData.rows.forEach((row) => {
          row.forEach((cell, colIdx) => {
            if (typeof cell === 'string' && cell.includes(`[${inputId}]`)) {
              rowHeader = row[0] || '';
              colHeader = q.tableData.headers[colIdx] || '';
            }
          });
        });
      }
      if (!rowHeader && q.comparisonTableData && q.comparisonTableData.rows && q.comparisonTableData.headers) {
        q.comparisonTableData.rows.forEach((row) => {
          row.forEach((cell, colIdx) => {
            if (typeof cell === 'string' && cell.includes(`[${inputId}]`)) {
              rowHeader = row[0] || '';
              colHeader = q.comparisonTableData.headers[colIdx] || '';
            }
          });
        });
      }
      
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 45000);

        const res = await fetch(`${API_BASE}/api/grade-subjective`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify(buildGradingRequestPayload({
            question: q.question,
            correctAnswer: cleanCorrect,
            userAnswer: cleanUser,
            rowHeader,
            colHeader,
            explanation: q.explanation || q.extracted_text || (showExam ? (examTopic?.explanation || examTopic?.extracted_text) : (selectedTopic?.explanation || selectedTopic?.extracted_text)) || q.answer || '',
            category: showExam ? examTopic?.category : selectedTopic?.category,
            temperature: isReevaluation ? 0.55 : 0.2,
            isReevaluation: !!isReevaluation,
            progressId,
            suppressSharedProgress: inputs.length > 1
          }))
        });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        cellResponses.push(data);
        if (data.wikiGrounding) lastWikiGrounding = data.wikiGrounding;
        if (data.kcscGrounding) lastKcscGrounding = data.kcscGrounding;
        const suggestedModelAnswer = data.suggestedModelAnswer;
        nextGrading[`${qIdx}_${inputId}`] = {
          isCorrect: data.isCorrect,
          score: data.score,
          isError: Boolean(data.isError || data.score === null),
          reason: data.reason,
          suggestedModelAnswer,
          modelUsed: data.modelUsed,
          modelRequested: data.modelRequested,
          failoverOccurred: Boolean(data.failoverOccurred)
        };
      } catch (err) {
        console.warn('AI cell grading fallback:', inputId, err.message);
        const isMatch = normalize(cleanUser) === normalize(cleanCorrect);
        nextGrading[`${qIdx}_${inputId}`] = {
          isCorrect: isMatch,
          score: isMatch ? 10 : null,
          isError: !isMatch,
          reason: isMatch ? '단순 일치(로컬 채점)' : 'AI 채점 일시 지연 (재채점 버튼을 눌러주세요)',
          suggestedModelAnswer: cleanCorrect
        };
      }
    };

    try {
      const queue = [...inputs];
      let completedCount = 0;
      const totalCount = queue.length;
      const workers = Array.from({ length: Math.min(3, queue.length) }).map(async () => {
        while (queue.length > 0) {
          const item = queue.shift();
          if (item) {
            await processSingleInput(item);
            completedCount++;
            if (totalCount > 1) {
              const currentPercent = Math.min(95, Math.floor(15 + (completedCount / totalCount) * 80));
              setAiProgressPercent(currentPercent);
              setAiProgressMessage(`1단계: [${getModelDisplayName(activeGradingModel)}] 주관식 표 채우기 채점 중... (${completedCount}/${totalCount} 완료)`);
            }
          }
        }
      });
      await Promise.all(workers);
      
      activeSetGradingResults(nextGrading);
      if (showExam) {
        examTableGradingResultsRef.current = nextGrading;
        setExamQuestions(prev => (Array.isArray(prev) ? [...prev] : prev));
      } else {
        tableGradingResultsRef.current = nextGrading;
        setAiQuestions(prev => (Array.isArray(prev) ? [...prev] : prev));
      }

      // DB 저장 (제출/채점 시 즉시 저장)
      if (!showExam && selectedTopic && selectedTopic.id && aiQuestions.length > 0 && !selectedTopic.isReadOnly) {
        lastSyncStateRef.current.tableGradingResults = nextGrading;
        forceSaveActiveSessions(false, false, { tableGradingResults: nextGrading });
      }

      // 완료된 복습 세션(isReadOnly)에서도 재평가 결과 DB 즉시 저장
      if (!showExam && selectedTopic && selectedTopic.isReadOnly && selectedTopic.schedule_id) {
        fetch(`${API_BASE}/api/session/completed-review/${selectedTopic.schedule_id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            questions: aiQuestions,
            tableGradingResults: nextGrading
          })
        }).catch(err => console.warn('Failed to save re-evaluated completed review:', err.message));
      }

      if (showExam && examQuestions.length > 0 && !loadingExam) {
        forceSaveActiveSessions(false, false, { examTableGradingResults: nextGrading });
      }

      const batchTelemetry = summarizeBatchGradingTelemetry(cellResponses, activeGradingModel);
      recordStickyGradingModel(batchTelemetry);
      stopProgressPolling('2단계: 주관식 표 채우기 채점 완료!', 100, true, {
        wikiGrounding: lastWikiGrounding,
        kcscGrounding: lastKcscGrounding,
        ...batchTelemetry
      });
      return nextGrading;
    } catch (e) {
      stopProgressPolling('채점 실패', 100, false);
    } finally {
      if (targetInputs && Array.isArray(targetInputs) && targetInputs.length === 1) {
        const singleInputKey = `${qIdx}_${targetInputs[0]}`;
        setGradingLoading(prev => ({ ...prev, [singleInputKey]: false, [qIdx]: false }));
      } else {
        setGradingLoading(prev => ({ ...prev, [qIdx]: false }));
      }
    }
  };

  const [cellGradingLoading, setCellGradingLoading] = useState({});

  const gradeSingleAcronymCell = async (qIdx, q, rIdx, isReevaluation = false) => {
    const acronymKey = `${qIdx}_ROW_${rIdx}_ACRONYM`;
    const combKey = `${qIdx}_ROW_${rIdx}_COMB`;
    
    setCellGradingLoading(prev => ({ ...prev, [acronymKey]: true, [combKey]: true }));
    
    const activeAnswers = showExam ? examTableAnswersRef.current : tableAnswersRef.current;
    const activeSetGradingResults = showExam ? setExamTableGradingResults : setTableGradingResults;
    const currentGrading = showExam ? examTableGradingResultsRef.current : tableGradingResultsRef.current;
    const nextGrading = { ...currentGrading };
    
    const userLetter = (activeAnswers[acronymKey] || '').trim();
    const userContent = (activeAnswers[combKey] || '').trim();
    
    const rowCount = q.correctRows?.length || q.tableData?.rows?.length || 0;
    const userLetters = Array.from({ length: rowCount }).map((_, i) => (activeAnswers[`${qIdx}_ROW_${i}_ACRONYM`] || '').trim());
    const mappedCorrectRows = matchUserRowsToCorrectRows(userLetters, q.correctRows);
    const correctRow = mappedCorrectRows[rIdx] || {};
    
    if (!userLetter) {
      nextGrading[acronymKey] = { isCorrect: false, score: 0, reason: '두문자 미입력' };
      nextGrading[combKey] = { isCorrect: false, score: 0, reason: '내용 미입력' };
      activeSetGradingResults(nextGrading);
      setCellGradingLoading(prev => ({ ...prev, [acronymKey]: false, [combKey]: false }));
      return;
    }
    
    const isLetterCorrect = correctRow.acronym === userLetter;
    nextGrading[acronymKey] = {
      isCorrect: isLetterCorrect,
      score: isLetterCorrect ? 10 : 0,
      reason: isLetterCorrect ? `두문자 매칭 성공` : `두문자 불일치 (입력: ${userLetter}, 모범답안: ${correctRow.acronym})`
    };
    
    const correctAnswer = correctRow.word ? `${correctRow.word} : ${correctRow.description}` : (q.explanation || '');
    const progressId = 'grade_acronym_cell_' + Math.random().toString(36).substring(2, 9);
    const activeGradingModel = getEffectiveGradingModel();
    startProgressPolling(progressId, null, activeGradingModel);
    let singleAcronymData = null;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45000);

      const res = await fetch(`${API_BASE}/api/grade-subjective`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(buildGradingRequestPayload({
          question: `${q.question} (두문자: ${userLetter})`,
          correctAnswer,
          userAnswer: userContent,
          rowHeader: userLetter,
          colHeader: '암기단어 및 설명',
          explanation: correctAnswer,
          category: '앞글자',
          temperature: isReevaluation ? 0.55 : 0.2,
          isReevaluation: !!isReevaluation,
          progressId
        }))
      });
      clearTimeout(timeoutId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      singleAcronymData = data;
      recordStickyGradingModel(data);
      nextGrading[combKey] = {
        isCorrect: data.isCorrect,
        score: data.score,
        isError: Boolean(data.isError || data.score === null),
        reason: data.reason,
        suggestedModelAnswer: data.suggestedModelAnswer,
        modelUsed: data.modelUsed,
        modelRequested: data.modelRequested,
        failoverOccurred: Boolean(data.failoverOccurred)
      };
    } catch (err) {
      console.error('Acronym cell grading error:', err);
      const normalize = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, '');
      const isCorrect = normalize(userContent) === normalize(correctAnswer);
      nextGrading[combKey] = {
        isCorrect,
        score: isCorrect ? 10 : null,
        isError: !isCorrect,
        reason: isCorrect ? '단순 일치(로컬 채점)' : 'AI 채점 일시 지연 (재채점 버튼을 눌러주세요)'
      };
    }
    
    stopProgressPolling('재채점 완료!', 100, true, singleAcronymData);
    activeSetGradingResults(nextGrading);
    if (showExam) {
      examTableGradingResultsRef.current = nextGrading;
    } else {
      tableGradingResultsRef.current = nextGrading;
    }
    
    // DB 저장 (제출/채점 시 즉시 저장)
    if (!showExam && selectedTopic && selectedTopic.id && aiQuestions.length > 0 && !selectedTopic.isReadOnly) {
      lastSyncStateRef.current.tableGradingResults = nextGrading;
      forceSaveActiveSessions(false, false, { tableGradingResults: nextGrading });
    }
    
    if (showExam && examQuestions.length > 0 && !loadingExam) {
      forceSaveActiveSessions(false, false, { examTableGradingResults: nextGrading });
    }
    
    setCellGradingLoading(prev => ({ ...prev, [acronymKey]: false, [combKey]: false }));
  };

  const gradeSingleTableCell = async (qIdx, q, inputId, isReevaluation = false) => {
    const key = `${qIdx}_${inputId}`;
    setCellGradingLoading(prev => ({ ...prev, [key]: true }));

    const activeAnswers = showExam ? examTableAnswersRef.current : tableAnswersRef.current;
    const activeSetGradingResults = showExam ? setExamTableGradingResults : setTableGradingResults;
    const currentGrading = showExam ? examTableGradingResultsRef.current : tableGradingResultsRef.current;
    const nextGrading = { ...currentGrading };

    const progressId = 'grade_cell_' + Math.random().toString(36).substring(2, 9);
    startProgressPolling(progressId, null, getEffectiveGradingModel());

    const userAnswer = getAnswerValue(activeAnswers, qIdx, inputId) || activeAnswers[key] || '';
    const correctAnswer = getCorrectAnswerForInput(q, inputId);

    let rowHeader = '';
    let colHeader = '';

    const resolveCalcItem = (items, targetId) => {
      if (!Array.isArray(items) || items.length === 0 || !targetId) return null;
      const strId = String(targetId).trim();
      let hit = items.find(it => String(it.id || '').trim() === strId);
      if (hit) return hit;

      const numMatch = strId.match(/\d+/);
      const targetNum = numMatch ? parseInt(numMatch[0], 10) : null;
      let targetLetter = null;
      const letterMatch = strId.match(/_([A-F])\b/i) || strId.match(/^([A-F])$/i) || strId.match(/([A-F])$/i);
      if (letterMatch) {
        targetLetter = letterMatch[1].toUpperCase();
      }
      const targetLetterIdx = targetLetter ? targetLetter.charCodeAt(0) - 65 + 1 : null;
      const targetIndex = targetNum || targetLetterIdx;

      if (targetIndex) {
        return items.find((it, idx) => {
          const itemStr = String(it.id || '').trim();
          const itemNum = (itemStr.match(/\d+/) || [])[0];
          const itemLetterMatch = itemStr.match(/_([A-F])\b/i) || itemStr.match(/^([A-F])$/i) || (it.label || '').match(/\(([A-F])\)/i);
          const itemLetter = itemLetterMatch ? itemLetterMatch[1].toUpperCase() : null;
          const itemLetterIdx = itemLetter ? itemLetter.charCodeAt(0) - 65 + 1 : null;
          const itemIdx = (itemNum ? parseInt(itemNum, 10) : null) || itemLetterIdx || (idx + 1);
          return itemIdx === targetIndex;
        }) || (targetIndex <= items.length ? items[targetIndex - 1] : null);
      }
      return null;
    };

    if (q.calcItems && Array.isArray(q.calcItems)) {
      const calcItem = resolveCalcItem(q.calcItems, inputId);
      if (calcItem && calcItem.label) {
        rowHeader = calcItem.label;
        colHeader = '수치 계산 답안';
      }
    }
    if (!rowHeader) {
      const healed = healQuizQuestionObject(q);
      if (healed.calcItems && Array.isArray(healed.calcItems)) {
        const calcItem = resolveCalcItem(healed.calcItems, inputId);
        if (calcItem && calcItem.label) {
          rowHeader = calcItem.label;
          colHeader = '수치 계산 답안';
        }
      }
    }
    if (!rowHeader) {
      const flowchartHeaders = resolveFlowchartCellHeaders(q, inputId);
      if (flowchartHeaders) {
        rowHeader = flowchartHeaders.rowHeader;
        colHeader = flowchartHeaders.colHeader;
      }
    }

    if (!rowHeader && q.tableData && q.tableData.rows && q.tableData.headers) {
      q.tableData.rows.forEach((row) => {
        row.forEach((cell, colIdx) => {
          if (typeof cell === 'string' && cell.includes(`[${inputId}]`)) {
            rowHeader = row[0] || '';
            colHeader = q.tableData.headers[colIdx] || '';
          }
        });
      });
    }
    if (!rowHeader && q.comparisonTableData && q.comparisonTableData.rows && q.comparisonTableData.headers) {
      q.comparisonTableData.rows.forEach((row) => {
        row.forEach((cell, colIdx) => {
          if (typeof cell === 'string' && cell.includes(`[${inputId}]`)) {
            rowHeader = row[0] || '';
            colHeader = q.comparisonTableData.headers[colIdx] || '';
          }
        });
      });
    }

    let gradeData = null;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45000);

      const res = await fetch(`${API_BASE}/api/grade-subjective`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(buildGradingRequestPayload({
          question: q.question,
          correctAnswer,
          userAnswer,
          rowHeader,
          colHeader,
          explanation: q.explanation || q.extracted_text || (showExam ? (examTopic?.explanation || examTopic?.extracted_text) : (selectedTopic?.explanation || selectedTopic?.extracted_text)) || q.answer || '',
          category: showExam ? examTopic?.category : selectedTopic?.category,
          temperature: isReevaluation ? 0.55 : 0.2,
          isReevaluation: !!isReevaluation,
          progressId
        }))
      });
      clearTimeout(timeoutId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      gradeData = await res.json();
      recordStickyGradingModel(gradeData);
      const suggestedModelAnswer = gradeData.suggestedModelAnswer;
      nextGrading[key] = {
        isCorrect: gradeData.isCorrect,
        score: gradeData.score,
        isError: Boolean(gradeData.isError || gradeData.score === null),
        reason: gradeData.reason,
        suggestedModelAnswer,
        gradedAnswer: userAnswer,
        modelUsed: gradeData.modelUsed,
        modelRequested: gradeData.modelRequested,
        failoverOccurred: Boolean(gradeData.failoverOccurred)
      };
    } catch (err) {
      console.error('Single cell grading error:', err);
      const normalize = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, '');
      const isExactMatch = normalize(userAnswer) === normalize(correctAnswer);
      if (isExactMatch) {
        nextGrading[key] = {
          isCorrect: true,
          score: 10,
          reason: '모범 답안과 정확히 일치 (로컬 채점)',
          gradedAnswer: userAnswer
        };
      } else {
        nextGrading[key] = {
          isCorrect: false,
          score: null,
          isError: true,
          reason: 'AI 채점 일시 지연 (재채점 버튼을 눌러주세요)',
          gradedAnswer: userAnswer
        };
      }
    }

    activeSetGradingResults(nextGrading);
    if (showExam) {
      examTableGradingResultsRef.current = nextGrading;
    } else {
      tableGradingResultsRef.current = nextGrading;
    }

    // DB 저장 (제출/채점 시 즉시 저장)
    if (!showExam && selectedTopic && selectedTopic.id && aiQuestions.length > 0 && !selectedTopic.isReadOnly) {
      lastSyncStateRef.current.tableGradingResults = nextGrading;
      forceSaveActiveSessions(false, false, { tableGradingResults: nextGrading });
    }

    if (showExam && examQuestions.length > 0 && !loadingExam) {
      forceSaveActiveSessions(false, false, { examTableGradingResults: nextGrading });
    }

    stopProgressPolling('재채점 완료!', 100, true, gradeData);
    setCellGradingLoading(prev => ({ ...prev, [key]: false }));
  };

  const getReviewTotalScore = () => {
    let total = 0;
    const M = aiQuestions.length;
    if (M === 0) return 0;
    const baseWeight = Math.floor(100 / M);
    const remainder = 100 - (baseWeight * M);

    aiQuestions.forEach((q, idx) => {
      const W = idx < remainder ? (baseWeight + 1) : baseWeight;
      const isMC = q.type === '객관식' || (q.options && q.options.length > 0);

      if (isMC) {
        const userAnswer = selectedAnswers[idx];
        const targetAns = getSanitizedMcAnswer(q);
        const isCorrect = userAnswer !== undefined && (userAnswer === targetAns || userAnswer === q.answer);
        if (isCorrect) {
          total += W;
        }
      } else if (q.type === '주관식 (앞글자)') {
        let sumVal = 0;
        let countVal = 0;
        
        const rowCount = q.tableData?.rows?.length || 0;
        for (let rIdx = 0; rIdx < rowCount; rIdx++) {
          // Add acronym letter score (max 10)
          const letterGrading = tableGradingResults[`${idx}_ROW_${rIdx}_ACRONYM`];
          if (letterGrading && letterGrading.score !== undefined && letterGrading.score !== null) {
            sumVal += letterGrading.score;
          }
          countVal++;
          
          // Add content description score (max 10)
          const rowGrading = tableGradingResults[`${idx}_ROW_${rIdx}_COMB`];
          if (rowGrading && rowGrading.score !== undefined && rowGrading.score !== null) {
            sumVal += rowGrading.score;
          }
          countVal++;
        }
        if (countVal > 0) {
          total += (sumVal / (countVal * 10)) * W;
        }
      } else if (q.tableData || q.comparisonTableData) {
        const inputIds = Object.keys(q.answers || {});
        let sumVal = 0;
        let countVal = inputIds.length;
        inputIds.forEach(inputId => {
          const grading = tableGradingResults[`${idx}_${inputId}`];
          if (grading && grading.score !== undefined && grading.score !== null) {
            sumVal += grading.score;
          }
        });
        if (countVal > 0) {
          total += (sumVal / (countVal * 10)) * W;
        }
      } else {
        const flowchartKeys = Object.keys(tableGradingResults).filter(k => k.startsWith(`${idx}_INPUT_`));
        if (flowchartKeys.length > 0) {
          let sumVal = 0;
          let countVal = flowchartKeys.length;
          flowchartKeys.forEach(key => {
            const grading = tableGradingResults[key];
            if (grading && grading.score !== undefined && grading.score !== null) {
              sumVal += grading.score;
            }
          });
          if (countVal > 0) {
            total += (sumVal / (countVal * 10)) * W;
          }
        } else {
          const grading = tableGradingResults[`${idx}_INPUT`];
          if (grading && grading.score !== undefined && grading.score !== null) {
            total += (grading.score / 10) * W;
          }
        }
      }
    });
    return Math.round(total * 10) / 10;
  };

  const getDisplayReviewScore = () => {
    if (!selectedTopic) return 0;
    if (selectedTopic.isReadOnly) {
      const schedId = selectedTopic.schedule_id;
      if (schedId) {
        const todaySched = todayReviews.find(r => r.schedule_id === schedId);
        if (todaySched && todaySched.score !== undefined && todaySched.score !== null) {
          return todaySched.score;
        }
        for (const topic of allTopics) {
          if (topic.schedules) {
            const s = topic.schedules.find(x => x.id === schedId);
            if (s && s.score !== undefined && s.score !== null) {
              return s.score;
            }
          }
        }
      }
    }
    return getReviewTotalScore();
  };

  const getExamTotalScore = () => {
    let total = 0;
    const M = examQuestions.length;
    if (M === 0) return 0;
    const baseWeight = Math.floor(100 / M);
    const remainder = 100 - (baseWeight * M);

    examQuestions.forEach((q, idx) => {
      const W = idx < remainder ? (baseWeight + 1) : baseWeight;
      const isMC = q.type === '객관식' || (q.options && q.options.length > 0);

      if (isMC) {
        const userAnswer = examAnswers[idx];
        const normalizeAns = (s) => (s || '').replace(/^\d+\.(?!\d)\s*/, '').trim();
        const isCorrect = userAnswer !== undefined && normalizeAns(userAnswer) === normalizeAns(q.answer);
        if (isCorrect) {
          total += W;
        }
      } else if (q.tableData || q.comparisonTableData) {
        const inputIds = Object.keys(q.answers || {});
        let sumVal = 0;
        let countVal = inputIds.length;
        inputIds.forEach(inputId => {
          const grading = examTableGradingResults[`${idx}_${inputId}`];
          if (grading && grading.score !== undefined && grading.score !== null) {
            sumVal += grading.score;
          }
        });
        if (countVal > 0) {
          total += (sumVal / (countVal * 10)) * W;
        }
      } else {
        const flowchartKeys = Object.keys(examTableGradingResults).filter(k => k.startsWith(`${idx}_INPUT_`));
        if (flowchartKeys.length > 0) {
          let sumVal = 0;
          let countVal = flowchartKeys.length;
          flowchartKeys.forEach(key => {
            const grading = examTableGradingResults[key];
            if (grading && grading.score !== undefined && grading.score !== null) {
              sumVal += grading.score;
            }
          });
          if (countVal > 0) {
            total += (sumVal / (countVal * 10)) * W;
          }
        } else {
          const grading = examTableGradingResults[`${idx}_INPUT`];
          if (grading && grading.score !== undefined && grading.score !== null) {
            total += (grading.score / 10) * W;
          }
        }
      }
    });
    return Math.round(total * 10) / 10;
  };

  const gradeSubjectiveQuestion = async (qIdx, q, isReevaluation = false) => {
    setGradingLoading(prev => ({ ...prev, [qIdx]: true }));
    const activeAnswers = showExam ? examTableAnswersRef.current : tableAnswersRef.current;
    const activeSetGradingResults = showExam ? setExamTableGradingResults : setTableGradingResults;

    const userAnswer = activeAnswers[`${qIdx}_INPUT`] || '';
    const correctAnswer = getCanonicalModelAnswer(q);
    
    const progressId = 'grade_' + Math.random().toString(36).substring(2, 9);
    startProgressPolling(progressId, null, getEffectiveGradingModel());

    let newResult = null;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45000);

      const res = await fetch(`${API_BASE}/api/grade-subjective`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(buildGradingRequestPayload({
          question: q.question,
          correctAnswer,
          userAnswer,
          explanation: q.explanation || q.extracted_text || (showExam ? (examTopic?.explanation || examTopic?.extracted_text) : (selectedTopic?.explanation || selectedTopic?.extracted_text)) || q.answer || '',
          category: showExam ? examTopic?.category : selectedTopic?.category,
          temperature: isReevaluation ? 0.55 : 0.2,
          isReevaluation: !!isReevaluation,
          progressId
        }))
      });
      clearTimeout(timeoutId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      recordStickyGradingModel(data);
      newResult = {
        isCorrect: data.isCorrect,
        score: data.score,
        isError: Boolean(data.isError || data.score === null),
        reason: data.reason,
        suggestedModelAnswer: data.suggestedModelAnswer,
        modelUsed: data.modelUsed,
        modelRequested: data.modelRequested,
        failoverOccurred: Boolean(data.failoverOccurred)
      };
      stopProgressPolling('채점 완료!', 100, true, data);
    } catch (err) {
      console.error('Grading error:', err);
      const normalize = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, '');
      const isCorrect = normalize(userAnswer) === normalize(correctAnswer);
      newResult = {
        isCorrect,
        score: isCorrect ? 10 : null,
        isError: !isCorrect,
        reason: isCorrect ? '단순 일치(로컬 채점)' : 'AI 채점 일시 지연 (재채점 버튼을 눌러주세요)'
      };
      stopProgressPolling('채점 실패', 100, false);
    }

    if (newResult) {
      activeSetGradingResults(prev => {
        const nextResults = {
          ...prev,
          [`${qIdx}_INPUT`]: newResult
        };

        // DB 저장 (제출/채점 시 즉시 저장)
        if (!showExam && selectedTopic && selectedTopic.id && aiQuestions.length > 0 && !selectedTopic.isReadOnly) {
          lastSyncStateRef.current.tableGradingResults = nextResults;
          forceSaveActiveSessions(false, false, { tableGradingResults: nextResults });
        }

        // 완료된 복습 세션(isReadOnly)에서도 재평가 결과 DB 즉시 저장
        if (!showExam && selectedTopic && selectedTopic.isReadOnly && selectedTopic.schedule_id) {
          fetch(`${API_BASE}/api/session/completed-review/${selectedTopic.schedule_id}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              questions: aiQuestions,
              tableGradingResults: nextResults
            })
          }).catch(err => console.warn('Failed to save re-evaluated completed review:', err.message));
        }

        if (showExam && examQuestions.length > 0 && !loadingExam) {
          forceSaveActiveSessions(false, false, { examTableGradingResults: nextResults });
        }

        return nextResults;
      });
    }

    setGradingLoading(prev => ({ ...prev, [qIdx]: false }));
    return newResult;
  };

  return {
    cellGradingLoading,
    getDisplayReviewScore,
    getExamTotalScore,
    getReviewTotalScore,
    gradeAcronymQuestion,
    gradeSingleAcronymCell,
    gradeSingleTableCell,
    gradeSubjectiveQuestion,
    gradeTableQuestion
  };
}
