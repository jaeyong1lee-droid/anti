import { Award, Brain, Calendar, ChevronLeft, ChevronRight, Clock, Image, Layers, List } from 'lucide-react';
import React from 'react';

export function FloatingSideNav({
  allTopics,
  buildTimeStr,
  forceSaveActiveSessions,
  formulaSubTab,
  handleOpenAnswerSheet,
  handleOpenExam,
  handleOpenFormulaExam,
  isDesktop,
  isDesktopNavOpen,
  isModalOpen,
  isTabletScreen,
  lastNeonSyncTime,
  selectedTopic,
  setFormulaSubTab,
  setSelectedTopic,
  setShowAiHistoryModal,
  setShowAnswerSheet,
  setShowExam,
  setShowFloatingMemorization,
  setShowFormulaExam,
  setShowTheoryExam,
  setViewMode,
  showAiHistoryModal,
  showAnswerSheet,
  showExam,
  showFloatingMemorization,
  showFormulaExam,
  showTabletNavBriefly,
  showTheoryExam,
  tabletNavHidden,
  toggleDesktopNav,
  viewMode
}) {
  return (
    <>
      {/* Floating Vertical Navigation - Left Center (Desktop Only, Rendered at end for DOM order stacking context safety) */}
      {(isDesktop || (!(showFormulaExam || showExam || showTheoryExam || showAnswerSheet) && !isModalOpen)) && (
        <>
          {/* Tablet: invisible left-edge swipe zone (40px wide) shown when nav is hidden */}
          {isTabletScreen && tabletNavHidden && (
            <div
              className="fixed left-0 top-0 w-10 h-full z-[95] floating-left-sidebar-swipe-zone"
              style={{ touchAction: 'none' }}
              aria-hidden="true"
            />
          )}

          {/* PC Floating Action Button to unfold left sidebar when collapsed */}
          {isDesktop && !isDesktopNavOpen && (
            <button
              onClick={toggleDesktopNav}
              className="fixed left-0 top-1/2 -translate-y-1/2 z-[95] flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-r-2xl glass-panel bg-slateCustom-950/95 border-r border-y border-brand-500/50 shadow-[4px_0_24px_rgba(99,102,241,0.25)] hover:border-brand-400 hover:shadow-[4px_0_30px_rgba(99,102,241,0.45)] text-brand-400 hover:text-white transition-all duration-300 hover:scale-105 active:scale-95 cursor-pointer group"
              title="네비게이션 메뉴 펼치기 (클릭)"
            >
              <ChevronRight size={18} className="group-hover:translate-x-0.5 transition-transform text-brand-400 group-hover:text-white" />
              <span className="text-[10px] font-black tracking-tight text-slate-300 group-hover:text-white [writing-mode:vertical-rl] select-none">
                메뉴
              </span>
            </button>
          )}

          {/* Nav panel – slides in/out on tablet and PC desktop */}
          <div
            className="fixed left-4 top-1/2 -translate-y-1/2 hidden md:flex flex-col gap-3.5 glass-panel p-3 border border-slate-800 shadow-2xl z-[90] rounded-2xl glow-purple animate-fade-in floating-left-sidebar"
            style={isTabletScreen ? {
              transform: `translateX(${tabletNavHidden ? 'calc(-100% - 2rem)' : '0'}) translateY(-50%)`,
              transition: 'transform 0.35s cubic-bezier(0.4, 0, 0.2, 1)',
            } : {
              transform: isDesktopNavOpen ? 'translateX(0) translateY(-50%)' : 'translateX(calc(-100% - 2rem)) translateY(-50%)',
              transition: 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
              pointerEvents: isDesktopNavOpen ? 'auto' : 'none',
            }}
          >
            {/* Header with Collapse Button for PC Desktop */}
            {isDesktop && (
              <div className="flex items-center justify-between pb-1.5 border-b border-slate-800/80 mb-0.5 w-full">
                <div className="flex items-center gap-1.5 pl-1">
                  <Brain size={13} className="text-brand-400" />
                  <span className="text-[10px] font-black text-slate-300 select-none">메뉴</span>
                </div>
                <button
                  onClick={toggleDesktopNav}
                  className="flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700/60 text-slate-400 hover:text-white transition-all cursor-pointer active:scale-95"
                  title="사이드바 접기 (버튼으로 감추기)"
                >
                  <ChevronLeft size={13} />
                  <span className="text-[9px] font-bold">접기</span>
                </button>
              </div>
            )}

            {/* Attached Handle Tab on Sidebar Right Edge for convenient closing */}
            {isDesktop && isDesktopNavOpen && (
              <button
                onClick={toggleDesktopNav}
                className="absolute -right-3.5 top-1/2 -translate-y-1/2 w-4 h-12 rounded-r-lg glass-panel bg-slateCustom-950 border-r border-y border-slate-700/80 hover:border-brand-500/60 flex items-center justify-center text-slate-400 hover:text-white shadow-lg transition-all cursor-pointer group"
                title="사이드바 접기"
              >
                <ChevronLeft size={12} className="group-hover:-translate-x-0.5 transition-transform" />
              </button>
            )}
            <button
              onClick={async () => {
                forceSaveActiveSessions();
                setViewMode('dashboard');
                setSelectedTopic(null);
                setShowExam(false);
                setShowFormulaExam(false);
                setShowTheoryExam(false);
                setShowAnswerSheet(false);
                // Keep visible briefly after click on tablet
                if (isTabletScreen) showTabletNavBriefly();
              }}
              className={`flex flex-col items-center justify-center gap-2 w-20 h-20 rounded-xl transition-all duration-300 transform hover:scale-105 active:scale-95 ${
                viewMode === 'dashboard' && !selectedTopic && !showExam && !showFormulaExam && !showTheoryExam && !showAnswerSheet
                  ? 'bg-gradient-to-tr from-brand-600 to-indigo-500 text-white shadow-lg glow-purple'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
              }`}
              title="오늘의 복습"
            >
              <Calendar size={20} />
              <span className="text-[10px] font-bold tracking-tight">오늘의 복습</span>
            </button>
            <button
              onClick={async () => {
                forceSaveActiveSessions();
                setViewMode('all_topics');
                setSelectedTopic(null);
                setShowExam(false);
                setShowFormulaExam(false);
                setShowTheoryExam(false);
                setShowAnswerSheet(false);
                if (isTabletScreen) showTabletNavBriefly();
              }}
              className={`flex flex-col items-center justify-center gap-2 w-20 h-20 rounded-xl transition-all duration-300 transform hover:scale-105 active:scale-95 ${
                viewMode === 'all_topics' && !selectedTopic && !showExam && !showFormulaExam && !showTheoryExam && !showAnswerSheet
                  ? 'bg-gradient-to-tr from-brand-600 to-indigo-500 text-white shadow-lg glow-purple'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
              }`}
              title={`복습토픽 (${allTopics.length})`}
            >
              <List size={20} />
              <span className="text-[10px] font-bold tracking-tight">복습토픽</span>
              <span className="text-[9px] px-1.5 py-0.5 bg-slateCustom-950 text-brand-400 rounded-full border border-brand-500/20 font-black">{allTopics.length}</span>
            </button>
            {/* 종합평가 버튼 */}
            <button
              onClick={async () => {
                forceSaveActiveSessions();
                setSelectedTopic(null);
                setShowFormulaExam(false);
                setShowTheoryExam(false);
                setShowAnswerSheet(false);
                handleOpenExam();
                if (isTabletScreen) showTabletNavBriefly();
              }}
              className={`flex flex-col items-center justify-center gap-2 w-20 h-20 rounded-xl transition-all duration-300 transform hover:scale-105 active:scale-95 ${
                showExam
                  ? 'bg-gradient-to-tr from-amber-600 to-yellow-500 text-white shadow-lg glow-amber'
                  : 'text-amber-400 hover:text-amber-200 hover:bg-amber-950/40'
              }`}
              title="전체 소스 기반 70문항 종합평가"
            >
              <Award size={20} />
              <span className="text-[10px] font-bold tracking-tight">종합평가</span>
            </button>
            {/* 필수공식 4개 버튼 + 그림 단독 버튼 세트 */}
            <div className="flex flex-col gap-1 w-20">
              {/* 필수공식 버튼 4개 조합 */}
              <div 
                className={`grid grid-cols-2 grid-rows-2 gap-1 w-full h-20 rounded-xl transition-all duration-300 transform hover:scale-105 p-1 ${
                  showFormulaExam && formulaSubTab !== 'image'
                    ? 'bg-rose-955/40 border border-rose-500/30 shadow-lg glow-rose' 
                    : 'bg-slate-900/60 border border-slate-800 hover:bg-slate-800/20'
                }`}
                title="필수공식 (공식, 표, 앞글자, 개요)"
              >
                {[
                  { label: '공식', tab: 'formula' },
                  { label: '표', tab: 'table' },
                  { label: '앞글자', tab: 'acronym' },
                  { label: '개요', tab: 'overview' }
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
                      if (isTabletScreen) showTabletNavBriefly();
                    }}
                    className={`rounded-lg flex items-center justify-center text-[10px] font-extrabold cursor-pointer transition-all duration-150 active:scale-95 select-none ${
                      showFormulaExam && formulaSubTab === b.tab
                        ? 'bg-rose-600 text-white shadow-sm border border-rose-500/20'
                        : 'bg-slateCustom-950/40 text-slate-400 hover:text-slate-200 border border-slate-850 hover:bg-slate-900/40'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>

              {/* 그림 단독 버튼 */}
              <button
                onClick={async () => {
                  forceSaveActiveSessions();
                  setSelectedTopic(null);
                  setShowExam(false);
                  setShowTheoryExam(false);
                  setShowAnswerSheet(false);
                  setFormulaSubTab('image');
                  handleOpenFormulaExam();
                  if (isTabletScreen) showTabletNavBriefly();
                }}
                className={`flex items-center justify-center gap-1.5 w-full h-9 rounded-xl transition-all duration-300 transform hover:scale-105 active:scale-95 ${
                  showFormulaExam && formulaSubTab === 'image'
                    ? 'bg-gradient-to-tr from-brand-600 to-indigo-500 text-white shadow-lg glow-purple'
                    : 'bg-slate-900/60 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800/40'
                }`}
                title="필수 암기 그림 자료"
              >
                <Image size={13} />
                <span className="text-[10px] font-bold tracking-tight select-none">그림</span>
              </button>

              {/* 플로팅 버튼 */}
              <button
                onClick={() => setShowFloatingMemorization(prev => !prev)}
                className={`flex items-center justify-center gap-1.5 w-full h-9 rounded-xl transition-all duration-300 transform hover:scale-105 active:scale-95 ${
                  showFloatingMemorization
                    ? 'bg-gradient-to-tr from-violet-600 to-fuchsia-500 text-white shadow-lg glow-purple'
                    : 'bg-slate-900/60 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800/40'
                }`}
                title="암기 자료 플로팅 창 토글"
              >
                <Layers size={13} />
                <span className="text-[10px] font-bold tracking-tight select-none">플로팅</span>
              </button>
            </div>

            {/* AI이력 버튼 */}
            <button
              onClick={() => setShowAiHistoryModal(true)}
              className={`flex flex-col items-center justify-center gap-2 w-20 h-20 rounded-xl transition-all duration-300 transform hover:scale-105 active:scale-95 ${
                showAiHistoryModal
                  ? 'bg-slate-800 text-white shadow-lg border border-slate-700/60'
                  : 'bg-slate-900/60 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800/40'
              }`}
              title="AI 작업 이력 및 자가검증 교정 로그를 조회합니다."
            >
              <Clock size={20} className="text-violet-400" />
              <span className="text-[10px] font-bold tracking-tight select-none">AI이력</span>
            </button>

                        {/* 답안지 버튼 */}
            <button
              onClick={async () => {
                forceSaveActiveSessions();
                setSelectedTopic(null);
                setShowExam(false);
                setShowFormulaExam(false);
                setShowTheoryExam(false);
                handleOpenAnswerSheet();
                if (isTabletScreen) showTabletNavBriefly();
              }}
              className={`flex flex-col items-center justify-center gap-2 w-20 h-20 rounded-xl transition-all duration-300 transform hover:scale-105 active:scale-95 ${
                showAnswerSheet
                  ? 'bg-gradient-to-tr from-emerald-600 to-teal-500 text-white shadow-lg glow-emerald'
                  : 'text-emerald-400 hover:text-emerald-200 hover:bg-emerald-950/40'
              }`}
              title="모범 답안지 및 기술 보고서 학습"
            >
              <span className="text-[14px] font-bold tracking-tight">답</span>
            </button>

            {/* Build & Neon Sync Info */}
            {isDesktop && (
              <div className="flex flex-col gap-1 mt-1 text-[8.5px] font-bold tracking-tight leading-tight select-none w-20 border-t border-slate-800/80 pt-2 text-left px-0.5 shrink-0">
                <span className="text-slate-500 whitespace-nowrap">
                  build : {buildTimeStr}
                </span>
                <span className="text-cyan-400/90 whitespace-nowrap font-semibold">
                  neon : {lastNeonSyncTime 
                    ? `${String(lastNeonSyncTime.getMonth() + 1).padStart(2, '0')}.${String(lastNeonSyncTime.getDate()).padStart(2, '0')} ${String(lastNeonSyncTime.getHours()).padStart(2, '0')}:${String(lastNeonSyncTime.getMinutes()).padStart(2, '0')}`
                    : '대기'}
                </span>
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}

export default FloatingSideNav;
