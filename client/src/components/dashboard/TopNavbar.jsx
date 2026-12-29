import { Award, Brain, Calendar, Clock, List, MessageSquare, RefreshCw, Sparkles } from 'lucide-react';
import React from 'react';

export function TopNavbar({
  forceSaveActiveSessions,
  formulaSubTab,
  getTodayString,
  handleAcronymPromptRequest,
  handleOpenAnswerSheet,
  handleOpenExam,
  handleOpenFormulaExam,
  handleOpenLastActiveReview,
  handleOverviewPromptRequest,
  isAnyFullScreenModalOpen,
  isDesktop,
  lastActiveReview,
  referenceDate,
  selectedTopic,
  setFormulaSubTab,
  setIsRealTimeTutorOpen,
  setReferenceDate,
  setSelectedTopic,
  setShowAnswerSheet,
  setShowExam,
  setShowFormulaExam,
  setShowMainMemoryTypePopup,
  setShowMobileNavbarMemoryPopup,
  setShowTheoryExam,
  setViewMode,
  showAnswerSheet,
  showExam,
  showFormulaExam,
  showMainMemoryTypePopup,
  showMobileNavbarMemoryPopup,
  showTheoryExam,
  triggerLockscreenQuiz,
  viewMode
}) {
  return (
    <>
      {/* Top Premium Navbar */}
      <header className={`w-full glass-panel border-b border-slate-800 py-5 px-6 md:px-12 flex flex-col md:flex-row justify-between items-center gap-4 sticky top-0 z-40 ${isAnyFullScreenModalOpen ? 'hidden' : ''}`}>
        <div className="flex items-center justify-between w-full md:w-auto gap-4 ">
          <div className="flex items-center gap-3">
            <div className="p-2 md:p-3 bg-gradient-to-tr from-brand-600 to-indigo-500 rounded-2xl glow-purple flex items-center justify-center">
              {(!isDesktop) ? (
                <span className="text-xl select-none leading-none">👦👧</span>
              ) : (
                <Brain className="text-white" size={28} />
              )}
            </div>
            <div>
              <h1 className="text-lg md:text-2xl font-extrabold tracking-tight flex items-center gap-3">
                {(!isDesktop) ? (
                  <div className="relative flex items-center select-none">
                    <button
                      onClick={() => setShowMobileNavbarMemoryPopup(prev => !prev)}
                      className="flex items-center justify-center bg-slateCustom-900 text-violet-400 border border-slate-800 font-black text-xs px-2.5 py-1 rounded-lg transition-all shadow-md cursor-pointer active:scale-95"
                      title="두문자 또는 개요 생성 팝업 열기"
                    >
                      두·개
                    </button>
                    {showMobileNavbarMemoryPopup && (
                      <>
                        <div className="fixed inset-0 z-[200]" onClick={() => setShowMobileNavbarMemoryPopup(false)} />
                        <div className="absolute left-0 top-full mt-1.5 z-[201] bg-slate-900 border border-slate-700/60 rounded-xl shadow-2xl overflow-hidden min-w-[110px] animate-fadeIn">
                          <button
                            onClick={() => { setShowMobileNavbarMemoryPopup(false); handleAcronymPromptRequest(); }}
                            className="flex items-center justify-center gap-2 w-full px-4 py-2.5 text-xs font-black text-emerald-400 hover:bg-emerald-950/40 hover:text-emerald-300 transition-colors cursor-pointer"
                          >
                            <span>두문자</span>
                          </button>
                          <div className="h-px bg-slate-800" />
                          <button
                            onClick={() => { setShowMobileNavbarMemoryPopup(false); handleOverviewPromptRequest(); }}
                            className="flex items-center justify-center gap-2 w-full px-4 py-2.5 text-xs font-black text-rose-400 hover:bg-rose-955/40 hover:text-rose-300 transition-colors cursor-pointer"
                          >
                            <span>개요</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <span className="bg-gradient-to-r from-white via-slate-100 to-brand-400 bg-clip-text text-transparent">
                    기술사 Spaced Repetition 복습 시스템
                  </span>
                )}
              </h1>
              {isDesktop && (
                <p className="text-xs md:text-sm text-slate-400 font-medium">
                  에빙하우스 망각곡선 기반 스케줄링 & AI 기출 예상문제 출제 비서
                </p>
              )}
            </div>

            {/* API Temperature Badges (출제, 채점, AI튜터) */}
            <div className="hidden lg:flex items-center gap-1.5 ml-4 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-700/50 text-[11px] font-black tracking-tight shadow-md select-none">
              <span className="text-slate-400 font-extrabold mr-0.5">API 온도:</span>
              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30" title="문제 출제 온도는 1.0 (독창적 창의적 문제 출제)">
                출제 1.0
              </span>
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30" title="채점 온도는 0.7 (유연하고 공정한 판정)">
                채점 0.7
              </span>
              <span className="px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300 border border-indigo-500/30" title="AI 튜터 온도는 0.7 (자연스럽고 풍부한 답변)">
                튜터 0.7
              </span>
            </div>
          </div>

          {/* AI Tutor & Lockscreen Buttons on Mobile */}
          {(!isDesktop) && (viewMode === 'dashboard' || viewMode === 'all_topics') && !selectedTopic && !showExam && !showFormulaExam && !showTheoryExam && !showAnswerSheet && (
            <div className="flex items-center gap-1.5">
              <button 
                onClick={() => triggerLockscreenQuiz(true)}
                className="flex items-center gap-1 bg-gradient-to-tr from-indigo-700 to-violet-600 active:scale-95 text-white font-bold text-xs px-2.5 py-1.5 rounded-xl transition-all shadow-md select-none cursor-pointer border-none"
                title="기출문제 1교시 락스크린 퀴즈 즉시 풀기"
              >
                <span>🔒 락스크린</span>
              </button>
              <button 
                onClick={() => setIsRealTimeTutorOpen(true)}
                className="flex items-center gap-1.5 bg-gradient-to-tr from-brand-600 to-indigo-500 text-white font-bold text-xs px-3 py-1.5 rounded-xl transition-all shadow-md select-none cursor-pointer border-none"
              >
                <MessageSquare size={13} />
                <span>AI 튜터</span>
              </button>
            </div>
          )}
        </div>
 
        {/* Date Tester Slider & Tabs */}
        <div className="flex flex-wrap items-center gap-4 w-full md:w-auto">
          {(!isDesktop) ? null : (
            <>
              {/* AI Tutor & Lockscreen Buttons on PC */}
              {(viewMode === 'dashboard' || viewMode === 'all_topics') && !selectedTopic && !showExam && !showFormulaExam && !showTheoryExam && !showAnswerSheet && (
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => triggerLockscreenQuiz(true)}
                    className="flex items-center gap-1.5 bg-gradient-to-tr from-indigo-700 to-violet-600 hover:from-indigo-600 hover:to-violet-500 text-white font-bold text-sm px-3.5 py-2 rounded-xl transition-all shadow-md hover:shadow-lg cursor-pointer select-none border-none active:scale-95"
                    title="기출문제 제1교시 주관식 락스크린 퀴즈 즉시 풀기"
                  >
                    <span>🔒 락스크린</span>
                  </button>
                  <div className="relative flex items-center">
                    <button
                      onClick={() => setShowMainMemoryTypePopup(prev => !prev)}
                      className="flex items-center gap-2 px-3.5 py-2 rounded-xl font-bold text-sm bg-violet-950/80 border border-solid border-violet-500/30 text-violet-400 hover:bg-violet-900/60 transition-all shadow-md cursor-pointer select-none"
                      title="두문자 또는 개요 생성 팝업 열기"
                    >
                      <Sparkles size={14} />
                      <span>두/개</span>
                    </button>
                    {showMainMemoryTypePopup && (
                      <>
                        <div className="fixed inset-0 z-[200]" onClick={() => setShowMainMemoryTypePopup(false)} />
                        <div className="absolute right-0 top-full mt-1.5 z-[201] bg-slate-900 border border-slate-700/60 rounded-xl shadow-2xl overflow-hidden min-w-[120px] animate-fadeIn">
                          <button
                            onClick={() => { setShowMainMemoryTypePopup(false); handleAcronymPromptRequest(); }}
                            className="flex items-center gap-2 w-full px-4 py-2.5 text-xs font-black text-emerald-400 hover:bg-emerald-950/40 hover:text-emerald-300 transition-colors cursor-pointer text-left border-none"
                          >
                            <span>두문자 생성</span>
                          </button>
                          <div className="h-px bg-slate-800" />
                          <button
                            onClick={() => { setShowMainMemoryTypePopup(false); handleOverviewPromptRequest(); }}
                            className="flex items-center gap-2 w-full px-4 py-2.5 text-xs font-black text-rose-400 hover:bg-rose-955/40 hover:text-rose-300 transition-colors cursor-pointer text-left border-none"
                          >
                            <span>개요 생성</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                  <button 
                    onClick={() => setIsRealTimeTutorOpen(true)}
                    className="flex items-center gap-2 bg-gradient-to-tr from-brand-600 to-indigo-500 hover:from-brand-500 hover:to-indigo-400 text-white font-bold text-sm px-4 py-2 rounded-xl transition-all shadow-md hover:shadow-lg cursor-pointer select-none border-none"
                  >
                    <MessageSquare size={15} />
                    <span>실시간 AI 튜터</span>
                  </button>
                </div>
              )}
              <div className="flex items-center gap-3 bg-slateCustom-900 border border-slate-800 rounded-xl px-4 py-2 w-full md:w-auto">
                <Calendar size={16} className="text-brand-400" />
                <label className="text-xs font-semibold text-slate-400 whitespace-nowrap">복습 기준일:</label>
                <input 
                  type="date" 
                  value={referenceDate}
                  onChange={(e) => setReferenceDate(e.target.value)}
                  className="bg-transparent text-sm font-bold text-white border-0 focus:ring-0 focus:outline-none cursor-pointer w-full"
                />
                {referenceDate !== getTodayString() && (
                  <button 
                    onClick={() => setReferenceDate(getTodayString())}
                    className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white transition-colors flex-shrink-0"
                    title="오늘 날짜로 리셋"
                  >
                    <RefreshCw size={14} />
                  </button>
                )}
              </div>
            </>
          )}

          <div className="flex md:hidden flex-col gap-2 w-full">
            {/* 첫 번째 줄: 오늘의 복습, 복습토픽, 종합평가, 답 */}
            <div className="flex gap-1.5 w-full">
              <button
                onClick={async () => { forceSaveActiveSessions(); setViewMode('dashboard'); setSelectedTopic(null); setShowExam(false); setShowFormulaExam(false); setShowTheoryExam(false); setShowAnswerSheet(false); }}
                className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-xl transition-all duration-200 border border-slate-800/80 cursor-pointer ${
                  viewMode === 'dashboard' && !selectedTopic && !showExam && !showFormulaExam && !showTheoryExam && !showAnswerSheet
                    ? 'bg-brand-600 text-white shadow-md'
                    : 'bg-slateCustom-900/60 text-slate-400 hover:text-white hover:bg-slate-800/50'
                }`}
              >
                <Calendar size={12} className="shrink-0" />
                <span className="text-[10px] font-bold whitespace-nowrap">오늘 복습</span>
              </button>
              <button
                onClick={async () => { forceSaveActiveSessions(); setViewMode('all_topics'); setSelectedTopic(null); setShowExam(false); setShowFormulaExam(false); setShowTheoryExam(false); setShowAnswerSheet(false); }}
                className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-xl transition-all duration-200 border border-slate-800/80 cursor-pointer ${
                  viewMode === 'all_topics' && !selectedTopic && !showExam && !showFormulaExam && !showTheoryExam && !showAnswerSheet
                    ? 'bg-brand-600 text-white shadow-md'
                    : 'bg-slateCustom-900/60 text-slate-400 hover:text-white hover:bg-slate-800/50'
                }`}
              >
                <List size={12} className="shrink-0" />
                <span className="text-[10px] font-bold whitespace-nowrap">복습토픽</span>
              </button>
              <button
                onClick={async () => { forceSaveActiveSessions(); setSelectedTopic(null); setShowFormulaExam(false); setShowTheoryExam(false); setShowAnswerSheet(false); handleOpenExam(); }}
                className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-xl transition-all duration-200 border border-slate-800/80 cursor-pointer ${
                  showExam
                    ? 'bg-gradient-to-tr from-amber-600 to-yellow-500 text-white border-amber-500 shadow-md'
                    : 'bg-slateCustom-900/60 text-amber-400 hover:text-amber-200 hover:bg-amber-955/40'
                }`}
              >
                <Award size={12} className="shrink-0" />
                <span className="text-[10px] font-bold whitespace-nowrap">종합평가</span>
              </button>
              <button
                onClick={async () => { forceSaveActiveSessions(); setSelectedTopic(null); setShowExam(false); setShowFormulaExam(false); setShowTheoryExam(false); handleOpenAnswerSheet(); }}
                className={`flex-1 flex items-center justify-center py-2 border border-slate-800/80 rounded-xl transition-all duration-200 cursor-pointer ${
                  showAnswerSheet
                    ? 'bg-gradient-to-tr from-emerald-600 to-teal-500 text-white shadow-lg'
                    : 'bg-slateCustom-900/60 text-emerald-400 hover:text-emerald-200 hover:bg-emerald-950/40'
                }`}
              >
                <span className="text-[10px] font-bold whitespace-nowrap">답</span>
              </button>
            </div>
            
            {/* 두 번째 줄: 필수공식 5개 서브탭 버튼 */}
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
                    forceSaveActiveSessions();
                    setSelectedTopic(null);
                    setShowExam(false);
                    setShowTheoryExam(false);
                    setShowAnswerSheet(false);
                    setFormulaSubTab(b.tab);
                    handleOpenFormulaExam();
                  }}
                  className={`py-2 rounded-xl text-[10.5px] font-bold cursor-pointer transition-all duration-150 active:scale-95 select-none border text-center whitespace-nowrap ${
                    showFormulaExam && formulaSubTab === b.tab
                      ? 'bg-gradient-to-tr from-rose-600 to-pink-500 text-white border-rose-500 shadow-md glow-rose'
                      : 'bg-slateCustom-900/60 text-slate-100 border-slate-800/80 hover:text-white hover:bg-rose-955/40'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            {/* 공부중 버튼 instead of 복습기준일 on mobile portrait under all_topics and dashboard, placed under the 6 switcher buttons */}
            {!isDesktop && (viewMode === 'all_topics' || viewMode === 'dashboard') && lastActiveReview && (
              <button
                onClick={handleOpenLastActiveReview}
                className="flex bg-light-rainbow-animate border rounded-2xl py-1.5 px-3 items-center gap-2 cursor-pointer transition-all duration-300 hover:scale-[1.02] active:scale-95 text-left shadow-[0_4px_20px_rgba(0,0,0,0.12)] relative overflow-hidden group select-none w-full mt-2"
                title={`가장 최근 진행한 복습: [${lastActiveReview.title}] (클릭 시 이어서 학습)`}
              >
                <div className="absolute inset-0 bg-gradient-to-tr from-white/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                <div className="p-1.5 bg-slate-950/10 text-slate-900 rounded-lg group-hover:bg-slate-950/15 transition-all duration-300 flex-shrink-0 relative">
                  <Clock size={16} className="text-slate-950" />
                </div>
                <div className="min-w-0 flex-grow relative text-slate-950">
                  <h3 className="text-xs font-black text-slate-950 truncate leading-tight">
                    {lastActiveReview.title}
                  </h3>
                </div>
              </button>
            )}
          </div>
        </div>
      </header>
    </>
  );
}

export default TopNavbar;
