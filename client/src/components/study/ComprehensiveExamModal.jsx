import React, { useEffect, useRef, useState } from 'react';
import { API_BASE } from '../../utils/config';
import { AiTutorSidebar } from '../AiTutorSidebar';
import { Award, Brain, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import { ExamQuestionList } from './ExamQuestionList';

export function ComprehensiveExamModal({
  activeTutorInputKey,
  adjustingInputKey,
  adjustingLoading,
  adjustingText,
  aiProgressMessage,
  aiProgressPercent,
  attachedImages,
  cellGradingLoading,
  chatBodyRef,
  chatHistory,
  chatInputRef,
  examAnswers,
  examBodyRef,
  examMobileTab,
  examOptionExplanations,
  examPull,
  examQuestions,
  examQuizHandlers,
  examRefreshing,
  examRevealed,
  examSplitContainerRef,
  examTableAnswers,
  examTableAnswersRef,
  examTableGradingResults,
  examTopic,
  examTouchStartY,
  floatedTableId,
  flushQuizScrollSave,
  forceSaveActiveSessions,
  getExamTotalScore,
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
  handleAddExamQuestions,
  handleAdjustQuestion,
  handleAskCardTutor,
  handleClearAttachedImage,
  handleComposerImageAttach,
  handleComposerPasteImage,
  handleComposerSubmit,
  handleDeleteExamQuestion,
  handleOpenAnswerPopup,
  handleOverviewPromptRequest,
  handlePullToRefreshReload,
  handleRefreshExamQuestions,
  handleRegenerateQuestion,
  handleRemoveAttachedImage,
  handleRequestHint,
  handleRequestOptionExplanation,
  handleResetSingleExamAnswer,
  handleScrollExamQuestion,
  handleSwipeTouchEnd,
  handleSwipeTouchStart,
  handleToggleFeedback,
  handleTogglePreferredModel,
  isChatLoading,
  isDesktop,
  isDesktopNavOpen,
  isMobileLandscape,
  isTabletScreen,
  katexLoaded,
  lastExamScrollbarClickTime,
  loadingExam,
  mobileChatInputRef,
  mobileTutorFileInputRef,
  pdfjsLoaded,
  questionFeedback,
  quizBodyRef,
  regeneratingExam,
  renderCardTutorChat,
  renderDetailedTableFeedback,
  savedExamScroll,
  savedQuizScroll,
  scrollToLastSolvedQuestion,
  selectedTopic,
  setActiveTutorInputKey,
  setAdjustingInputKey,
  setAdjustingText,
  setAttachedImage,
  setChatHistory,
  setExamAnswers,
  setExamMobileTab,
  setExamOptionExplanations,
  setExamPull,
  setExamQuestions,
  setExamRefreshing,
  setExamRevealed,
  setExamShowAnswersState,
  setExamTableAnswers,
  setExamTableGradingResults,
  setExamTopic,
  setFloatedTableId,
  setFocusedQuestion,
  setRealTimeChatHistory,
  setSelectedTopic,
  setShowAnswersState,
  setShowExam,
  setTableAnswers,
  setTableGradingResults,
  setTutorAnswers,
  setTutorAttachedFormula,
  setTutorCollapsed,
  setTutorInputText,
  showExam,
  showFloatingCalculator,
  showNotification,
  stableGradeSingleTableCell,
  startResize,
  tabletNavHidden,
  toggleOrFocusCalculator,
  tutorAnswers,
  tutorAttachedFormula,
  tutorCollapsed,
  tutorInputText
}) {
  // Restore scroll once per exam open after DOM ref mounts & questions populate
  const restoredExamRef = useRef(false);
  useEffect(() => {
    if (!showExam) {
      restoredExamRef.current = false;
      return;
    }
    if (loadingExam || !examQuestions?.length || restoredExamRef.current) return;
    if (!examBodyRef?.current) return;
    restoredExamRef.current = true;
    if (examSplitContainerRef?.current) examSplitContainerRef.current.scrollLeft = 0;
    const target = savedExamScroll?.current || 0;
    if (target > 0) {
      requestAnimationFrame(() => {
        if (examBodyRef.current) examBodyRef.current.scrollTop = target;
      });
    }
  }, [showExam, loadingExam, examQuestions?.length]);
  return (
    <>
      {/* ===== COMPREHENSIVE EXAM MODAL (70문항) ===== */}
      {showExam && (
        <div 
          onTouchStart={handleSwipeTouchStart}
          onTouchEnd={(e) => handleSwipeTouchEnd(e, examMobileTab, setExamMobileTab)}
          className={`fixed inset-y-0 right-0 left-0 z-[60] bg-slate-950 flex flex-col ${isDesktop ? 'pc-enlarged-text' : ''} overflow-hidden scrollbar-none-mobile`}
          style={{
            paddingLeft: isTabletScreen 
              ? (tabletNavHidden ? '12px' : '144px')
              : (isDesktop ? (isDesktopNavOpen ? '144px' : '0px') : '0px'),
            transition: 'padding-left 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
          }}
        >


{/* Main Layout Area */}
          <div className="flex-1 flex flex-row min-h-0 w-full overflow-hidden">
            {/* Layout Split Container (Mobile Portrait: Tab toggle, Mobile Landscape / PC: Side-by-Side) */}
            <div 
              ref={examSplitContainerRef}
              className={`flex-1 flex flex-row overflow-x-hidden overflow-y-hidden min-h-0 w-full scrollbar-none`}
            >
            
            {/* Left: Exam Wrapper (Takes 50% width on Mobile Landscape, 60% on Desktop) */}
            <div 
              className={`shrink-0 md:shrink min-w-0 snap-start h-full relative overflow-hidden flex flex-col items-center bg-slateCustom-900/30 ${
                isMobileLandscape
                  ? 'w-1/2 flex-1 border-r border-slate-800/80'
                  : isDesktop
                  ? 'w-full md:flex-1'
                  : `w-full ${examMobileTab !== 'list' ? 'hidden' : ''}`
              }`}
            >
          {/* Exam Header */}
          <div className="w-full flex flex-col items-stretch justify-start px-5 py-4 bg-slateCustom-950 border-b border-amber-500/20 flex-shrink-0 gap-3 md:gap-3.5 ">
            <div className="flex items-center justify-between gap-3 min-w-0 w-full">
              <div className="flex items-center gap-2.5 min-w-0">
                <Award className="w-6 h-6 sm:w-7 sm:h-7 text-amber-400 shrink-0" />
                <h3 className="font-bold text-white text-xl sm:text-2xl truncate sm:whitespace-normal" title={examTopic?.title}>
                  {examTopic?.title}
                </h3>
              </div>
              {examTopic && (
                <span className="text-xs sm:text-sm font-black text-amber-400 whitespace-nowrap select-none shrink-0" style={{ textShadow: '0 0 12px rgba(245, 158, 11, 0.3)' }}>
                  {getExamTotalScore()} / 100점
                </span>
              )}
            </div>

            <div className="md:hidden flex flex-wrap items-center gap-1 sm:gap-2 flex-shrink-0 w-full justify-start border-t border-slate-800/40 pt-3">
              <button
                onClick={handleAddExamQuestions}
                disabled={loadingExam}
                className="px-1 py-1.5 sm:px-4 sm:py-2 bg-indigo-950/40 hover:bg-indigo-900/60 text-indigo-300 hover:text-white border border-indigo-500/20 rounded-xl text-[10px] sm:text-xs font-black transition-all duration-200 cursor-pointer active:scale-95 flex-1 sm:flex-initial text-center flex items-center justify-center gap-0 sm:gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                title="종합평가에 신규 AI 문제 10문항 추가 (기존 풀이 보존)"
              >
                {loadingExam ? (
                  <svg className="animate-spin h-3.5 w-3.5 text-indigo-300 hidden sm:inline" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                ) : (
                  <span className="hidden sm:inline">➕</span>
                )}
                <span>문제추가</span>
              </button>
              <button
                onClick={handleRefreshExamQuestions}
                disabled={loadingExam}
                className="px-1 py-1.5 sm:px-4 sm:py-2 bg-amber-950/40 hover:bg-amber-900/60 text-amber-300 hover:text-white border border-amber-500/20 rounded-xl text-[10px] sm:text-xs font-black transition-all duration-200 cursor-pointer active:scale-95 flex-1 sm:flex-initial text-center flex items-center justify-center gap-0 sm:gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                title="종합평가 전체 문제 실시간 AI 재출제"
              >
                {loadingExam ? (
                  <svg className="animate-spin h-3.5 w-3.5 text-amber-300 hidden sm:inline" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                ) : (
                  <span className="hidden sm:inline">🔄</span>
                )}
                <span>리프레쉬</span>
              </button>
              <button
                onClick={async () => {
                  savedExamScroll.current = examBodyRef.current ? examBodyRef.current.scrollTop : (savedExamScroll.current || 0);
                  try {
                    const r = await fetch(`${API_BASE}/api/session/exam`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ 
                        examQuestions, 
                        examRevealed, 
                        examAnswers, 
                        examTopic,
                        tableAnswers: examTableAnswers,
                        tableGradingResults: examTableGradingResults,
                        savedExamScroll: savedExamScroll.current 
                      }),
                    });
                    if (!r.ok) throw new Error('서버 응답 오류');
                  } catch (e) {
                    console.warn('세션 저장 실패:', e);
                    showNotification('다른 기기와 동기화에 실패했습니다. 로컬에만 저장됩니다.', 'error');
                  }
                  setShowExam(false);
                }}
                className="px-1 py-1.5 sm:px-4 sm:py-2 bg-slateCustom-900 text-slate-300 hover:text-white border border-slate-800 hover:bg-slate-800/50 rounded-xl text-[10px] sm:text-xs font-black transition-all duration-200 cursor-pointer active:scale-95 flex-1 sm:flex-initial text-center whitespace-nowrap"
                title="화면만 숨김 (재개 시 문제 유지)"
              >
                닫기
              </button>
              <button
                onClick={async () => {
                  if (window.confirm("종합평가를 종료하시겠습니까? (재개 시 새 문제가 생성됩니다)")) {
                    try {
                      await fetch(`${API_BASE}/api/session/exam`, { method: 'DELETE' });
                    } catch (e) {
                      console.warn('세션 삭제 실패:', e);
                    }
                    savedExamScroll.current = 0;
                    setShowExam(false); setExamQuestions([]); setExamRevealed({}); setExamAnswers({}); setExamTopic(null); setExamOptionExplanations({}); setExamTableAnswers({}); setExamTableGradingResults({}); setShowAnswersState({}); setExamShowAnswersState({});
                  }
                }}
                className="px-1 py-1.5 sm:px-4 sm:py-2 bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 hover:text-white border border-rose-500/20 rounded-xl text-[10px] sm:text-xs font-black transition-all duration-200 cursor-pointer active:scale-95 flex-1 sm:flex-initial text-center whitespace-nowrap"
                title="종합평가 종료 (재개 시 새 문제 생성)"
              >
                종료
              </button>
            </div>
          </div>
              <div 
                ref={examBodyRef}
                onScroll={(e) => {
                  savedExamScroll.current = e.currentTarget.scrollTop;
                }}
                onMouseDown={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const clickX = e.clientX - rect.left;
                  if (clickX > e.currentTarget.clientWidth) {
                    const now = Date.now();
                    if (now - lastExamScrollbarClickTime.current < 400) {
                      scrollToLastSolvedQuestion(true);
                    }
                    lastExamScrollbarClickTime.current = now;
                  }
                }}
                onTouchStart={(e) => {
                  if (!isDesktop && examBodyRef.current && examBodyRef.current.scrollTop === 0) {
                    examTouchStartY.current = e.touches[0].clientY;
                  }
                }}
                onTouchMove={(e) => {
                  if (!isDesktop && examBodyRef.current && examBodyRef.current.scrollTop === 0 && !examRefreshing) {
                    const currentY = e.touches[0].clientY;
                    const deltaY = currentY - examTouchStartY.current;
                    if (deltaY > 0) {
                      const dist = Math.min(deltaY * 0.4, 80);
                      setExamPull(dist);
                      if (dist > 10 && e.cancelable) {
                        e.preventDefault();
                      }
                    }
                  }
                }}
                onTouchEnd={() => {
                  if (!isDesktop && !examRefreshing) {
                    if (examPull >= 60) {
                      setExamRefreshing(true);
                      setExamPull(40);
                      showNotification('새로고침 중...', 'info');
                      setTimeout(() => {
                        handlePullToRefreshReload('exam');
                      }, 500);
                    } else {
                      setExamPull(0);
                    }
                  }
                }}
                className="flex-1 w-full overflow-y-auto overflow-x-hidden px-0 py-3 sm:p-6 md:pl-6 md:pr-1 scroll-smooth relative scrollbar-none-mobile"
              >

                {/* Pull to Refresh Indicator */}
                {(examPull > 0 || examRefreshing) && (
                  <div 
                    style={{ height: `${examPull}px` }} 
                    className="w-full flex items-center justify-center overflow-hidden transition-all duration-150 text-slate-400 text-xs font-semibold gap-2 bg-slateCustom-950/40 border-b border-slate-800/40 select-none flex-shrink-0"
                  >
                    {examRefreshing ? (
                      <div className="flex items-center gap-2">
                        <RefreshCw size={14} className="animate-spin text-brand-400" />
                        <span>새로고침 중...</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <ChevronDown size={14} className={`transition-transform duration-200 ${examPull >= 60 ? 'rotate-180 text-brand-400' : ''}`} />
                        <span>{examPull >= 60 ? '놓아서 새로고침' : '아래로 당겨서 새로고침'}</span>
                      </div>
                    )}
                  </div>
                )}
            {loadingExam && examQuestions.length === 0 ? (
              <div className="py-20 flex flex-col items-center justify-center gap-6 text-center max-w-md mx-auto">
                <div className="relative">
                  <div className="p-6 bg-brand-950/80 text-brand-400 rounded-full animate-bounce-slow">
                    <Brain size={40} />
                  </div>
                  <div className="absolute inset-0 bg-brand-500 rounded-full animate-ping opacity-20"></div>
                </div>
                <h4 className="text-xl font-bold text-white">Gemini AI가 종합평가 테스트 문제를 생성하는 중...</h4>

                {/* 3단계 타임라인 가시화 */}
                <div className="w-full bg-slate-900/60 border border-slate-800/80 rounded-2xl p-6 space-y-5 text-left shadow-2xl backdrop-blur-md">
                  <h5 className="text-[14px] sm:text-[15px] font-black text-slate-100 border-b border-slate-800 pb-2.5 flex items-center justify-between">
                    <span>종합평가 세션 준비 중</span>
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
                              1단계 : 문제 구성 분석
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 leading-tight">
                              {isCompleted ? '데이터베이스 토픽 및 학습 피드백 이력을 분석 완료했습니다.' : isActive ? '서버의 학습 데이터를 읽어 출제 토픽 및 피드백 정보를 분석하고 있습니다...' : '대기 중'}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* 연결선 1 */}
                    <div className="ml-2.5 w-0.5 h-3 bg-slate-800" />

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
                              2단계 : 출제 가이드 정렬
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 leading-tight">
                              {isCompleted ? '학습 가이드라인 및 공학적 지침 기준 정렬을 완료했습니다.' : isActive ? '출제 지침 및 변동 이력을 로드하여 모델 매개변수를 조정하는 중입니다...' : '대기 중'}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* 연결선 2 */}
                    <div className="ml-2.5 w-0.5 h-3 bg-slate-800" />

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
                              3단계 : 종합평가 출제 및 검증
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 leading-tight">
                              {isCompleted ? '종합평가 예상 문제 출제와 수학 공식 검증이 성공적으로 완료되었습니다!' : isActive ? `Gemini AI 모델이 통합 토픽 소스 문서를 심층 분석하여 총 60문항을 출제하는 중입니다...` : '대기 중'}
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
                <ExamQuestionList
                  activeTutorInputKey={activeTutorInputKey}
                  adjustingInputKey={adjustingInputKey}
                  adjustingLoading={adjustingLoading}
                  adjustingText={adjustingText}
                  cellGradingLoading={cellGradingLoading}
                  chatHistory={chatHistory}
                  examAnswers={examAnswers}
                  examBodyRef={examBodyRef}
                  examOptionExplanations={examOptionExplanations}
                  examQuestions={examQuestions}
                  examQuizHandlers={examQuizHandlers}
                  examRevealed={examRevealed}
                  examTableAnswers={examTableAnswers}
                  examTableAnswersRef={examTableAnswersRef}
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
                  handleDeleteExamQuestion={handleDeleteExamQuestion}
                  handleOpenAnswerPopup={handleOpenAnswerPopup}
                  handleRegenerateQuestion={handleRegenerateQuestion}
                  handleRequestHint={handleRequestHint}
                  handleRequestOptionExplanation={handleRequestOptionExplanation}
                  handleResetSingleExamAnswer={handleResetSingleExamAnswer}
                  handleToggleFeedback={handleToggleFeedback}
                  isDesktop={isDesktop}
                  katexLoaded={katexLoaded}
                  loadingExam={loadingExam}
                  pdfjsLoaded={pdfjsLoaded}
                  questionFeedback={questionFeedback}
                  regeneratingExam={regeneratingExam}
                  renderCardTutorChat={renderCardTutorChat}
                  renderDetailedTableFeedback={renderDetailedTableFeedback}
                  savedExamScroll={savedExamScroll}
                  selectedTopic={selectedTopic}
                  setActiveTutorInputKey={setActiveTutorInputKey}
                  setAdjustingInputKey={setAdjustingInputKey}
                  setAdjustingText={setAdjustingText}
                  setExamAnswers={setExamAnswers}
                  setExamRevealed={setExamRevealed}
                  setExamShowAnswersState={setExamShowAnswersState}
                  setExamTableAnswers={setExamTableAnswers}
                  setFloatedTableId={setFloatedTableId}
                  setFocusedQuestion={setFocusedQuestion}
                  setTableAnswers={setTableAnswers}
                  setTableGradingResults={setTableGradingResults}
                  setTutorCollapsed={setTutorCollapsed}
                  setTutorInputText={setTutorInputText}
                  stableGradeSingleTableCell={stableGradeSingleTableCell}
                  tutorAnswers={tutorAnswers}
                  tutorCollapsed={tutorCollapsed}
                  tutorInputText={tutorInputText}
                />
              </div>
            )}
              </div>
            </div>

            {/* Middle: Gutter (Takes exactly 50px width on Desktop) */}
            <div 
              onMouseDown={startResize}
              onTouchStart={startResize}
              style={{ touchAction: 'none' }}
              className={`${isDesktop ? 'flex md:w-[50px]' : 'hidden'} h-full shrink-0 relative items-center justify-center bg-slateCustom-950/20 cursor-col-resize select-none hover:bg-slate-800/25 active:bg-amber-500/10 transition-colors group`}
            >
              <div className="absolute inset-y-0 w-px bg-slate-800/80 group-hover:bg-slate-700/80 group-active:bg-amber-500/50 transition-colors pointer-events-none" />
              {/* Floating Scroll Button Capsule (Floats beautifully in the center of the empty gutter) */}
              <div 
                className="flex flex-col gap-2.5 p-2 rounded-full bg-slateCustom-950/90 border border-slate-700/40 backdrop-blur-xl shadow-[0_12px_40px_rgba(0,0,0,0.9)] hover:shadow-amber-500/10 hover:border-amber-500/30 select-none z-30 transition-all duration-300 hover:scale-105 cursor-default"
                title="문제 위/아래 이동"
              >
                <button 
                  onClick={(e) => { e.stopPropagation(); handleScrollExamQuestion('up'); }}
                  className="p-2 sm:p-2.5 rounded-full bg-slate-800/90 hover:bg-amber-600 text-slate-300 hover:text-white transition-all duration-300 active:scale-90 shadow-md border border-slate-700/60 hover:border-amber-400 hover:shadow-amber-650/30 cursor-pointer flex items-center justify-center group/btn"
                  title="이전 문제로 스크롤"
                >
                  <ChevronUp size={14} className="group-hover/btn:-translate-y-0.5 transition-transform" />
                </button>
                
                <button 
                  onClick={(e) => { e.stopPropagation(); handleScrollExamQuestion('down'); }}
                  className="p-2 sm:p-2.5 rounded-full bg-slate-800/90 hover:bg-amber-600 text-slate-300 hover:text-white transition-all duration-300 active:scale-90 shadow-md border border-slate-700/60 hover:border-amber-400 hover:shadow-amber-650/30 cursor-pointer flex items-center justify-center group/btn"
                  title="다음 문제로 스크롤"
                >
                  <ChevronDown size={14} className="group-hover/btn:translate-y-0.5 transition-transform" />
                </button>
              </div>
            </div>

            <AiTutorSidebar
              isDesktop={isDesktop}
              isMobileLandscape={isMobileLandscape}
              isMobileVisible={examMobileTab === 'tutor'}
              headerActionsSlot={
                <>
                    {examTopic && (
                      <div className="hidden md:flex items-center gap-1.5 mr-1.5">
                        <button
                          onClick={handleAddExamQuestions}
                          disabled={loadingExam}
                          className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-indigo-950/80 hover:bg-indigo-900 text-indigo-300 hover:text-white border border-indigo-500/40 transition-all cursor-pointer active:scale-95 shadow-md items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
                          title="종합평가에 신규 AI 문제 10문항 추가 (기존 풀이 보존)"
                        >
                          {loadingExam ? (
                            <svg className="animate-spin h-3 w-3 text-indigo-300" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>
                          ) : (
                            <span>➕</span>
                          )}
                          <span>문제추가</span>
                        </button>
                        <button
                          onClick={handleRefreshExamQuestions}
                          disabled={loadingExam}
                          className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-amber-950/80 hover:bg-amber-900 text-amber-300 hover:text-white border border-amber-500/40 transition-all cursor-pointer active:scale-95 shadow-md items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
                          title="종합평가 전체 문제 실시간 AI 재출제"
                        >
                          {loadingExam ? (
                            <svg className="animate-spin h-3 w-3 text-amber-300" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>
                          ) : (
                            <span>🔄</span>
                          )}
                          <span>리프레쉬</span>
                        </button>
                        <button
                          onClick={async () => {
                            savedExamScroll.current = examBodyRef.current ? examBodyRef.current.scrollTop : (savedExamScroll.current || 0);
                            try {
                              const r = await fetch(`${API_BASE}/api/session/exam`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ 
                                  examQuestions, 
                                  examRevealed, 
                                  examAnswers, 
                                  examTopic,
                                  tableAnswers: examTableAnswers,
                                  tableGradingResults: examTableGradingResults,
                                  savedExamScroll: savedExamScroll.current 
                                }),
                              });
                              if (!r.ok) throw new Error('서버 응답 오류');
                            } catch (e) {
                              console.warn('세션 저장 실패:', e);
                              showNotification('다른 기기와 동기화에 실패했습니다. 로컬에만 저장됩니다.', 'error');
                            }
                            setShowExam(false);
                          }}
                          className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-slateCustom-900 text-slate-300 hover:text-white border border-slate-800 hover:bg-slate-800/50 transition-all cursor-pointer active:scale-95 shadow-md items-center gap-1"
                          title="화면만 숨김 (재개 시 문제 유지)"
                        >
                          <span>닫기</span>
                        </button>
                        <button
                          onClick={async () => {
                            if (window.confirm("종합평가를 종료하시겠습니까? (재개 시 새 문제가 생성됩니다)")) {
                              try {
                                await fetch(`${API_BASE}/api/session/exam`, { method: 'DELETE' });
                              } catch (e) {
                                console.warn('세션 삭제 실패:', e);
                              }
                    savedExamScroll.current = 0;
                              setShowExam(false); setExamQuestions([]); setExamRevealed({}); setExamAnswers({}); setExamTopic(null); setExamOptionExplanations({}); setExamTableAnswers({}); setExamTableGradingResults({}); setShowAnswersState({}); setExamShowAnswersState({});
                            }
                          }}
                          className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-rose-950/80 hover:bg-rose-900 text-rose-350 hover:text-white border border-rose-500/40 transition-all cursor-pointer active:scale-95 shadow-md items-center gap-1"
                          title="종합평가 종료 (재개 시 새 문제 생성)"
                        >
                          <span>종료</span>
                        </button>
                      </div>
                    )}
                    <button
                      onClick={() => handleOverviewPromptRequest()}
                      className="px-2.5 py-1 text-[10px] font-black rounded-lg transition-all cursor-pointer active:scale-95 shadow-md hidden md:flex items-center justify-center bg-slateCustom-900 text-rose-450 hover:text-rose-400 border border-slate-800/80 hover:bg-slate-800/50 mr-1"
                      title="주제 개요 생성 팝업 열기"
                    >
                      <span>개</span>
                    </button>
                    <button
                      onClick={() => handleAcronymPromptRequest('sidebar')}
                      className="px-2.5 py-1 text-[10px] font-black rounded-lg transition-all cursor-pointer active:scale-95 shadow-md hidden md:flex items-center justify-center bg-slateCustom-900 text-emerald-400 hover:text-emerald-350 border border-slate-800/80 hover:bg-slate-800/50"
                      title="앞글자(두문자) 암기법 생성 팝업 열기"
                    >
                      <span>두</span>
                    </button>
                </>
              }
              subHeaderSlot={null}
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
              composerRef={mobileChatInputRef}
              chatInputRef={chatInputRef}
              fileInputRef={mobileTutorFileInputRef}
              handleComposerSubmit={handleComposerSubmit}
              handleComposerImageAttach={handleComposerImageAttach}
              handleComposerPasteImage={handleComposerPasteImage}
              accentTheme="amber"
              composerTheme="indigo"
              userBubbleClass="tutor-msg-text px-4 py-2.5 rounded-2xl max-w-[95%] leading-relaxed bg-indigo-600 text-white rounded-br-sm min-w-0"
              modelBubbleClass="tutor-msg-text leading-relaxed text-slate-200 md:bg-slate-800 md:border md:border-slate-700 md:rounded-bl-sm md:px-4 md:py-2.5 md:rounded-2xl md:max-w-[99%] bg-transparent border-0 p-0 max-w-full w-full min-w-0"
            />

          </div>
          </div>
        </div>
      )}
    </>
  );
}

export default ComprehensiveExamModal;
