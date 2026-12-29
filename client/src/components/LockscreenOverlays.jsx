import React from 'react';
import { ChevronDown, Clock, HelpCircle, Info, Lightbulb, Lock, Presentation, RefreshCw, RotateCcw, Sparkles, Unlock, X } from 'lucide-react';
import { LatexRenderer } from './LatexRenderer';
import { safeSessionStorage } from '../utils/storage';

export function LockscreenOverlays({
  cleanSuggestedModelAnswer,
  fetchLockscreenPool,
  fetchLockscreenQuestion,
  generatingSlideTopicIds,
  getLockscreenAnswersMap,
  getLockscreenQuestionKey,
  handleGradeLockscreenAnswer,
  handleNextLockscreenQuestion,
  handleOpenLockscreenHint,
  handleOpenQuestionPreview,
  handleOpenTopicSlides,
  handlePrevLockscreenQuestion,
  handleSelectRecentQuestion,
  handleUnlockLockscreen,
  hasLockscreenSlide,
  isLoadingPool,
  isLockscreenPoolModalOpen,
  katexLoaded,
  lockscreenGradingLoading,
  lockscreenGradingResult,
  lockscreenHint,
  lockscreenHintLoading,
  lockscreenHistory,
  lockscreenHistoryIndex,
  lockscreenLoading,
  lockscreenPool,
  lockscreenQuestion,
  lockscreenScrollRef,
  lockscreenUserAnswer,
  realTimeTutorInputRef,
  requestOpenRealTimeTutor,
  recentLockscreenDropdownRef,
  recentLockscreenQuestions,
  renderCardTutorChat,
  resolveTopicInfo,
  saveLockscreenAnswerForQuestion,
  selectedPoolQuestion,
  setIsLockscreenPoolModalOpen,
  setIsRealTimeTutorOpen,
  setLockscreenGradingResult,
  setLockscreenHint,
  setLockscreenLoading,
  setLockscreenUserAnswer,
  setSelectedPoolQuestion,
  setShowLockscreenHint,
  setShowLockscreenQuiz,
  setShowRecentLockscreenDropdown,
  showLockscreenHint,
  showLockscreenQuiz,
  showLockscreenQuizRef,
  showRecentLockscreenDropdown
}) {
  return (
    <>
      {/* ===== 대기 중인 기술사 1교시 기출문제 목록 팝업 (PC 전용) ===== */}
      {isLockscreenPoolModalOpen && (
        <div className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 select-none">
          <div className="bg-slate-900 border border-white/20 rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl animate-fade-in-up flex flex-col max-h-[85vh]">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-5 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-xl border border-emerald-500/20">
                  <Lock size={18} />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">기술사 1교시 기출문제 풀 (총 {lockscreenPool.length}문항)</h3>
                  <p className="text-xs text-slate-400 font-semibold mt-0.5">기출문제 폴더에서 추출된 1교시 단답/서술형 문제 목록입니다.</p>
                </div>
              </div>
              <button 
                onClick={() => setIsLockscreenPoolModalOpen(false)}
                className="text-slate-400 hover:text-white transition-all bg-transparent border-none cursor-pointer p-1"
              >
                <X size={20} />
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {isLoadingPool ? (
                <div className="flex flex-col items-center justify-center py-12 space-y-4">
                  <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
                  <p className="text-sm font-semibold text-slate-400">기출문제 목록을 불러오는 중입니다...</p>
                </div>
              ) : lockscreenPool.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center space-y-3">
                  <Info className="text-slate-500" size={32} />
                  <p className="text-sm font-semibold text-slate-400">불러온 기출문제가 없습니다.</p>
                  <button 
                    onClick={fetchLockscreenPool}
                    className="mt-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer border border-solid border-slate-700"
                  >
                    새로고침
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {lockscreenPool.map((q, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleOpenQuestionPreview(q)}
                      className="w-full text-left p-4 bg-slate-950/40 hover:bg-slate-800/40 border border-slate-800 rounded-2xl transition-all cursor-pointer group flex items-start gap-4"
                    >
                      <span className="shrink-0 flex items-center justify-center px-2 py-1 rounded-lg bg-indigo-950 text-indigo-300 border border-indigo-500/30 text-xs font-black">
                        {q.sessionName} {q.number}번
                      </span>
                      <div className="flex-1 min-w-0 text-sm font-bold text-slate-200 group-hover:text-white transition-all leading-relaxed">
                        <LatexRenderer text={q.question} katexLoaded={katexLoaded} />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 bg-slate-950/40 border-t border-slate-800 flex justify-end gap-2">
              <button
                onClick={fetchLockscreenPool}
                disabled={isLoadingPool}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all cursor-pointer border-0 shadow-lg flex items-center gap-1.5 active:scale-95 duration-150"
              >
                <RefreshCw size={12} className={isLoadingPool ? "animate-spin" : ""} />
                <span>{isLoadingPool ? '새로고침 중...' : '새로고침'}</span>
              </button>
              <button
                onClick={() => setIsLockscreenPoolModalOpen(false)}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-xl text-xs font-bold transition-all cursor-pointer border border-solid border-slate-700 active:scale-95 duration-150"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== 풀 문제 상세 팝업 (PC 전용) ===== */}
      {selectedPoolQuestion && (() => {
        const q = selectedPoolQuestion;
        return (
          <div className="fixed inset-0 z-[999999] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4 select-none">
            <div className="bg-slate-900 border border-white/20 rounded-3xl w-full max-w-xl overflow-hidden shadow-2xl animate-fade-in-up flex flex-col max-h-[90vh]">
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-5 border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-indigo-500/10 text-indigo-400 rounded-xl border border-indigo-500/20">
                    <HelpCircle size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-white">{q.sessionName} 제1교시 {q.number}번</h3>
                    <p className="text-xs text-slate-400 font-semibold mt-0.5">기출문제 단답/서술형 상세 내용</p>
                  </div>
                </div>
                <button 
                  onClick={() => setSelectedPoolQuestion(null)}
                  className="text-slate-400 hover:text-white transition-all bg-transparent border-none cursor-pointer p-1"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Content */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-5 min-h-[100px] flex items-center justify-center text-center text-base font-bold text-slate-100 leading-relaxed">
                  <div className="w-full">
                    <LatexRenderer text={q.question} katexLoaded={katexLoaded} />
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="px-6 py-4 bg-slate-950/40 border-t border-slate-800 flex justify-end gap-2">
                <button
                  onClick={() => setSelectedPoolQuestion(null)}
                  className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-xl text-xs font-bold transition-all cursor-pointer border border-solid border-slate-700"
                >
                  닫기
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ===== 잠금화면 실전 기출문제 주관식 채점 오버레이 ===== */}
      {showLockscreenQuiz && (() => {
        if (lockscreenLoading) {
          return (
            <div className="fixed inset-0 z-[9999999] bg-slate-950 md:bg-slate-950/98 backdrop-blur-none md:backdrop-blur-2xl flex flex-col justify-center items-center px-4 py-8 text-slate-100 font-sans select-none overflow-y-auto">
              <div className="w-full max-w-lg flex flex-col space-y-6 my-auto items-center text-center">
                <div className="p-3 bg-indigo-500/10 text-indigo-400 rounded-full border border-indigo-500/20">
                  <Lock className="text-indigo-400 animate-pulse" size={28} />
                </div>
                <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
                <p className="text-sm font-semibold text-slate-400">1주일 미출제 기술사 기출문제를 불러오고 있습니다...</p>
              </div>
            </div>
          );
        }

        if (!lockscreenQuestion) {
          return (
            <div className="fixed inset-0 z-[9999999] bg-slate-950 md:bg-slate-950/98 backdrop-blur-none md:backdrop-blur-2xl flex flex-col justify-center items-center px-4 py-8 text-slate-100 font-sans select-none overflow-y-auto">
              <div className="w-full max-w-lg flex flex-col space-y-6 my-auto items-center text-center">
                <div className="p-3 bg-rose-500/10 text-rose-400 rounded-full border border-rose-500/20">
                  <Lock size={28} />
                </div>
                <p className="text-sm font-semibold text-slate-400">기출문제를 불러오지 못했습니다.</p>
                <div className="flex gap-3 w-full max-w-xs mt-2">
                  <button
                    onClick={() => {
                      setLockscreenLoading(true);
                      fetchLockscreenQuestion().then(() => {
                        setLockscreenLoading(false);
                      });
                    }}
                    className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    다시 시도
                  </button>
                  <button
                    onClick={() => {
                      setShowLockscreenQuiz(false);
                      setLockscreenUserAnswer('');
                      setLockscreenGradingResult(null);
                      setShowLockscreenHint(false);
                      setLockscreenHint('');
                    }}
                    className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    진입하기
                  </button>
                </div>
              </div>
            </div>
          );
        }

        return (
          <div 
            ref={lockscreenScrollRef}
            className="fixed inset-0 z-[9999999] bg-slate-950 md:bg-slate-950/98 backdrop-blur-none md:backdrop-blur-2xl overflow-y-auto text-slate-100 font-sans select-none scroll-smooth"
          >
            <div className="min-h-full w-full flex flex-col items-center justify-start px-4 py-6 md:py-8">
              <div className="w-full max-w-lg flex flex-col space-y-4 my-auto">
                {/* Streamlined Header: Badges & Close Button */}
                <div id="lockscreen-header" className="flex items-center justify-between pb-2 border-b border-slate-800/80">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="relative" ref={recentLockscreenDropdownRef}>
                      <button
                        type="button"
                        onClick={() => setShowRecentLockscreenDropdown(prev => !prev)}
                        className="px-3 py-1 bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-300 hover:text-indigo-200 border border-indigo-500/40 rounded-xl text-xs font-black shadow-sm flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 duration-150"
                        title="최근 10개 문제 풀이 내역 열기/선택"
                      >
                        <span>{lockscreenQuestion.sessionName} 제1교시 {lockscreenQuestion.number}번</span>
                        <ChevronDown size={14} className={`transition-transform duration-200 ${showRecentLockscreenDropdown ? 'rotate-180 text-indigo-400' : 'text-indigo-300'}`} />
                      </button>

                      {showRecentLockscreenDropdown && (
                        <div className="absolute left-0 top-full mt-2 w-72 sm:w-84 bg-slate-900/98 backdrop-blur-xl border border-indigo-500/40 rounded-2xl shadow-2xl p-2.5 z-[100] max-h-96 overflow-y-auto space-y-1.5 animate-in fade-in zoom-in-95 duration-150">
                          <div className="flex items-center justify-between px-2 py-1 border-b border-slate-800 text-[11px] font-bold text-slate-400">
                            <span className="flex items-center gap-1 text-indigo-400">
                              <Clock size={12} /> 최근 푼 문제 (최대 10개)
                            </span>
                            <span className="text-[10px] text-slate-500">선택 시 과거 답안 복원</span>
                          </div>
                          <div className="space-y-1 pt-1">
                            {(() => {
                              const map = new Map();
                              const savedAnswers = getLockscreenAnswersMap();

                              // Helper to register an item into map with merged state
                              const registerItem = (q, extra = {}) => {
                                if (!q) return;
                                const key = getLockscreenQuestionKey(q);
                                if (!key) return;
                                const saved = savedAnswers[key] || {};
                                const isCur = lockscreenQuestion && getLockscreenQuestionKey(lockscreenQuestion) === key;
                                const currentData = {
                                  id: key,
                                  question: {
                                    ...q,
                                    lockscreen_id: q.lockscreen_id || (isCur ? lockscreenQuestion?.lockscreen_id : undefined) || extra.lockscreen_id || saved.question?.lockscreen_id
                                  },
                                  userAnswer: isCur && typeof lockscreenUserAnswer === 'string' && lockscreenUserAnswer !== '' 
                                    ? lockscreenUserAnswer 
                                    : (extra.userAnswer || saved.userAnswer || ''),
                                  gradingResult: isCur && lockscreenGradingResult 
                                    ? lockscreenGradingResult 
                                    : (extra.gradingResult || saved.gradingResult || null),
                                  hint: isCur && lockscreenHint 
                                    ? lockscreenHint 
                                    : (extra.hint || saved.hint || '')
                                };

                                if (!map.has(key)) {
                                  map.set(key, currentData);
                                } else {
                                  // Update with richer info if already present
                                  const prev = map.get(key);
                                  map.set(key, {
                                    ...prev,
                                    ...currentData,
                                    question: {
                                      ...prev.question,
                                      ...currentData.question,
                                      lockscreen_id: currentData.question.lockscreen_id || prev.question.lockscreen_id
                                    },
                                    userAnswer: currentData.userAnswer || prev.userAnswer || '',
                                    gradingResult: currentData.gradingResult || prev.gradingResult || null,
                                    hint: currentData.hint || prev.hint || ''
                                  });
                                }
                              };

                              // 1. Current active question first
                              if (lockscreenQuestion) {
                                registerItem(lockscreenQuestion, {
                                  userAnswer: lockscreenUserAnswer,
                                  gradingResult: lockscreenGradingResult,
                                  hint: lockscreenHint
                                });
                              }

                              // 2. Lockscreen history in current session (reverse order so recent first)
                              [...(lockscreenHistory || [])].reverse().forEach(q => {
                                registerItem(q);
                              });

                              // 3. Server-provided recent lockscreen questions
                              (recentLockscreenQuestions || []).forEach(item => {
                                if (item && item.question) {
                                  registerItem(item.question, item);
                                }
                              });

                              // 4. Sort: Today's LOCK assignments first (sorted descending by sequence), then other past questions
                              // 🚨 철칙: 드롭다운("최근 푼 문제")에는 현재 풀고 있는 활성 문제(isCurrent)와
                              // 실제로 채점 완료된(isSolved) 문제만 표출한다. 미제출 상태의 유령 문제는 100% 제거한다.
                              const allItems = Array.from(map.values());

                              const validItems = allItems.filter(it => {
                                const q = it.question;
                                if (!q) return false;
                                const isCurrent = (q.id && q.id === lockscreenQuestion?.id) ||
                                  (q.sessionName === lockscreenQuestion?.sessionName && q.number === lockscreenQuestion?.number) ||
                                  (q.lockscreen_id && q.lockscreen_id === lockscreenQuestion?.lockscreen_id);
                                if (isCurrent) return true;

                                const score = it.gradingResult?.score;
                                const hasValidScore = typeof score === 'number' && !(score === 0 && it.gradingResult?.reason?.includes('입력되지 않았습니다'));
                                const isSolved = it.isSolved || hasValidScore;
                                return Boolean(isSolved);
                              });

                              const lockItems = validItems.filter(it => {
                                const lId = it.question?.lockscreen_id;
                                return lId && String(lId).startsWith('LOCK');
                              });
                              const otherItems = validItems.filter(it => !it.question?.lockscreen_id || !String(it.question.lockscreen_id).startsWith('LOCK'));

                              // Sort lock items descending by lockscreen_id (e.g. LOCK260927_2, LOCK260927_1, LOCK260927_0...)
                              lockItems.sort((a, b) => {
                                const idA = String(a.question.lockscreen_id);
                                const idB = String(b.question.lockscreen_id);
                                return idB.localeCompare(idA, undefined, { numeric: true });
                              });

                              const items = [...lockItems, ...otherItems].slice(0, 15);

                              if (items.length === 0) {
                                return (
                                  <div className="py-4 text-center text-xs text-slate-500">
                                    최근 풀이 기록이 없습니다.
                                  </div>
                                );
                              }

                              return items.map((item, idx) => {
                                const q = item.question;
                                const isCurrent = (q.id && q.id === lockscreenQuestion?.id) ||
                                  (q.sessionName === lockscreenQuestion?.sessionName && q.number === lockscreenQuestion?.number) ||
                                  (q.lockscreen_id && q.lockscreen_id === lockscreenQuestion?.lockscreen_id);
                                const score = item.gradingResult?.score;
                                const hasScore = typeof score === 'number';

                                return (
                                  <button
                                    key={item.id || idx}
                                    type="button"
                                    onClick={() => handleSelectRecentQuestion(item)}
                                    className={`w-full text-left p-2.5 rounded-xl border transition-all flex flex-col gap-1 cursor-pointer ${
                                      isCurrent
                                        ? 'bg-indigo-950/70 border-indigo-500/60 shadow-sm ring-1 ring-indigo-500/40'
                                        : 'bg-slate-950/60 hover:bg-slate-800/80 border-slate-800 hover:border-slate-700'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      <div className="flex items-center gap-1.5 overflow-hidden">
                                        {q.lockscreen_id && (
                                          <span className="text-[9px] font-mono px-1.5 py-0.5 bg-emerald-950 text-emerald-300 border border-emerald-500/40 rounded-md font-black shrink-0 shadow-sm">
                                            {q.lockscreen_id}
                                          </span>
                                        )}
                                        <span className="text-[11px] font-bold text-indigo-300 truncate">
                                          {q.sessionName || '기출'} 제1교시 {q.number ? `${q.number}번` : ''}
                                        </span>
                                        {isCurrent && (
                                          <span className="text-[9px] font-extrabold text-amber-400 bg-amber-950/70 border border-amber-500/30 px-1 rounded shrink-0">
                                            현재
                                          </span>
                                        )}
                                      </div>
                                      {hasScore ? (
                                        <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md ${
                                          score >= 8 ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40' :
                                          score >= 5 ? 'bg-amber-950 text-amber-300 border border-amber-500/40' :
                                          'bg-rose-950 text-rose-300 border border-rose-500/40'
                                        }`}>
                                          {score >= 8 ? `⭕ ${score}점` : score >= 5 ? `⚠️ ${score}점` : `❌ ${score}점`}
                                        </span>
                                      ) : item.userAnswer ? (
                                        <span className="text-[10px] font-medium text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded-md">
                                          ✍️ 작성중
                                        </span>
                                      ) : (
                                        <span className="text-[10px] font-medium text-slate-500 bg-slate-900 px-1.5 py-0.5 rounded-md">
                                          미제출
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-xs text-slate-200 font-semibold truncate">
                                      <LatexRenderer text={q.question || q.fullTitle} katexLoaded={katexLoaded} className="inline" forceInline={true} />
                                    </div>
                                  </button>
                                );
                              });
                            })()}
                          </div>
                        </div>
                      )}
                    </div>

                    {lockscreenQuestion.lockscreen_id && (
                      <span 
                        className="px-2.5 py-1 bg-emerald-950/80 text-emerald-300 border border-emerald-500/40 rounded-xl text-xs font-mono font-black shadow-sm flex items-center gap-1.5"
                        title="PC ↔ 핸드폰 실시간 동기화 ID"
                      >
                        <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                        {lockscreenQuestion.lockscreen_id}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleOpenLockscreenHint}
                      className="p-2 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 hover:border-amber-400/60 rounded-xl transition-all cursor-pointer shadow-sm active:scale-95 duration-150 flex items-center justify-center"
                      title="AI 초간단 쉬운 힌트 보기"
                    >
                      <Lightbulb size={16} className="text-amber-400" />
                    </button>
                    {(() => {
                      const resolved = resolveTopicInfo(lockscreenQuestion, lockscreenQuestion?.question || lockscreenQuestion?.sessionName);
                      const lockTopicKey = String(resolved.topicId || resolved.topicTitle || '');
                      const isSlideGen = !!generatingSlideTopicIds[lockTopicKey] || !!generatingSlideTopicIds[String(lockscreenQuestion?.topic_id || '')];
                      return (
                        <button
                          onClick={() => handleOpenTopicSlides(lockscreenQuestion, lockscreenQuestion?.question || lockscreenQuestion?.sessionName)}
                          className={`p-2 ${
                            isSlideGen
                              ? 'bg-amber-500/30 text-amber-200 border-amber-400 animate-pulse'
                              : hasLockscreenSlide
                              ? 'bg-gradient-to-r from-amber-500/20 to-orange-500/20 hover:from-amber-500/30 hover:to-orange-500/30 text-amber-300 border-amber-500/40 hover:border-amber-400/60 shadow-sm'
                              : 'bg-slate-800/80 hover:bg-slate-700/80 text-slate-400 hover:text-slate-200 border-slate-700/80 hover:border-slate-600 shadow-sm'
                          } border rounded-xl transition-all cursor-pointer shadow-sm active:scale-95 duration-150 flex items-center justify-center`}
                          title={
                            isSlideGen
                              ? "백그라운드에서 5장 슬라이드 작성 중... (클릭하여 현황 확인)"
                              : hasLockscreenSlide
                              ? "관련 토픽 5장 슬라이드 자료(PPT) 보기 (작성 완료)"
                              : "관련 토픽 5장 슬라이드 자료(PPT) 생성하기 (클릭 시 작성 시작)"
                          }
                        >
                          {isSlideGen ? (
                            <RefreshCw size={16} className="text-amber-400 animate-spin" />
                          ) : (
                            <Presentation size={16} className={hasLockscreenSlide ? "text-amber-400" : "text-slate-400"} />
                          )}
                        </button>
                      );
                    })()}
                    <button
                      onClick={() => {
                        setShowLockscreenQuiz(false);
                        showLockscreenQuizRef.current = false;
                        safeSessionStorage.removeItem('anti_lockscreen_modal_open');
                      }}
                      className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer border-0 bg-transparent"
                      title="닫기"
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>

              {/* Question Box */}
              <div className="bg-slate-900/80 border border-indigo-500/30 shadow-lg rounded-2xl p-4 md:p-5 min-h-[90px] flex items-center justify-center text-center text-[16px] font-extrabold text-white leading-relaxed">
                <div className="w-full">
                  <LatexRenderer text={lockscreenQuestion.question} katexLoaded={katexLoaded} />
                </div>
              </div>

              {/* Subjective Input Box */}
              <div className="flex flex-col space-y-2">
                <div className="flex justify-between items-center px-1">
                  <label className="text-xs font-bold text-slate-300">
                    ✍️ 답안 작성 {lockscreenGradingResult && <span className="text-indigo-400 font-semibold">(수정 가능)</span>}
                  </label>
                  <span className="text-[11px] text-slate-500 font-mono">
                    {lockscreenUserAnswer.length}자
                  </span>
                </div>
                <textarea
                  value={lockscreenUserAnswer}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLockscreenUserAnswer(val);
                    saveLockscreenAnswerForQuestion(lockscreenQuestion, val, lockscreenGradingResult, lockscreenHint);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      if (lockscreenUserAnswer.trim() && !lockscreenGradingLoading) {
                        handleGradeLockscreenAnswer();
                      }
                    }
                  }}
                  disabled={lockscreenGradingLoading}
                  placeholder="핵심 정의, 공학 메커니즘, 관련 공식(LaTeX), 시공/설계 유의사항 등을 자유롭게 서술하십시오... (Enter: 제출/재제출, Shift+Enter: 줄바꿈)"
                  rows={4}
                  className="w-full p-4 bg-slate-900/90 border border-slate-700/80 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-2xl text-[14px] text-slate-100 placeholder:text-slate-500 font-normal outline-none transition-all resize-none disabled:opacity-75 disabled:bg-slate-950/60"
                />
              </div>

              {/* Grading Button: Submit or Re-submit */}
              {!lockscreenGradingResult ? (
                <div className="flex flex-col space-y-2 pt-1">
                  <button
                    onClick={handleGradeLockscreenAnswer}
                    disabled={!lockscreenUserAnswer.trim() || lockscreenGradingLoading}
                    className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500 text-white rounded-2xl text-[14px] font-black transition-all cursor-pointer shadow-lg shadow-indigo-950/50 flex items-center justify-center gap-2 active:scale-95 duration-150"
                  >
                    {lockscreenGradingLoading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        <span>AI 채점관이 답안을 분석하고 있습니다...</span>
                      </>
                    ) : (
                      <>
                        <span>제출 및 AI 실전 채점하기 ✨</span>
                      </>
                    )}
                  </button>
                  <div className="flex justify-between items-center px-2">
                    <button
                      onClick={handleNextLockscreenQuestion}
                      disabled={lockscreenGradingLoading}
                      className="text-xs text-slate-400 hover:text-slate-200 transition-colors bg-transparent border-0 cursor-pointer p-1"
                    >
                      다른 문제 보기 ➡️
                    </button>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof requestOpenRealTimeTutor === 'function') {
                            requestOpenRealTimeTutor();
                          } else {
                            setIsRealTimeTutorOpen(true);
                            setTimeout(() => {
                              realTimeTutorInputRef.current?.focus();
                            }, 100);
                          }
                        }}
                        className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors bg-transparent border-0 cursor-pointer p-1 flex items-center gap-1 font-medium active:scale-95"
                        title="실시간 AI 튜터 팝업 열기"
                      >
                        💬 AI 튜터
                      </button>
                      <button
                        onClick={handlePrevLockscreenQuestion}
                        disabled={lockscreenGradingLoading || lockscreenHistoryIndex <= 0}
                        className={`text-xs transition-colors bg-transparent border-0 p-1 ${
                          lockscreenHistoryIndex > 0
                            ? 'text-slate-400 hover:text-slate-200 cursor-pointer'
                            : 'text-slate-600 cursor-not-allowed opacity-40'
                        }`}
                        title={lockscreenHistoryIndex > 0 ? "이전에 보았던 문제로 이동" : "이전 문제가 없습니다."}
                      >
                        ⬅️ 이전문제
                      </button>
                      <button
                        onClick={() => {
                          setShowLockscreenQuiz(false);
                          showLockscreenQuizRef.current = false;
                          safeSessionStorage.removeItem('anti_lockscreen_modal_open');
                        }}
                        className="text-xs text-slate-500 hover:text-slate-400 transition-colors bg-transparent border-0 cursor-pointer p-1"
                      >
                        다음에 풀기 (진입)
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col space-y-2 pt-1">
                  <button
                    onClick={handleGradeLockscreenAnswer}
                    disabled={!lockscreenUserAnswer.trim() || lockscreenGradingLoading}
                    className="w-full py-3.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:bg-slate-800 disabled:text-slate-500 text-white rounded-2xl text-[14px] font-black transition-all cursor-pointer shadow-lg shadow-indigo-950/50 flex items-center justify-center gap-2 active:scale-95 duration-150"
                  >
                    {lockscreenGradingLoading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        <span>AI 채점관이 수정된 답안을 재채점하고 있습니다...</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw size={16} />
                        <span>답안 수정 후 재제출 (AI 재채점) 🔄</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* Grading Result Section */}
              {lockscreenGradingResult && (
                <div className="space-y-4 pt-1 animate-fade-in">
                  {/* Score & Verdict Card */}
                  <div className={`rounded-2xl p-4 border text-[14px] leading-relaxed shadow-lg ${
                    lockscreenGradingResult.gradingUnavailable
                      ? 'bg-amber-950/40 border-amber-500/40 text-amber-300'
                      : lockscreenGradingResult.score >= 8
                      ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                      : lockscreenGradingResult.score >= 5
                      ? 'bg-amber-950/40 border-amber-500/40 text-amber-300'
                      : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
                  }`}>
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className={`px-2.5 py-1 rounded-xl text-xs font-black ${
                          lockscreenGradingResult.gradingUnavailable ? 'bg-amber-600 text-white' :
                          lockscreenGradingResult.score >= 8 ? 'bg-emerald-600 text-white' :
                          lockscreenGradingResult.score >= 5 ? 'bg-amber-600 text-white' :
                          'bg-rose-600 text-white'
                        }`}>
                          {lockscreenGradingResult.gradingUnavailable ? '⚠️ 채점 일시 지연' :
                           lockscreenGradingResult.score >= 8 ? '⭕ 우수 (정답)' :
                           lockscreenGradingResult.score >= 5 ? '⚠️ 보통 (부분점수)' :
                           '❌ 보완 필요'}
                        </span>
                        <span className="font-extrabold text-white text-base">
                          {lockscreenGradingResult.gradingUnavailable ? '재시도 필요' : `${lockscreenGradingResult.score}점 / 10점`}
                        </span>
                      </div>
                    </div>

                    {/* Reason / Feedback */}
                    <div className="text-slate-200 font-medium text-[14px] mt-2 pt-2 border-t border-slate-700/50">
                      <strong className="text-slate-200">채점 사유:</strong>{' '}
                      <LatexRenderer text={lockscreenGradingResult.reason} katexLoaded={katexLoaded} />
                    </div>
                  </div>

                  {/* AI Suggested Model Answer */}
                  {lockscreenGradingResult.suggestedModelAnswer && (
                    <div className="rounded-2xl p-4 bg-slate-900/90 border border-slate-700/80 text-slate-200 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-400">
                        <Sparkles size={14} />
                        <span>AI 전문 모범 답안</span>
                      </div>
                      <div className="text-[14px] font-normal leading-relaxed text-slate-200 whitespace-pre-wrap">
                        <LatexRenderer 
                          text={cleanSuggestedModelAnswer(lockscreenGradingResult.suggestedModelAnswer)} 
                          katexLoaded={katexLoaded} 
                          isMarkdown={true} 
                          highlightBold={true}
                        />
                      </div>
                    </div>
                  )}

                  {/* AI Tutor Question Box (Same as Review Mode) */}
                  {renderCardTutorChat(
                    `lockscreen_${lockscreenQuestion.id || 'current'}`,
                    {
                      id: lockscreenQuestion.id || 'lockscreen_current',
                      question: lockscreenQuestion.question,
                      fullTitle: lockscreenQuestion.fullTitle,
                      explanation: cleanSuggestedModelAnswer(lockscreenGradingResult.suggestedModelAnswer),
                      userAnswer: lockscreenUserAnswer,
                      gradingResult: lockscreenGradingResult
                    }
                  )}

                  {/* Unlock & Next Buttons */}
                  <div className="flex gap-3 pt-1">
                    <button
                      onClick={handleUnlockLockscreen}
                      className="flex-1 py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl text-[14px] font-black transition-all cursor-pointer shadow-lg shadow-emerald-950/50 flex items-center justify-center gap-1.5 active:scale-95 duration-150"
                    >
                      <Unlock size={16} />
                      <span>진입하기 🔓</span>
                    </button>
                    <button
                      onClick={handleNextLockscreenQuestion}
                      className="px-5 py-3.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-2xl text-[13px] font-bold transition-all cursor-pointer border border-solid border-slate-700 active:scale-95 duration-150"
                    >
                      다른 문제 풀기 ➡️
                    </button>
                  </div>
                </div>
              )}

              {/* 💡 AI 초간단 쉬운 힌트 팝업 (Lockscreen Easy Hint Modal) */}
              {showLockscreenHint && (
                <div 
                  className="fixed inset-0 z-[10000000] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in"
                  onClick={() => setShowLockscreenHint(false)}
                >
                  <div 
                    className="w-full max-w-md bg-slate-900 border border-amber-500/40 rounded-2xl shadow-2xl overflow-hidden p-5 space-y-4 animate-scale-up text-left"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {/* Modal Header */}
                    <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                      <div className="flex items-center gap-2">
                        <div className="p-2 bg-amber-500/20 text-amber-400 rounded-xl border border-amber-500/30">
                          <Lightbulb size={20} className="text-amber-400 animate-pulse" />
                        </div>
                        <div>
                          <h3 className="text-sm font-black text-white flex items-center gap-1.5">
                            💡 AI 초간단 쉬운 힌트
                          </h3>
                          <p className="text-[11px] text-amber-300/80 font-medium">
                            비전공자도 1초 만에 이해하는 직관적 개념 &amp; 풀이 착안점
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() => setShowLockscreenHint(false)}
                        className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 flex items-center justify-center transition-all cursor-pointer border-0 bg-transparent"
                        title="닫기"
                      >
                        <X size={16} />
                      </button>
                    </div>

                    {/* Modal Content */}
                    <div className="py-2 text-slate-200 leading-relaxed text-[14px] max-h-[50vh] overflow-y-auto min-h-[90px] flex flex-col justify-center select-text">
                      {lockscreenHintLoading ? (
                        <div className="flex flex-col items-center justify-center py-6 gap-3 w-full text-center">
                          <div className="w-6 h-6 border-2 border-amber-400 border-t-transparent rounded-full animate-spin"></div>
                          <span className="text-xs text-amber-300 font-bold animate-pulse">
                            AI 튜터가 누구나 이해하기 쉬운 직관적 힌트를 작성 중입니다...
                          </span>
                        </div>
                      ) : (
                        <div className="p-3.5 bg-amber-950/20 border border-amber-500/20 rounded-xl whitespace-pre-wrap leading-relaxed text-slate-200">
                          {lockscreenHint ? (
                            <LatexRenderer text={lockscreenHint} katexLoaded={katexLoaded} isMarkdown={true} />
                          ) : (
                            <span className="text-slate-400 text-xs">생성된 힌트가 없습니다.</span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Modal Footer */}
                    <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                      <button
                        onClick={() => setShowLockscreenHint(false)}
                        className="w-full py-2.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-extrabold transition-all active:scale-95 cursor-pointer shadow-md shadow-amber-950/40"
                      >
                        이해했어요! 답안 작성하기 ✍️
                      </button>
                    </div>
                  </div>
                </div>
              )}
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}

export default LockscreenOverlays;
