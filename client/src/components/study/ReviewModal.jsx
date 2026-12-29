import React, { useEffect, useRef, useState } from 'react';
import { getOrCreateSessionId } from '../../utils/appHelpers';
import { API_BASE } from '../../utils/config';
import { AiTutorSidebar } from '../AiTutorSidebar';
import { Award, Brain, ChevronDown, ChevronUp, Info, Presentation, RefreshCw } from 'lucide-react';
import { safeLocalStorage } from '../../utils/storage';
import { ReviewQuestionList } from './ReviewQuestionList';

const localStorage = safeLocalStorage;

export function ReviewModal({
  activeTutorInputKey,
  adjustingInputKey,
  adjustingLoading,
  adjustingText,
  aiProgressMessage,
  aiProgressPercent,
  aiQuestions,
  attachedImages,
  cellGradingLoading,
  chatBodyRef,
  chatHistory,
  chatInputRef,
  evaluatingJitKeys,
  examTableGradingResults,
  examTopic,
  floatedTableId,
  flushQuizScrollSave,
  forceSaveActiveSessions,
  generatingSlideTopicIds,
  generatingTopicId,
  getDisplayReviewScore,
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
  handleAcronymPromptRequest,
  handleAdjustQuestion,
  handleAskCardTutor,
  handleClearAttachedImage,
  handleCloseReadOnlyQuiz,
  handleComposerImageAttach,
  handleComposerPasteImage,
  handleComposerSubmit,
  handleEvaluateJitAnswer,
  handleGenerateTopicProblem,
  handleOpenAnswerPopup,
  handleOpenManageTopicInstructionsModal,
  handleOpenOriginalReport,
  handleOpenTopicSlides,
  handleOverviewPromptRequest,
  handlePullToRefreshReload,
  handleQuizCompleteClick,
  handleReadOnlyScoreUpdate,
  handleRegenerateQuestion,
  handleRemoveAttachedImage,
  handleRequestHint,
  handleRequestOptionExplanation,
  handleResetSingleReviewAnswer,
  handleScrollQuestion,
  handleSwipeTouchEnd,
  handleSwipeTouchStart,
  handleToggleFeedback,
  handleTogglePreferredModel,
  isChatLoading,
  isDesktop,
  isDesktopNavOpen,
  isMobileLandscape,
  isSavingSession,
  isTabletScreen,
  katexLoaded,
  lastQuizScheduleId,
  lastQuizScrollbarClickTime,
  lastQuizTopicId,
  lastSyncStateRef,
  loadingAI,
  pdfjsLoaded,
  questionFeedback,
  quizBodyRef,
  quizScrollSaverRef,
  refreshActiveReviewSession,
  regeneratingReview,
  renderCardTutorChat,
  renderDetailedAcronymFeedback,
  renderDetailedTableFeedback,
  revealedQuestions,
  revealedQuestionsRef,
  reviewMobileTab,
  reviewOptionExplanations,
  reviewPull,
  reviewQuizHandlers,
  reviewRefreshing,
  reviewSessionId,
  reviewSplitContainerRef,
  reviewTouchStartY,
  savedQuizScroll,
  scrollToLastSolvedQuestion,
  selectedAnswers,
  selectedTopic,
  setActiveTutorInputKey,
  setAdjustingInputKey,
  setAdjustingText,
  setAiError,
  setAiQuestions,
  setAttachedImage,
  setChatHistory,
  setExamShowAnswersState,
  setFloatedTableId,
  setFocusedQuestion,
  setIsFallback,
  setLastActiveReview,
  setOpenSections,
  setRealTimeChatHistory,
  setRevealedQuestions,
  setReviewMobileTab,
  setReviewOptionExplanations,
  setReviewPull,
  setReviewRefreshing,
  setSelectedAnswers,
  setSelectedTopic,
  setShowAiHistoryModal,
  setShowAnswersState,
  setShowMemoryTypeSelectPopup,
  setShowMobileReviewMemoryPopup,
  setTableAnswers,
  setTableGradingResults,
  setTutorAnswers,
  setTutorAttachedFormula,
  setTutorCollapsed,
  setTutorInputText,
  showExam,
  showFloatingCalculator,
  showMemoryTypeSelectPopup,
  showMobileReviewMemoryPopup,
  showNotification,
  sidebarChatInputRef,
  stableGradeSingleAcronymCell,
  stableGradeSingleTableCell,
  startResize,
  syncReviewSessionImmediately,
  tableAnswers,
  tableAnswersRef,
  tableGradingResults,
  tabletNavHidden,
  toggleOrFocusCalculator,
  tutorAnswers,
  tutorAttachedFormula,
  tutorCollapsed,
  tutorFileInputRef,
  tutorInputText
}) {
  // Restore scroll once per topic/schedule load after DOM ref mounts & questions populate
  const restoredReviewKeyRef = useRef(null);
  useEffect(() => {
    if (!selectedTopic) {
      restoredReviewKeyRef.current = null;
      return;
    }
    const key = `${selectedTopic.id}_${selectedTopic.schedule_id || ''}`;
    if (loadingAI || !aiQuestions?.length || restoredReviewKeyRef.current === key) return;
    if (!quizBodyRef?.current) return;
    restoredReviewKeyRef.current = key;
    const target = savedQuizScroll?.current || 0;
    if (target > 0) {
      requestAnimationFrame(() => {
        if (quizBodyRef.current && Math.abs(quizBodyRef.current.scrollTop - target) > 10) {
          quizBodyRef.current.scrollTop = target;
        }
      });
      setTimeout(() => {
        if (quizBodyRef.current && Math.abs(quizBodyRef.current.scrollTop - target) > 10) {
          quizBodyRef.current.scrollTop = target;
        }
      }, 100);
    }
  }, [selectedTopic?.id, selectedTopic?.schedule_id, loadingAI, aiQuestions?.length]);
  return (
    <>
      {/* ===== 복습 모달 (종합평가 스타일) ===== */}
      {selectedTopic && (
        <div 
          onTouchStart={handleSwipeTouchStart}
          onTouchEnd={(e) => handleSwipeTouchEnd(e, reviewMobileTab, setReviewMobileTab)}
          className={`fixed inset-y-0 right-0 left-0 z-50 bg-slate-950 flex flex-col ${isDesktop ? 'pc-enlarged-text' : ''} overflow-hidden scrollbar-none-mobile`}
          style={{
            paddingLeft: isTabletScreen 
              ? (tabletNavHidden ? '12px' : '144px')
              : (isDesktop ? (isDesktopNavOpen ? '144px' : '0px') : '0px'),
            transition: 'padding-left 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
          }}
        >
          {isSavingSession && (
            <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-md z-[100] flex flex-col items-center justify-center gap-3">
              <svg className="animate-spin h-10 w-10 text-violet-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              <span className="text-sm font-black text-slate-200">풀이 상태 저장 중...</span>
            </div>
          )}


{/* Main Layout Area */}
          <div className="flex-1 flex flex-row min-h-0 w-full overflow-hidden">
            {/* Layout Split Container (Mobile Portrait: Tab toggle, Mobile Landscape / PC: Side-by-Side) */}
            <div 
              ref={reviewSplitContainerRef}
              className={`flex-1 flex flex-row overflow-x-hidden overflow-y-hidden min-h-0 w-full scrollbar-none`}
            >

              {/* Left: Quiz Wrapper (Takes 50% width on Mobile Landscape, 60% on Desktop) */}
              <div 
                className={`shrink-0 md:shrink min-w-0 snap-start h-full relative overflow-hidden flex flex-col items-center bg-slateCustom-900/30 ${
                  isMobileLandscape
                    ? 'w-1/2 flex-1 border-r border-slate-800/80'
                    : isDesktop
                    ? 'w-full md:flex-1'
                    : `w-full ${reviewMobileTab !== 'list' ? 'hidden' : ''}`
                }`}
              >
          {/* Review Header */}
          <div className="relative w-full flex flex-col items-stretch justify-start px-2 md:px-5 pt-3 pb-3 md:pt-4 md:pb-4 bg-slateCustom-950 border-b border-violet-500/20 flex-shrink-0 gap-3 md:gap-3.5 ">
            <div className="flex items-center justify-between gap-3 min-w-0 w-full px-2.5 md:px-1">
              <div className="flex items-center gap-2.5 min-w-0">
                {/* ID와 아이콘을 제목 왼쪽으로 밀착 연동 */}
                <div className="flex items-center gap-1.5 select-none shrink-0">
                  <span className="text-[10px] font-black text-white select-none shrink-0 border border-slate-700 bg-slate-900/80 px-1.5 py-0.5 rounded-md">
                    {String(selectedTopic.id || 0).padStart(2, '0')} - {selectedTopic.review_round === 99 || selectedTopic.isBonus ? '약점01' : String(selectedTopic.review_round || 0).padStart(2, '0')}
                  </span>
                  <Brain className="w-4 h-4 text-violet-400 shrink-0" />
                </div>
                <h3 className="font-bold text-white text-xl sm:text-2xl truncate sm:whitespace-normal" title={selectedTopic.title}>
                  {selectedTopic.title}
                </h3>
              </div>
              {selectedTopic && (
                <div className="flex items-center gap-2 select-none shrink-0">
                  <button
                    onClick={async () => {
                      showNotification('서버에 현재 진행 상황을 저장합니다...', 'info');
                      await forceSaveActiveSessions(false, true);
                      showNotification('저장 완료!', 'success');
                    }}
                    className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-800/80 hover:bg-slate-700 hover:text-white text-slate-350 transition-all duration-200 cursor-pointer active:scale-95 text-[11px] font-black"
                    title="클라우드 동기화: 현재 진행 상황을 서버에 저장합니다."
                  >
                    <span>SAVE</span>
                  </button>
                  <button
                    onClick={async () => {
                      showNotification('서버에서 최신 복습 세션을 불러옵니다...', 'info');
                      await refreshActiveReviewSession(true);
                      showNotification('동기화 완료!', 'success');
                    }}
                    className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-800/80 hover:bg-slate-700 hover:text-white text-slate-350 transition-all duration-200 cursor-pointer active:scale-95 text-[11px] font-black"
                    title="클라우드 동기화: 다른 기기에서 풀던 진행 상황을 서버에서 불러옵니다."
                  >
                    <span>LOAD</span>
                  </button>
                  <span className="text-xs sm:text-sm font-black text-amber-400 whitespace-nowrap" style={{ textShadow: '0 0 12px rgba(245, 158, 11, 0.3)' }}>
                    {getDisplayReviewScore()} / 100점
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1 sm:gap-1.5 w-full md:justify-end border-t border-slate-800/40 md:border-t-0 pt-3 md:pt-1 md:hidden">
              <button
                disabled={isSavingSession}
                onClick={() => { 
                  savedQuizScroll.current = quizBodyRef.current ? quizBodyRef.current.scrollTop : (savedQuizScroll.current || 0);
                  flushQuizScrollSave();
                  setSelectedTopic(null); 
                }}
                className="flex-1 md:flex-none px-2 md:px-5 py-2 md:py-2.5 bg-slateCustom-900 text-slate-300 hover:text-white border border-slate-800 hover:bg-slate-800/50 rounded-xl text-[11px] sm:text-xs md:text-sm font-black transition-all duration-200 cursor-pointer active:scale-95 text-center whitespace-nowrap min-w-0"
                title={selectedTopic?.isReadOnly ? "화면 닫기" : "화면만 숨김 (재개 시 문제 유지)"}
              >
                닫기
              </button>
              {selectedTopic.pdf_name && !(selectedTopic.id && typeof selectedTopic.id === 'string' && selectedTopic.id.startsWith('mixed_')) && (
                <button
                  onClick={handleOpenOriginalReport}
                  className="flex-1 md:flex-none px-2 md:px-5 py-2 md:py-2.5 bg-violet-950/80 hover:bg-violet-900 text-violet-300 hover:text-white border border-violet-500/40 rounded-xl text-[11px] sm:text-xs md:text-sm font-black tracking-tight transition-all duration-200 cursor-pointer active:scale-95 flex items-center justify-center whitespace-nowrap min-w-0"
                  title="원본 보고서 파일(HTML/PDF) 팝업 열기"
                >
                  <span className="whitespace-nowrap">원</span>
                </button>
              )}
              {selectedTopic && (
                <>
                  <button
                    onClick={async () => {
                      showNotification('서버에 현재 진행 상황을 저장합니다...', 'info');
                      await forceSaveActiveSessions(false, true);
                      showNotification('저장 완료!', 'success');
                    }}
                    className="flex-1 md:flex-none px-2 md:px-5 py-2 md:py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-350 hover:text-white border border-slate-700/40 rounded-xl text-[11px] sm:text-xs md:text-sm font-black tracking-tight transition-all duration-200 cursor-pointer active:scale-95 flex items-center justify-center whitespace-nowrap min-w-0"
                    title="클라우드 동기화: 현재 진행 상황을 서버에 저장합니다."
                  >
                    <span className="whitespace-nowrap">SAVE</span>
                  </button>
                  <button
                    onClick={async () => {
                      showNotification('서버에서 최신 복습 세션을 불러옵니다...', 'info');
                      await refreshActiveReviewSession(true);
                      showNotification('동기화 완료!', 'success');
                    }}
                    className="flex-1 md:flex-none px-2 md:px-5 py-2 md:py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-350 hover:text-white border border-slate-700/40 rounded-xl text-[11px] sm:text-xs md:text-sm font-black tracking-tight transition-all duration-200 cursor-pointer active:scale-95 flex items-center justify-center whitespace-nowrap min-w-0"
                    title="클라우드 동기화: 다른 기기에서 풀던 진행 상황을 서버에서 불러옵니다."
                  >
                    <span className="whitespace-nowrap">LOAD</span>
                  </button>
                </>
              )}
              {selectedTopic && (
                <div className="relative flex-1 md:flex-none flex">
                  <button
                    onClick={() => setShowMobileReviewMemoryPopup(prev => !prev)}
                    className="w-full px-2 md:px-5 py-2 md:py-2.5 bg-slateCustom-900 text-violet-400 hover:text-violet-300 border border-slate-800 hover:bg-slate-800/50 rounded-xl text-[11px] sm:text-xs md:text-sm font-black tracking-tight transition-all duration-200 cursor-pointer active:scale-95 flex items-center justify-center whitespace-nowrap min-w-0"
                    title="두문자 또는 개요 생성 팝업 열기"
                  >
                    <span className="whitespace-nowrap">두·개</span>
                  </button>
                  {showMobileReviewMemoryPopup && (
                    <>
                      <div className="fixed inset-0 z-[200]" onClick={() => setShowMobileReviewMemoryPopup(false)} />
                      <div className="absolute right-0 top-full mt-1.5 z-[201] bg-slate-900 border border-slate-700/60 rounded-xl shadow-2xl overflow-hidden min-w-[110px] animate-fadeIn">
                        <button
                          onClick={() => { setShowMobileReviewMemoryPopup(false); handleAcronymPromptRequest(); }}
                          className="flex items-center justify-center gap-2 w-full px-4 py-2.5 text-xs font-black text-emerald-400 hover:bg-emerald-950/40 hover:text-emerald-300 transition-colors cursor-pointer"
                        >
                          <span>두문자</span>
                        </button>
                        <div className="h-px bg-slate-800" />
                        <button
                          onClick={() => { setShowMobileReviewMemoryPopup(false); handleOverviewPromptRequest(); }}
                          className="flex items-center justify-center gap-2 w-full px-4 py-2.5 text-xs font-black text-rose-400 hover:bg-rose-950/40 hover:text-rose-300 transition-colors cursor-pointer"
                        >
                          <span>개요</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
              {selectedTopic && !(selectedTopic.id && typeof selectedTopic.id === 'string' && selectedTopic.id.startsWith('mixed_')) && (() => {
                const isSlideGen = !!generatingSlideTopicIds[String(selectedTopic.id)];
                return (
                  <button
                    onClick={() => handleOpenTopicSlides(selectedTopic.id, selectedTopic.title)}
                    className={`flex-1 md:flex-none px-2 md:px-4 py-2 md:py-2.5 ${
                      isSlideGen
                        ? 'bg-amber-500/30 text-amber-200 border-amber-400 animate-pulse'
                        : 'bg-gradient-to-r from-amber-500/20 to-orange-500/20 hover:from-amber-500/30 hover:to-orange-500/30 text-amber-300 hover:text-white border border-amber-500/40'
                    } rounded-xl text-[11px] sm:text-xs md:text-sm font-black tracking-tight transition-all duration-200 cursor-pointer active:scale-95 flex items-center justify-center gap-1.5 whitespace-nowrap min-w-0 shadow-md`}
                    title={isSlideGen ? "백그라운드에서 5장 슬라이드 작성 중... (클릭하여 현황 확인)" : "토픽 5장 슬라이드 자료(NotebookLM PPT) 보기"}
                  >
                    {isSlideGen ? (
                      <RefreshCw size={15} className="text-amber-400 animate-spin flex-shrink-0" />
                    ) : (
                      <Presentation size={15} className="text-amber-400 flex-shrink-0" />
                    )}
                    <span className="whitespace-nowrap">{isSlideGen ? 'PPT ⏳작성중' : 'PPT'}</span>
                  </button>
                );
              })()}
              {selectedTopic && isDesktop && (
                <button
                  onClick={() => setShowAiHistoryModal(true)}
                  className="flex-1 md:flex-none px-2 md:px-5 py-2 md:py-2.5 bg-slate-900/80 hover:bg-slate-850 text-slate-300 hover:text-white border border-slate-700/40 rounded-xl text-[11px] sm:text-xs md:text-sm font-black tracking-tight transition-all duration-200 cursor-pointer active:scale-95 flex items-center justify-center whitespace-nowrap min-w-0"
                  title="AI 작업 이력 및 자가검증 교정 로그를 조회합니다."
                >
                  <span className="whitespace-nowrap">ai</span>
                </button>
              )}
              {selectedTopic && (
                <button
                  type="button"
                  onClick={handleTogglePreferredModel}
                  className="flex-1 md:flex-none px-2 md:px-5 py-2 md:py-2.5 bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 hover:text-white border border-emerald-500/40 rounded-xl text-[11px] sm:text-xs md:text-sm font-black tracking-tight transition-all duration-200 cursor-pointer active:scale-95 flex items-center justify-center whitespace-nowrap min-w-0 select-none shadow-md"
                  title="단계별 API 모델 설정 (Claude / 3.5 Lite · 3.8 Flash · 4 Hydrogen · Helium · 4 Neon · 4 Carbon)"
                >
                  <span className="whitespace-nowrap">API</span>
                </button>
              )}
              {selectedTopic && (
                <button
                onClick={async () => { 
                  if (selectedTopic?.id) {
                    const deleteUrl = selectedTopic.schedule_id
                      ? `${API_BASE}/api/session/review/topic/${selectedTopic.id}?scheduleId=${selectedTopic.schedule_id}`
                      : `${API_BASE}/api/session/review/topic/${selectedTopic.id}`;
                    try {
                      await fetch(deleteUrl, { method: 'DELETE' });
                    } catch (e) {
                      console.warn('세션 초기화 실패:', e);
                    }

                    // Complete purge of all related localStorage keys for this topic/schedule
                    const activeSid = reviewSessionId || getOrCreateSessionId(selectedTopic?.id, selectedTopic?.schedule_id, selectedTopic?.review_round);
                    const sId = selectedTopic.schedule_id;
                    try {
                      const deleteUrl = `${API_BASE}/api/session/review/topic/${selectedTopic.id}`;
                      fetch(deleteUrl, { method: 'DELETE' }).catch(e => console.warn('복습 세션 서버 삭제 실패:', e));

                      const keysToRemove = [];
                      for (let i = 0; i < localStorage.length; i++) {
                        const k = localStorage.key(i);
                        if (k && (k.includes(String(selectedTopic.id)) || (sId && k.includes(String(sId))))) {
                          keysToRemove.push(k);
                        }
                      }
                      keysToRemove.forEach(k => localStorage.removeItem(k));
                    } catch (err) { console.warn('[ReviewModal] localStorage cleanup failed:', err?.message || err); }
                    localStorage.removeItem(`anti_review_progress_${selectedTopic.id}_${activeSid}`);
                    localStorage.removeItem(`anti_review_progress_${selectedTopic.id}`);
                  }
                  localStorage.removeItem('anti_last_active_review');
                  setLastActiveReview(null);
                  setSelectedTopic(null);
                    setAiQuestions([]);
                    setRevealedQuestions({});
                    setSelectedAnswers({});
                    setOpenSections({});
                    setReviewOptionExplanations({});
                    setTableAnswers({});
                    setTableGradingResults({});
                    setTutorAnswers({});
                    setTutorInputText({});
                    setShowAnswersState({});
                    setExamShowAnswersState({});
                    setChatHistory([]);
                    setIsFallback(false);
                    setAiError('');
                    lastQuizTopicId.current = null; 
                    lastQuizScheduleId.current = null; 
                  }}
                  className="flex-1 md:flex-none px-2 md:px-5 py-2 md:py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 rounded-xl text-[11px] sm:text-xs md:text-sm font-black transition-all duration-200 cursor-pointer active:scale-95 text-center whitespace-nowrap min-w-0"
                  title="문제 초기화 (재개 시 새 문제 생성)"
                >
                  종료
                </button>
              )}
            </div>
          </div>
              <div 
                ref={quizBodyRef}
                onScroll={(e) => {
                  const currentTop = e.currentTarget.scrollTop;
                  savedQuizScroll.current = currentTop;
                  if (selectedTopic && currentTop > 0) {
                    const key = selectedTopic.schedule_id 
                      ? `anti_review_progress_sched_${selectedTopic.schedule_id}`
                      : `anti_review_progress_${selectedTopic.id}`;
                    quizScrollSaverRef.current?.schedule(key, currentTop);
                  }
                }}
                onMouseDown={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const clickX = e.clientX - rect.left;
                  if (clickX > e.currentTarget.clientWidth) {
                    const now = Date.now();
                    if (now - lastQuizScrollbarClickTime.current < 400) {
                      scrollToLastSolvedQuestion(false);
                    }
                    lastQuizScrollbarClickTime.current = now;
                  }
                }}
                onTouchStart={(e) => {
                  if (!isDesktop && quizBodyRef.current && quizBodyRef.current.scrollTop === 0) {
                    reviewTouchStartY.current = e.touches[0].clientY;
                  }
                }}
                onTouchMove={(e) => {
                  if (!isDesktop && quizBodyRef.current && quizBodyRef.current.scrollTop === 0 && !reviewRefreshing) {
                    const currentY = e.touches[0].clientY;
                    const deltaY = currentY - reviewTouchStartY.current;
                    if (deltaY > 0) {
                      const dist = Math.min(deltaY * 0.4, 80);
                      setReviewPull(dist);
                      if (dist > 10 && e.cancelable) {
                        e.preventDefault();
                      }
                    }
                  }
                }}
                onTouchEnd={() => {
                  if (!isDesktop && !reviewRefreshing) {
                    if (reviewPull >= 60) {
                      setReviewRefreshing(true);
                      setReviewPull(40);
                      showNotification('새로고침 중...', 'info');
                      setTimeout(() => {
                        handlePullToRefreshReload('review');
                      }, 500);
                    } else {
                      setReviewPull(0);
                    }
                  }
                }}
                className="flex-1 w-full overflow-hidden px-0 py-3 sm:p-6 md:pl-6 md:pr-1 scroll-smooth relative scrollbar-none-mobile overflow-y-auto overflow-x-hidden"
              >

                {/* Pull to Refresh Indicator */}
                {(reviewPull > 0 || reviewRefreshing) && (
                  <div 
                    style={{ height: `${reviewPull}px` }} 
                    className="w-full flex items-center justify-center overflow-hidden transition-all duration-150 text-slate-400 text-xs font-semibold gap-2 bg-slateCustom-950/40 border-b border-slate-800/40 select-none flex-shrink-0"
                  >
                    {reviewRefreshing ? (
                      <div className="flex items-center gap-2">
                        <RefreshCw size={14} className="animate-spin text-brand-400" />
                        <span>새로고침 중...</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <ChevronDown size={14} className={`transition-transform duration-200 ${reviewPull >= 60 ? 'rotate-180 text-brand-400' : ''}`} />
                        <span>{reviewPull >= 60 ? '놓아서 새로고침' : '아래로 당겨서 새로고침'}</span>
                      </div>
                    )}
                  </div>
                )}
              {(loadingAI && (!generatingTopicId || String(selectedTopic?.id) === String(generatingTopicId))) ? (
                <div className="py-20 flex flex-col items-center justify-center gap-6 text-center max-w-lg mx-auto w-full px-4">
                  <div className="relative mb-2">
                    <div className="p-6 bg-violet-950/80 text-violet-400 rounded-full animate-pulse shadow-lg shadow-violet-500/10 border border-violet-500/30">
                      <Brain size={44} className="animate-bounce-slow text-brand-400" />
                    </div>
                    <div className="absolute inset-0 bg-brand-500 rounded-full animate-ping opacity-15"></div>
                  </div>

                  {/* 3단계 타임라인 가시화 */}
                  <div className="w-full bg-slate-900/60 border border-slate-800/80 rounded-2xl p-6 space-y-5 text-left shadow-2xl backdrop-blur-md">
                    <h5 className="text-[14px] sm:text-[15px] font-black text-slate-100 border-b border-slate-800 pb-2.5 flex items-center justify-between">
                      <span>복습 학습 세션 준비 중</span>
                      <span className="text-xs text-brand-400 font-extrabold animate-pulse">{aiProgressPercent || 0}%</span>
                    </h5>

                    <div className="space-y-4">
                      {/* 1단계 */}
                      {(() => {
                        const isCompleted = aiProgressPercent > 20 || (!aiProgressMessage.includes('1단계') && aiProgressPercent >= 45);
                        const isActive = aiProgressMessage.includes('1단계') || aiProgressPercent <= 20;
                        return (
                          <div className="flex items-start gap-3 transition-all duration-300">
                            <div className="mt-0.5">
                              {isCompleted ? (
                                <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500 flex items-center justify-center text-xs font-black">✓</div>
                              ) : isActive ? (
                                <div className="w-5 h-5 rounded-full bg-brand-500/20 text-brand-400 border-2 border-brand-500 border-t-transparent animate-spin" />
                              ) : (
                                <div className="w-5 h-5 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-[10px] text-slate-500">1</div>
                              )}
                            </div>
                            <div>
                              <div className={`text-xs font-bold ${isCompleted ? 'text-emerald-400' : isActive ? 'text-brand-300 font-extrabold' : 'text-slate-500'}`}>
                                1단계 : 문제 ID 확인
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5 leading-tight">
                                {isCompleted ? '서버 데이터베이스에서 문제 이력을 확인 완료했습니다.' : isActive ? '서버의 이전 학습 이력 및 세션 ID 정보를 조회하고 있습니다...' : '대기 중'}
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* 연결선 1 */}
                      <div className="ml-2.5 w-0.5 h-3 bg-slate-850" />

                      {/* 2단계 */}
                      {(() => {
                        const isCompleted = aiProgressPercent > 50 || (!aiProgressMessage.includes('1단계') && !aiProgressMessage.includes('2단계') && aiProgressPercent >= 60);
                        const isActive = aiProgressMessage.includes('2단계') || (aiProgressPercent > 20 && aiProgressPercent <= 50);
                        return (
                          <div className="flex items-start gap-3 transition-all duration-300">
                            <div className="mt-0.5">
                              {isCompleted ? (
                                <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500 flex items-center justify-center text-xs font-black">✓</div>
                              ) : isActive ? (
                                <div className="w-5 h-5 rounded-full bg-brand-500/20 text-brand-400 border-2 border-brand-500 border-t-transparent animate-spin" />
                              ) : (
                                <div className="w-5 h-5 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-[10px] text-slate-500">2</div>
                              )}
                            </div>
                            <div>
                              <div className={`text-xs font-bold ${isCompleted ? 'text-emerald-400' : isActive ? 'text-brand-300 font-extrabold' : 'text-slate-500'}`}>
                                2단계 : 지침 확인
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5 leading-tight">
                                {isCompleted ? '수식 노출 방지 및 장문 명사형 어미 등 8대 출제 지침을 로드했습니다.' : isActive ? '정량 데이터 표 및 MIT 응력 표현 등 공학 지침 기준을 정렬하고 있습니다...' : '대기 중'}
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* 연결선 2 */}
                      <div className="ml-2.5 w-0.5 h-3 bg-slate-855" />

                      {/* 3단계 */}
                      {(() => {
                        const isCompleted = aiProgressPercent === 100;
                        const isActive = aiProgressMessage.includes('3단계') || aiProgressPercent > 50;
                        return (
                          <div className="flex items-start gap-3 transition-all duration-300">
                            <div className="mt-0.5">
                              {isCompleted ? (
                                <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500 flex items-center justify-center text-xs font-black">✓</div>
                              ) : isActive ? (
                                <div className="w-5 h-5 rounded-full bg-brand-500/20 text-brand-400 border-2 border-brand-500 border-t-transparent animate-spin" />
                              ) : (
                                <div className="w-5 h-5 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-[10px] text-slate-500">3</div>
                              )}
                            </div>
                            <div>
                              <div className={`text-xs font-bold ${isCompleted ? 'text-emerald-400' : isActive ? 'text-brand-300 font-extrabold' : 'text-slate-500'}`}>
                                3단계 : 문제 생성
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5 leading-tight">
                                {isCompleted ? '예상 문제 출제 및 검증 작업이 성공적으로 끝났습니다!' : isActive ? `Gemini AI 모델이 원보고서 텍스트를 심층 분석하여 맞춤형 예상 문제를 출제하는 중입니다...` : '대기 중'}
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* 하단 통합 프로그레스바 */}
                    <div className="pt-2">
                      <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                        <div 
                          className="bg-gradient-to-r from-brand-500 via-violet-500 to-fuchsia-500 h-full rounded-full transition-all duration-300"
                          style={{ width: `${aiProgressPercent || 0}%` }}
                        />
                      </div>
                      <div className="flex justify-between items-center mt-2 text-[10px] text-slate-500 font-medium">
                        <span>{aiProgressMessage || '준비 중...'}</span>
                        <span className="font-extrabold text-slate-400">{aiProgressPercent || 0}%</span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="w-full space-y-5 pb-32">


                  {(selectedTopic?.isReadOnly && aiQuestions.length === 0) ? (
                    <div className="p-8 rounded-2xl bg-slate-900/60 border border-slate-800/80 text-center space-y-5 max-w-lg mx-auto shadow-2xl backdrop-blur-md animate-fade-in my-10 w-full select-none">
                      <div className="mx-auto w-16 h-16 bg-slate-850 text-slate-400 rounded-full flex items-center justify-center border border-slate-800/60 shadow-inner">
                        <Info size={28} className="text-slate-400" />
                      </div>
                      <div className="space-y-2">
                        <h4 className="text-sm font-black text-slate-100">복습 상세 기록 만료 안내</h4>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          본 회차는 데이터 보존 정책 또는 일괄 마이그레이션 처리에 의해 상세 풀이 이력(주관식 답변 등)이 저장되지 않았거나 보존 기한이 만료되었습니다.
                        </p>
                      </div>
                      {selectedTopic.score !== undefined && selectedTopic.score !== null && (
                        <div className="p-4 bg-slate-950/60 border border-slate-900 rounded-xl max-w-xs mx-auto">
                          <span className="text-[10px] font-black text-slate-500 block uppercase tracking-wider mb-1">최종 획득 성적</span>
                          <span className="text-xl font-black text-emerald-400 font-mono">{selectedTopic.score}점</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <ReviewQuestionList
                      activeTutorInputKey={activeTutorInputKey}
                      adjustingInputKey={adjustingInputKey}
                      adjustingLoading={adjustingLoading}
                      adjustingText={adjustingText}
                      aiQuestions={aiQuestions}
                      cellGradingLoading={cellGradingLoading}
                      evaluatingJitKeys={evaluatingJitKeys}
                      examTableGradingResults={examTableGradingResults}
                      examTopic={examTopic}
                      floatedTableId={floatedTableId}
                      getSubjectiveColorClasses={getSubjectiveColorClasses}
                      getSubjectiveContainerClasses={getSubjectiveContainerClasses}
                      getSubjectiveStatusText={getSubjectiveStatusText}
                      getSubjectiveTextColorClass={getSubjectiveTextColorClass}
                      getTableBannerStatusText={getTableBannerStatusText}
                      getTableBannerTitleClasses={getTableBannerTitleClasses}
                      getTableContainerClasses={getTableContainerClasses}
                      gradeAcronymQuestion={gradeAcronymQuestion}
                      gradeSubjectiveQuestion={gradeSubjectiveQuestion}
                      gradeTableQuestion={gradeTableQuestion}
                      gradingLoading={gradingLoading}
                      handleAdjustQuestion={handleAdjustQuestion}
                      handleAskCardTutor={handleAskCardTutor}
                      handleEvaluateJitAnswer={handleEvaluateJitAnswer}
                      handleOpenAnswerPopup={handleOpenAnswerPopup}
                      handleRegenerateQuestion={handleRegenerateQuestion}
                      handleRequestHint={handleRequestHint}
                      handleRequestOptionExplanation={handleRequestOptionExplanation}
                      handleResetSingleReviewAnswer={handleResetSingleReviewAnswer}
                      handleToggleFeedback={handleToggleFeedback}
                      isDesktop={isDesktop}
                      katexLoaded={katexLoaded}
                      lastSyncStateRef={lastSyncStateRef}
                      pdfjsLoaded={pdfjsLoaded}
                      questionFeedback={questionFeedback}
                      quizBodyRef={quizBodyRef}
                      regeneratingReview={regeneratingReview}
                      renderCardTutorChat={renderCardTutorChat}
                      renderDetailedAcronymFeedback={renderDetailedAcronymFeedback}
                      renderDetailedTableFeedback={renderDetailedTableFeedback}
                      revealedQuestions={revealedQuestions}
                      revealedQuestionsRef={revealedQuestionsRef}
                      reviewOptionExplanations={reviewOptionExplanations}
                      reviewQuizHandlers={reviewQuizHandlers}
                      selectedAnswers={selectedAnswers}
                      selectedTopic={selectedTopic}
                      setActiveTutorInputKey={setActiveTutorInputKey}
                      setAdjustingInputKey={setAdjustingInputKey}
                      setAdjustingText={setAdjustingText}
                      setAiQuestions={setAiQuestions}
                      setFloatedTableId={setFloatedTableId}
                      setFocusedQuestion={setFocusedQuestion}
                      setRevealedQuestions={setRevealedQuestions}
                      setSelectedAnswers={setSelectedAnswers}
                      setShowAnswersState={setShowAnswersState}
                      setTableAnswers={setTableAnswers}
                      setTableGradingResults={setTableGradingResults}
                      setTutorCollapsed={setTutorCollapsed}
                      setTutorInputText={setTutorInputText}
                      showExam={showExam}
                      stableGradeSingleAcronymCell={stableGradeSingleAcronymCell}
                      stableGradeSingleTableCell={stableGradeSingleTableCell}
                      syncReviewSessionImmediately={syncReviewSessionImmediately}
                      tableAnswers={tableAnswers}
                      tableAnswersRef={tableAnswersRef}
                      tableGradingResults={tableGradingResults}
                      tutorAnswers={tutorAnswers}
                      tutorCollapsed={tutorCollapsed}
                      tutorInputText={tutorInputText}
                    />
                )}

                  {(aiQuestions.length > 0 || selectedTopic?.isReadOnly) && (
                    <div className="quiz-card-item text-center py-6">
                      <div className="flex justify-center gap-3 flex-wrap">
                        {selectedTopic?.isReadOnly ? (
                          <>
                            <button
                              onClick={handleCloseReadOnlyQuiz}
                              className="inline-flex items-center gap-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-slate-650 rounded-2xl px-8 py-4 transition-all duration-300 hover:scale-105 active:scale-95 cursor-pointer shadow-lg group font-bold text-white text-xs"
                              title="복습 화면을 닫습니다."
                            >
                              <span>닫기</span>
                            </button>
                            <button
                              onClick={handleReadOnlyScoreUpdate}
                              className="inline-flex items-center gap-3 bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 hover:border-emerald-450 rounded-2xl px-8 py-4 transition-all duration-300 hover:scale-105 active:scale-95 cursor-pointer shadow-lg group font-bold text-white text-xs"
                              title="채점 점수를 최종 점수로 업데이트합니다."
                            >
                              <span>점수 업데이트</span>
                            </button>
                          </>
                        ) : (
                          aiQuestions.length > 0 && (
                            <button
                              onClick={handleQuizCompleteClick}
                              className="inline-flex items-center gap-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-slate-650 rounded-2xl px-8 py-4 transition-all duration-300 hover:scale-105 active:scale-95 cursor-pointer shadow-lg group font-bold text-white text-xs"
                              title="복습 완료 처리 및 점수 저장"
                            >
                              <Award size={20} className="text-emerald-400" />
                              <span>확인 및 완료</span>
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Middle: Gutter (Takes exactly 50px width on Desktop) */}
          <div 
            onMouseDown={startResize}
            onTouchStart={startResize}
            style={{ touchAction: 'none' }}
            className={`${isDesktop ? 'flex md:w-[50px]' : 'hidden'} h-full shrink-0 relative items-center justify-center bg-slateCustom-950/20 cursor-col-resize select-none hover:bg-slate-800/25 active:bg-violet-500/10 transition-colors group`}
          >
            <div className="absolute inset-y-0 w-px bg-slate-800/80 group-hover:bg-slate-700/80 group-active:bg-violet-500/50 transition-colors pointer-events-none" />
            {/* Floating Scroll Button Capsule (Floats beautifully in the center of the empty gutter) */}
            <div 
              className="flex flex-col gap-2.5 p-2 rounded-full bg-slateCustom-950/90 border border-slate-700/40 backdrop-blur-xl shadow-[0_12px_40px_rgba(0,0,0,0.9)] hover:shadow-slate-500/10 hover:border-slate-500/30 select-none z-30 transition-all duration-300 hover:scale-105 cursor-default"
              title="문제 위/아래 이동"
            >
              <button 
                onClick={(e) => { e.stopPropagation(); handleScrollQuestion('up'); }}
                className="p-2 sm:p-2.5 rounded-full bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white transition-all duration-300 active:scale-90 shadow-md border border-slate-700/60 hover:border-slate-500 hover:shadow-slate-700/30 cursor-pointer flex items-center justify-center group/btn"
                title="이전 문제로 스크롤"
              >
                <ChevronUp size={14} className="group-hover/btn:-translate-y-0.5 transition-transform" />
              </button>
              
              <button 
                onClick={(e) => { e.stopPropagation(); handleScrollQuestion('down'); }}
                className="p-2 sm:p-2.5 rounded-full bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white transition-all duration-300 active:scale-90 shadow-md border border-slate-700/60 hover:border-slate-500 hover:shadow-slate-700/30 cursor-pointer flex items-center justify-center group/btn"
                title="다음 문제로 스크롤"
              >
                <ChevronDown size={14} className="group-hover/btn:translate-y-0.5 transition-transform" />
              </button>
            </div>
          </div>

          <AiTutorSidebar
            isDesktop={isDesktop}
            isMobileLandscape={isMobileLandscape}
            isMobileVisible={reviewMobileTab === 'tutor'}
            headerActionsSlot={
              <>
                    {selectedTopic && (
                      <div className="hidden md:flex items-center gap-1.5 mr-1.5">
                        <button
                          onClick={handleOpenManageTopicInstructionsModal}
                          className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-amber-950/80 hover:bg-amber-900 text-amber-300 hover:text-white border border-amber-500/40 transition-all cursor-pointer active:scale-95 shadow-md"
                          title="토픽 전용 문제 출제 지침을 관리합니다."
                        >
                          지침
                        </button>
                        {selectedTopic.pdf_name && !(selectedTopic.id && typeof selectedTopic.id === 'string' && selectedTopic.id.startsWith('mixed_')) && (
                          <button
                            onClick={handleOpenOriginalReport}
                            className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-violet-950/80 hover:bg-violet-900 text-violet-300 hover:text-white border border-violet-500/40 transition-all cursor-pointer active:scale-95 shadow-md"
                            title="원본 보고서 파일(HTML/PDF) 팝업 열기"
                          >
                            원
                          </button>
                        )}
                        {!(selectedTopic.id && typeof selectedTopic.id === 'string' && selectedTopic.id.startsWith('mixed_')) && (() => {
                          const isSlideGen = !!generatingSlideTopicIds[String(selectedTopic.id)];
                          return (
                            <button
                              onClick={() => handleOpenTopicSlides(selectedTopic.id, selectedTopic.title)}
                              className={`px-2.5 py-1 text-[10px] font-black rounded-lg ${
                                isSlideGen
                                  ? 'bg-amber-900/90 text-amber-200 border-amber-400 animate-pulse'
                                  : 'bg-gradient-to-r from-amber-950/80 to-orange-950/80 hover:from-amber-900 hover:to-orange-900 text-amber-300 hover:text-white border border-amber-500/40'
                              } transition-all cursor-pointer active:scale-95 shadow-md flex items-center gap-1`}
                              title={isSlideGen ? "백그라운드에서 5장 슬라이드 작성 중... (클릭하여 현황 확인)" : "토픽 5장 슬라이드 자료(NotebookLM PPT) 보기"}
                            >
                              {isSlideGen ? (
                                <RefreshCw size={11} className="text-amber-400 animate-spin flex-shrink-0" />
                              ) : (
                                <Presentation size={11} className="text-amber-400 flex-shrink-0" />
                              )}
                              <span>{isSlideGen ? 'PPT ⏳' : 'PPT'}</span>
                            </button>
                          );
                        })()}

                        <button
                          type="button"
                          onClick={handleTogglePreferredModel}
                          className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 hover:text-white border border-emerald-500/40 transition-all cursor-pointer active:scale-95 shadow-md select-none"
                          title="단계별 API 모델 설정 (Claude / 3.5 Lite · 3.8 Flash · 4 Hydrogen · Helium · 4 Neon · 4 Carbon)"
                        >
                          API
                        </button>
                        <button
                          onClick={async () => { 
                            if (!window.confirm("문제를 종료하고 초기화하시겠습니까? (재개 시 새 문제 생성)")) return;
                            if (selectedTopic?.id) {
                              const deleteUrl = selectedTopic.schedule_id
                                ? `${API_BASE}/api/session/review/topic/${selectedTopic.id}?scheduleId=${selectedTopic.schedule_id}`
                                : `${API_BASE}/api/session/review/topic/${selectedTopic.id}`;
                              try {
                                await fetch(deleteUrl, { method: 'DELETE' });
                              } catch (e) {
                                console.warn('세션 초기화 실패:', e);
                              }

                              // Remove both schedule-specific and topic-specific progress keys and session IDs to guarantee complete cleanup
                              const sId = selectedTopic.schedule_id;
                              if (sId) {
                                localStorage.removeItem(`anti_review_progress_sched_${sId}`);
                                localStorage.removeItem(`anti_session_id_${selectedTopic.id}_${sId}`);
                              }
                              localStorage.removeItem(`anti_review_progress_${selectedTopic.id}`);
                              localStorage.removeItem(`anti_session_id_${selectedTopic.id}_9999`);
                            }
                            localStorage.removeItem('anti_last_active_review');
                            setLastActiveReview(null);
                            setSelectedTopic(null);
                            setAiQuestions([]);
                            setRevealedQuestions({});
                            setSelectedAnswers({});
                            setOpenSections({});
                            setReviewOptionExplanations({});
                            setTableAnswers({});
                            setTableGradingResults({});
                            setTutorAnswers({});
                            setTutorInputText({});
                            setShowAnswersState({});
                            setExamShowAnswersState({});
                            setChatHistory([]);
                            setIsFallback(false);
                            setAiError('');
                            lastQuizTopicId.current = null; 
                            lastQuizScheduleId.current = null; 
                          }}
                          className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 hover:bg-slate-700/50 transition-all cursor-pointer active:scale-95 shadow-md"
                          title="문제 초기화 (재개 시 새 문제 생성)"
                        >
                          종료
                        </button>
                        <button
                          onClick={() => { 
                            savedQuizScroll.current = quizBodyRef.current ? quizBodyRef.current.scrollTop : (savedQuizScroll.current || 0);
                            flushQuizScrollSave();
                            setSelectedTopic(null); 
                          }}
                          className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-slateCustom-900 text-slate-300 hover:text-white border border-slate-800 hover:bg-slate-800/50 transition-all cursor-pointer active:scale-95 shadow-md"
                        >
                          닫기
                        </button>
                      </div>
                    )}
                    {/* 두문자/개요 통합 버튼 + 팝업 */}
                    <div className="relative hidden md:flex items-center mr-1">
                      <button
                        onClick={() => setShowMemoryTypeSelectPopup(prev => !prev)}
                        className="px-2.5 py-1 text-[10px] font-black rounded-lg transition-all cursor-pointer active:scale-95 shadow-md flex items-center justify-center bg-slateCustom-900 text-violet-400 hover:text-violet-300 border border-slate-800/80 hover:bg-slate-800/50"
                        title="두문자 또는 개요 생성 팝업 열기"
                      >
                        두·개
                      </button>
                      {showMemoryTypeSelectPopup && (
                        <>
                          <div className="fixed inset-0 z-[200]" onClick={() => setShowMemoryTypeSelectPopup(false)} />
                          <div className="absolute right-0 top-full mt-1.5 z-[201] bg-slate-900 border border-slate-700/60 rounded-xl shadow-2xl overflow-hidden min-w-[110px] animate-fadeIn">
                            <button
                              onClick={() => { setShowMemoryTypeSelectPopup(false); handleAcronymPromptRequest('sidebar'); }}
                              className="flex items-center gap-2 w-full px-4 py-2.5 text-xs font-black text-emerald-400 hover:bg-emerald-950/40 hover:text-emerald-300 transition-colors cursor-pointer"
                            >
                              <span>두문자</span>
                            </button>
                            <div className="h-px bg-slate-800" />
                            <button
                              onClick={() => { setShowMemoryTypeSelectPopup(false); handleOverviewPromptRequest(); }}
                              className="flex items-center gap-2 w-full px-4 py-2.5 text-xs font-black text-rose-400 hover:bg-rose-950/40 hover:text-rose-300 transition-colors cursor-pointer"
                            >
                              <span>개요</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
              </>
            }
            subHeaderSlot={
              selectedTopic ? (
                <div className="mt-1 flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleGenerateTopicProblem(selectedTopic)}
                    disabled={isChatLoading}
                    className="flex-grow flex items-center justify-center py-1.5 px-1.5 rounded-xl border border-amber-500/20 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 hover:border-amber-500/30 transition-all active:scale-98 text-[10px] font-black cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <span>문제 출제</span>
                  </button>
                </div>
              ) : null
            }
            showFloatingCalculator={showFloatingCalculator}
            toggleOrFocusCalculator={toggleOrFocusCalculator}
            handleTogglePreferredModel={handleTogglePreferredModel}
            onExitToMain={async () => {
              savedQuizScroll.current = quizBodyRef.current ? quizBodyRef.current.scrollTop : (savedQuizScroll.current || 0);
              flushQuizScrollSave();
              if (selectedTopic?.isReadOnly) {
                setSelectedTopic(null);
              } else {
                forceSaveActiveSessions();
                setSelectedTopic(null);
              }
            }}
            chatBodyRef={chatBodyRef}
            chatHistory={chatHistory}
            setChatHistory={setChatHistory}
            setTutorAnswers={setTutorAnswers}
            setTutorInputText={setTutorInputText}
            setAttachedImage={setAttachedImage}
            setRealTimeChatHistory={setRealTimeChatHistory}
            forceSaveActiveSessions={forceSaveActiveSessions}
            katexLoaded={katexLoaded}
            tutorAttachedFormula={tutorAttachedFormula}
            setTutorAttachedFormula={setTutorAttachedFormula}
            isChatLoading={isChatLoading}
            attachedImages={attachedImages}
            handleRemoveAttachedImage={handleRemoveAttachedImage}
            handleClearAttachedImage={handleClearAttachedImage}
            composerRef={sidebarChatInputRef}
            chatInputRef={chatInputRef}
            fileInputRef={tutorFileInputRef}
            handleComposerSubmit={handleComposerSubmit}
            handleComposerImageAttach={handleComposerImageAttach}
            handleComposerPasteImage={handleComposerPasteImage}
            accentTheme="violet"
            composerTheme="violet"
            userBubbleClass="tutor-msg-text px-3 py-2 rounded-2xl max-w-[90%] leading-relaxed bg-indigo-600 text-white rounded-br-sm min-w-0"
            modelBubbleClass="tutor-msg-text leading-relaxed text-slate-200 md:bg-slate-800 md:border md:border-slate-700 md:rounded-bl-sm md:px-3 md:py-2 md:rounded-2xl md:max-w-[99%] bg-transparent border-0 p-0 max-w-full w-full min-w-0 [&_svg]:w-full [&_svg]:max-w-full [&_svg]:h-auto"
          />

          </div>
        </div>
      </div>
      )}
    </>
  );
}

export default ReviewModal;
