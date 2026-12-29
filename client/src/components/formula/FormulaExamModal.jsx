import React, { useEffect, useRef, useState } from 'react';
import { Award, Calendar, ChevronDown, ChevronUp, Clock, FileText, List, Presentation, RefreshCw, Save, Search, Sigma, X } from 'lucide-react';
import { FormulaTablesTab } from './FormulaTablesTab';
import { FormulaAcronymsTab } from './FormulaAcronymsTab';
import { FormulaOverviewsTab } from './FormulaOverviewsTab';
import { FormulaItemsAndImageTab } from './FormulaItemsAndImageTab';
import { FormulaTutorSidebar } from './FormulaTutorSidebar';

export function FormulaExamModal({
  acronymKeywordInputs,
  activeEditAcronymCell,
  activeEditCell,
  editingAcronymId,
  editingAcronymText,
  editingAcronymValue,
  editingCellValue,
  editingFormulaIdx,
  editingFormulaText,
  editingOverviewId,
  editingOverviewText,
  editingTableIdx,
  editingTableText,
  editingTipIdx,
  editingTipText,
  expandedAcronymIds,
  expandedOverviewIds,
  expandedTableIds,
  forceSaveActiveSessions,
  formulaAcronyms,
  formulaAttachedImage,
  formulaBodyRef,
  formulaChatBodyRef,
  formulaChatHistory,
  formulaChatInput,
  formulaImages,
  formulaInputRevealed,
  formulaMobileTab,
  formulaOverviews,
  formulaPull,
  formulaQuestions,
  formulaRefreshing,
  formulaRevealed,
  formulaSearchQuery,
  formulaSplitContainerRef,
  formulaSubTab,
  formulaTables,
  formulaTouchStartY,
  formulaTutorFileInputRef,
  generatingSlideTopicIds,
  getAcronymRows,
  handleAcronymPromptRequest,
  handleAddAcronymKeyword,
  handleAddAcronymRow,
  handleAddColumn,
  handleAddRow,
  handleClearFormulaAttachedImage,
  handleDeleteAcronymCard,
  handleDeleteAcronymRow,
  handleDeleteColumn,
  handleDeriveFormula,
  handleFormulaImageAttachment,
  handleFormulaPasteImage,
  handleFormulaSelect,
  handleGenerateFormulaProblem,
  handleMoveAcronymRow,
  handleMoveColumn,
  handleMoveRow,
  handleOpenAnswerSheet,
  handleOpenExam,
  handleOpenImagePreviewModal,
  handleOpenLastActiveReview,
  handleOpenOriginalReport,
  handleOpenTopicSlides,
  handleOptimizeAcronym,
  handleOverviewPromptRequest,
  handleRecommendKeywordClick,
  handleRefreshFormula,
  handleRefreshOverview,
  handleRegenerateAcronym,
  handleRegenerateTable,
  handleSaveFormulaAcronyms,
  handleSaveFormulaImages,
  handleSaveFormulaOverviews,
  handleSaveFormulaQuestions,
  handleSaveFormulaTables,
  handleScrollFormula,
  handleSendFormulaChatMessage,
  handleSwipeTouchEnd,
  handleSwipeTouchStart,
  handleTogglePreferredModel,
  handleUpdateAcronymRowCell,
  handleUpdateAcronymSentence,
  isDesktop,
  isDesktopNavOpen,
  isFormulaChatLoading,
  isMobileLandscape,
  isTabletScreen,
  katexLoaded,
  lastActiveReview,
  latestFormulaQuestionsRef,
  loadFormulaAcronyms,
  loadFormulaOverviews,
  loadFormulaQuestions,
  loadFormulaTables,
  loadingFormula,
  loadingFormulaAcronyms,
  loadingFormulaOverviews,
  loadingFormulaTables,
  lockedAcronymIds,
  lockedOverviewIds,
  lockedTableIds,
  quizBodyRef,
  refreshingFormulaIdx,
  saveFormulaChatHistory,
  savedFormulaScroll,
  savedQuizScroll,
  scrollToFormulaCard,
  selectedFormulaIdx,
  selectedTopic,
  setAcronymKeywordInputs,
  setActiveEditAcronymCell,
  setActiveEditCell,
  setEditingAcronymId,
  setEditingAcronymText,
  setEditingAcronymValue,
  setEditingCellValue,
  setEditingFormulaIdx,
  setEditingFormulaText,
  setEditingOverviewId,
  setEditingOverviewText,
  setEditingTableIdx,
  setEditingTableText,
  setEditingTipIdx,
  setEditingTipText,
  setExpandedAcronymIds,
  setExpandedOverviewIds,
  setExpandedTableIds,
  setFormulaAcronyms,
  setFormulaChatInput,
  setFormulaImages,
  setFormulaInputRevealed,
  setFormulaMobileTab,
  setFormulaOverviews,
  setFormulaPull,
  setFormulaQuestions,
  setFormulaRefreshing,
  setFormulaRevealed,
  setFormulaSearchQuery,
  setFormulaSubTab,
  setFormulaTables,
  setLockedAcronymIds,
  setLockedOverviewIds,
  setLockedTableIds,
  setQuizPopupItem,
  setQuizPopupType,
  setSelectedTopic,
  setShowAnswerSheet,
  setShowExam,
  setShowFormulaExam,
  setShowMemoryTypeSelectPopup,
  setShowTheoryExam,
  setViewMode,
  showFloatingCalculator,
  showFormulaExam,
  showMemoryTypeSelectPopup,
  showNotification,
  startResize,
  tableRegeneratingIds,
  tabletNavHidden,
  toggleOrFocusCalculator
}) {
  // One-shot per-open scroll restore gated on loading settled (never fires against spinner!)
  const restoredFormulaRef = useRef(false);
  useEffect(() => {
    if (!showFormulaExam) {
      restoredFormulaRef.current = false;
      return;
    }
    const activeTabLoading =
      formulaSubTab === 'table' ? loadingFormulaTables :
      formulaSubTab === 'acronym' ? loadingFormulaAcronyms :
      formulaSubTab === 'overview' ? loadingFormulaOverviews :
      false;
    if (loadingFormula || activeTabLoading || restoredFormulaRef.current) return;
    if (formulaSplitContainerRef?.current) {
      formulaSplitContainerRef.current.scrollLeft = 0;
    }
    restoredFormulaRef.current = true;
    const target = savedFormulaScroll?.current || 0;
    if (target > 0 && formulaBodyRef?.current) {
      requestAnimationFrame(() => {
        if (formulaBodyRef.current) formulaBodyRef.current.scrollTop = target;
      });
    }
  }, [showFormulaExam, loadingFormula, loadingFormulaTables, loadingFormulaAcronyms, loadingFormulaOverviews, formulaSubTab]);
  return (
    <>
      {/* ===== ESSENTIAL FORMULA EXAM MODAL (주관식) ===== */}
      {showFormulaExam && (
        <div 
          onTouchStart={handleSwipeTouchStart}
          onTouchEnd={(e) => handleSwipeTouchEnd(e, formulaMobileTab, setFormulaMobileTab)}
          className={`fixed inset-y-0 right-0 left-0 z-[60] bg-slate-950 flex flex-col ${isDesktop ? 'pc-enlarged-text' : ''} overflow-hidden scrollbar-none-mobile`}
          style={{
            paddingLeft: isTabletScreen 
              ? (tabletNavHidden ? '12px' : '144px')
              : (isDesktop ? (isDesktopNavOpen ? '144px' : '0px') : '0px'),
            transition: 'padding-left 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
          }}
        >
          
          {/* Formula Header */}
          {(!isDesktop) ? (
            (formulaMobileTab === 'list' || isMobileLandscape) ? (
              /* Mobile Portrait Header for Formulas Modal */
              <div className="flex flex-col gap-3 px-4 py-4 bg-slateCustom-950 border-b border-slate-800/80 flex-shrink-0">
                {/* Title Line */}
                <h1 className="text-xl font-extrabold tracking-tight bg-gradient-to-r from-white via-slate-100 to-brand-400 bg-clip-text text-transparent">
                  필수공식
                </h1>
                
                {/* 9 Category Switcher Buttons (2-row layout) */}
                <div className="flex flex-col gap-2 w-full">
                  {/* 첫 번째 줄: 오늘의 복습, 복습토픽, 종합평가, 답 */}
                  <div className="flex gap-1.5 w-full">
                    <button
                      onClick={() => {
                        handleSaveFormulaQuestions(latestFormulaQuestionsRef.current, false);
                        setShowFormulaExam(false);
                        setViewMode('dashboard');
                        setSelectedTopic(null);
                        setShowExam(false);
                        setShowTheoryExam(false);
                        setShowAnswerSheet(false);
                      }}
                      className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl border border-slate-800/80 bg-slateCustom-900/60 text-slate-400 hover:text-white text-[10px] font-bold whitespace-nowrap"
                    >
                      <Calendar size={12} className="shrink-0" />
                      <span>오늘 복습</span>
                    </button>
                    <button
                      onClick={() => {
                        handleSaveFormulaQuestions(latestFormulaQuestionsRef.current, false);
                        setShowFormulaExam(false);
                        setViewMode('all_topics');
                        setSelectedTopic(null);
                        setShowExam(false);
                        setShowTheoryExam(false);
                        setShowAnswerSheet(false);
                      }}
                      className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl border border-slate-800/80 bg-slateCustom-900/60 text-slate-400 hover:text-white text-[10px] font-bold whitespace-nowrap"
                    >
                      <List size={12} className="shrink-0" />
                      <span>복습토픽</span>
                    </button>
                    <button
                      onClick={() => {
                        handleSaveFormulaQuestions(latestFormulaQuestionsRef.current, false);
                        setShowFormulaExam(false);
                        setSelectedTopic(null);
                        setShowTheoryExam(false);
                        setShowAnswerSheet(false);
                        handleOpenExam();
                      }}
                      className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl border border-slate-800/80 bg-slateCustom-900/60 text-amber-400 hover:text-amber-200 text-[10px] font-bold whitespace-nowrap"
                    >
                      <Award size={12} className="shrink-0" />
                      <span>종합평가</span>
                    </button>
                    <button
                      onClick={() => {
                        handleSaveFormulaQuestions(latestFormulaQuestionsRef.current, false);
                        setShowFormulaExam(false);
                        setSelectedTopic(null);
                        setShowExam(false);
                        setShowTheoryExam(false);
                        handleOpenAnswerSheet();
                      }}
                      className="flex-1 flex items-center justify-center py-2 rounded-xl border border-slate-800/80 bg-slateCustom-900/60 text-emerald-400 hover:text-emerald-200 text-[10px] font-bold whitespace-nowrap"
                    >
                      <span>답</span>
                    </button>
                  </div>

                  {/* 두 번째 줄: 필수공식 서브탭 5개 버튼 */}
                  <div className="grid grid-cols-5 gap-1 w-full">
                    {[
                      { label: '공식', tab: 'formula' },
                      { label: '표', tab: 'table' },
                      { label: '두글자', tab: 'acronym' },
                      { label: '개요', tab: 'overview' },
                      { label: '그림', tab: 'image' }
                    ].map((b) => (
                      <button
                        key={b.tab}
                        onClick={() => {
                          setFormulaSubTab(b.tab);
                        }}
                        className={`py-2 rounded-xl text-[10.5px] font-bold cursor-pointer transition-all duration-150 active:scale-95 select-none border text-center whitespace-nowrap ${
                          formulaSubTab === b.tab
                            ? 'bg-gradient-to-tr from-rose-600 to-pink-500 text-white border-rose-500 shadow-md glow-rose'
                            : 'bg-slateCustom-900/60 text-slate-100 border-slate-800/80 hover:text-white hover:bg-rose-955/40'
                        }`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Topic Search Box (공식퀴즈 버튼 숨김) */}
                <div className="flex items-center gap-2 w-full mt-1">
                  <div className="relative flex items-center flex-grow">
                    <Search size={14} className="absolute left-3 text-slate-500 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="공식 제목 검색..."
                      value={formulaSearchQuery}
                      onChange={(e) => setFormulaSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-8 py-2 bg-slateCustom-900/60 hover:bg-slateCustom-900 border border-slate-700/50 focus:border-rose-500/50 text-white placeholder-slate-500 text-xs rounded-xl focus:outline-none transition-all duration-200"
                    />
                    {formulaSearchQuery && (
                      <button
                        onClick={() => setFormulaSearchQuery('')}
                        className="absolute right-2.5 p-0.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer flex items-center justify-center"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : null
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between px-5 py-4 bg-slateCustom-950 border-b border-rose-500/20 flex-shrink-0 gap-4 ">
              <div className="flex items-start gap-3 min-w-0 w-full sm:w-auto">
                <div className="min-w-0 flex-grow">
                  <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                    <h3 className="font-bold text-white text-xs sm:text-sm truncate sm:whitespace-normal">
                      전공 필수 공식 집중 평가 (주관식 인출)
                    </h3>


                    {lastActiveReview && (
                      <button
                        onClick={() => {
                          handleSaveFormulaQuestions(latestFormulaQuestionsRef.current, false);
                          setShowFormulaExam(false);
                          handleOpenLastActiveReview();
                        }}
                        className="py-1 px-3 bg-light-rainbow-animate text-slate-950 text-[11px] font-black rounded-lg transition-all duration-200 active:scale-[0.97] hidden md:flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/10 hover:shadow-emerald-600/20 cursor-pointer border border-slate-700/30 select-none whitespace-nowrap hover:scale-[1.02]"
                        title={`가장 최근 진행한 복습: [${lastActiveReview.title}] (클릭 시 이어서 학습)`}
                      >
                        <Clock size={11} className="text-slate-950 animate-pulse-slow shrink-0" />
                        <span className="max-w-[120px] truncate">공부중: {lastActiveReview.title}</span>
                      </button>
                    )}

                    {/* Moved Search Box */}
                    <div className="relative flex items-center min-w-[200px] sm:min-w-[240px] flex-grow sm:flex-grow-0 ml-1">
                      <Search size={14} className="absolute left-3 text-slate-500 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="공식 제목 검색..."
                        value={formulaSearchQuery}
                        onChange={(e) => setFormulaSearchQuery(e.target.value)}
                        className="w-full pl-9 pr-8 py-1.5 bg-slateCustom-900/60 hover:bg-slateCustom-900 border border-slate-800 focus:border-rose-500/50 text-white placeholder-slate-500 text-xs rounded-xl focus:outline-none transition-all duration-200"
                      />
                      {formulaSearchQuery && (
                        <button
                          onClick={() => setFormulaSearchQuery('')}
                          className="absolute right-2.5 p-0.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer flex items-center justify-center"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              
              <div className="flex items-center gap-2 flex-shrink-0 w-full sm:w-auto justify-end border-t border-slate-800/40 sm:border-t-0 pt-3 sm:pt-0">
                {selectedTopic && selectedTopic.pdf_name && !(selectedTopic.id && typeof selectedTopic.id === 'string' && selectedTopic.id.startsWith('mixed_')) && (
                  <button
                    onClick={handleOpenOriginalReport}
                    className="px-3 py-2 text-xs font-black rounded-xl bg-violet-950/80 hover:bg-violet-900 text-violet-300 hover:text-white border border-violet-500/40 transition-all cursor-pointer active:scale-95 shadow-md flex items-center justify-center gap-1.5"
                    title="원본 보고서 파일(HTML/PDF) 팝업 열기"
                  >
                    <FileText size={12} className="flex-shrink-0" />
                    <span>원보고서</span>
                  </button>
                )}
                {selectedTopic && !(selectedTopic.id && typeof selectedTopic.id === 'string' && selectedTopic.id.startsWith('mixed_')) && (() => {
                  const isSlideGen = !!generatingSlideTopicIds[String(selectedTopic.id)];
                  return (
                    <button
                      onClick={() => handleOpenTopicSlides(selectedTopic.id, selectedTopic.title)}
                      className={`px-3 py-2 text-xs font-black rounded-xl ${
                        isSlideGen
                          ? 'bg-amber-900/90 text-amber-200 border-amber-400 animate-pulse'
                          : 'bg-gradient-to-r from-amber-950/80 to-orange-950/80 hover:from-amber-900 hover:to-orange-900 text-amber-300 hover:text-white border border-amber-500/40'
                      } transition-all cursor-pointer active:scale-95 shadow-md flex items-center justify-center gap-1.5`}
                      title={isSlideGen ? "백그라운드에서 5장 슬라이드 작성 중... (클릭하여 현황 확인)" : "토픽 5장 슬라이드 자료(NotebookLM PPT) 보기"}
                    >
                      {isSlideGen ? (
                        <RefreshCw size={13} className="text-amber-400 animate-spin flex-shrink-0" />
                      ) : (
                        <Presentation size={13} className="text-amber-400 flex-shrink-0" />
                      )}
                      <span>{isSlideGen ? 'PPT ⏳작성중' : 'PPT'}</span>
                    </button>
                  );
                })()}
                {selectedTopic && (
                      <div className="hidden md:flex items-center gap-1.5 mr-1.5">
                        <button
                          type="button"
                          onClick={handleTogglePreferredModel}
                          className="px-3 py-2 text-xs font-black rounded-xl bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 hover:text-white border border-emerald-500/40 transition-all cursor-pointer active:scale-95 shadow-md flex items-center justify-center gap-1.5 select-none"
                          title="단계별 API 모델 설정 (Claude / 3.5 Lite · 3.8 Flash · 4 Hydrogen · Helium · 4 Neon · 4 Carbon)"
                        >
                          <span className="text-emerald-300 flex-shrink-0">⚡</span>
                          <span>API</span>
                        </button>
                        <button
                          onClick={async () => { 
                            savedQuizScroll.current = quizBodyRef.current ? quizBodyRef.current.scrollTop : (savedQuizScroll.current || 0); 
                            if (selectedTopic?.isReadOnly) {
                              setSelectedTopic(null); 
                            } else {
                              forceSaveActiveSessions();
                              setSelectedTopic(null); 
                            }
                          }}
                          className="px-3 py-2 text-xs font-black rounded-xl bg-slateCustom-900 text-slate-300 hover:text-white border border-slate-800 hover:bg-slate-800/50 transition-all cursor-pointer active:scale-95 shadow-md text-center"
                        >
                          종료
                        </button>
                      </div>
                    )}
                {/* 두문자/개요 통합 버튼 + 팝업 */}
                <div className="relative hidden md:flex items-center mr-1.5">
                  <button
                    onClick={() => setShowMemoryTypeSelectPopup(prev => !prev)}
                    className="px-3 py-2 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer active:scale-95 flex items-center justify-center bg-slateCustom-900 text-violet-400 hover:text-violet-300 border border-slate-800 hover:bg-slate-800/50"
                    title="두문자 또는 개요 생성 팝업 열기"
                  >
                    <span>두·개</span>
                  </button>
                  {showMemoryTypeSelectPopup && (
                    <>
                      <div className="fixed inset-0 z-[200]" onClick={() => setShowMemoryTypeSelectPopup(false)} />
                      <div className="absolute right-0 top-full mt-1.5 z-[201] bg-slate-900 border border-slate-700/60 rounded-xl shadow-2xl overflow-hidden min-w-[130px] animate-fadeIn">
                        <button
                          onClick={() => { setShowMemoryTypeSelectPopup(false); handleAcronymPromptRequest('realtime'); }}
                          className="flex items-center gap-2 w-full px-4 py-2.5 text-xs font-black text-emerald-400 hover:bg-emerald-950/40 hover:text-emerald-300 transition-colors cursor-pointer"
                        >
                          <span>✦</span>
                          <span>두문자</span>
                        </button>
                        <div className="h-px bg-slate-800" />
                        <button
                          onClick={() => { setShowMemoryTypeSelectPopup(false); handleOverviewPromptRequest(); }}
                          className="flex items-center gap-2 w-full px-4 py-2.5 text-xs font-black text-rose-400 hover:bg-rose-950/40 hover:text-rose-300 transition-colors cursor-pointer"
                        >
                          <span>✦</span>
                          <span>개요</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
                <button
                  onClick={toggleOrFocusCalculator}
                  className={`px-3 py-2 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer active:scale-95 hidden md:flex items-center justify-center ${
                    showFloatingCalculator 
                      ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' 
                      : 'bg-slateCustom-900 text-slate-300 hover:text-white border border-slate-800 hover:bg-slate-800/50'
                  }`}
                  title="공학용 계산기 플로팅 창 토글"
                >
                  <span>calc</span>
                </button>
                <button
                  onClick={() => {
                    if (window.confirm("AI 튜터와의 모든 대화 기록을 지우시겠습니까?")) {
                      saveFormulaChatHistory([]);
                    }
                  }}
                  className="px-3 py-2 bg-slateCustom-900 text-slate-300 hover:text-white border border-slate-800 hover:bg-slate-800/50 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer active:scale-95 flex items-center justify-center"
                  title="AI 튜터와의 모든 대화 기록 비우기"
                >
                  <span>클린</span>
                </button>
                <button
                  onClick={() => {
                    savedFormulaScroll.current = formulaBodyRef.current?.scrollTop || 0;
                    setFormulaSearchQuery('');
                    setShowFormulaExam(false);
                  }}
                  className="px-4 py-2 bg-slateCustom-900 text-slate-300 hover:text-white border border-slate-800 hover:bg-slate-800/50 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer active:scale-95 flex-grow sm:flex-grow-0 text-center"
                  title="닫기"
                >
                  닫기
                </button>
                <button
                  onClick={() => {
                    handleSaveFormulaQuestions(latestFormulaQuestionsRef.current, true); // 저장 버튼: 저장만 하고 닫지는 않음
                  }}
                  className="px-4 py-2 bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 hover:text-white border border-emerald-500/20 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer active:scale-95 flex-grow sm:flex-grow-0 text-center flex items-center justify-center gap-1.5"
                  title="공식 변경사항 실시간 저장"
                >
                  <Save size={13} />
                  저장
                </button>
              </div>
            </div>
          )}


{/* Layout Split Container (Mobile: Hides inactive column to lock layout, PC: Side-by-Side) */}
          <div 
            ref={formulaSplitContainerRef}
            className="flex-1 flex flex-row overflow-x-hidden overflow-y-hidden min-h-0 w-full scrollbar-none bg-slate-950"
          >
            
            {/* Left: Formula Wrapper (Takes 50% width on Mobile Landscape, 68% on Desktop) */}
            <div 
              className={`shrink-0 md:shrink min-w-0 snap-start h-full relative overflow-hidden flex flex-col items-center bg-slateCustom-900/30 ${
                isMobileLandscape
                  ? 'w-1/2 flex-1 border-r border-slate-800/80'
                  : isDesktop
                  ? 'w-full md:flex-1'
                  : `w-full ${formulaMobileTab !== 'list' ? 'hidden' : ''}`
              }`}
            >
                            {/* Sub-tabs for Memorization Modal */}
              <div className="w-full px-3 sm:px-6 md:px-5 pt-4 pb-2 bg-slateCustom-950/20 md:flex hidden gap-2 justify-start border-b border-slate-800/40 select-none">
                <button
                  onClick={() => setFormulaSubTab('formula')}
                  className={`px-4 py-1.5 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer flex items-center justify-center ${
                    formulaSubTab === 'formula'
                      ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/25 scale-[1.02] border border-rose-500/35'
                      : 'bg-slateCustom-900/60 text-slate-400 hover:text-slate-200 border border-slate-800/80 hover:bg-slate-800/40'
                  }`}
                >
                  <span>공식</span>
                </button>
                <button
                  onClick={() => setFormulaSubTab('table')}
                  className={`px-4 py-1.5 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer flex items-center justify-center ${
                    formulaSubTab === 'table'
                      ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/25 scale-[1.02] border border-rose-500/35'
                      : 'bg-slateCustom-900/60 text-slate-400 hover:text-slate-200 border border-slate-800/80 hover:bg-slate-800/40'
                  }`}
                >
                  <span>표</span>
                </button>
                <button
                  onClick={() => setFormulaSubTab('acronym')}
                  className={`px-4 py-1.5 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer flex items-center justify-center ${
                    formulaSubTab === 'acronym'
                      ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/25 scale-[1.02] border border-rose-500/35'
                      : 'bg-slateCustom-900/60 text-slate-400 hover:text-slate-200 border border-slate-800/80 hover:bg-slate-800/40'
                  }`}
                >
                  <span>앞글자</span>
                </button>
                <button
                  onClick={() => setFormulaSubTab('overview')}
                  className={`px-4 py-1.5 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer flex items-center justify-center ${
                    formulaSubTab === 'overview'
                      ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/25 scale-[1.02] border border-rose-500/35'
                      : 'bg-slateCustom-900/60 text-slate-400 hover:text-slate-200 border border-slate-800/80 hover:bg-slate-800/40'
                  }`}
                >
                  <span>개요</span>
                </button>
                <button
                  onClick={() => setFormulaSubTab('image')}
                  className={`px-4 py-1.5 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer flex items-center justify-center ${
                    formulaSubTab === 'image'
                      ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/25 scale-[1.02] border border-rose-500/35'
                      : 'bg-slateCustom-900/60 text-slate-400 hover:text-slate-200 border border-slate-800/80 hover:bg-slate-800/40'
                  }`}
                >
                  <span>그림</span>
                </button>
              </div>

              {/* Left: Formula Body (Expanded to take full wrapper width with moved scrollbar) */}
              <div 
                ref={formulaBodyRef} 
                className="flex-1 w-full overflow-y-auto overflow-x-hidden p-3 sm:p-6 md:px-5 md:pr-3 scroll-smooth flex flex-col scrollbar-none-mobile custom-vertical-scrollbar"
                onTouchStart={(e) => {
                  if (!isDesktop && formulaBodyRef.current && formulaBodyRef.current.scrollTop === 0) {
                    formulaTouchStartY.current = e.touches[0].clientY;
                  }
                }}
                onTouchMove={(e) => {
                  if (!isDesktop && formulaBodyRef.current && formulaBodyRef.current.scrollTop === 0 && !formulaRefreshing) {
                    const currentY = e.touches[0].clientY;
                    const deltaY = currentY - formulaTouchStartY.current;
                    if (deltaY > 0) {
                      e.preventDefault();
                      setFormulaPull(Math.min(deltaY * 0.4, 80));
                    }
                  }
                }}
                onTouchEnd={async () => {
                  if (!isDesktop && formulaBodyRef.current && formulaBodyRef.current.scrollTop === 0 && formulaPull > 0) {
                    if (formulaPull >= 60) {
                      setFormulaRefreshing(true);
                      setFormulaPull(40);
                      try {
                        await loadFormulaQuestions();
                        await loadFormulaTables();
                        await loadFormulaAcronyms();
                        await loadFormulaOverviews();
                        showNotification('데이터가 성공적으로 새로고침되었습니다.', 'success');
                      } catch (err) {
                        console.error(err);
                      } finally {
                        setFormulaRefreshing(false);
                        setFormulaPull(0);
                      }
                    } else {
                      setFormulaPull(0);
                    }
                  }
                }}
              >
              {/* Pull to Refresh Indicator */}
              {(formulaPull > 0 || formulaRefreshing) && (
                <div 
                  style={{ height: `${formulaPull}px` }} 
                  className="w-full flex items-center justify-center overflow-hidden transition-all duration-150 text-slate-400 text-xs font-semibold gap-2 bg-slateCustom-950/40 border-b border-slate-800/40 select-none flex-shrink-0"
                >
                  {formulaRefreshing ? (
                    <div className="flex items-center gap-2">
                      <RefreshCw size={14} className="animate-spin text-brand-400" />
                      <span>새로고침 중...</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <ChevronDown size={14} className={`transition-transform duration-200 ${formulaPull >= 60 ? 'rotate-180 text-brand-400' : ''}`} />
                      <span>{formulaPull >= 60 ? '놓아서 새로고침' : '아래로 당겨서 새로고침'}</span>
                    </div>
                  )}
                </div>
              )}
              {loadingFormula ? (
                <div className="py-32 flex flex-col items-center justify-center gap-4 text-center">
                  <div className="relative">
                    <div className="p-6 bg-rose-950/80 text-rose-400 rounded-full animate-bounce-slow">
                      <Sigma size={40} />
                    </div>
                    <div className="absolute inset-0 bg-rose-500 rounded-full animate-ping opacity-20"></div>
                  </div>
                  <h4 className="text-xl font-bold text-white mt-2">필수 공식 데이터를 로드하는 중...</h4>
                </div>
              ) : (
                <div className="w-full pb-32">

                  {formulaSubTab === 'table' ? (
                    <FormulaTablesTab
                      activeEditCell={activeEditCell}
                      editingCellValue={editingCellValue}
                      editingTableIdx={editingTableIdx}
                      editingTableText={editingTableText}
                      expandedTableIds={expandedTableIds}
                      formulaSearchQuery={formulaSearchQuery}
                      formulaTables={formulaTables}
                      handleAddColumn={handleAddColumn}
                      handleAddRow={handleAddRow}
                      handleDeleteColumn={handleDeleteColumn}
                      handleMoveColumn={handleMoveColumn}
                      handleMoveRow={handleMoveRow}
                      handleRegenerateTable={handleRegenerateTable}
                      handleSaveFormulaTables={handleSaveFormulaTables}
                      katexLoaded={katexLoaded}
                      loadingFormulaTables={loadingFormulaTables}
                      lockedTableIds={lockedTableIds}
                      setActiveEditCell={setActiveEditCell}
                      setEditingCellValue={setEditingCellValue}
                      setEditingTableIdx={setEditingTableIdx}
                      setEditingTableText={setEditingTableText}
                      setExpandedTableIds={setExpandedTableIds}
                      setFormulaSearchQuery={setFormulaSearchQuery}
                      setFormulaTables={setFormulaTables}
                      setLockedTableIds={setLockedTableIds}
                      setQuizPopupItem={setQuizPopupItem}
                      setQuizPopupType={setQuizPopupType}
                      showNotification={showNotification}
                      tableRegeneratingIds={tableRegeneratingIds}
                    />
                  ) : formulaSubTab === 'acronym' ? (
                    <FormulaAcronymsTab
                      acronymKeywordInputs={acronymKeywordInputs}
                      activeEditAcronymCell={activeEditAcronymCell}
                      editingAcronymId={editingAcronymId}
                      editingAcronymText={editingAcronymText}
                      editingAcronymValue={editingAcronymValue}
                      expandedAcronymIds={expandedAcronymIds}
                      formulaAcronyms={formulaAcronyms}
                      formulaSearchQuery={formulaSearchQuery}
                      getAcronymRows={getAcronymRows}
                      handleAddAcronymKeyword={handleAddAcronymKeyword}
                      handleAddAcronymRow={handleAddAcronymRow}
                      handleDeleteAcronymCard={handleDeleteAcronymCard}
                      handleDeleteAcronymRow={handleDeleteAcronymRow}
                      handleMoveAcronymRow={handleMoveAcronymRow}
                      handleOptimizeAcronym={handleOptimizeAcronym}
                      handleRecommendKeywordClick={handleRecommendKeywordClick}
                      handleRegenerateAcronym={handleRegenerateAcronym}
                      handleSaveFormulaAcronyms={handleSaveFormulaAcronyms}
                      handleUpdateAcronymRowCell={handleUpdateAcronymRowCell}
                      handleUpdateAcronymSentence={handleUpdateAcronymSentence}
                      katexLoaded={katexLoaded}
                      loadingFormulaAcronyms={loadingFormulaAcronyms}
                      lockedAcronymIds={lockedAcronymIds}
                      setAcronymKeywordInputs={setAcronymKeywordInputs}
                      setActiveEditAcronymCell={setActiveEditAcronymCell}
                      setEditingAcronymId={setEditingAcronymId}
                      setEditingAcronymText={setEditingAcronymText}
                      setEditingAcronymValue={setEditingAcronymValue}
                      setExpandedAcronymIds={setExpandedAcronymIds}
                      setFormulaAcronyms={setFormulaAcronyms}
                      setFormulaSearchQuery={setFormulaSearchQuery}
                      setLockedAcronymIds={setLockedAcronymIds}
                      setQuizPopupItem={setQuizPopupItem}
                      setQuizPopupType={setQuizPopupType}
                      showNotification={showNotification}
                    />
                  ) : formulaSubTab === 'overview' ? (
                    <FormulaOverviewsTab
                      activeEditCell={activeEditCell}
                      editingCellValue={editingCellValue}
                      editingOverviewId={editingOverviewId}
                      editingOverviewText={editingOverviewText}
                      expandedOverviewIds={expandedOverviewIds}
                      formulaAcronyms={formulaAcronyms}
                      formulaOverviews={formulaOverviews}
                      formulaQuestions={formulaQuestions}
                      formulaSearchQuery={formulaSearchQuery}
                      formulaTables={formulaTables}
                      handleRefreshOverview={handleRefreshOverview}
                      handleSaveFormulaOverviews={handleSaveFormulaOverviews}
                      katexLoaded={katexLoaded}
                      lockedOverviewIds={lockedOverviewIds}
                      selectedTopic={selectedTopic}
                      setActiveEditCell={setActiveEditCell}
                      setEditingCellValue={setEditingCellValue}
                      setEditingOverviewId={setEditingOverviewId}
                      setEditingOverviewText={setEditingOverviewText}
                      setExpandedOverviewIds={setExpandedOverviewIds}
                      setFormulaOverviews={setFormulaOverviews}
                      setFormulaSearchQuery={setFormulaSearchQuery}
                      setFormulaSubTab={setFormulaSubTab}
                      setLockedOverviewIds={setLockedOverviewIds}
                      setQuizPopupItem={setQuizPopupItem}
                      setQuizPopupType={setQuizPopupType}
                      showFormulaExam={showFormulaExam}
                      showNotification={showNotification}
                    />
                  ) : (
                    <FormulaItemsAndImageTab
                      editingFormulaIdx={editingFormulaIdx}
                      editingFormulaText={editingFormulaText}
                      editingTipIdx={editingTipIdx}
                      editingTipText={editingTipText}
                      formulaImages={formulaImages}
                      formulaInputRevealed={formulaInputRevealed}
                      formulaQuestions={formulaQuestions}
                      formulaRevealed={formulaRevealed}
                      formulaSearchQuery={formulaSearchQuery}
                      formulaSubTab={formulaSubTab}
                      handleDeriveFormula={handleDeriveFormula}
                      handleFormulaSelect={handleFormulaSelect}
                      handleRefreshFormula={handleRefreshFormula}
                      handleSaveFormulaImages={handleSaveFormulaImages}
                      handleSaveFormulaQuestions={handleSaveFormulaQuestions}
                      katexLoaded={katexLoaded}
                      latestFormulaQuestionsRef={latestFormulaQuestionsRef}
                      refreshingFormulaIdx={refreshingFormulaIdx}
                      scrollToFormulaCard={scrollToFormulaCard}
                      selectedFormulaIdx={selectedFormulaIdx}
                      setEditingFormulaIdx={setEditingFormulaIdx}
                      setEditingFormulaText={setEditingFormulaText}
                      setEditingTipIdx={setEditingTipIdx}
                      setEditingTipText={setEditingTipText}
                      setFormulaImages={setFormulaImages}
                      setFormulaInputRevealed={setFormulaInputRevealed}
                      setFormulaMobileTab={setFormulaMobileTab}
                      setFormulaQuestions={setFormulaQuestions}
                      setFormulaRevealed={setFormulaRevealed}
                      setFormulaSearchQuery={setFormulaSearchQuery}
                      showNotification={showNotification}
                    />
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
              className={`${isDesktop ? 'flex md:w-[50px]' : 'hidden'} h-full shrink-0 relative items-center justify-center bg-slateCustom-950/20 cursor-col-resize select-none hover:bg-slate-800/25 active:bg-rose-500/10 transition-colors group`}
            >
              <div className="absolute inset-y-0 w-px bg-slate-800/80 group-hover:bg-slate-700/80 group-active:bg-rose-500/50 transition-colors pointer-events-none" />
              {/* Floating Scroll Button Capsule (Floats beautifully in the center of the empty gutter) */}
              <div 
                className="flex flex-col gap-2.5 p-2 rounded-full bg-slateCustom-950/90 border border-slate-700/40 backdrop-blur-xl shadow-[0_12px_40px_rgba(0,0,0,0.9)] hover:shadow-rose-500/10 hover:border-rose-500/30 select-none z-30 transition-all duration-300 hover:scale-105 cursor-default"
                title="공식 위/아래 이동"
              >
                <button 
                  onClick={(e) => { e.stopPropagation(); handleScrollFormula('up'); }}
                  className="p-2 sm:p-2.5 rounded-full bg-slate-800/90 hover:bg-rose-600 text-slate-300 hover:text-white transition-all duration-300 active:scale-90 shadow-md border border-slate-700/60 hover:border-rose-455 hover:shadow-rose-650/30 cursor-pointer flex items-center justify-center group/btn"
                  title="이전 공식으로 스크롤"
                >
                  <ChevronUp size={14} className="group-hover/btn:-translate-y-0.5 transition-transform" />
                </button>
                
                <button 
                  onClick={(e) => { e.stopPropagation(); handleScrollFormula('down'); }}
                  className="p-2 sm:p-2.5 rounded-full bg-slate-800/90 hover:bg-rose-600 text-slate-300 hover:text-white transition-all duration-300 active:scale-90 shadow-md border border-slate-700/60 hover:border-rose-455 hover:shadow-rose-650/30 cursor-pointer flex items-center justify-center group/btn"
                  title="다음 공식으로 스크롤"
                >
                  <ChevronDown size={14} className="group-hover/btn:translate-y-0.5 transition-transform" />
                </button>
              </div>
            </div>
            <FormulaTutorSidebar
              formulaAttachedImage={formulaAttachedImage}
              formulaChatBodyRef={formulaChatBodyRef}
              formulaChatHistory={formulaChatHistory}
              formulaChatInput={formulaChatInput}
              formulaImages={formulaImages}
              formulaMobileTab={formulaMobileTab}
              formulaQuestions={formulaQuestions}
              formulaSubTab={formulaSubTab}
              formulaTutorFileInputRef={formulaTutorFileInputRef}
              handleClearFormulaAttachedImage={handleClearFormulaAttachedImage}
              handleFormulaImageAttachment={handleFormulaImageAttachment}
              handleFormulaPasteImage={handleFormulaPasteImage}
              handleFormulaSelect={handleFormulaSelect}
              handleGenerateFormulaProblem={handleGenerateFormulaProblem}
              handleOpenImagePreviewModal={handleOpenImagePreviewModal}
              handleSaveFormulaImages={handleSaveFormulaImages}
              handleSaveFormulaQuestions={handleSaveFormulaQuestions}
              handleSendFormulaChatMessage={handleSendFormulaChatMessage}
              isDesktop={isDesktop}
              isFormulaChatLoading={isFormulaChatLoading}
              isMobileLandscape={isMobileLandscape}
              katexLoaded={katexLoaded}
              latestFormulaQuestionsRef={latestFormulaQuestionsRef}
              saveFormulaChatHistory={saveFormulaChatHistory}
              selectedFormulaIdx={selectedFormulaIdx}
              setFormulaChatInput={setFormulaChatInput}
              setFormulaImages={setFormulaImages}
              setShowFormulaExam={setShowFormulaExam}
              setViewMode={setViewMode}
              showNotification={showNotification}
            />
          </div>
        </div>
      )}
    </>
  );
}

export default FormulaExamModal;
