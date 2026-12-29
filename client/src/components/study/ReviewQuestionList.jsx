import React, { useEffect, useRef, useState } from 'react';
import { cleanOptionText, getSanitizedMcAnswer, normalizeMcText } from '../../utils/appHelpers';
import { isFlowchartQuestion } from '../../utils/flowchartPredicates';
import { isNATMFlowchart, renderQuestionContent } from '../../utils/flowchartRenderer';
import { healQuizQuestionObject, isCalculationQuestion } from '../../utils/latexUtils';
import { getCanonicalModelAnswer, isOverviewReview, stripHtmlTagsFromRawData } from '../../utils/renderingHelpers';
import { AcronymQuiz } from '../AcronymQuiz';
import { BufferedTextarea } from '../BufferedInput';
import { LatexRenderer } from '../LatexRenderer';
import { TableQuiz } from '../TableQuiz';
import { RefreshCw, ThumbsUp } from 'lucide-react';

export function ReviewQuestionList({
  activeTutorInputKey,
  adjustingInputKey,
  adjustingLoading,
  adjustingText,
  aiQuestions,
  cellGradingLoading,
  evaluatingJitKeys,
  examTableGradingResults,
  examTopic,
  floatedTableId,
  getSubjectiveColorClasses,
  getSubjectiveContainerClasses,
  getSubjectiveStatusText,
  getSubjectiveTextColorClass,
  getTableBannerStatusText,
  getTableBannerTitleClasses,
  getTableContainerClasses,
  gradeAcronymQuestion,
  gradeSubjectiveQuestion,
  gradeTableQuestion,
  gradingLoading,
  handleAdjustQuestion,
  handleAskCardTutor,
  handleEvaluateJitAnswer,
  handleOpenAnswerPopup,
  handleRegenerateQuestion,
  handleRequestHint,
  handleRequestOptionExplanation,
  handleResetSingleReviewAnswer,
  handleToggleFeedback,
  isDesktop,
  katexLoaded,
  lastSyncStateRef,
  pdfjsLoaded,
  questionFeedback,
  quizBodyRef,
  regeneratingReview,
  renderCardTutorChat,
  renderDetailedAcronymFeedback,
  renderDetailedTableFeedback,
  revealedQuestions,
  revealedQuestionsRef,
  reviewOptionExplanations,
  reviewQuizHandlers,
  selectedAnswers,
  selectedTopic,
  setActiveTutorInputKey,
  setAdjustingInputKey,
  setAdjustingText,
  setAiQuestions,
  setFloatedTableId,
  setFocusedQuestion,
  setRevealedQuestions,
  setSelectedAnswers,
  setShowAnswersState,
  setTableAnswers,
  setTableGradingResults,
  setTutorCollapsed,
  setTutorInputText,
  showExam,
  stableGradeSingleAcronymCell,
  stableGradeSingleTableCell,
  syncReviewSessionImmediately,
  tableAnswers,
  tableAnswersRef,
  tableGradingResults,
  tutorAnswers,
  tutorCollapsed,
  tutorInputText
}) {

  return (
    <>
{                    aiQuestions.map((q, idx) => {
                      const rKey = selectedTopic ? `r_${selectedTopic.id}_${idx}` : `r_${idx}`;
                    const isMC = q.type === '객관식' || (q.options && q.options.length > 0);
                    const isSubj = !isMC;
                    const answered = selectedAnswers[idx] !== undefined;
                    const effectiveAns = getSanitizedMcAnswer(q);
                    const isCorrect = answered && (selectedAnswers[idx] === effectiveAns);
                    const isRevd = !!revealedQuestions[idx];
                    const subjIdx = isSubj ? aiQuestions.slice(0, idx).filter(question => {
                      const itemMC = question.type === '객관식' || (question.options && question.options.length > 0);
                      return !itemMC;
                    }).length : -1;

                    const scoredIndices = [];
                    aiQuestions.forEach((_, i) => {
                      scoredIndices.push(i);
                    });
                    const M = scoredIndices.length;
                    const baseWeight = M > 0 ? Math.floor(100 / M) : 10;
                    const remainder = M > 0 ? (100 - (baseWeight * M)) : 0;
                    const sIdx = scoredIndices.indexOf(idx);
                    const W = sIdx !== -1 ? (sIdx < remainder ? (baseWeight + 1) : baseWeight) : 0;

                    const subtypeBadgeColor =
                      q.type?.includes('개요') || q.type?.includes('인출') ? 'bg-sky-700' :
                      q.type?.includes('공식') ? 'bg-rose-700' :
                      q.type?.includes('서술') ? 'bg-indigo-700' :
                      'bg-amber-700';

                    return (
                      <div 
                        key={idx} 
                        className="quiz-card-item bg-slateCustom-900 border border-slate-800 rounded-2xl px-2.5 py-4 sm:p-5 space-y-3 scroll-mt-2 transition-all duration-300 hover:border-slate-700/50"
                        onFocusCapture={() => setFocusedQuestion(q)}
                        onClickCapture={() => setFocusedQuestion(q)}
                      >
                        {/* Q Header */}
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 w-full">
                          <div className="flex items-center justify-between w-full sm:w-auto gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-black bg-slate-700 text-slate-200 px-2 py-0.5 rounded">Q{idx + 1}</span>
                              <span className={`text-[10px] font-black px-2 py-0.5 rounded text-white ${isMC ? 'bg-emerald-700' : subtypeBadgeColor}`}>
                                {isMC ? '객관식' : '주관식'}
                              </span>
                              {(() => {
                                if (isMC) {
                                  const userAnswer = selectedAnswers[idx];
                                  if (userAnswer !== undefined && userAnswer !== null && userAnswer !== '') {
                                    const isMcCorrect = userAnswer === effectiveAns;
                                    return (
                                      <span className="text-[10px] font-black px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 ml-1">
                                        득점: {isMcCorrect ? W : 0} / {W}점
                                      </span>
                                    );
                                  }
                                } else {
                                  if (q.tableData || q.comparisonTableData) {
                                    const inputIds = Object.keys(q.answers || {});
                                    let obtainedVal = 0;
                                    let hasGradedVal = false;
                                    inputIds.forEach(inputId => {
                                      const grading = tableGradingResults[`${idx}_${inputId}`];
                                      if (grading && grading.score !== undefined) {
                                        obtainedVal += grading.score;
                                        hasGradedVal = true;
                                      }
                                    });
                                    if (hasGradedVal) {
                                      const countVal = inputIds.length;
                                      const questionScore = countVal > 0 ? (obtainedVal / (countVal * 10)) * W : 0;
                                      const displayScore = Math.round(questionScore * 100) / 100;
                                      return (
                                        <span className="text-[10px] font-black px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 ml-1">
                                          득점: {displayScore} / {W}점
                                        </span>
                                      );
                                    }
                                  } else {
                                    const flowchartKeys = Object.keys(tableGradingResults).filter(k => k.startsWith(`${idx}_INPUT_`));
                                    if (flowchartKeys.length > 0) {
                                      let obtainedVal = 0;
                                      let hasGradedVal = false;
                                      flowchartKeys.forEach(key => {
                                        const grading = tableGradingResults[key];
                                        if (grading && grading.score !== undefined) {
                                          obtainedVal += grading.score;
                                          hasGradedVal = true;
                                        }
                                      });
                                      if (hasGradedVal) {
                                        const countVal = flowchartKeys.length;
                                        const questionScore = countVal > 0 ? (obtainedVal / (countVal * 10)) * W : 0;
                                        const displayScore = Math.round(questionScore * 100) / 100;
                                        return (
                                          <span className="text-[10px] font-black px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 ml-1">
                                            득점: {displayScore} / {W}점
                                          </span>
                                        );
                                      }
                                    } else {
                                      const grading = tableGradingResults[`${idx}_INPUT`];
                                      if (grading && grading.score !== undefined) {
                                        const questionScore = (grading.score / 10) * W;
                                        const displayScore = Math.round(questionScore * 100) / 100;
                                        return (
                                          <span className="text-[10px] font-black px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 ml-1">
                                            득점: {displayScore} / {W}점
                                          </span>
                                        );
                                      }
                                    }
                                  }
                                }
                                return null;
                              })()}
                            </div>

                            {/* 재평가 버튼 배치 */}
                            {isSubj && isRevd && (
                              <button
                                onClick={async (e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  if (gradingLoading[idx]) return;
                                  const isAcronym = q.type === '주관식 (앞글자)' || q.type === '주관식 (두문자)' || !!q.acronym || !!q.acronymData || !!q.correctRows || (q.tableData && q.tableData.headers && q.tableData.headers[0] === '두');
                                  if (isAcronym) {
                                    await gradeAcronymQuestion(idx, q, true);
                                  } else if (q.type === '주관식 (표채우기)' || q.subtype === '표채우기' || !!(q.tableData || q.comparisonTableData)) {
                                    await gradeTableQuestion(idx, q, null, true);
                                  } else {
                                    await gradeSubjectiveQuestion(idx, q, true);
                                  }
                                }}
                                className={`px-2.5 py-0.5 bg-slate-800 hover:bg-slate-700 active:scale-95 text-[11px] text-slate-350 hover:text-white border border-slate-700 hover:border-slate-500 rounded font-bold cursor-pointer transition-all flex items-center gap-1 shadow-md whitespace-nowrap ${
                                  gradingLoading[idx] ? 'opacity-50 pointer-events-none' : ''
                                }`}
                                title="AI에게 답안 재채점 요청"
                              >
                                {gradingLoading[idx] ? (
                                  <RefreshCw size={10} className="animate-spin text-slate-400" />
                                ) : (
                                  <RefreshCw size={10} className="text-slate-400" />
                                )}
                                <span>재평가</span>
                              </button>
                            )}
                          </div>
                          <div className="w-full sm:w-auto flex items-center gap-1 sm:gap-2 flex-wrap">
                            {/* 문자 버튼 (두문자 문제 전용) */}
                            {q.type === '주관식 (앞글자)' && (
                              <button
                                onClick={() => {
                                  if (window.confirm('두문자를 입력할까요?')) {
                                    const letters = [...(q.acronym || '')];
                                    setTableAnswers(prev => {
                                      const next = { ...prev };
                                      letters.forEach((letter, lIdx) => {
                                        next[`${idx}_ROW_${lIdx}_ACRONYM`] = letter;
                                      });
                                      return next;
                                    });
                                  }
                                }}
                                className="flex-1 sm:flex-none justify-center flex items-center gap-0 sm:gap-1.5 text-[9.5px] sm:text-[11px] font-bold px-1.5 py-1 rounded-lg border border-violet-500/20 bg-violet-950/40 text-violet-300 hover:bg-violet-900/40 hover:text-white transition-all duration-300 active:scale-95 cursor-pointer select-none whitespace-nowrap"
                                title="두문자 정답 자동 입력"
                              >
                                📝 문자
                              </button>
                            )}

                            {/* 힌트 버튼 */}
                            <button
                              onClick={() => handleRequestHint(q.question)}
                              className="flex-1 sm:flex-none justify-center flex items-center gap-0 sm:gap-1.5 text-[9.5px] sm:text-[11px] font-bold px-1.5 py-1 rounded-lg border border-amber-500/20 bg-amber-950/40 text-amber-350 hover:bg-amber-900/40 hover:text-white transition-all duration-300 active:scale-95 cursor-pointer select-none whitespace-nowrap"
                              title="문제 풀이 힌트 보기"
                            >
                              <span className="hidden sm:inline">💡 </span>힌트
                            </button>

                            {/* 다시풀기 버튼 */}
                            {!isMC && (
                              <button
                                onClick={() => {
                                  // 1) 정오체크 해제 (grading 결과 삭제)
                                  setTableGradingResults(prev => {
                                    const copy = { ...prev };
                                    Object.keys(copy).forEach(k => {
                                      if (k.startsWith(`${idx}_`)) {
                                        delete copy[k];
                                      }
                                    });
                                    return copy;
                                  });
                                  // 2) 상세해설 닫기 및 채점버튼 원복
                                  setRevealedQuestions(prev => ({ ...prev, [idx]: false }));
                                  // 3) 답안보기 상태 초기화
                                  setShowAnswersState(prev => ({ ...prev, [idx]: false }));
                                }}
                                className="flex-1 sm:flex-none justify-center flex items-center gap-0 sm:gap-1.5 text-[9.5px] sm:text-[11px] font-bold px-1.5 py-1 rounded-lg border border-rose-500/20 bg-rose-950/40 text-rose-350 hover:bg-rose-900/40 hover:text-white transition-all duration-300 active:scale-95 cursor-pointer select-none whitespace-nowrap"
                                title="정오체크 해제 및 다시 풀기"
                              >
                                <span className="hidden sm:inline">🔄 </span>다시풀기
                              </button>
                            )}


{/* 추천/비추천 피드백 버튼 */}
                            <button
                              onClick={() => handleToggleFeedback(q.topic_id || selectedTopic?.id || examTopic?.id, q.question, 'upvote')}
                              className={`flex-1 sm:flex-none justify-center flex items-center gap-0 sm:gap-1.5 text-[9.5px] sm:text-[11px] font-bold px-1.5 py-1 rounded-lg border transition-all duration-300 active:scale-95 cursor-pointer whitespace-nowrap ${
                                questionFeedback[`${q.topic_id || selectedTopic?.id || examTopic?.id}_${(q.question || '').trim()}`] === 'upvote'
                                  ? 'bg-emerald-950/60 border-emerald-500 text-emerald-400 font-black' 
                                  : 'bg-slate-800/40 border-slate-700/60 text-slate-400 hover:bg-emerald-950/20 hover:border-emerald-500/30 hover:text-emerald-400'
                              }`}
                              title="추천: 다음에 문제 생성 시 이 문제 유형의 출제 빈도를 높입니다."
                            >
                              <ThumbsUp size={12} className="hidden sm:inline-block" />
                              <span>추천</span>
                            </button>
                            {selectedTopic?.id && typeof selectedTopic.id === 'string' && selectedTopic.id.startsWith('mixed_') && (
                              <button
                                onClick={() => handleOpenAnswerPopup(q)}
                                className="flex-1 sm:flex-none justify-center flex items-center gap-0 sm:gap-1.5 text-[9.5px] sm:text-[11px] font-bold px-1.5 py-1 rounded-lg border bg-slate-800/40 border-slate-700/60 text-slate-400 hover:bg-indigo-950/40 hover:text-indigo-400 hover:border-indigo-500/50 transition-all duration-300 active:scale-95 cursor-pointer whitespace-nowrap"
                                title="답안 확인: 이 문제와 관련된 교재/학습 탭의 원본 암기자료 내용을 팝업으로 조회합니다."
                              >
                                <span>📄 답안</span>
                              </button>
                            )}

                            {isMC && (
                              <button
                                onClick={() => handleResetSingleReviewAnswer(idx)}
                                className="flex-1 sm:flex-none justify-center flex items-center gap-0 sm:gap-1.5 text-[9.5px] sm:text-[11px] font-bold px-1.5 py-1 rounded-lg border bg-slate-800/40 border-slate-700/60 text-slate-400 hover:bg-violet-950/40 hover:border-violet-500/50 hover:text-violet-400 active:scale-95 transition-all duration-300 whitespace-nowrap"
                              >
                                <svg
                                  className="w-3 h-3 text-slate-400 hover:text-violet-400 hidden sm:inline-block"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  viewBox="0 0 24 24"
                                >
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
                                </svg>
                                다시 풀기
                              </button>
                            )}
                            
                              <button
                                disabled={regeneratingReview[idx]}
                                onClick={() => handleRegenerateQuestion('review', idx, q)}
                                className={`flex-1 sm:flex-none justify-center flex items-center gap-0 sm:gap-1.5 text-[9.5px] sm:text-[11px] font-bold px-1.5 py-1 rounded-lg border transition-all duration-300 whitespace-nowrap ${
                                  regeneratingReview[idx]
                                    ? 'bg-indigo-950/20 border-indigo-500/30 text-indigo-400 cursor-not-allowed animate-pulse'
                                    : 'bg-slate-800/40 border-slate-700/60 text-slate-400 hover:bg-indigo-950/40 hover:border-indigo-500/50 hover:text-indigo-400 active:scale-95 cursor-pointer'
                                }`}
                              >
                                <svg
                                  className={`w-3 h-3 ${regeneratingReview[idx] ? 'animate-spin text-indigo-400' : 'text-slate-400 group-hover:text-indigo-400'} hidden sm:inline-block`}
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  viewBox="0 0 24 24"
                                >
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
                                </svg>
                                {regeneratingReview[idx] ? '변환 중...' : '변환'}
                              </button>
                          </div>
                        </div>

                        {renderQuestionContent(
                          q, 
                          selectedTopic?.title, 
                          katexLoaded, 
                          selectedTopic?.id, 
                          selectedTopic?.pdf_name, 
                          selectedTopic?.category, 
                          pdfjsLoaded, 
                          idx === 0, 
                          aiQuestions.length, 
                          "", 
                          idx, 
                          tableAnswers, 
                          setTableAnswers, 
                          revealedQuestions[idx], 
                          tableGradingResults, 
                          stableGradeSingleTableCell, 
                          cellGradingLoading,
                          async () => {
                            if (gradingLoading[idx]) return;
                            await gradeTableQuestion(idx, q);
                            setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
                          },
                          renderCardTutorChat
                        )}


{/* MC Options */}
                        {isMC && (
                          <div className="space-y-2">
                            {q.options?.map((opt, oIdx) => {
                              const targetAns = getSanitizedMcAnswer(q);
                              let cls = "w-full text-left px-3 py-2.5 rounded-xl border text-[14px] sm:text-[16px] font-semibold transition-all duration-200 ";
                              const isThisCorrect = opt === targetAns;
                              if (!answered) {
                                cls += "bg-slate-800/60 border-slate-700 text-slate-300 hover:bg-slate-700/70 hover:border-slate-600 cursor-pointer select-none";
                              } else if (isThisCorrect) {
                                cls += "bg-emerald-950/70 border-emerald-500 text-emerald-200 font-extrabold cursor-default select-text";
                              } else if (opt === selectedAnswers[idx] && !isThisCorrect) {
                                cls += "bg-rose-950/70 border-rose-500 text-rose-200 cursor-default select-text";
                              } else {
                                cls += "bg-slate-800/30 border-slate-800/50 text-slate-300 cursor-default select-text";
                              }
                              return (
                                <div
                                  key={oIdx}
                                  onClick={async () => {
                                    if (evaluatingJitKeys[rKey]) return;

                                    setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
                                    revealedQuestionsRef.current = { ...revealedQuestionsRef.current, [idx]: true };

                                    const jitResult = await handleEvaluateJitAnswer(rKey, {
                                      question: q.question,
                                      options: q.options,
                                      category: selectedTopic?.category,
                                      topicTitle: selectedTopic?.title
                                    }, opt);

                                    if (jitResult && (typeof jitResult.correctIndex === 'number' && jitResult.correctIndex >= 0 || jitResult.correctAnswer)) {
                                      let freshExplanation = jitResult.explanation || q.explanation;
                                      if (q.explanation && freshExplanation && !freshExplanation.includes('📚') && q.explanation.includes('📚')) {
                                        const refIdx = q.explanation.indexOf('📚');
                                        freshExplanation = `${freshExplanation.trim()}\n\n${q.explanation.slice(refIdx).trim()}`;
                                      }
                                      let matchedOpt = q.answer;

                                      // 1. AI가 지정한 correctIndex 기반으로 100% 정확한 보기 텍스트 직접 추출
                                      if (typeof jitResult.correctIndex === 'number' && jitResult.correctIndex >= 0 && q.options && q.options[jitResult.correctIndex]) {
                                        matchedOpt = q.options[jitResult.correctIndex];
                                      } else if (jitResult.correctAnswer) {
                                        const jitAns = String(jitResult.correctAnswer).trim();
                                        matchedOpt = (q.options || []).find(opt => String(opt).trim() === jitAns)
                                                      || (q.options || []).find(opt => normalizeMcText(opt) === normalizeMcText(jitAns))
                                                      || jitAns;
                                      }

                                      const matchedOptIdx = (q.options || []).indexOf(matchedOpt);
                                      const nextCorrectIndex = matchedOptIdx >= 0 ? matchedOptIdx : q.correctIndex;

                                      q.answer = matchedOpt;
                                      q.correctIndex = nextCorrectIndex;
                                      q.explanation = freshExplanation;

                                      setAiQuestions(prev => {
                                        const updated = [...prev];
                                        if (updated[idx]) {
                                          updated[idx] = {
                                            ...updated[idx],
                                            answer: matchedOpt,
                                            correctIndex: nextCorrectIndex,
                                            explanation: freshExplanation
                                          };
                                        }
                                        return updated;
                                      });
                                    }

                                    const nextAnswers = { ...selectedAnswers, [idx]: opt };
                                    setSelectedAnswers(nextAnswers);

                                    // 서버 세션 동기화 (디바운스 적용)
                                    if (selectedTopic && selectedTopic.id && !selectedTopic.isReadOnly) {
                                      lastSyncStateRef.current.selectedAnswers = nextAnswers;
                                      syncReviewSessionImmediately(aiQuestions, { selectedAnswers: nextAnswers });
                                    }

                                    const normalizeAns = (s) => (s || '').replace(/^\d+\.\s*/, '').trim();
                                    if (isDesktop) {
                                      if (normalizeAns(opt) === normalizeAns(q.answer)) {
                                        setTimeout(() => {
                                          const cards = quizBodyRef.current?.querySelectorAll('.quiz-card-item');
                                          if (cards && cards[idx]) {
                                            quizBodyRef.current?.scrollTo({ top: cards[idx].offsetTop, behavior: 'smooth' });
                                          }
                                        }, 600);
                                      }
                                    }
                                  }}
                                  className={cls}
                                >
                                  <span className="flex gap-2 items-center select-text w-full">
                                    <span className="font-bold text-[15px] flex-shrink-0 select-none text-slate-300">{['①','②','③','④'][oIdx]}</span>
                                    <LatexRenderer text={cleanOptionText(opt)} katexLoaded={katexLoaded} className="inline select-text" enableAddFormula={true} />
                                  </span>
                                </div>
                              );
                            })}
                            {answered && (
                              <div className={`mt-2 text-[14px] sm:text-[16px] leading-relaxed ${
                                (!isDesktop)
                                  ? `p-0 bg-transparent border-0 ${isCorrect ? 'text-emerald-400' : 'text-rose-400'}`
                                  : `p-3 rounded-xl ${isCorrect ? 'bg-emerald-950/50 border border-emerald-500/30 text-emerald-200' : 'bg-rose-950/50 border border-rose-500/30 text-rose-200'}`
                              }`}>
                                <span className="font-black">{isCorrect ? '✅ 정답!' : '❌ 오답'}</span>
                                {!isCorrect && (
                                  <span className="ml-2 inline-flex items-center gap-1">
                                    정답: <strong className="inline-block"><LatexRenderer text={cleanOptionText(q.answer)} katexLoaded={katexLoaded} className="inline" enableAddFormula={true} /></strong>
                                  </span>
                                )}
                                {q.explanation && <div className="mt-1.5 text-[14px] sm:text-[16px] text-slate-300"><LatexRenderer text={q.explanation} katexLoaded={katexLoaded} isMarkdown={true} enableAddFormula={true} isExplanation={true} formulaSource="tutor" /></div>}

                                 {/* AI 해설 및 보기분석 버튼 패널 */}
                                 <div className="mt-3 pt-3 border-t border-slate-700/50">
                                   <div className="flex flex-wrap items-center gap-2 mb-2">
                                     {/* 문제조정 버튼 */}
                                      {adjustingInputKey !== rKey && (
                                        <button
                                          onClick={() => setAdjustingInputKey(rKey)}
                                          className="text-[10px] px-3 py-1.5 rounded-lg border border-indigo-500/30 text-indigo-300 hover:bg-indigo-500/10 font-bold transition-all cursor-pointer"
                                        >
                                          🛠️ 문제조정 (AI 피드백)
                                        </button>
                                      )}
                                     
                                     {/* 보기별 정밀 분석 해설 보기 버튼 */}
                                     {!reviewOptionExplanations[idx] && (
                                       <button
                                         onClick={() => handleRequestOptionExplanation('review', idx, q.question, q.options, q.answer)}
                                         className="text-[10px] px-3 py-1.5 rounded-lg border border-violet-500/30 text-violet-300 hover:bg-violet-500/10 font-bold transition-all cursor-pointer"
                                       >
                                         🔍 보기별 정밀 분석 해설 보기 (AI)
                                       </button>
                                     )}

                                     {/* AI 튜터 버튼 */}
                                     <button
                                       onClick={() => setActiveTutorInputKey(prev => prev === rKey ? null : rKey)}
                                       className="text-[10px] px-3 py-1.5 rounded-lg border border-violet-500/30 text-violet-300 hover:bg-violet-500/10 font-bold transition-all cursor-pointer flex items-center gap-1 active:scale-95 duration-200"
                                     >
                                       💬 AI 튜터
                                     </button>
                                   </div>

                                   {/* 문제조정 입력 및 결과 보드 */}
                                    {adjustingInputKey === rKey && (
                                      <div className="mt-2 w-full">
                                        <label className="block text-[10px] font-black text-indigo-400 mb-1">🛠️ 문제조정 의견을 제시해 주세요:</label>
                                        <textarea
                                          rows={2}
                                          value={adjustingText[rKey] || ''}
                                          onChange={(e) => {
                                            const text = e.target.value;
                                            setAdjustingText(prev => ({ ...prev, [rKey]: text }));
                                          }}
                                          placeholder="예: 수치를 20m로 변경해줘, 난이도를 낮춰줘 등..."
                                          className="w-full text-xs p-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 mb-2 resize-none"
                                        />
                                        <div className="flex gap-2 justify-end">
                                          <button
                                            onClick={() => setAdjustingInputKey(null)}
                                            className="text-[10px] px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition-colors font-bold cursor-pointer"
                                          >
                                            취소
                                          </button>
                                          <button
                                            onClick={() => handleAdjustQuestion('review', idx, q)}
                                            disabled={adjustingLoading[rKey]}
                                            className="text-[10px] px-3 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white transition-colors font-bold cursor-pointer disabled:opacity-50"
                                          >
                                            {adjustingLoading[rKey] ? '조정 중...' : '조정하기'}
                                          </button>
                                        </div>
                                        {adjustingLoading[rKey] && (
                                          <div className="text-[10px] text-indigo-400 font-bold animate-pulse py-1.5 mt-2">⏳ AI가 의견을 반영하여 문제를 조율 중입니다...</div>
                                        )}
                                      </div>
                                    )}

                                    {/* AI 튜터 입력 및 답변 보드 */}
                                    {activeTutorInputKey === rKey && (() => {
                                      const key = rKey;
                                      const isCollapsed = !!tutorCollapsed[key];
                                      const hasPanel = !!(tutorAnswers[key]?.text || tutorAnswers[key]?.loading || tutorAnswers[key]?.error);
                                      return (
                                        <div className="mt-2 w-full">
                                          <div className="flex justify-between items-center mb-1">
                                            <label className="block text-[10px] font-black text-violet-400">💬 AI 튜터 질문하기 (이 문제에 대해 물어보세요):</label>
                                            {hasPanel && (
                                              <button
                                                onClick={() => setTutorCollapsed(prev => ({ ...prev, [key]: !prev[key] }))}
                                                className="text-[9px] sm:text-[10px] text-slate-500 hover:text-slate-300 transition-all cursor-pointer font-bold select-none active:scale-95 duration-150 bg-transparent border-0 p-0 hover:underline"
                                              >
                                                {isCollapsed ? '[열기]' : '[접기]'}
                                              </button>
                                            )}
                                          </div>
                                          <textarea
                                            rows={3}
                                            value={tutorInputText[key] || ''}
                                            onChange={(e) => {
                                              const text = e.target.value;
                                              setTutorInputText(prev => ({ ...prev, [key]: text }));
                                            }}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter' && !e.shiftKey) {
                                                e.preventDefault();
                                                const isPending = tutorAnswers[key]?.loading;
                                                const hasText = (tutorInputText[key] || '').trim();
                                                if (!isPending && hasText) {
                                                  handleAskCardTutor(key, q);
                                                }
                                              }
                                            }}
                                            placeholder="예: 이 공식이 유도되는 세부적인 역학적 기작을 설명해줘, 이 보기에서 마찰 저항이 왜 감쇄하는지 자세히 알려줘 등..."
                                            className="w-full text-xs p-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-slate-500 mb-2 resize-none"
                                          />
                                          <div className="flex gap-2 justify-end">
                                            <button
                                              onClick={() => setActiveTutorInputKey(null)}
                                              className="text-[10px] px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition-colors font-bold cursor-pointer"
                                            >
                                              취소
                                            </button>
                                            <button
                                              disabled={tutorAnswers[key]?.loading || !(tutorInputText[key] || '').trim()}
                                              onClick={() => handleAskCardTutor(key, q)}
                                              className="text-[10px] px-2.5 py-1 rounded bg-slate-300 hover:bg-slate-200 disabled:bg-slate-800 disabled:text-slate-500 text-slate-900 font-bold transition-all cursor-pointer active:scale-95 duration-200"
                                            >
                                              {tutorAnswers[key]?.loading ? '답변 작성 중...' : '질문하기'}
                                            </button>
                                          </div>

                                          {/* AI Tutor In-Card Answer Panel */}
                                          {!isCollapsed && (
                                            <>
                                              {tutorAnswers[key]?.loading && (
                                                <div className="py-2.5 flex flex-col gap-1.5 animate-pulse select-text mt-2 border-t border-violet-500/10">
                                                  <div className="text-[10px] text-violet-400 font-bold flex items-center gap-1.5">
                                                    <div className="w-1.5 h-1.5 bg-violet-500 rounded-full animate-ping"></div>
                                                    <span>⏳ AI 튜터가 답변을 구성하는 중...</span>
                                                  </div>
                                                  <div className="h-4 bg-slate-800 rounded w-5/6"></div>
                                                  <div className="h-4 bg-slate-800 rounded w-4/6"></div>
                                                </div>
                                              )}
                                              {tutorAnswers[key]?.error && (
                                                <div className="text-[10px] text-rose-400 font-bold select-text mt-2 border-t border-violet-500/10 pt-2">❌ 답변 오류: {tutorAnswers[key].error}</div>
                                              )}
                                              {tutorAnswers[key]?.text && !tutorAnswers[key]?.loading && (
                                                <div className="mt-2 pt-2 border-t border-violet-500/20 select-text">
                                                  <div className="text-[11px] font-black text-violet-400 mb-1.5">💬 AI 튜터 답변</div>
                                                  <div className="tutor-response-content text-[14px] sm:text-[16px] text-slate-200 leading-relaxed whitespace-pre-wrap select-text text-left w-full">
                                                    <LatexRenderer text={tutorAnswers[key].text} katexLoaded={katexLoaded} enableAddFormula={true} formulaSource="tutor" isMarkdown={true} />
                                                  </div>
                                                </div>
                                              )}
                                            </>
                                          )}
                                        </div>
                                      );
                                    })()}

                                   {/* 보기별 정밀 분석 결과 */}
                                   {reviewOptionExplanations[idx]?.loading && (
                                     <div className="py-2.5 flex flex-col gap-1.5 animate-pulse select-text">
                                       <div className="text-[10px] text-violet-400 font-bold flex items-center gap-1.5">
                                         <div className="w-1.5 h-1.5 bg-violet-500 rounded-full animate-ping"></div>
                                         <span>⏳ AI가 각 보기의 정/오답 메커니즘을 정밀 분석 중...</span>
                                       </div>
                                       <div className="h-4 bg-slate-800 rounded w-5/6"></div>
                                       <div className="h-4 bg-slate-800 rounded w-4/6"></div>
                                     </div>
                                   )}
                                   {reviewOptionExplanations[idx]?.error && (
                                     <div className="text-[10px] text-rose-400 font-bold select-text">❌ 보기 해설 실패: {reviewOptionExplanations[idx].error}</div>
                                   )}
                                   {reviewOptionExplanations[idx]?.text && !reviewOptionExplanations[idx]?.loading && (
                                      <div className="mt-2 select-text w-full">
                                       <div className="text-[14px] sm:text-[16px] font-black text-violet-400 mb-2">🔍 보기별 정밀 분석 해설 (오답 및 정답 사유)</div>
                                       <div className="text-[14px] sm:text-[16px] text-slate-200 leading-relaxed whitespace-pre-wrap select-text">
                                         <LatexRenderer text={reviewOptionExplanations[idx].text} katexLoaded={katexLoaded} enableAddFormula={true} />
                                       </div>
                                     </div>
                                   )}
                                 </div>
                               </div>
                             )}
                           </div>
                         )}

                        {/* Subjective Reveal */}
                        {isSubj && (
                          (q.type === '주관식 (앞글자)') ? (
                            <div className="space-y-3 w-full animate-fade-in">
                              {(() => {
                                const scoredIndices = [];
                                aiQuestions.forEach((_, i) => {
                                  scoredIndices.push(i);
                                });
                                const M = scoredIndices.length;
                                const baseWeight = M > 0 ? Math.floor(100 / M) : 10;
                                const remainder = M > 0 ? (100 - (baseWeight * M)) : 0;
                                const sIdx = scoredIndices.indexOf(idx);
                                const W = sIdx !== -1 ? (sIdx < remainder ? (baseWeight + 1) : baseWeight) : 0;
                                return (
                                  <AcronymQuiz
                                                                      gradingLoading={gradingLoading[idx]} 
                                    questionIdx={idx} 
                                    q={q} 
                                    tableAnswers={tableAnswers} 
                                    setTableAnswers={setTableAnswers} 
                                    tableAnswersRef={tableAnswersRef}
                                    revealed={isRevd} 
                                    katexLoaded={katexLoaded} 
                                    tableGradingResults={tableGradingResults}
                                    weight={W}
                                    onSubmit={reviewQuizHandlers[idx]?.onSubmitAcronym}
                                  gradeSingleAcronymCell={stableGradeSingleAcronymCell}
                                    cellGradingLoading={cellGradingLoading}
                                    floatedTableId={floatedTableId}
                                    setFloatedTableId={setFloatedTableId}
                                    isExam={false}
                                  />
                                );
                              })()}
                              {!isRevd ? (
                                <button
                                  onClick={async () => {
                                    if (gradingLoading[idx]) return;
                                    await gradeAcronymQuestion(idx, q);
                                    setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
                                  }}
                                  className={`w-full py-3 bg-slate-600 hover:bg-slate-500 text-white border border-slate-500/50 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer flex items-center justify-center gap-1.5 active:scale-95 shadow-md shadow-slate-600/10 font-black ${
                                    gradingLoading[idx] ? 'opacity-50 pointer-events-none' : ''
                                  }`}
                                >
                                  {gradingLoading[idx] ? 'AI 채점 진행 중...' : '제출하고 채점하기 →'}
                                </button>
                              ) : (
                                <div className={`p-0 sm:p-4 rounded-none sm:rounded-xl border-0 sm:border space-y-3 text-left transition-all ${getTableContainerClasses(idx, q, isRevd)}`}>
                                  <div className={`text-[14px] sm:text-[16px] font-black flex justify-between items-center ${getTableBannerTitleClasses(idx, q)}`}>
                                    <span>{getTableBannerStatusText(idx, q)}</span>
                                  </div>
                                  {renderDetailedAcronymFeedback(idx, q, W)}
                                  {renderCardTutorChat(rKey, q)}
                                </div>
                              )}
                            </div>
                          ) : isCalculationQuestion(q, selectedTopic?.category || examTopic?.category) ? (() => {
                            const healedQ = healQuizQuestionObject(q);
                            const items = healedQ.calcItems || [];
                            const activeGradingResults = showExam ? examTableGradingResults : tableGradingResults;
                            return (
                            <div className="space-y-3 w-full animate-fade-in">
                              <div className={`p-3.5 sm:p-5 rounded-xl border space-y-4 text-left transition-all ${getSubjectiveContainerClasses(idx, isRevd)}`}>
                                <div className="flex items-center justify-between border-b border-slate-700/60 pb-2.5">
                                  <span className="text-xs sm:text-sm font-extrabold text-sky-400 flex items-center gap-1.5">
                                    <span>🔢</span> 수치 계산 답안 작성
                                  </span>
                                  <span className="text-xs text-slate-400 font-medium">
                                    {`총 ${items.length}개 항목`}
                                  </span>
                                </div>

                                <div className="space-y-3">
                                  {items.map((item, iIdx) => {
                                      const inputId = item.id || `INPUT_${iIdx+1}`;
                                      const inputKey = `${idx}_${inputId}`;
                                      const gradingResult = activeGradingResults[inputKey];
                                      const score = gradingResult?.score;
                                      const isCorrect = gradingResult ? gradingResult.isCorrect : false;

                                      let textColorClass = 'text-slate-100 border-slate-700/80 focus:border-sky-500 font-medium';
                                      if (isRevd) {
                                        if (isCorrect || (score !== undefined && score >= 8)) {
                                          textColorClass = 'text-emerald-400 font-bold border-emerald-500/50 bg-emerald-950/20';
                                        } else if (score !== undefined && score >= 5) {
                                          textColorClass = 'text-yellow-400 font-bold border-yellow-500/50 bg-yellow-950/20';
                                        } else if (gradingResult) {
                                          textColorClass = 'text-rose-400 font-bold border-rose-500/50 bg-rose-950/20';
                                        }
                                      }

                                      return (
                                        <div key={item.id || iIdx} className="space-y-1.5 text-left">
                                          <div className="text-xs sm:text-sm font-bold text-sky-300 flex items-center justify-between pl-0.5">
                                            <LatexRenderer text={item.label || `(${iIdx + 1}) 수치 항목`} katexLoaded={katexLoaded} />
                                            {isRevd && (
                                              <button
                                                type="button"
                                                disabled={gradingLoading[inputKey] || gradingLoading[idx]}
                                                onClick={async (e) => {
                                                  e.stopPropagation();
                                                  if (gradingLoading[inputKey] || gradingLoading[idx]) return;
                                                  await gradeTableQuestion(idx, q, [inputId], true);
                                                }}
                                                className={`text-xs px-2.5 py-0.5 rounded-lg font-black transition-all cursor-pointer flex items-center gap-1 border shadow-sm ${
                                                  isCorrect || (score !== undefined && score >= 8)
                                                    ? 'bg-emerald-950/60 text-emerald-400 border-emerald-500/50 hover:bg-emerald-900/80 active:scale-95'
                                                    : (score !== undefined && score >= 5
                                                        ? 'bg-yellow-950/60 text-yellow-400 border-yellow-500/50 hover:bg-yellow-900/80 active:scale-95'
                                                        : 'bg-rose-950/60 text-rose-400 border-rose-500/50 hover:bg-rose-900/80 active:scale-95')
                                                }`}
                                                title="클릭 시 이 수치 항목만 AI 재채점 수행"
                                              >
                                                {gradingLoading[inputKey] || gradingLoading[idx] ? (
                                                  <span className="animate-spin text-[10px]">⏳</span>
                                                ) : null}
                                                <span>
                                                  {gradingResult?.isError || score === undefined || score === null
                                                    ? '재채점'
                                                    : `${Math.round(((score / 10) * (25 / items.length)) * 10) / 10}점`}
                                                </span>
                                                <span className="text-[10px] opacity-75">🔄</span>
                                              </button>
                                            )}
                                          </div>
                                          <BufferedTextarea
                                            disabled={gradingLoading[idx] || gradingLoading[inputKey]}
                                            data-answer-key={inputKey}
                                            value={tableAnswers[inputKey] || ''}
                                            onChange={(val) => {
                                              tableAnswersRef.current[inputKey] = val;
                                              setTableAnswers(prev => ({ ...prev, [inputKey]: val }));
                                            }}
                                            onKeystroke={(val) => {
                                              tableAnswersRef.current[inputKey] = val;
                                            }}
                                            onKeyDown={async (e) => {
                                              if (e.key === 'Enter' && !e.shiftKey) {
                                                e.preventDefault();
                                                if (gradingLoading[inputKey] || gradingLoading[idx]) return;
                                                if (isRevd) {
                                                  await gradeTableQuestion(idx, q, [inputId], true);
                                                } else {
                                                  await gradeTableQuestion(idx, q);
                                                  setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
                                                }
                                              }
                                            }}
                                            placeholder="계산 공식 대입 과정 및 최종 수치 답안을 입력하세요..."
                                            className={`w-full bg-slate-950 border rounded-lg p-2.5 text-xs sm:text-sm resize-none min-h-[48px] focus:ring-1 focus:ring-sky-500 transition-all ${textColorClass}`}
                                          />
                                        </div>
                                      );
                                    })}
                                </div>

                                {!isRevd ? (
                                  <button
                                    onClick={async () => {
                                      if (gradingLoading[idx]) return;
                                      await gradeTableQuestion(idx, q);
                                      setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
                                    }}
                                    className={`w-full py-3 bg-sky-600 hover:bg-sky-500 text-white border border-sky-400/40 rounded-xl text-xs sm:text-sm font-bold transition-all duration-200 cursor-pointer flex items-center justify-center gap-1.5 active:scale-95 shadow-md shadow-sky-600/20 font-black ${
                                      gradingLoading[idx] ? 'opacity-50 pointer-events-none' : ''
                                    }`}
                                  >
                                    {gradingLoading[idx] ? 'AI 계산 채점 진행 중...' : '계산 답안 제출 및 채점하기 →'}
                                  </button>
                                ) : (
                                  <div className="space-y-3 text-left">
                                    <div className={`p-3 rounded-xl font-bold text-sm ${getTableBannerTitleClasses(idx, q)}`}>
                                      <span>{getTableBannerStatusText(idx, q)}</span>
                                    </div>
                                    {q.explanation && (
                                      <div className="p-3 bg-slate-900/90 rounded-xl border border-slate-800 text-xs sm:text-sm leading-relaxed">
                                        <span className="font-extrabold text-amber-400">📝 풀이 및 해설:</span>
                                        <div className="mt-1 text-slate-200">
                                          <LatexRenderer text={q.explanation} katexLoaded={katexLoaded} isMarkdown={true} enableAddFormula={true} isExplanation={true} formulaSource="tutor" />
                                        </div>
                                      </div>
                                    )}
                                    {renderDetailedTableFeedback(idx, q, 25)}
                                    {renderCardTutorChat(rKey, q)}
                                  </div>
                                )}
                              </div>
                            </div>
                            );
                          })() : (!isCalculationQuestion(q, selectedTopic?.category || examTopic?.category) && !!(q.tableData || q.comparisonTableData)) ? (
                            <div className="space-y-3 w-full">
                              {(() => {
                                const scoredIndices = [];
                                aiQuestions.forEach((_, i) => {
                                  scoredIndices.push(i);
                                });
                                const M = scoredIndices.length;
                                const baseWeight = M > 0 ? Math.floor(100 / M) : 10;
                                const remainder = M > 0 ? (100 - (baseWeight * M)) : 0;
                                const sIdx = scoredIndices.indexOf(idx);
                                const W = sIdx !== -1 ? (sIdx < remainder ? (baseWeight + 1) : baseWeight) : 0;
                                return (
                                  <TableQuiz 
                                    questionIdx={idx} 
                                    q={q} 
                                    tableAnswers={tableAnswers} 
                                    setTableAnswers={setTableAnswers} 
                                    tableAnswersRef={tableAnswersRef}
                                    revealed={isRevd} 
                                    katexLoaded={katexLoaded} 
                                    tableGradingResults={tableGradingResults}
                                    weight={W}
                                    onSubmit={reviewQuizHandlers[idx]?.onSubmitTable}
                                    onGradeOverviewStep={reviewQuizHandlers[idx]?.onGradeOverviewStep}
                                    gradingLoading={!!gradingLoading[idx]}
                                    gradeSingleTableCell={stableGradeSingleTableCell}
                                    cellGradingLoading={cellGradingLoading}
                                    floatedTableId={floatedTableId}
                                    setFloatedTableId={setFloatedTableId}
                                    isExam={false}
                                  />
                                );
                              })()}
                              {!isRevd ? (
                                !isOverviewReview(q) && !isNATMFlowchart(idx, q, false) && (
                                  <button
                                    onClick={async () => {
                                      if (gradingLoading[idx]) return;
                                      await gradeTableQuestion(idx, q);
                                      setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
                                    }}
                                    className={`w-full py-3 bg-slate-600 hover:bg-slate-500 text-white border border-slate-500/50 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer flex items-center justify-center gap-1.5 active:scale-95 shadow-md shadow-slate-600/10 font-black ${
                                      gradingLoading[idx] ? 'opacity-50 pointer-events-none' : ''
                                    }`}
                                  >
                                    {gradingLoading[idx] ? 'AI 채점 진행 중...' : '제출하고 채점하기 →'}
                                  </button>
                                )
                              ) : (() => {
                                const isOverview = isOverviewReview(q);
                                if (isOverview) {
                                  return (
                                    <div className="mt-2.5 pt-2.5 border-t border-slate-800/40 text-left">
                                      {renderCardTutorChat(rKey, q)}
                                    </div>
                                  );
                                }
                                if (isNATMFlowchart(idx, q, false)) {
                                  return null;
                                }
                                return (
                                  <div className={`p-0 sm:p-4 rounded-none sm:rounded-xl border-0 sm:border space-y-3 text-left transition-all ${getTableContainerClasses(idx, q, isRevd)}`}>
                                    {/* 테이블 주관식 개별 피드백 */}
                                    <div className={`text-[14px] sm:text-[16px] font-black flex justify-between items-center ${getTableBannerTitleClasses(idx, q)}`}>
                                      <span>{getTableBannerStatusText(idx, q)}</span>
                                    </div>
                                    {q.explanation && (
                                      <div className="mt-2 pt-2 border-t border-current/10 text-[14px] sm:text-[16px] select-text">
                                        <span className="font-extrabold text-amber-400">📝 해설:</span>
                                        <div className="mt-1 text-[14px] sm:text-[16px] text-slate-200 leading-relaxed">
                                          <LatexRenderer text={q.explanation} katexLoaded={katexLoaded} isMarkdown={true} enableAddFormula={true} isExplanation={true} formulaSource="tutor" />
                                        </div>
                                      </div>
                                    )}
                                    {renderDetailedTableFeedback(idx, q, W)}
                                    {renderCardTutorChat(rKey, q)}
                                  </div>
                                );
                              })()}
                            </div>
                          ) : (!q.tableData && !q.comparisonTableData && !isFlowchartQuestion(idx, q, false)) ? (
                            <div className="space-y-3 w-full animate-fade-in">
                              <div className={`p-0 sm:p-4 rounded-none sm:rounded-xl border-0 sm:border space-y-3 text-left transition-all ${getSubjectiveContainerClasses(idx, isRevd)}`}>
                                <div className="space-y-1">
                                  <div className="relative">
                                      <BufferedTextarea
                                        disabled={gradingLoading[idx]}
                                        data-answer-key={`${idx}_INPUT`}
                                        value={tableAnswers[`${idx}_INPUT`] || ''}
                                        onChange={(val) => {
                                          tableAnswersRef.current[`${idx}_INPUT`] = val;
                                          setTableAnswers(prev => ({ ...prev, [`${idx}_INPUT`]: val }));
                                        }}
                                        onKeystroke={(val) => {
                                          tableAnswersRef.current[`${idx}_INPUT`] = val;
                                        }}
                                        onKeyDown={async (e) => {
                                          if (e.key === 'Enter' && !e.shiftKey) {
                                            e.preventDefault();
                                            if (!gradingLoading[idx]) {
                                              await gradeSubjectiveQuestion(idx, q);
                                              setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
                                            }
                                          }
                                        }}
                                        rows={1}
                                        placeholder={q.type === '주관식 (개요)' ? "핵심 키워드들을 쉼표(,)로 구분하여 입력하세요 (예: 키워드1, 키워드2, 키워드3)" : (q.type === '주관식 (단답형)' || q.type === '주관식 (단답)') ? "답안을 입력하세요 (한글 50~120자 내외)" : "답안을 입력하세요 (한글 10~15자 내외)"}
                                        className={`subjective-quiz-textarea w-full bg-slate-900 border focus:border-slate-500 rounded-xl pl-3 pr-[60px] py-2 text-[14px] sm:text-[16px] focus:outline-none transition-all resize-none overflow-hidden ${getSubjectiveColorClasses(idx, isRevd)}`}
                                      />
                                    {idx !== 1 && tableGradingResults[`${idx}_INPUT`]?.score !== undefined && (() => {
                                      const displayScore = Math.round(((tableGradingResults[`${idx}_INPUT`].score / 10) * W) * 10) / 10;
                                      const isLoading = gradingLoading[idx];
                                      return (
                                        <button
                                          disabled={isLoading}
                                          onClick={async (e) => {
                                            e.stopPropagation();
                                            if (isLoading) return;
                                            await gradeSubjectiveQuestion(idx, q, true);
                                            setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
                                          }}
                                          title="클릭 시 이 문항을 재평가합니다"
                                          className={`absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 select-none z-10 font-black text-[10px] text-amber-400 bg-transparent border-0 cursor-pointer hover:underline ${
                                            isLoading ? 'animate-pulse' : ''
                                          }`}
                                          style={{ outline: 'none' }}
                                        >
                                          {isLoading ? (
                                            <span className="flex items-center gap-1">
                                              <svg className="animate-spin h-3 w-3 text-amber-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                              </svg>
                                              ...
                                            </span>
                                          ) : (
                                            `${displayScore}점 ↻`
                                          )}
                                        </button>
                                      );
                                    })()}


</div>
                                </div>
                                {isRevd && tableGradingResults[`${idx}_INPUT`] && (
                                  <div className="mt-2 p-0 sm:p-2.5 select-text text-left animate-fade-in text-slate-100 text-[14px] sm:text-[16px]">
                                    <div className="text-[14px] sm:text-[16px] font-black flex justify-between items-center mb-0.5">
                                      <span className={getSubjectiveTextColorClass(idx)}>{getSubjectiveStatusText(idx)}</span>
                                    </div>
                                    <div className="text-[14px] sm:text-[16px] leading-relaxed opacity-90"><LatexRenderer text={tableGradingResults[`${idx}_INPUT`].reason} katexLoaded={katexLoaded} isMarkdown={true} highlightBold={true} /></div>
                                    <div className="mt-1.5 pt-1.5 border-t border-current/10 text-[14px] sm:text-[16px] select-text model-answer-section">
                                      <span className="font-extrabold">💡 모범 답안:</span>
                                      <div className="mt-1 text-[14px] sm:text-[16px] text-slate-200 leading-relaxed">
                                        <LatexRenderer 
                                          text={
                                            (() => {
                                              const ans = getCanonicalModelAnswer(q);
                                              const grading = tableGradingResults[`${idx}_INPUT`];
                                              let baseAns = (grading?.suggestedModelAnswer && !/^(success|ok|true|false)$/i.test(grading.suggestedModelAnswer.trim()))
                                                ? grading.suggestedModelAnswer
                                                : ans;
                                              baseAns = stripHtmlTagsFromRawData(baseAns);
                                              return baseAns;
                                            })()
                                          } 
                                          katexLoaded={katexLoaded} 
                                          isMarkdown={true} 
                                          highlightBold={true} 
                                          enableAddFormula={true} 
                                        />
                                      </div>
                                    </div>
                                    {q.concept && (!q.formula || q.concept !== getCanonicalModelAnswer(q)) && (
                                      <div className="mt-2 pt-2 border-t border-current/10 text-[14px] sm:text-[16px] select-text">
                                        <span className="font-extrabold text-indigo-400">💡 핵심 개념:</span>
                                        <div className="mt-1 text-[14px] sm:text-[16px] text-slate-200 leading-relaxed">
                                          <LatexRenderer text={q.concept} katexLoaded={katexLoaded} isMarkdown={true} enableAddFormula={true} />
                                        </div>
                                      </div>
                                    )}
                                    {q.explanation && (
                                      <div className="mt-2 pt-2 border-t border-current/10 text-[14px] sm:text-[16px] select-text">
                                        <span className="font-extrabold text-amber-400">📝 해설:</span>
                                        <div className="mt-1 text-[14px] sm:text-[16px] text-slate-200 leading-relaxed">
                                          <LatexRenderer text={q.explanation} katexLoaded={katexLoaded} isMarkdown={true} enableAddFormula={true} isExplanation={true} formulaSource="tutor" />
                                        </div>
                                      </div>
                                    )}
                                    {!isFlowchartQuestion(idx, q, false) && (
                                      <div className="mt-2.5 pt-2.5 border-0 sm:border-t sm:border-current/10 text-left">
                                        {renderCardTutorChat(rKey, q)}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                              {!isRevd && !isFlowchartQuestion(idx, q, false) ? (
                                <button
                                  onClick={async () => {
                                    if (gradingLoading[idx]) return;
                                    await gradeSubjectiveQuestion(idx, q);
                                    setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
                                  }}
                                  className={`w-full py-3 bg-slate-600 hover:bg-slate-500 text-white border border-slate-500/50 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer flex items-center justify-center gap-1.5 active:scale-95 shadow-md shadow-slate-600/10 font-black ${
                                    gradingLoading[idx] ? 'opacity-50 pointer-events-none' : ''
                                  }`}
                                >
                                  {gradingLoading[idx] ? 'AI 채점 진행 중...' : '제출하고 채점하기 →'}
                                </button>
                              ) : (
                                false && (
                                  <div className="md:bg-blue-950/40 md:border md:border-blue-500/30 md:rounded-xl md:p-4 p-0 bg-transparent border-0 space-y-2">
                                    <div className="flex justify-between items-center text-[11px] font-black text-amber-400">
                                      <span>📝 상세 해설</span>
                                      <button
                                        onClick={() => setRevealedQuestions(prev => ({ ...prev, [idx]: false }))}
                                        className="text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 px-2 py-0.5 rounded transition-colors cursor-pointer font-bold"
                                        title="답안 접기"
                                      >
                                        접기 ✕
                                      </button>
                                    </div>
                                    {q.concept && (
                                      <div className="space-y-1 text-left">
                                        <span className="text-[10px] font-black text-indigo-400">💡 핵심 개념: </span>
                                        <div className="text-sm text-slate-200 leading-relaxed"><LatexRenderer text={q.concept} katexLoaded={katexLoaded} isMarkdown={true} enableAddFormula={true} /></div>
                                      </div>
                                    )}
                                    {q.explanation && (
                                      <div className="space-y-1 text-left pt-2 border-t border-amber-500/10">
                                        <span className="text-[10px] font-black text-amber-400">📝 해설: </span>
                                        <div className="text-sm text-slate-200 leading-relaxed"><LatexRenderer text={q.explanation} katexLoaded={katexLoaded} isMarkdown={true} enableAddFormula={true} isExplanation={true} formulaSource="tutor" /></div>
                                      </div>
                                    )}
                                    {renderCardTutorChat(rKey, q)}
                                  </div>
                                )
                              )}
                            </div>
                          ) : (
                            isRevd && (
                              <div className="md:bg-blue-950/40 md:border md:border-blue-500/30 md:rounded-xl md:p-4 p-0 bg-transparent border-0 space-y-2 model-answer-section">
                                <div className="flex justify-between items-center text-[11px] font-black text-amber-400">
                                  <span>📝 모범 답안</span>
                                </div>
                                {q.concept && (
                                  <div className="space-y-1">
                                    <span className="text-[10px] font-black text-indigo-400">💡 핵심 개념: </span>
                                    <div className="text-sm text-slate-200 leading-relaxed"><LatexRenderer text={q.concept} katexLoaded={katexLoaded} isMarkdown={true} enableAddFormula={true} /></div>
                                  </div>
                                )}
                                {q.formula && (
                                  <div className="space-y-1 pt-2 border-t border-amber-500/10">
                                    <span className="text-[10px] font-black text-rose-400">📐 공식/개념도: </span>
                                    <div className="text-sm text-slate-200 leading-relaxed bg-slate-900/40 p-4 rounded-xl border border-slate-800/40 my-1 text-left w-full"><LatexRenderer text={q.formula} katexLoaded={katexLoaded} isMarkdown={true} enableAddFormula={true} /></div>
                                  </div>
                                )}
                                {!q.concept && !q.formula && (
                                  <div className="text-sm text-slate-200 leading-relaxed"><LatexRenderer text={q.answer || '답안 없음'} katexLoaded={katexLoaded} isMarkdown={true} enableAddFormula={true} /></div>
                                )}
                              </div>
                            )
                          )
                        )}
                      </div>
                    );
                  })
}
    </>
  );
}

export default ReviewQuestionList;
