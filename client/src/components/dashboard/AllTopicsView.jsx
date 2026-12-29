import { BookOpen, Copy, FileCode, List, RefreshCw, Trash2 } from 'lucide-react';
import { formatReviewDate } from '../../utils/appHelpers';
import React from 'react';

export function AllTopicsView({
  allTopics,
  completedTopicIds,
  createRoundBadgeHandlers,
  editingTitleText,
  editingTopicId,
  firstMatchRef,
  getCategoryBadgeText,
  handleCopyReportToAnswersheet,
  handleDeleteTopic,
  handleOpenAIQuestions,
  handleOpenHtmlEditModal,
  handleOpenManageGenerationStandardsModal,
  handleOpenManageGradingStandardsModal,
  handleOpenManageLockscreenStandardsModal,
  handleOpenManageOtherStandardsModal,
  handleOpenManageStandardsModal,
  handleSaveTopicTitle,
  handleStartPracticeReview,
  handleTogglePreferredModel,
  isDesktop,
  loadingTopics,
  referenceDate,
  searchInput,
  searchQuery,
  setEditingTitleText,
  setEditingTopicId,
  setSearchInput,
  setSearchQuery,
  setTopicFilter,
  topicFilter
}) {
  return (
    <>
          {/* TOTAL SPaced Grid TRACKER VIEW */}
          <section className={`min-h-0 flex flex-col ${(isDesktop) ? 'glass-panel rounded-3xl p-6 md:p-8 border border-slate-800/80 shadow-2xl bg-slateCustom-900/40 h-[calc(100vh-325px)] overflow-hidden' : 'h-full bg-transparent rounded-none p-0 border-0 shadow-none'}`}>
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6 flex-shrink-0">
              <div className="flex items-center gap-4 flex-wrap">
                <div className="flex items-center gap-2">
                  <List size={20} className="text-brand-400" />
                  <h2 className="text-lg font-bold text-white">복습 토픽</h2>
                </div>
                
                {/* Filter buttons */}
                <div className="flex items-center bg-slateCustom-900/60 p-1 rounded-xl border border-slate-800/80">
                  {['전체', '일반', '계산'].map((filterVal) => (
                    <button
                      key={filterVal}
                      type="button"
                      onClick={() => setTopicFilter(filterVal)}
                      className={`px-3 py-1.5 text-[11px] font-extrabold rounded-lg transition-all duration-200 select-none cursor-pointer ${
                        topicFilter === filterVal
                          ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-md'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slateCustom-900/40'
                      }`}
                    >
                      {filterVal}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleOpenManageStandardsModal}
                  className="hidden md:flex items-center justify-center px-3 py-1.5 rounded-xl border border-violet-500/20 bg-violet-500/10 text-violet-400 hover:bg-violet-500/20 hover:border-violet-500/30 transition-all active:scale-98 text-[11px] font-black cursor-pointer shadow-md"
                >
                  <span>기준</span>
                </button>

                <button
                  type="button"
                  onClick={handleTogglePreferredModel}
                  title="단계별 API 모델 설정 (Claude / 3.5 Lite · 3.8 Flash · 4 Hydrogen · Helium · 4 Neon · 4 Carbon)"
                  className="flex items-center justify-center px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-500/40 transition-all active:scale-98 text-[11px] font-black cursor-pointer shadow-md select-none"
                >
                  <span>API</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenManageGradingStandardsModal}
                  className="hidden md:flex items-center justify-center px-3 py-1.5 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 hover:border-rose-500/30 transition-all active:scale-98 text-[11px] font-black cursor-pointer shadow-md"
                >
                  <span>채점</span>
                </button>


<button
                  type="button"
                  onClick={handleOpenManageGenerationStandardsModal}
                  className="hidden md:flex items-center justify-center px-3 py-1.5 rounded-xl border border-amber-500/20 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 hover:border-amber-500/30 transition-all active:scale-98 text-[11px] font-black cursor-pointer shadow-md"
                >
                  <span>문제</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenManageLockscreenStandardsModal}
                  className="hidden md:flex items-center justify-center px-3 py-1.5 rounded-xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-400 hover:bg-indigo-500/20 hover:border-indigo-500/30 transition-all active:scale-98 text-[11px] font-black cursor-pointer shadow-md"
                >
                  <span>락스크린</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenManageOtherStandardsModal}
                  className="hidden md:flex items-center justify-center px-3 py-1.5 rounded-xl border border-teal-500/20 bg-teal-500/10 text-teal-400 hover:bg-teal-500/20 hover:border-teal-500/30 transition-all active:scale-98 text-[11px] font-black cursor-pointer shadow-md"
                >
                  <span>기타지침</span>
                </button>
              </div>
              
              {/* Search bar inside allTopics view */}
              <div className="relative w-full md:w-80 flex gap-2">
                <div className="relative flex-grow">
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        setSearchQuery(searchInput);
                      }
                    }}
                    placeholder="토픽 제목 또는 키워드 검색..."
                    className="w-full bg-slateCustom-900 border border-slate-800 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 outline-none transition-all duration-200"
                  />
                  <div className="absolute left-3 top-3 text-slate-500">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
                    </svg>
                  </div>
                </div>
                
                {/* Dynamically toggle between Search and Clear button */}
                {searchQuery && searchQuery === searchInput ? (
                  <button 
                    onClick={() => {
                      setSearchInput('');
                      setSearchQuery('');
                    }}
                    className="flex-shrink-0 text-slate-400 hover:text-white text-xs font-bold bg-slate-800 hover:bg-slate-700 rounded-xl px-4 py-2.5 transition-colors border border-slate-700"
                  >
                    지우기
                  </button>
                ) : (
                  <button 
                    onClick={() => setSearchQuery(searchInput)}
                    className="flex-shrink-0 text-brand-300 hover:text-white text-xs font-bold bg-brand-950/60 hover:bg-brand-900/60 border border-brand-500/30 rounded-xl px-4 py-2.5 transition-colors"
                  >
                    검색
                  </button>
                )}
              </div>
            </div>

            {loadingTopics ? (
              <div className="py-12 flex flex-col items-center justify-center gap-4">
                <RefreshCw className="animate-spin text-brand-500" size={32} />
                <p className="text-sm font-medium text-slate-400">전체 목록을 로딩하는 중입니다...</p>
              </div>
            ) : allTopics.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm text-slate-400">아직 등록된 학습 토픽이 없습니다. 첫 번째 토픽을 등록해 복습 스케줄을 확인해 보세요!</p>
              </div>
            ) : (() => {
              const filteredTopics = allTopics.filter(topic => {
                const cat = topic.category || '일반';
                const catMatch = topicFilter === '전체' ? true : cat === topicFilter;
                if (!catMatch) return false;
                if (searchQuery) {
                  return topic.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         (topic.keywords && topic.keywords.toLowerCase().includes(searchQuery.toLowerCase()));
                }
                return true;
              });

              if (filteredTopics.length === 0) {
                return (
                  <div className="py-12 text-center bg-slateCustom-900/10 rounded-2xl border border-slate-800/40 w-full">
                    <p className="text-sm text-slate-400">선택한 조건에 해당하는 복습 토픽이 없습니다.</p>
                  </div>
                );
              }

              // Calculate bottom 5% threshold logic (only among studied topics to prevent unstudied 0-scores skewing the metric)
              const studiedScores = allTopics
                .map(t => {
                  const completedAll = t.schedules?.filter(s => s.status === 'completed' && s.score !== null && s.score !== undefined) || [];
                  return completedAll.length > 0
                    ? Math.round(completedAll.reduce((sum, s) => sum + (s.score || 0), 0) / completedAll.length)
                    : -1;
                })
                .filter(score => score >= 0);

              const sortedScores = [...studiedScores].sort((a, b) => a - b);
              const cutoffIndex = Math.floor(sortedScores.length * 0.05);
              const thresholdScore = sortedScores.length > 0 ? sortedScores[cutoffIndex] : -1;
              const minScore = sortedScores.length > 0 ? sortedScores[0] : 0;
              const maxScore = sortedScores.length > 0 ? sortedScores[sortedScores.length - 1] : 0;
              return (
                <div className={`overflow-x-auto md:pr-2 custom-vertical-scrollbar ${
                  (isDesktop) 
                    ? 'flex-1 min-h-0 overflow-y-scroll' 
                    : 'md:max-h-[calc(100vh-300px)] md:overflow-y-scroll'
                }`}>
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 bg-[#0f172a] z-10 shadow-sm">
                      <tr className="border-b border-slate-800 text-slate-400 text-xs uppercase tracking-wider font-bold">
                        <th className={`py-2.5 px-3 ${(isDesktop) ? '' : 'min-w-[66vw] max-w-[66vw] w-[66vw]'}`}>토픽 정보</th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">1회차<span className="hidden md:inline"> 복습 (등록 1일 후)</span></th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">2회차<span className="hidden md:inline"> 복습 (완료 4일 후)</span></th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">3회차<span className="hidden md:inline"> 복습 (완료 7일 후)</span></th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">4회차<span className="hidden md:inline"> 복습 (완료 14일 후)</span></th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">5회차<span className="hidden md:inline"> 복습 (완료 35일 후)</span></th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">6회차<span className="hidden md:inline"> 복습 (완료 60일 후)</span></th>
                        <th className="py-2.5 px-2 text-center">도구</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800 text-sm">
                      {filteredTopics.map((topic, idx) => {
                        const isFirstMatch = searchQuery && idx === 0; // Highlight the first matching item since it's filtered
                        
                        const completedNormal = topic.schedules?.filter(s => s.status === 'completed' && s.review_round < 99 && s.score !== null && s.score !== undefined) || [];
                        const completedWeak = topic.schedules?.filter(s => s.status === 'completed' && s.review_round === 99 && s.score !== null && s.score !== undefined) || [];
                        const completedAll = topic.schedules?.filter(s => s.status === 'completed' && s.score !== null && s.score !== undefined) || [];

                        const reviewScore = completedNormal.length > 0 
                          ? Math.round(completedNormal.reduce((sum, s) => sum + (s.score || 0), 0) / completedNormal.length)
                          : 0;

                        const weaknessScore = completedWeak.length > 0
                          ? Math.round(completedWeak.reduce((sum, s) => sum + (s.score || 0), 0) / completedWeak.length)
                          : 0;

                        const totalScore = completedAll.length > 0
                          ? Math.round(completedAll.reduce((sum, s) => sum + (s.score || 0), 0) / completedAll.length)
                          : 0;

                        const hasCompleted = completedAll.length > 0;
                        const isRed = hasCompleted && minScore !== maxScore && totalScore <= thresholdScore;

                        return (
                          <tr 
                            key={topic.id} 
                            className={`transition-all duration-300 ${
                              isFirstMatch 
                                ? 'bg-brand-950/20 border-l-4 border-l-brand-500 scale-[1.005] shadow-md shadow-brand-500/10' 
                                : 'hover:bg-slateCustom-900/40 hover:scale-[1.002]'
                            }`}
                          >
                            <td className={`py-2.5 px-3 ${(isDesktop) ? 'max-w-md xl:max-w-2xl' : 'min-w-[66vw] max-w-[66vw] w-[66vw]'}`}>
                              <div className="space-y-1">
                                {editingTopicId === topic.id ? (
                                  <div className="flex items-center gap-1.5 w-full select-text" onClick={(e) => e.stopPropagation()}>
                                    <input
                                      type="text"
                                      value={editingTitleText}
                                      onChange={(e) => setEditingTitleText(e.target.value)}
                                      className="flex-grow bg-slate-950 border border-violet-500 rounded-lg px-2 py-1 text-xs text-white focus:outline-none"
                                      autoFocus
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSaveTopicTitle(topic.id);
                                        else if (e.key === 'Escape') setEditingTopicId(null);
                                      }}
                                    />
                                    <button
                                      onClick={() => handleSaveTopicTitle(topic.id)}
                                      className="px-2 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded text-[10px] font-bold cursor-pointer transition-colors"
                                    >
                                      저장
                                    </button>
                                    <button
                                      onClick={() => setEditingTopicId(null)}
                                      className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[10px] font-bold cursor-pointer transition-colors"
                                    >
                                      취소
                                    </button>
                                  </div>
                                ) : (
                                  (isDesktop) ? (
                                    /* PC: Single Line (title + review button inline) */
                                    <div className="flex items-center gap-3 w-full min-w-0">
                                      {topic.category === '계산' ? (
                                        <span className="bg-violet-950/40 text-violet-400 border border-violet-500/20 px-2 py-0.5 rounded-lg text-[11px] font-black select-none shrink-0">
                                          {getCategoryBadgeText('계산', topic.pdf_name, topic.title, topic.keywords)}
                                        </span>
                                      ) : (
                                        <span className="bg-slate-950/40 text-slate-400 border border-slate-800 px-2 py-0.5 rounded-lg text-[11px] font-black select-none shrink-0">
                                          {getCategoryBadgeText('일반', topic.pdf_name, topic.title, topic.keywords)}
                                        </span>
                                      )}
                                      <span className="text-slate-500 text-[11px] md:text-[13px] font-black font-mono shrink-0 select-none bg-slate-950/60 px-1.5 py-0.5 rounded-lg border border-slate-900">
                                        id{String(topic.id).padStart(2, '0')}
                                      </span>
                                      <h4 
                                        onDoubleClick={() => {
                                          setEditingTopicId(topic.id);
                                          setEditingTitleText(topic.title);
                                        }}
                                        ref={isFirstMatch ? firstMatchRef : null}
                                        className={`font-bold text-sm md:text-[17px] truncate transition-colors cursor-pointer hover:text-violet-400 decoration-dotted hover:underline min-w-0 flex-grow ${
                                          completedTopicIds.includes(topic.id) ? 'text-yellow-400' : 'text-white'
                                        }`}
                                        title="더블클릭 시 제목을 수정합니다."
                                      >
                                        {topic.title}
                                      </h4>
                                      <div className="inline-flex items-center gap-1.5 font-mono select-none shrink-0 border border-slate-800/80 bg-slate-950/40 rounded-xl px-2.5 py-0.5">
                                        <span className={`text-[13px] md:text-[15px] font-extrabold ${isRed ? 'text-rose-500 font-black animate-pulse' : 'text-slate-200'}`} title="전체 평균 점수">
                                          {totalScore}점
                                        </span>
                                        <span className="text-slate-700 text-xs">|</span>
                                        <div className="flex flex-col items-center justify-center text-[9px] md:text-[10px] leading-none">
                                          <span className="pb-0.5 border-b border-slate-700 font-bold text-violet-400" title="복습 평균 점수 (분자)">
                                            {reviewScore}점
                                          </span>
                                          <span className="pt-0.5 font-bold text-amber-500" title="약점 평균 점수 (분모)">
                                            {weaknessScore}점
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  ) : (
                                    /* Mobile: Double line title with ellipsis + inline review button */
                                    <div className="flex items-center gap-2 w-full min-w-0">
                                      {topic.category === '계산' ? (
                                        <span className="bg-violet-950/40 text-violet-400 border border-violet-500/20 px-1.5 py-0.5 rounded text-[9px] font-black select-none shrink-0">
                                          {getCategoryBadgeText('계산', topic.pdf_name, topic.title, topic.keywords)}
                                        </span>
                                      ) : (
                                        <span className="bg-slate-950/40 text-slate-400 border border-slate-800 px-1.5 py-0.5 rounded text-[9px] font-black select-none shrink-0">
                                          {getCategoryBadgeText('일반', topic.pdf_name, topic.title, topic.keywords)}
                                        </span>
                                      )}
                                      <span className="text-slate-500 text-[9px] font-black font-mono shrink-0 select-none bg-slate-950/60 px-1.5 py-0.5 rounded-md border border-slate-900">
                                        id{String(topic.id).padStart(2, '0')}
                                      </span>
                                      <h4 
                                        onDoubleClick={() => {
                                          setEditingTopicId(topic.id);
                                          setEditingTitleText(topic.title);
                                        }}
                                        ref={isFirstMatch ? firstMatchRef : null}
                                        style={{
                                          display: '-webkit-box',
                                          WebkitLineClamp: 2,
                                          WebkitBoxOrient: 'vertical',
                                          overflow: 'hidden',
                                          textOverflow: 'ellipsis',
                                          wordBreak: 'break-all',
                                          whiteSpace: 'normal'
                                        }}
                                        className={`font-bold text-xs transition-colors cursor-pointer hover:text-violet-400 decoration-dotted hover:underline min-w-0 flex-grow ${
                                          completedTopicIds.includes(topic.id) ? 'text-yellow-400' : 'text-white'
                                        }`}
                                        title="더블클릭 시 제목을 수정합니다."
                                      >
                                        {topic.title}
                                      </h4>
                                      <div className="inline-flex items-center gap-1 font-mono select-none shrink-0 border border-slate-800/80 bg-slate-950/40 rounded-lg px-1.5 py-0.5">
                                        <span className={`text-[11px] font-extrabold ${isRed ? 'text-rose-500 font-black' : 'text-slate-200'}`} title="전체 평균 점수">
                                          {totalScore}점
                                        </span>
                                        <span className="text-slate-800 text-[10px]">|</span>
                                        <div className="flex flex-col items-center justify-center text-[8px] leading-none">
                                          <span className="pb-0.5 border-b border-slate-700 font-bold text-violet-400" title="복습 평균 점수 (분자)">
                                            {reviewScore}점
                                          </span>
                                          <span className="pt-0.5 font-bold text-amber-500" title="약점 평균 점수 (분모)">
                                            {weaknessScore}점
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  )
                                )}
                              </div>
                            </td>
                            
                            {/* 6 spaced rounds status grid */}
                            {[1, 2, 3, 4, 5, 6].map((round) => {
                              const sched = topic.schedules?.find(s => s.review_round === round);
                              const finishedRounds = topic.schedules
                                ? topic.schedules
                                    .filter(s => (s.status === 'completed' || s.status === 'failed') && s.review_round < 99)
                                    .map(s => s.review_round)
                                : [];
                              const lastFinishedRound = finishedRounds.length > 0 ? Math.max(...finishedRounds) : 0;
                              const nextRoundToReview = lastFinishedRound + 1;

                              // 완료/실패된 일반 복습 목록 중 최근 2개 회차만 clickable로 활성화
                              const finishedSchedules = topic.schedules
                                ? topic.schedules
                                    .filter(s => (s.status === 'completed' || s.status === 'failed') && s.review_round < 99)
                                    .sort((a, b) => b.review_round - a.review_round)
                                : [];
                              const isClickable = sched ? finishedSchedules.slice(0, 2).some(s => s.id === sched.id) : false;

                              return (
                                <td key={round} className="py-2.5 px-2 text-center">
                                  {(() => {
                                    if (sched && (sched.status === 'completed' || sched.status === 'failed')) {
                                      const badgeHandlers = isClickable
                                        ? createRoundBadgeHandlers(sched.id, topic.id, topic.title, round, topic.keywords, topic.pdf_name)
                                        : {};
                                      return (
                                        <div className="flex flex-col items-center justify-center" title={`복습 예정일: ${sched.planned_date}`}>
                                          <button
                                            {...badgeHandlers}
                                            className={`inline-flex items-center gap-0.5 text-[11px] md:text-[13px] border px-2 py-0.5 rounded-full font-semibold shadow-sm focus:outline-none whitespace-nowrap ${
                                              isClickable
                                                ? 'cursor-pointer transition-all duration-200 hover:scale-105 active:scale-95'
                                                : 'cursor-default opacity-65'
                                            } ${
                                              sched.status === 'completed'
                                                ? (sched.score === 100
                                                    ? 'text-emerald-400 bg-emerald-950/40 hover:bg-emerald-900/60 hover:text-emerald-200 border-emerald-500/30'
                                                    : sched.score >= 80
                                                      ? 'text-blue-400 bg-blue-950/40 hover:bg-blue-900/60 hover:text-blue-200 border-blue-500/30'
                                                      : 'text-orange-400 bg-orange-950/40 hover:bg-orange-900/60 hover:text-orange-200 border-orange-500/30'
                                                  )
                                                : 'text-rose-400 bg-rose-950/40 hover:bg-rose-900/60 hover:text-rose-200 border-rose-500/30'
                                            }`}
                                            title={isClickable
                                              ? `클릭 시 복습 내용 보기 / 길게 누르면 복습 취소 (예정일: ${sched.planned_date}) ${sched.score !== null && sched.score !== undefined ? `(성적: ${sched.score}점)` : ''}`
                                              : `보존 정책에 따라 상세 기록이 만료된 회차입니다. (성적: ${sched.score !== null && sched.score !== undefined ? `${sched.score}점` : '없음'})`
                                            }
                                          >
                                            {sched.score !== null && sched.score !== undefined ? `${sched.score}점` : (sched.status === 'completed' ? '완료' : '실패')}
                                          </button>
                                          <span className="text-[10px] text-slate-500 mt-1 font-semibold select-none">
                                            {formatReviewDate(sched.completed_at, sched.planned_date)}
                                          </span>
                                        </div>
                                      );
                                    } else {
                                      if (round === nextRoundToReview && sched) {
                                        const p = new Date(sched.planned_date);
                                        const r = new Date(referenceDate);
                                        const diffDays = Math.round((p.getTime() - r.getTime()) / (1000 * 60 * 60 * 24));
                                        return (
                                          <div className="flex flex-col items-center justify-center" title={`복습 예정일: ${sched.planned_date}`}>
                                            {diffDays > 0 ? (
                                              <span className="inline-flex items-center gap-0.5 text-[10px] md:text-[12px] text-violet-400 bg-violet-950/40 border border-violet-500/30 px-2 py-0.5 rounded-full font-black whitespace-nowrap shadow-sm">
                                                {diffDays}일후
                                              </span>
                                            ) : diffDays < 0 ? (
                                              <button
                                                onClick={() => handleOpenAIQuestions(topic.id, topic.title, topic.keywords, topic.pdf_name, 'ai', sched.id, round, false, false, topic.category)}
                                                className="inline-flex items-center gap-0.5 text-[10px] md:text-[12px] text-rose-400 bg-rose-950/40 border border-rose-500/30 px-2 py-0.5 rounded-full font-black whitespace-nowrap shadow-sm cursor-pointer transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-rose-900/60 hover:text-rose-200 hover:border-rose-400/50 focus:outline-none"
                                                title="클릭하면 이 회차의 AI 복습을 시작합니다"
                                              >
                                                {Math.abs(diffDays)}일 지연
                                              </button>
                                            ) : (
                                              <button
                                                onClick={() => handleOpenAIQuestions(topic.id, topic.title, topic.keywords, topic.pdf_name, 'ai', sched.id, round, false, false, topic.category)}
                                                className="inline-flex items-center gap-0.5 text-[10px] md:text-[12px] text-amber-400 bg-amber-950/40 border border-amber-500/30 px-2 py-0.5 rounded-full font-black whitespace-nowrap shadow-sm cursor-pointer transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-amber-900/60 hover:text-amber-200 hover:border-amber-400/50 focus:outline-none"
                                                title="클릭하면 이 회차의 AI 복습을 시작합니다"
                                              >
                                                오늘 복습
                                              </button>
                                            )}
                                          </div>
                                        );
                                      } else if (sched && sched.status === 'pending' && round < nextRoundToReview) {
                                        return (
                                          <div className="flex flex-col items-center justify-center" title={`복습 예정일: ${sched.planned_date}`}>
                                            <span className="inline-flex items-center gap-0.5 text-[10px] md:text-[12px] text-sky-400 bg-sky-950/40 border border-sky-500/30 px-2 py-0.5 rounded-full font-black whitespace-nowrap shadow-sm">
                                              재복습중
                                            </span>
                                          </div>
                                        );
                                      } else if (round >= nextRoundToReview) {
                                        return (
                                          <div className="flex flex-col items-center justify-center">
                                            <span className="inline-flex items-center gap-0.5 text-[10px] md:text-[12px] text-slate-400 bg-slateCustom-900 border border-slate-800 px-2 py-0.5 rounded-full font-medium whitespace-nowrap">
                                              대기
                                            </span>
                                          </div>
                                        );
                                      } else {
                                        return (
                                          <span className="text-xs text-slate-600 cursor-help" title="이전 회차 복습 완료 시 생성">-</span>
                                        );
                                      }
                                    }
                                  })()}
                                </td>
                              );
                            })}

                            {/* Column 8: 작업/도구 */}
                            <td className="py-2.5 px-2 text-center">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleStartPracticeReview(topic);
                                  }}
                                  className="inline-flex items-center justify-center p-1.5 rounded-xl bg-violet-950/60 hover:bg-violet-900/60 text-violet-300 border border-violet-500/20 transition-all duration-200 cursor-pointer hover:scale-105 active:scale-95"
                                  title="복습하기 (이 토픽을 연습 복습합니다. 복습 계획이나 회차에는 영향을 주지 않습니다)"
                                >
                                  <BookOpen size={14} />
                                </button>
                                {topic.pdf_name && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleCopyReportToAnswersheet(topic.id, topic.title);
                                    }}
                                    className="inline-flex items-center justify-center p-1.5 rounded-xl bg-teal-950/60 hover:bg-teal-900/60 text-teal-300 border border-teal-500/20 transition-all duration-200 cursor-pointer hover:scale-105 active:scale-95"
                                    title="답안지 추가 (이 토픽의 원보고서 보기를 답안지탭에 추가합니다)"
                                  >
                                    <Copy size={14} />
                                  </button>
                                )}
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteTopic(topic.id, topic.title);
                                  }}
                                  className="inline-flex items-center justify-center p-1.5 rounded-xl bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 border border-rose-500/20 transition-all duration-200 cursor-pointer hover:scale-105 active:scale-95"
                                  title="삭제 (이 토픽과 모든 복습 일정을 영구 삭제합니다)"
                                >
                                  <Trash2 size={14} />
                                </button>
                                {topic.pdf_name && (topic.pdf_name.toLowerCase().endsWith('.html') || topic.pdf_name.toLowerCase().endsWith('.htm')) && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenHtmlEditModal(topic);
                                    }}
                                    className="inline-flex items-center justify-center p-1.5 rounded-xl bg-amber-950/60 hover:bg-amber-900/60 text-amber-300 border border-amber-500/20 transition-all duration-200 cursor-pointer hover:scale-105 active:scale-95"
                                    title="HTML 원문수정 (이 토픽의 원본 HTML 코드를 편집합니다)"
                                  >
                                    <FileCode size={14} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </section>
    </>
  );
}

export default AllTopicsView;
