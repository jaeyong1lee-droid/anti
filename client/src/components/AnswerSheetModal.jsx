import React, { useEffect, useRef } from 'react';
import { Award, Calendar, ChevronDown, ChevronUp, Clock, Edit2, FileCode, FileText, List, PlusCircle, RefreshCw, Search, Trash2, UploadCloud, X } from 'lucide-react';
import { API_BASE } from '../utils/config';
import { extractTitleFromHtml } from '../utils/appHelpers';
import { handleOpenHtmlAnswerPopup } from '../utils/renderingHelpers';
import { healQuizQuestionObject } from '../utils/latexUtils';

export function AnswerSheetModal({
  answersheetAutoExtractedTitleRef,
  answersheetBodyRef,
  answersheetDragActive,
  answersheetFile,
  answersheetFileInputRef,
  answersheetInputRevealed,
  answersheetMobileTab,
  answersheetPull,
  answersheetQuestions,
  answersheetRefreshing,
  answersheetSearchQuery,
  answersheetSplitContainerRef,
  answersheetTextareaRef,
  answersheetTouchStartY,
  answersheetUploadTitle,
  editAnswersheetTitle,
  editingAnswersheetIdx,
  getCategoryBadgeText,
  handleAcronymPromptRequest,
  handleAnswersheetDrag,
  handleAnswersheetDrop,
  handleAnswersheetFileChange,
  handleOpenExam,
  handleOpenFormulaExam,
  handleOpenLastActiveReview,
  handleOverviewPromptRequest,
  handleSaveAnswersheetQuestions,
  handleUploadAnswersheetPdf,
  isDesktop,
  isDesktopNavOpen,
  isMobileLandscape,
  isTabletScreen,
  lastActiveReview,
  latestAnswersheetQuestionsRef,
  loadAnswersheetQuestions,
  savedAnswersheetScroll,
  setAnswersheetFile,
  setAnswersheetInputRevealed,
  setAnswersheetPull,
  setAnswersheetQuestions,
  setAnswersheetRefreshing,
  setAnswersheetRevealed,
  setAnswersheetSearchQuery,
  setAnswersheetUploadTitle,
  setEditAnswersheetTitle,
  setEditingAnswersheetIdx,
  setFormulaSubTab,
  setSelectedTopic,
  setShowAnswerSheet,
  setShowExam,
  setShowFormulaExam,
  setShowTheoryExam,
  setViewMode,
  showAnswerSheet,
  showFloatingCalculator,
  showNotification,
  startResize,
  tabletNavHidden,
  toggleOrFocusCalculator,
  uploadingAnswersheetPdf
}) {
  const restoredAnswersheetRef = useRef(false);

  useEffect(() => {
    if (!showAnswerSheet) {
      restoredAnswersheetRef.current = false;
      return;
    }
    if (answersheetSplitContainerRef?.current) {
      answersheetSplitContainerRef.current.scrollLeft = 0;
    }
    if (!restoredAnswersheetRef.current && answersheetQuestions?.length > 0 && answersheetBodyRef?.current) {
      restoredAnswersheetRef.current = true;
      const target = savedAnswersheetScroll?.current || 0;
      if (target > 0) {
        requestAnimationFrame(() => {
          if (answersheetBodyRef.current) answersheetBodyRef.current.scrollTop = target;
        });
      }
    }
  }, [showAnswerSheet, answersheetQuestions?.length]);

  return (
    <>
      {/* ===== ESSENTIAL ANSWERSHEET STUDY MODAL ===== */}
      {showAnswerSheet && (
        <div 
          className={`fixed inset-y-0 right-0 left-0 z-[60] bg-slate-950 flex flex-col ${isDesktop ? 'pc-enlarged-text' : ''} overflow-hidden scrollbar-none-mobile`}
          style={{
            paddingLeft: isTabletScreen 
              ? (tabletNavHidden ? '12px' : '144px')
              : (isDesktop ? (isDesktopNavOpen ? '144px' : '0px') : '0px'),
            transition: 'padding-left 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
          }}
        >
          
          {/* Header */}
          {(!isDesktop) ? (
            /* Mobile Portrait Header for Answersheet Modal */
            <div className="flex flex-col gap-3 px-4 py-4 bg-slateCustom-950 border-b border-slate-800/80 flex-shrink-0">
              {/* Title Line */}
              <h1 className="text-xl font-extrabold tracking-tight bg-gradient-to-r from-white via-slate-100 to-brand-400 bg-clip-text text-transparent">
                답안지
              </h1>
              
              {/* 9 Category Switcher Buttons (2-row layout) */}
              <div className="flex flex-col gap-2 w-full">
                {/* 첫 번째 줄: 오늘의 복습, 복습토픽, 종합평가, 답 */}
                <div className="flex gap-1.5 w-full">
                  <button
                    onClick={async () => {
                      handleSaveAnswersheetQuestions(latestAnswersheetQuestionsRef.current, false);
                      setShowAnswerSheet(false);
                      setViewMode('dashboard');
                      setSelectedTopic(null);
                      setShowExam(false);
                      setShowFormulaExam(false);
                      setShowTheoryExam(false);
                    }}
                    className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl border border-slate-800/80 bg-slateCustom-900/60 text-slate-400 hover:text-white text-[10px] font-bold whitespace-nowrap"
                  >
                    <Calendar size={12} className="shrink-0" />
                    <span>오늘 복습</span>
                  </button>
                  <button
                    onClick={async () => {
                      handleSaveAnswersheetQuestions(latestAnswersheetQuestionsRef.current, false);
                      setShowAnswerSheet(false);
                      setViewMode('all_topics');
                      setSelectedTopic(null);
                      setShowExam(false);
                      setShowFormulaExam(false);
                      setShowTheoryExam(false);
                    }}
                    className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl border border-slate-800/80 bg-slateCustom-900/60 text-slate-400 hover:text-white text-[10px] font-bold whitespace-nowrap"
                  >
                    <List size={12} className="shrink-0" />
                    <span>복습토픽</span>
                  </button>
                  <button
                    onClick={async () => {
                      handleSaveAnswersheetQuestions(latestAnswersheetQuestionsRef.current, false);
                      setShowAnswerSheet(false);
                      setSelectedTopic(null);
                      setShowFormulaExam(false);
                      setShowTheoryExam(false);
                      handleOpenExam();
                    }}
                    className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl border border-slate-800/80 bg-slateCustom-900/60 text-amber-400 hover:text-amber-200 text-[10px] font-bold whitespace-nowrap"
                  >
                    <Award size={12} className="shrink-0" />
                    <span>종합평가</span>
                  </button>
                  <button
                    className="flex-1 flex items-center justify-center py-2 border border-emerald-500 bg-gradient-to-tr from-emerald-600 to-teal-500 text-white shadow-lg rounded-xl text-[10px] font-bold whitespace-nowrap"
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
                      onClick={async () => {
                        handleSaveAnswersheetQuestions(latestAnswersheetQuestionsRef.current, false);
                        setShowAnswerSheet(false);
                        setSelectedTopic(null);
                        setShowExam(false);
                        setShowTheoryExam(false);
                        setFormulaSubTab(b.tab);
                        handleOpenFormulaExam();
                      }}
                                            className="py-2 rounded-xl text-[10.5px] font-bold cursor-pointer transition-all duration-150 active:scale-95 select-none border text-center whitespace-nowrap bg-slateCustom-900/60 text-slate-100 border-slate-800/80 hover:text-white hover:bg-rose-955/40"
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Topic Search Box */}
              <div className="relative flex items-center w-full mt-1">
                <Search size={14} className="absolute left-3 text-slate-500 pointer-events-none" />
                <input
                  type="text"
                  placeholder="답안 제목 검색..."
                  value={answersheetSearchQuery}
                  onChange={(e) => setAnswersheetSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-8 py-2 bg-slateCustom-900/60 hover:bg-slateCustom-900 border border-slate-800 focus:border-emerald-500/50 text-white placeholder-slate-500 text-xs rounded-xl focus:outline-none transition-all duration-200"
                />
                {answersheetSearchQuery && (
                  <button
                    onClick={() => setAnswersheetSearchQuery('')}
                    className="absolute right-2.5 p-0.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer flex items-center justify-center"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Desktop/Landscape Header for Answersheet Modal */
            <div className="flex flex-col sm:flex-row sm:items-center justify-between px-5 py-4 bg-slateCustom-950 border-b border-emerald-500/20 flex-shrink-0 gap-4 ">
              <div className="flex items-start gap-3 min-w-0 w-full sm:w-auto">
                <div className="p-2 bg-emerald-950/80 text-emerald-400 rounded-xl flex-shrink-0 mt-0.5 animate-pulse glow-emerald">
                  <FileText size={20} />
                </div>
                <div className="min-w-0 flex-grow">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-black uppercase text-emerald-400 tracking-wider whitespace-nowrap">모범 답안지 및 보고서</span>
                    {answersheetQuestions.length > 0 && (
                      <span className="text-[10px] bg-emerald-950/60 text-emerald-300 border border-emerald-500/20 px-2 py-0.5 rounded-full font-bold">
                        {answersheetQuestions.length}개 항목
                      </span>
                    )}
                    {/* Mobile Swipe Hint */}
                    <span className="inline-flex md:hidden text-[9px] bg-emerald-950/60 text-emerald-300 border border-emerald-500/20 px-2 py-0.5 rounded-full font-black animate-pulse whitespace-nowrap">
                      ← 좌우 쓸어 넘겨 튜터 대화 보기
                    </span>
                  </div>
                  <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                    <h3 className="font-bold text-white text-xs sm:text-sm truncate sm:whitespace-normal">
                      전공 기술 보고서 및 모범 답안 정밀 분석 학습
                    </h3>
                    {/* Centered Add / Upload Buttons */}
                    <div className="flex items-center gap-2 flex-wrap">

                      {lastActiveReview && (
                        <button
                          onClick={() => {
                            handleSaveAnswersheetQuestions(latestAnswersheetQuestionsRef.current, false);
                            setShowAnswerSheet(false);
                            handleOpenLastActiveReview();
                          }}
                          className="py-1 px-3 bg-light-rainbow-animate text-slate-950 text-[11px] font-black rounded-lg transition-all duration-200 active:scale-[0.97] hidden md:flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/10 hover:shadow-emerald-600/20 cursor-pointer border border-slate-700/30 select-none whitespace-nowrap hover:scale-[1.02]"
                          title={`가장 최근 진행한 복습: [${lastActiveReview.title}] (클릭 시 이어서 학습)`}
                        >
                          <Clock size={11} className="text-slate-950 animate-pulse-slow shrink-0" />
                          <span className="max-w-[120px] truncate">공부중: {lastActiveReview.title}</span>
                        </button>
                      )}
                     </div>
                  </div>
                </div>
              </div>
              
              <div className="flex items-center gap-2 flex-shrink-0 w-full sm:w-auto justify-end border-t border-slate-800/40 sm:border-t-0 pt-3 sm:pt-0">
                <div className="relative flex items-center min-w-[200px] sm:min-w-[240px] flex-grow sm:flex-grow-0">
                  <Search size={14} className="absolute left-3 text-slate-500 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="답안 제목 검색..."
                    value={answersheetSearchQuery}
                    onChange={(e) => setAnswersheetSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-8 py-1.5 bg-slateCustom-900/60 hover:bg-slateCustom-900 border border-slate-800 focus:border-emerald-500/50 text-white placeholder-slate-500 text-xs rounded-xl focus:outline-none transition-all duration-200"
                  />
                  {answersheetSearchQuery && (
                    <button
                      onClick={() => setAnswersheetSearchQuery('')}
                      className="absolute right-2.5 p-0.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer flex items-center justify-center"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
                <button
                  onClick={() => handleOverviewPromptRequest()}
                  className="px-3 py-2 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer active:scale-95 hidden md:flex items-center justify-center bg-slateCustom-900 text-rose-450 hover:text-rose-400 border border-slate-800 hover:bg-slate-800/50 mr-1.5"
                  title="주제 개요 생성 팝업 열기"
                >
                  <span>개</span>
                </button>
                <button
                  onClick={() => handleAcronymPromptRequest('realtime')}
                  className="px-3 py-2 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer active:scale-95 hidden md:flex items-center justify-center bg-slateCustom-900 text-emerald-400 hover:text-emerald-350 border border-slate-800 hover:bg-slate-800/50"
                  title="앞글자(두문자) 암기법 생성 팝업 열기"
                >
                  <span>두</span>
                </button>
                <button
                  onClick={toggleOrFocusCalculator}
                  className={`px-3 py-2 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer active:scale-95 hidden md:flex items-center justify-center ${
                    showFloatingCalculator 
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
                      : 'bg-slateCustom-900 text-slate-300 hover:text-white border border-slate-800 hover:bg-slate-800/50'
                  }`}
                  title="공학용 계산기 플로팅 창 토글"
                >
                  <span>calc</span>
                </button>
                <button
                  onClick={async () => {
                    handleSaveAnswersheetQuestions(latestAnswersheetQuestionsRef.current, false);
                    savedAnswersheetScroll.current = answersheetBodyRef.current?.scrollTop || 0;
                    setAnswersheetSearchQuery('');
                    setShowAnswerSheet(false);
                  }}
                  className="px-4 py-2 bg-slateCustom-900 text-slate-300 hover:text-white border border-slate-800 hover:bg-slate-800/50 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer active:scale-95 flex-grow sm:flex-grow-0 text-center"
                  title="저장 후 닫기"
                >
                  닫기
                </button>
                <button
                  onClick={async () => {
                    handleSaveAnswersheetQuestions(latestAnswersheetQuestionsRef.current, true);
                  }}
                  className="px-4 py-2 bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 hover:text-white border border-emerald-500/20 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer active:scale-95 flex-grow sm:flex-grow-0 text-center flex items-center justify-center"
                  title="답안 변경사항 실시간 저장"
                >
                  저장
                </button>
              </div>
            </div>
          )}

          {/* Modal Container */}
          <div 
            ref={answersheetSplitContainerRef}
            className={`flex-1 flex flex-row overflow-x-hidden overflow-y-hidden min-h-0 w-full scrollbar-none `}
          >
            {/* Left: Answersheet List (Takes 50% width on Mobile Landscape, 60% on Desktop) */}
            <div className={`shrink-0 md:shrink min-w-0 snap-start h-full relative overflow-hidden flex flex-col items-center bg-slateCustom-900/30 ${
              isMobileLandscape
                ? 'w-1/2 flex-1 border-r border-slate-800/80'
                : isDesktop
                ? 'w-full md:flex-1'
                : `w-full ${answersheetMobileTab !== 'list' ? 'hidden' : ''}`
            }`}>
              <div 
                ref={answersheetBodyRef} 
                className="flex-1 w-full overflow-y-auto overflow-x-hidden p-3 sm:p-6 md:px-5 scroll-smooth flex flex-col scrollbar-none-mobile"
                onTouchStart={(e) => {
                  if (!isDesktop && answersheetBodyRef.current && answersheetBodyRef.current.scrollTop === 0) {
                    answersheetTouchStartY.current = e.touches[0].clientY;
                  }
                }}
                onTouchMove={(e) => {
                  if (!isDesktop && answersheetBodyRef.current && answersheetBodyRef.current.scrollTop === 0 && !answersheetRefreshing) {
                    const currentY = e.touches[0].clientY;
                    const deltaY = currentY - answersheetTouchStartY.current;
                    if (deltaY > 0) {
                      const dist = Math.min(deltaY * 0.4, 80);
                      setAnswersheetPull(dist);
                      if (dist > 10 && e.cancelable) {
                        e.preventDefault();
                      }
                    }
                  }
                }}
                onTouchEnd={async () => {
                  if (!isDesktop && !answersheetRefreshing) {
                    if (answersheetPull >= 60) {
                      setAnswersheetRefreshing(true);
                      setAnswersheetPull(40);
                      try {
                        await loadAnswersheetQuestions();
                        showNotification('답안지가 성공적으로 새로고침되었습니다.', 'success');
                      } catch (err) {
                        console.error(err);
                      } finally {
                        setAnswersheetRefreshing(false);
                        setAnswersheetPull(0);
                      }
                    } else {
                      setAnswersheetPull(0);
                    }
                  }
                }}
              >
                {/* Pull to Refresh Indicator */}
                {(answersheetPull > 0 || answersheetRefreshing) && (
                  <div 
                    style={{ height: `${answersheetPull}px` }} 
                    className="w-full flex items-center justify-center overflow-hidden transition-all duration-150 text-slate-400 text-xs font-semibold gap-2 bg-slateCustom-950/40 border-b border-slate-800/40 select-none flex-shrink-0"
                  >
                    {answersheetRefreshing ? (
                      <div className="flex items-center gap-2">
                        <RefreshCw size={14} className="animate-spin text-brand-400" />
                        <span>새로고침 중...</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <ChevronDown size={14} className={`transition-transform duration-200 ${answersheetPull >= 60 ? 'rotate-180 text-brand-400' : ''}`} />
                        <span>{answersheetPull >= 60 ? '놓아서 새로고침' : '아래로 당겨서 새로고침'}</span>
                      </div>
                    )}
                  </div>
                )}
                <div className="w-full space-y-5 pb-32">
                
                {/* No Search Results Fallback */}
                {answersheetQuestions.filter(q => {
                  const titleMatch = (q.title || '').toLowerCase().includes(answersheetSearchQuery.toLowerCase());
                  const formulaMatch = (q.formula || '').toLowerCase().includes(answersheetSearchQuery.toLowerCase());
                  return titleMatch || formulaMatch;
                }).length === 0 && (
                  <div className="py-24 text-center flex flex-col items-center justify-center gap-4 text-center animate-scale-up">
                    <div className="p-5 bg-slateCustom-950/60 border border-slate-800 text-slate-500 rounded-full flex items-center justify-center">
                      <Search size={32} />
                    </div>
                    <div>
                      <h4 className="text-lg font-bold text-white">검색 결과가 없습니다</h4>
                      <p className="text-xs text-slate-400 mt-1">다른 답안지 명칭으로 검색하시거나 검색어를 확인해 보세요.</p>
                    </div>
                    <button
                      onClick={() => setAnswersheetSearchQuery('')}
                      className="px-4 py-2 bg-slateCustom-900 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-black rounded-xl border border-slate-800 hover:border-slate-700 transition-all cursor-pointer active:scale-95"
                    >
                      검색 필터 초기화
                    </button>
                  </div>
                )}

                {/* Answersheet Questions Map */}
                {answersheetQuestions
                  .map((q, originalIdx) => ({ ...q, originalIdx }))
                  .filter(q => {
                    const titleMatch = (q.title || '').toLowerCase().includes(answersheetSearchQuery.toLowerCase());
                    const formulaMatch = (q.formula || '').toLowerCase().includes(answersheetSearchQuery.toLowerCase());
                    return titleMatch || formulaMatch;
                  })
                  .map((q) => {
                    const idx = q.originalIdx;
                    const isNewEmptyCard = !q.title && !q.formula;
                    const isInputVisible = isNewEmptyCard || !!answersheetInputRevealed[idx];
                    const isOutputVisible = true;

                    return (
                      <div key={idx} id={`answersheet-card-${idx}`} className="formula-card-item answersheet-card-item bg-slateCustom-900 border border-slate-800 rounded-2xl p-4 space-y-3 transition-all duration-300 hover:border-slate-700/50">
                        {/* Title Row */}
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pb-2 border-b border-slate-800/40 w-full min-w-0">
                          {/* Row 1: Number & Title inline */}
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <span className="text-[15px] font-black text-emerald-400 shrink-0 select-none pt-0.5">
                              {idx + 1}.
                            </span>
                            
                            <div className="flex-grow min-w-0">
                              {editingAnswersheetIdx === idx ? (
                                <div className="flex items-center gap-2 w-full">
                                  <input
                                    type="text"
                                    value={editAnswersheetTitle}
                                    onChange={(e) => setEditAnswersheetTitle(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        const trimmed = editAnswersheetTitle.trim();
                                        if (trimmed) {
                                          setAnswersheetQuestions(prev => {
                                            const updated = prev.map((item, i) => i === idx ? { ...item, title: trimmed } : item).map(healQuizQuestionObject);
                                            handleSaveAnswersheetQuestions(updated, false);
                                            return updated;
                                          });
                                          setEditingAnswersheetIdx(null);
                                          showNotification('답안지 제목이 저장되었습니다.', 'success');
                                        }
                                      } else if (e.key === 'Escape') {
                                        setEditingAnswersheetIdx(null);
                                      }
                                    }}
                                    className="bg-slateCustom-950 border border-slate-700 text-white text-[15px] font-bold rounded-lg px-2.5 py-1 focus:outline-none focus:border-emerald-500 w-full max-w-[360px]"
                                    autoFocus
                                  />
                                  <button
                                    onClick={() => {
                                      const trimmed = editAnswersheetTitle.trim();
                                      if (trimmed) {
                                        setAnswersheetQuestions(prev => {
                                          const updated = prev.map((item, i) => i === idx ? { ...item, title: trimmed } : item).map(healQuizQuestionObject);
                                          handleSaveAnswersheetQuestions(updated, false);
                                          return updated;
                                        });
                                        setEditingAnswersheetIdx(null);
                                        showNotification('답안지 제목이 저장되었습니다.', 'success');
                                      }
                                    }}
                                    className="px-2 py-1 bg-emerald-900/60 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold rounded hover:bg-emerald-800/60 transition-colors shrink-0 cursor-pointer"
                                  >
                                    저장
                                  </button>
                                  <button
                                    onClick={() => setEditingAnswersheetIdx(null)}
                                    className="px-2 py-1 bg-slate-800 text-slate-300 border border-slate-700 text-[10px] font-bold rounded hover:bg-slate-700 transition-colors shrink-0 cursor-pointer"
                                  >
                                    취소
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2 w-full min-w-0">
                                  {q.category === '계산' ? (
                                    <span className="bg-violet-950/40 text-violet-400 border border-violet-500/20 px-1.5 py-0.5 rounded text-[10px] font-black select-none shrink-0">
                                      {getCategoryBadgeText('계산', q.pdf_name, q.title, q.keywords)}
                                    </span>
                                  ) : (
                                    <span className="bg-slate-950/40 text-slate-400 border border-slate-800 px-1.5 py-0.5 rounded text-[10px] font-black select-none shrink-0">
                                      {getCategoryBadgeText('일반', q.pdf_name, q.title, q.keywords)}
                                    </span>
                                  )}
                                  <span 
                                    onDoubleClick={() => {
                                      setEditingAnswersheetIdx(idx);
                                      setEditAnswersheetTitle(q.title || '');
                                    }}
                                    style={{
                                      display: '-webkit-box',
                                      WebkitLineClamp: isDesktop ? 1 : 2,
                                      WebkitBoxOrient: 'vertical',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      wordBreak: 'break-all',
                                      whiteSpace: 'normal',
                                    }}
                                    className="text-[15px] font-extrabold text-white leading-snug cursor-pointer hover:text-emerald-400 hover:underline transition-all min-w-0 flex-grow"
                                    title="더블클릭하여 답안 제목 수정"
                                  >
                                    {q.title}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Row 2: Action Buttons */}
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mt-1 md:mt-0 select-none justify-start md:justify-end shrink-0 w-auto">

                            {(q.answersheet_report_id || q.formula) && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (q.answersheet_report_id) {
                                    const url = `${API_BASE}/api/session/answersheet/report/${q.answersheet_report_id}`;
                                    const isPdf = q.pdf_name && q.pdf_name.toLowerCase().endsWith('.pdf');
                                    if (isPdf) {
                                      if (window.confirm(`[${q.pdf_name || '원 보고서'}] 파일을 다운로드하시겠습니까?`)) {
                                        const link = document.createElement('a');
                                        link.href = `${url}?download=true`;
                                        link.download = q.pdf_name;
                                        document.body.appendChild(link);
                                        link.click();
                                        document.body.removeChild(link);
                                      }
                                    } else {
                                      window.open(url, `_blank`, 'width=1200,height=900,status=no,menubar=no,toolbar=no,resizable=yes,scrollbars=yes');
                                    }
                                  } else {
                                    handleOpenHtmlAnswerPopup(q.title || `답안 ${idx + 1}`, q.formula);
                                  }
                                }}
                                className="flex py-1 px-1.5 sm:px-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-extrabold rounded-lg transition-all duration-150 active:scale-[0.95] cursor-pointer shrink-0 select-none whitespace-nowrap shadow-md border border-emerald-500/20 items-center justify-center gap-0.5 sm:gap-1"
                                title="원본 보고서 파일(HTML/PDF/LaTeX) 팝업 열기"
                              >
                                <FileText size={10} />
                                <span>{(!isDesktop) ? "원보고서" : "원 보고서 보기"}</span>
                              </button>
                            )}

                            {/* Toggle Input Editor / 수정하기 */}
                            <button
                              onClick={() => {
                                  if (false) {
                                    const val = window.prompt("답안 LaTeX/HTML 내용을 입력하세요:", q.formula || "");
                                    if (val !== null) {
                                      const updated = [...answersheetQuestions];
                                      updated[idx] = { ...updated[idx], formula: val };
                                      latestAnswersheetQuestionsRef.current = updated;
                                      setAnswersheetQuestions(updated);
                                      handleSaveAnswersheetQuestions(updated, false);
                                    }
                                  } else {
                                    setAnswersheetInputRevealed(prev => ({
                                      ...prev,
                                      [idx]: !prev[idx]
                                    }));
                                  }
                              }}
                              className={`py-1 px-1.5 sm:px-2.5 rounded-lg border transition-all cursor-pointer text-[10px] font-bold flex items-center gap-0.5 sm:gap-1.5 ${
                                isInputVisible 
                                  ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' 
                                  : 'text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 border-slate-700/50 bg-slate-800/40'
                              }`}
                              title={isInputVisible ? "입력창 닫기" : "입력창 열기"}
                            >
                              <Edit2 size={10} />
                              <span>{(!isDesktop) ? "수정" : "수정하기"}</span>
                            </button>

                            <button
                              onClick={() => {
                                if (window.confirm(`[${q.title || `답안 ${idx + 1}`}] 답안 유도를 리스트에서 영구히 삭제하시겠습니까?`)) {
                                  const updated = answersheetQuestions.filter((_, i) => i !== idx);
                                  latestAnswersheetQuestionsRef.current = updated;
                                  setAnswersheetQuestions(updated);
                                  handleSaveAnswersheetQuestions(updated, false);
                                  setAnswersheetRevealed(prev => {
                                    const updated = { ...prev };
                                    delete updated[idx];
                                    return updated;
                                  });
                                  setAnswersheetInputRevealed(prev => {
                                    const updated = { ...prev };
                                    delete updated[idx];
                                    return updated;
                                  });
                                  showNotification('선택한 답안이 성공적으로 삭제되었습니다.', 'info');
                                }
                              }}
                              className="py-1 px-1.5 sm:px-2.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/20 border border-slate-700/50 bg-slate-800/40 transition-all cursor-pointer text-[10px] font-bold flex items-center gap-0.5 sm:gap-1.5"
                              title="답안 삭제"
                            >
                              <Trash2 size={10} />
                              <span>삭제</span>
                            </button>
                          </div>
                        </div>


{/* Input Area */}
                        {isInputVisible && (
                          <div className="space-y-1 pt-1 animate-fade-in">
                            <span className="text-[10px] font-black text-slate-400 block select-none">✍️ 입력창 (여기에 텍스트, HTML 및 LaTeX 수식 복사-붙여넣기)</span>
                            <textarea
                              value={q.formula || ''}
                              onChange={(e) => {
                                const updated = [...answersheetQuestions];
                                updated[idx] = { ...updated[idx], formula: e.target.value };
                                latestAnswersheetQuestionsRef.current = updated;
                                setAnswersheetQuestions(updated);
                              }}
                              onBlur={() => {
                                handleSaveAnswersheetQuestions(latestAnswersheetQuestionsRef.current, false);
                              }}
                              className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-emerald-500/80 rounded-xl px-3 py-2 text-xs font-mono text-slate-300 focus:outline-none transition-colors h-32"
                              placeholder="여기에 LaTeX 블록($ ... $), 인라인 수식($ ... $), 또는 HTML 문서를 입력하거나 복사-붙여넣기 하세요."
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Middle Gutter (Takes exactly 50px width on Desktop) */}
            <div 
              onMouseDown={startResize}
              onTouchStart={startResize}
              style={{ touchAction: 'none' }}
              className={`${isDesktop ? 'flex md:w-[50px]' : 'hidden'} h-full shrink-0 relative items-center justify-center bg-slateCustom-950/20 cursor-col-resize select-none hover:bg-slate-800/25 active:bg-emerald-500/10 transition-colors group`}
            >
              <div className="absolute inset-y-0 w-px bg-slate-800/80 group-hover:bg-slate-700/80 group-active:bg-emerald-500/50 transition-colors pointer-events-none" />
              <div 
                className="flex flex-col gap-2.5 p-2 rounded-full bg-slateCustom-950/90 border border-slate-700/40 backdrop-blur-xl shadow-[0_12px_40px_rgba(0,0,0,0.9)] hover:shadow-emerald-500/10 hover:border-emerald-500/30 select-none z-30 transition-all duration-300 hover:scale-105 cursor-default"
                title="답안 위/아래 이동"
              >
                <button 
                  onClick={(e) => { e.stopPropagation(); }}
                  className="p-2 sm:p-2.5 rounded-full bg-slate-800/90 hover:bg-emerald-600 text-slate-300 hover:text-white transition-all duration-300 active:scale-90 shadow-md border border-slate-700/60 hover:border-emerald-500 hover:shadow-emerald-650/30 cursor-pointer flex items-center justify-center group/btn"
                  title="이전 공식으로 이동"
                >
                  <ChevronUp size={14} className="group-hover/btn:-translate-y-0.5 transition-transform" />
                </button>
                
                <button 
                  onClick={(e) => { e.stopPropagation(); }}
                  className="p-2 sm:p-2.5 rounded-full bg-slate-800/90 hover:bg-emerald-600 text-slate-300 hover:text-white transition-all duration-300 active:scale-90 shadow-md border border-slate-700/60 hover:border-emerald-500 hover:shadow-emerald-650/30 cursor-pointer flex items-center justify-center group/btn"
                  title="다음 공식으로 이동"
                >
                  <ChevronDown size={14} className="group-hover/btn:translate-y-0.5 transition-transform" />
                </button>
              </div>
            </div>

            {/* Right: PDF/HTML upload section (Takes 50% width on Mobile Landscape, 30% on Desktop) */}
            <div 
              style={isDesktop ? { width: 'var(--right-sidebar-width)' } : isMobileLandscape ? { width: '50%' } : {}}
              className={`min-w-0 shrink-0 md:shrink snap-start h-full bg-slate-900 border-l border-slate-800 flex flex-col overflow-x-hidden ${
                isMobileLandscape
                  ? 'w-1/2 flex-1'
                  : isDesktop
                  ? 'w-full max-w-full md:w-[24vw]'
                  : `w-full ${answersheetMobileTab !== 'tutor' ? 'hidden' : ''}`
              }`}
            >
              {/* Header */}
              <div className="p-4 border-b border-slate-800 flex items-center gap-2 bg-slateCustom-950 flex-shrink-0">
                <UploadCloud size={16} className="text-emerald-500 animate-pulse glow-emerald" />
                <span className="text-xs font-bold text-slate-200">기술사 서적/노트 PDF 또는 HTML 업로드</span>
              </div>
              
              {/* Body */}
              <div className="flex-1 overflow-y-auto p-4 space-y-6">
                <form 
                  onSubmit={async (e) => {
                    e.preventDefault();
                    let fileToUpload = answersheetFile;
                    const answersheetHtmlVal = answersheetTextareaRef.current ? answersheetTextareaRef.current.value : '';
                    
                    const titleText = answersheetUploadTitle.trim();
                    if (!titleText) {
                      showNotification('토픽 제목을 입력해 주세요.', 'warning');
                      return;
                    }

                    if (answersheetHtmlVal.trim()) {
                      const blob = new Blob([answersheetHtmlVal], { type: 'text/html' });
                      const fileName = `${titleText}.html`;
                      fileToUpload = new window.File([blob], fileName, { type: 'text/html' });
                    } else if (fileToUpload) {
                      const extension = fileToUpload.name.split('.').pop();
                      const fileName = `${titleText}.${extension}`;
                      fileToUpload = new window.File([fileToUpload], fileName, { type: fileToUpload.type });
                    }

                    if (!fileToUpload) {
                      showNotification('업로드할 파일이나 HTML 코드를 입력해 주세요.', 'warning');
                      return;
                    }

                    await handleUploadAnswersheetPdf(fileToUpload);
                    
                    // Reset
                    setAnswersheetFile(null);
                    setAnswersheetUploadTitle('');
                    answersheetAutoExtractedTitleRef.current = '';
                    if (answersheetTextareaRef.current) answersheetTextareaRef.current.value = '';
                    if (answersheetFileInputRef.current) answersheetFileInputRef.current.value = '';
                  }}
                  className="space-y-6"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider">
                        토픽 제목 <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const userTitle = prompt("토픽 제목을 입력하세요:", answersheetUploadTitle);
                          if (userTitle !== null) {
                            setAnswersheetUploadTitle(userTitle);
                          }
                        }}
                        className="text-[10px] text-emerald-400 hover:text-emerald-300 font-bold flex items-center gap-1 cursor-pointer bg-transparent border-0 outline-none"
                      >
                        <Edit2 size={10} />
                        제목 직접 입력
                      </button>
                    </div>
                    <input 
                      type="text" 
                      value={answersheetUploadTitle}
                      onChange={(e) => setAnswersheetUploadTitle(e.target.value)}
                      placeholder="예: Barton의 암반 Q분류 (업로드/입력 전 설정)"
                      className="w-full bg-slateCustom-900/90 border border-slate-800 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 rounded-xl px-4 py-3 text-xs text-white placeholder-slate-500 outline-none transition-all duration-200"
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider">
                      PDF 또는 HTML 파일 선택
                    </label>
                    <div 
                      onDragEnter={handleAnswersheetDrag}
                      onDragOver={handleAnswersheetDrag}
                      onDragLeave={handleAnswersheetDrag}
                      onDrop={handleAnswersheetDrop}
                      onClick={() => answersheetFileInputRef.current?.click()}
                      className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all duration-300 flex flex-col items-center justify-center min-h-[160px] ${
                        answersheetDragActive 
                          ? 'border-emerald-500 bg-emerald-500/10' 
                          : answersheetFile
                            ? 'border-emerald-500/50 bg-slateCustom-900/40'
                            : 'border-slate-800 hover:border-emerald-500/40 hover:bg-slateCustom-900/30'
                      }`}
                    >
                      <input 
                        ref={answersheetFileInputRef}
                        type="file" 
                        accept=".pdf,.html,.htm"
                        onChange={handleAnswersheetFileChange}
                        className="hidden"
                      />

                      {answersheetFile ? (
                        <div className="w-full flex flex-col items-center">
                          <div className="p-3 bg-emerald-950/50 text-emerald-400 rounded-full mb-3">
                            {answersheetFile.name.toLowerCase().endsWith('.html') || answersheetFile.name.toLowerCase().endsWith('.htm') ? (
                              <FileCode size={28} />
                            ) : (
                              <FileText size={28} />
                            )}
                          </div>
                          <p className="text-sm font-semibold text-emerald-300 truncate max-w-full px-4">
                            {answersheetFile.name}
                          </p>
                          <p className="text-xs text-slate-400 mt-1">
                            ({(answersheetFile.size / 1024 / 1024).toFixed(2)} MB)
                          </p>
                          <button 
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAnswersheetFile(null);
                              if (answersheetFileInputRef.current) answersheetFileInputRef.current.value = '';
                              const baseName = answersheetFile ? answersheetFile.name.replace(/\.[^/.]+$/, "") : "";
                              if (answersheetUploadTitle === baseName) {
                                setAnswersheetUploadTitle('');
                              }
                            }}
                            className="mt-3 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-950/50 text-rose-300 hover:bg-rose-900/60 border border-rose-500/20 text-xs font-bold transition-all duration-200 cursor-pointer"
                          >
                            <Trash2 size={12} />
                            제거
                          </button>
                        </div>
                      ) : (
                        <>
                          <UploadCloud size={32} className="text-slate-500 mb-2" />
                          <p className="text-sm font-bold text-slate-300">Drag & Drop 또는 파일 선택</p>
                          <p className="text-xs text-slate-500 mt-1">PDF 또는 HTML 파일 가능 (최대 10MB)</p>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider">
                      또는 HTML 코딩 직접 입력
                    </label>
                    <textarea
                      ref={answersheetTextareaRef}
                      onChange={(e) => {
                        const extracted = extractTitleFromHtml(e.target.value);
                        if (extracted && (answersheetUploadTitle === '' || answersheetUploadTitle === answersheetAutoExtractedTitleRef.current)) {
                          setAnswersheetUploadTitle(extracted);
                          answersheetAutoExtractedTitleRef.current = extracted;
                        }
                      }}
                      rows={8}
                      placeholder="HTML 코드 내용을 여기에 직접 붙여넣어 답안지로 등록하세요. (작성 시 위 파일 업로드보다 우선 처리됩니다.)"
                      className="w-full bg-slateCustom-900/90 border border-slate-800 hover:border-slate-700/60 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 rounded-xl px-4 py-3 text-xs font-mono text-slate-100 placeholder-slate-500 outline-none transition-all duration-200 resize-none h-48"
                    />
                  </div>

                  <button 
                    type="submit" 
                    disabled={uploadingAnswersheetPdf}
                    className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-xl py-3.5 font-black text-sm hover:from-emerald-500 hover:to-teal-500 transition-all duration-300 shadow-lg shadow-emerald-950/40 border border-emerald-500/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed glow-emerald-hover cursor-pointer"
                  >
                    {uploadingAnswersheetPdf ? (
                      <>
                        <RefreshCw className="animate-spin" size={16} />
                        분석 및 문제 추가 중...
                      </>
                    ) : (
                      <>
                        <PlusCircle size={16} />
                        답안지에 문제 추가
                      </>
                    )}
                  </button>
                </form>
              </div>
            </div>

          </div>
        </div>
      )}
    </>
  );
}

export default AnswerSheetModal;
