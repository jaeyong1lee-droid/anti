import React, { useEffect, useRef, useState } from 'react';
import { parseMarkdownTable, parseOverviewContent, rebuildMarkdownTable } from '../../utils/tableParsers';
import { LatexRenderer } from '../LatexRenderer';
import { BookOpen, ChevronDown, ChevronUp, HelpCircle, Lock, RefreshCw, Search, Trash2, Unlock } from 'lucide-react';

export function FormulaOverviewsTab({
  activeEditCell,
  editingCellValue,
  editingOverviewId,
  editingOverviewText,
  expandedOverviewIds,
  formulaAcronyms,
  formulaOverviews,
  formulaQuestions,
  formulaSearchQuery,
  formulaTables,
  handleRefreshOverview,
  handleSaveFormulaOverviews,
  katexLoaded,
  lockedOverviewIds,
  selectedTopic,
  setActiveEditCell,
  setEditingCellValue,
  setEditingOverviewId,
  setEditingOverviewText,
  setExpandedOverviewIds,
  setFormulaOverviews,
  setFormulaSearchQuery,
  setFormulaSubTab,
  setLockedOverviewIds,
  setQuizPopupItem,
  setQuizPopupType,
  showFormulaExam,
  showNotification
}) {

  return (

                    <div className="w-full space-y-6 animate-fade-in pb-20 select-text">
                      {/* Overview Header Card */}
                      <div className="hidden bg-slateCustom-900/60 border border-slate-800 rounded-2xl p-5 md:p-6 space-y-4">
                        <div className="border-b border-slate-800/80 pb-3">
                          <h2 className="text-base md:text-lg font-black text-white">필수공식 학습 개요</h2>
                          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                            시험 합격을 위해 반드시 완벽히 숙지하고 있어야 하는 전공 필수 공식, 핵심 비교 표, 그리고 연상 두문자(앞글자) 자료를 제공합니다.
                          </p>
                        </div>

                        {/* Status Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div 
                            className="bg-slate-950/45 border border-slate-850 p-4 rounded-xl flex items-center justify-between hover:border-rose-500/30 hover:bg-slate-950/70 transition-all cursor-pointer group" 
                            onClick={() => setFormulaSubTab('formula')}
                          >
                            <div>
                              <span className="text-[11px] font-bold text-slate-400 group-hover:text-rose-400 transition-colors">총 필수 공식</span>
                              <h3 className="text-lg font-black text-rose-450 mt-0.5">{formulaQuestions.length}개</h3>
                            </div>
                            <span className="text-xl font-black text-rose-400">Σ</span>
                          </div>

                          <div 
                            className="bg-slate-950/45 border border-slate-850 p-4 rounded-xl flex items-center justify-between hover:border-violet-500/30 hover:bg-slate-950/70 transition-all cursor-pointer group" 
                            onClick={() => setFormulaSubTab('table')}
                          >
                            <div>
                              <span className="text-[11px] font-bold text-slate-400 group-hover:text-violet-400 transition-colors">학습용 비교 표</span>
                              <h3 className="text-lg font-black text-violet-455 mt-0.5">{formulaTables.length}개</h3>
                            </div>
                            <span className="text-xl font-black text-violet-400">田</span>
                          </div>

                          <div 
                            className="bg-slate-950/45 border border-slate-850 p-4 rounded-xl flex items-center justify-between hover:border-emerald-500/30 hover:bg-slate-950/70 transition-all cursor-pointer group" 
                            onClick={() => setFormulaSubTab('acronym')}
                          >
                            <div>
                              <span className="text-[11px] font-bold text-slate-400 group-hover:text-emerald-400 transition-colors">두문자 암기법</span>
                              <h3 className="text-lg font-black text-emerald-405 mt-0.5">{formulaAcronyms.length}개</h3>
                            </div>
                            <span className="text-xl font-black text-emerald-400">A</span>
                          </div>
                        </div>

                        {/* Action Description */}
                        <div className="bg-rose-950/15 border border-rose-500/10 rounded-xl p-4 text-xs leading-relaxed text-slate-350">
                          <p className="font-bold text-rose-400 mb-1">💡 효과적인 학습 팁:</p>
                          <ul className="list-disc pl-4 space-y-1.5">
                            <li><strong>공식 탭</strong>에서 각 공식을 클릭해 주관식 정답을 확인하고, <strong>[공식유도]</strong> 버튼을 통해 AI 튜터에게 상세한 도출 과정을 물어보세요.</li>
                            <li><strong>표 탭</strong>은 모범 답안에 포함된 복잡한 비교 자료를 한눈에 볼 수 있도록 모아둔 테이블입니다.</li>
                            <li><strong>앞글자 탭</strong>에서 <strong>[재조합]</strong>을 누르면 AI가 기상천외하고 재미있는 연상 문장을 생성하여 암기를 극대화해 줍니다.</li>
                          </ul>
                        </div>
                      </div>

                      {/* AI Generated Overviews List */}
                      {formulaOverviews.length === 0 ? (
                        <div className="py-24 text-center flex flex-col items-center justify-center gap-4 text-center animate-scale-up">
                          <div className="p-5 bg-slateCustom-950/60 border border-slate-800 text-slate-500 rounded-full flex items-center justify-center">
                            <BookOpen size={32} className="text-slate-500" />
                          </div>
                          <div>
                            <h4 className="text-lg font-bold text-white">저장된 개요가 없습니다</h4>
                            <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto leading-relaxed">
                              AI 튜터의 답변 중 유용한 학습 개요를 우측 상단의 <strong>[개요 보관]</strong> 버튼을 눌러 여기에 보관할 수 있습니다.
                            </p>
                          </div>
                        </div>
                      ) : formulaOverviews.filter(ov => {
                        return (ov.title || '').toLowerCase().includes(formulaSearchQuery.toLowerCase()) || 
                               (ov.content || '').toLowerCase().includes(formulaSearchQuery.toLowerCase());
                      }).length === 0 ? (
                        <div className="py-24 text-center flex flex-col items-center justify-center gap-4 text-center animate-scale-up">
                          <div className="p-5 bg-slateCustom-950/60 border border-slate-800 text-slate-500 rounded-full flex items-center justify-center animate-scale-up">
                            <Search size={32} />
                          </div>
                          <div>
                            <h4 className="text-lg font-bold text-white">검색 결과가 없습니다</h4>
                            <p className="text-xs text-slate-400 mt-1">다른 검색어로 검색하시거나 검색어를 확인해 보세요.</p>
                          </div>
                          <button
                            onClick={() => setFormulaSearchQuery('')}
                            className="px-4 py-2 bg-slateCustom-900 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-black rounded-xl border border-slate-800 hover:border-slate-700 transition-all cursor-pointer active:scale-95"
                          >
                            검색 필터 초기화
                          </button>
                        </div>
                      ) : (
                        <div className="w-full bg-slateCustom-900 border border-slate-800 rounded-2xl divide-y divide-slate-800/80 overflow-hidden shadow-md">
                          {formulaOverviews
                            .filter(ov => {
                              return (ov.title || '').toLowerCase().includes(formulaSearchQuery.toLowerCase()) || 
                                     (ov.content || '').toLowerCase().includes(formulaSearchQuery.toLowerCase());
                            })
                          .map((ov, idx) => {
                            if (ov.isLoading && !ov.content) {
                              return (
                                <div key={ov.id || idx} className="px-2.5 py-4 sm:p-5 md:p-6 space-y-4 animate-pulse select-none w-full">
                                  <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
                                    <span className="text-[11px] font-black bg-rose-500/10 text-rose-455 px-2 py-0.5 rounded border border-rose-500/20 shrink-0">
                                      AI
                                    </span>
                                    <h4 className="text-sm font-black text-white flex items-center gap-2">
                                      [{ov.title}] 개요를 생성하는 중...
                                    </h4>
                                  </div>
                                  <div className="flex flex-col items-center justify-center py-6 gap-3">
                                    <RefreshCw className="animate-spin text-rose-450" size={24} />
                                    <p className="text-[11px] text-slate-400 text-center font-bold">
                                      AI 튜터가 최적의 주제 개요 및 학습 가이드를 구성하고 있습니다. 잠시만 기다려 주세요.
                                    </p>
                                  </div>
                                </div>
                              );
                            }
                            const isExpanded = !!expandedOverviewIds[ov.id];
                            const isEditing = editingOverviewId === ov.id;
                            return (
                              <div
                                id={`overview-card-${ov.id}`}
                                key={ov.id || idx}
                                style={{ scrollMarginTop: '75px' }}
                                className="px-2.5 py-4 sm:p-5 md:p-6 space-y-4 transition-all duration-200 w-full max-w-full overflow-hidden relative"
                              >

                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
                                  <div className="flex items-start gap-2.5 md:flex-1 min-w-0">
                                    <span className="text-[11px] font-black bg-rose-950/80 text-rose-400 px-2.5 py-1 rounded-lg border border-rose-500/20 shrink-0 select-none">
                                      O{idx + 1}
                                    </span>
                                    <div className="flex-grow min-w-0">
                                      {isEditing ? (
                                        <div className="flex items-center gap-2 w-full">
                                          <input
                                            type="text"
                                            value={editingOverviewText}
                                            onChange={(e) => setEditingOverviewText(e.target.value)}
                                            className="flex-1 bg-slate-950 border border-slate-700 text-white rounded px-2 py-1 text-sm font-bold focus:outline-none focus:border-rose-500"
                                            autoFocus
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                const updated = formulaOverviews.map(item => item.id === ov.id ? { ...item, title: editingOverviewText } : item);
                                                setFormulaOverviews(updated);
                                                handleSaveFormulaOverviews(updated, false);
                                                setEditingOverviewId(null);
                                              } else if (e.key === 'Escape') {
                                                setEditingOverviewId(null);
                                              }
                                            }}
                                          />
                                          <button
                                            onClick={() => {
                                              const updated = formulaOverviews.map(item => item.id === ov.id ? { ...item, title: editingOverviewText } : item);
                                              setFormulaOverviews(updated);
                                              handleSaveFormulaOverviews(updated, false);
                                              setEditingOverviewId(null);
                                            }}
                                            className="px-2 py-1 bg-rose-600 text-white text-xs font-bold rounded hover:bg-rose-500 transition-colors shrink-0 cursor-pointer"
                                          >
                                            저장
                                          </button>
                                          <button
                                            onClick={() => setEditingOverviewId(null)}
                                            className="px-2 py-1 bg-slate-800 text-slate-355 border border-slate-700 text-xs font-bold rounded hover:bg-slate-700 transition-colors shrink-0 cursor-pointer"
                                          >
                                            취소
                                          </button>
                                        </div>
                                      ) : (
                                        <div className="flex flex-wrap items-center gap-2 w-full min-w-0">
                                          <span
                                            onDoubleClick={() => {
                                              setEditingOverviewId(ov.id);
                                              setEditingOverviewText(ov.title || '');
                                            }}
                                            className="text-[14px] md:text-[16px] font-extrabold text-white leading-snug cursor-pointer hover:text-rose-400 hover:underline transition-all whitespace-normal break-words max-w-full inline-block"
                                            title="더블클릭하여 제목 수정"
                                          >
                                            {ov.title}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* Action Buttons Group */}
                                  <div className="flex items-center gap-2 self-end md:self-auto shrink-0 select-none">
                                    {/* 🔒 자물쇠 잠금/잠금해제 버튼 (새로고침 바로 왼쪽) */}
                                    <button
                                      onClick={() => {
                                        setLockedOverviewIds(prev => ({
                                          ...prev,
                                          [ov.id]: !prev[ov.id]
                                        }));
                                      }}
                                      className={`p-1.5 rounded-lg border transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1 shrink-0 ${
                                        lockedOverviewIds[ov.id]
                                          ? "text-amber-400 border-amber-500/40 bg-amber-950/50 hover:bg-amber-900/60 shadow-xs"
                                          : "text-slate-400 border-slate-700/50 bg-slate-800/40 hover:text-slate-200 hover:bg-slate-700/50"
                                      }`}
                                      title={lockedOverviewIds[ov.id] ? "개요 편집 잠금 상태 (클릭 시 잠금 해제)" : "개요 편집 가능 상태 (클릭 시 수정 잠금)"}
                                    >
                                      {lockedOverviewIds[ov.id] ? <Lock size={12} className="text-amber-400" /> : <Unlock size={12} className="text-slate-400" />}
                                      <span>{lockedOverviewIds[ov.id] ? "잠김" : "잠금"}</span>
                                    </button>

                                    {/* 새로고침 버튼 */}
                                    <button
                                      onClick={() => {
                                        if (lockedOverviewIds[ov.id]) {
                                          showNotification('개요가 잠겨 있어 새로고침할 수 없습니다.', 'warning');
                                          return;
                                        }
                                        handleRefreshOverview(ov);
                                      }}
                                      disabled={ov.isLoading || lockedOverviewIds[ov.id]}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-455 hover:bg-rose-500/10 hover:border-rose-500/20 border border-slate-700/50 bg-slate-800/40 transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1 disabled:opacity-50 disabled:pointer-events-none"
                                      title="AI 개요 재생성"
                                    >
                                      <RefreshCw size={12} className={ov.isLoading ? "animate-spin text-rose-500" : ""} />
                                      <span>새로고침</span>
                                    </button>

                                    {/* 문제출제 팝업 버튼 */}
                                    <button
                                      onClick={() => {
                                        setQuizPopupItem(ov);
                                        setQuizPopupType('overview');
                                      }}
                                      className="p-1.5 rounded-lg text-rose-300 hover:text-white hover:bg-rose-500/20 border border-rose-500/30 bg-rose-950/40 transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1 shrink-0 shadow-xs"
                                      title="개요 퀴즈 문제 출제 및 풀기 (채점)"
                                    >
                                      <HelpCircle size={12} className="text-rose-400" />
                                      <span>문제출제</span>
                                    </button>

                                    {/* 열기/접기 버튼 */}
                                    <button
                                      onClick={() => {
                                        setExpandedOverviewIds(prev => {
                                          const nextVal = !prev[ov.id];
                                          if (nextVal) {
                                            setTimeout(() => {
                                              const el = document.getElementById(`overview-card-${ov.id}`);
                                              if (el) {
                                                el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                              }
                                            }, 120);
                                          }
                                          return nextVal ? { [ov.id]: true } : {};
                                        });
                                      }}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-455 hover:bg-rose-500/10 hover:border-rose-500/20 border border-slate-700/50 bg-slate-800/40 transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1"
                                      title={isExpanded ? "접기" : "열기"}
                                    >
                                      {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                      <span>{isExpanded ? "접기" : "열기"}</span>
                                    </button>

                                    {/* 삭제 버튼 */}
                                    <button
                                      onClick={() => {
                                        if (window.confirm(`[${ov.title}] 개요를 필수암기 리스트에서 삭제하시겠습니까?`)) {
                                          const updated = formulaOverviews.filter(x => x.id !== ov.id);
                                          setFormulaOverviews(updated);
                                          handleSaveFormulaOverviews(updated, false);
                                          showNotification(`[${ov.title}] 개요가 삭제되었습니다.`, 'info');
                                        }
                                      }}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-455 hover:bg-rose-500/10 hover:border-rose-500/20 border border-slate-700/50 bg-slate-800/40 transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1"
                                      title="개요 삭제"
                                    >
                                      <Trash2 size={12} />
                                      <span>삭제</span>
                                    </button>
                                  </div>
                                </div>

                                {isExpanded && (() => {
                                  const parsed = parseOverviewContent(ov.content);
                                  const hasParsedData = parsed.definition || parsed.mechanism || parsed.comparison || parsed.significance || parsed.intuitive;
                                  
                                  if (hasParsedData) {
                                    const steps = parsed.mechanism
                                      ? parsed.mechanism.split(/\s*->\s*/).filter(Boolean)
                                      : [];
                                    return (
                                      <div className="space-y-4 animate-fade-in w-full">
                                        {/* 1. 개요 */}
                                        {parsed.definition && (
                                          <div className="text-slate-200 text-[14px] md:text-[16px] leading-relaxed text-left py-1.5 px-0.5">
                                            <span className="text-[10px] text-slate-400 font-black block mb-1.5 uppercase tracking-wider select-none">📖 학술적 정의</span>
                                            <div className="font-bold text-white leading-relaxed">
                                              <LatexRenderer text={parsed.definition} katexLoaded={katexLoaded} isMarkdown={true} />
                                            </div>
                                          </div>
                                        )}

                                        {/* 2. 메커니즘 (세로 단계별 카드) */}
                                        {steps.length > 0 && (
                                          <div className="space-y-2 text-left">
                                            <span className="text-[10px] text-rose-455 font-black block mb-1.5 uppercase tracking-wider select-none">⚙️ 공학적 작동 메커니즘</span>
                                            <div className="flex flex-col gap-1 w-full">
                                              {steps.map((step, sIdx) => (
                                                <React.Fragment key={sIdx}>
                                                  <div className="text-slate-250 text-[14px] md:text-[16px] font-semibold leading-relaxed py-1 px-0.5">
                                                    <div className="flex gap-2.5 items-start">
                                                      <span className="flex items-center justify-center w-5 h-5 rounded-full bg-rose-500/10 text-rose-400 text-[10px] font-black border border-rose-500/20 shrink-0 mt-0.5 select-none">
                                                        {sIdx + 1}
                                                      </span>
                                                      <div className="flex-1 text-slate-250 leading-relaxed">
                                                        <LatexRenderer text={step} katexLoaded={katexLoaded} isMarkdown={true} />
                                                      </div>
                                                    </div>
                                                  </div>
                                                  {sIdx < steps.length - 1 && (
                                                    <div className="flex justify-center my-1 select-none">
                                                      <span className="text-rose-500/40 text-[11px] font-black">↓</span>
                                                    </div>
                                                  )}
                                                </React.Fragment>
                                              ))}
                                            </div>
                                          </div>
                                        )}

                                        {/* 비교표 / 장단점 */}
                                        {parsed.comparison && (() => {
                                          const mdTable = parseMarkdownTable(parsed.comparison);
                                          if (mdTable && mdTable.tableData && mdTable.tableData.headers) {
                                            const { headers, rows } = mdTable.tableData;
                                            return (
                                              <div className="text-slate-200 text-[14px] md:text-[16px] leading-relaxed text-left animate-fade-in py-1.5 px-0.5 w-full">
                                                <span className="text-[10px] text-emerald-400 font-black block mb-1.5 uppercase tracking-wider select-none">⚖️ 비교표 / 장단점</span>
                                                <div className="w-full my-2 rounded-xl border border-slate-800 bg-slate-950/40 overflow-hidden overflow-x-auto scrollbar-thin">
                                                  <table className="w-[calc(100%+64px)] md:w-full text-center border-collapse text-[14px] md:text-[16px] min-w-[calc(100%+64px)] md:min-w-full">
                                                    <thead>
                                                      <tr className="bg-slate-900/80 text-slate-355 border-b border-slate-800">
                                                        {headers.map((h, hIdx) => {
                                                          const isEditing = activeEditCell && activeEditCell.tableId === ov.id && activeEditCell.type === 'overview-header' && activeEditCell.colIdx === hIdx;
                                                          return (
                                                            <th 
                                                              key={hIdx} 
                                                              className={`p-2 sm:p-2.5 font-extrabold border-r border-slate-800 ${(selectedTopic?.id && typeof selectedTopic.id === 'string' && selectedTopic.id.startsWith('mixed_') && !showFormulaExam) && hIdx === headers.length - 1 ? 'last:border-r-0' : ''} ${lockedOverviewIds[ov.id] ? 'cursor-text' : 'cursor-pointer'} whitespace-normal break-words min-w-[90px]`}
                                                              onClick={() => {
                                                                if (!isEditing) {
                                                                  setActiveEditCell({ tableId: ov.id, type: 'overview-header', colIdx: hIdx });
                                                                  setEditingCellValue(h);
                                                                }
                                                              }}
                                                            >
                                                              {isEditing ? (
                                                                <textarea
                                                                  value={editingCellValue}
                                                                  onChange={(e) => {
                                                                    setEditingCellValue(e.target.value);
                                                                    e.target.style.height = 'auto';
                                                                    e.target.style.height = `${e.target.scrollHeight}px`;
                                                                  }}
                                                                  onBlur={() => {
                                                                    const updatedHeaders = headers.map((hdr, idx) => idx === hIdx ? editingCellValue : hdr);
                                                                    const newCompTableMd = rebuildMarkdownTable(updatedHeaders, rows, '<br>');
                                                                    let newContent = ov.content;
                                                                    let replaced = false;
                                                                    
                                                                    const lines = ov.content.split('\n');
                                                                    const compIdx = lines.findIndex(line => line.trim().match(/^\|\s*(비교표|비교|장단점)\s*\|/i));
                                                                    
                                                                    if (compIdx !== -1) {
                                                                      const line = lines[compIdx].trim();
                                                                      const match = line.match(/^(\|\s*(비교표|비교|장단점)\s*\|)(.*)\|$/i);
                                                                      if (match) {
                                                                        lines[compIdx] = `${match[1]} ${newCompTableMd.trim()} |`;
                                                                        newContent = lines.join('\n');
                                                                        replaced = true;
                                                                      }
                                                                    }
                                                                    if (!replaced) {
                                                                      const match = ov.content.match(/^([\s\S]*\|\s*(비교표|비교|장단점)\s*\|)(.*?)(?=\s*\|\s*(공학적 의미\/한계성|공학적 의미 및 한계성|의미\/한계성|직관적의미|직관적)\s*\||$)/i);
                                                                      if (match) {
                                                                        let nestedPart = match[3].trim();
                                                                        if (nestedPart.endsWith('|')) {
                                                                          nestedPart = nestedPart.slice(0, -1).trim();
                                                                        }
                                                                        newContent = ov.content.replace(nestedPart, newCompTableMd.trim());
                                                                        replaced = true;
                                                                      }
                                                                    }
                                                                    
                                                                    if (replaced) {
                                                                      const updated = formulaOverviews.map(item => item.id === ov.id ? { ...item, content: newContent } : item);
                                                                      setFormulaOverviews(updated);
                                                                      handleSaveFormulaOverviews(updated, false);
                                                                    }
                                                                    setActiveEditCell(null);
                                                                  }}
                                                                  onKeyDown={(e) => {
                                                                    if (e.key === 'Enter' && !e.shiftKey) {
                                                                      e.preventDefault();
                                                                      const updatedHeaders = headers.map((hdr, idx) => idx === hIdx ? editingCellValue : hdr);
                                                                      const newCompTableMd = rebuildMarkdownTable(updatedHeaders, rows, '<br>');
                                                                      let newContent = ov.content;
                                                                      let replaced = false;
                                                                      
                                                                      const lines = ov.content.split('\n');
                                                                      const compIdx = lines.findIndex(line => line.trim().match(/^\|\s*(비교표|비교|장단점)\s*\|/i));
                                                                      
                                                                      if (compIdx !== -1) {
                                                                        const line = lines[compIdx].trim();
                                                                        const match = line.match(/^(\|\s*(비교표|비교|장단점)\s*\|)(.*)\|$/i);
                                                                        if (match) {
                                                                          lines[compIdx] = `${match[1]} ${newCompTableMd.trim()} |`;
                                                                          newContent = lines.join('\n');
                                                                          replaced = true;
                                                                        }
                                                                      }
                                                                      if (!replaced) {
                                                                        const match = ov.content.match(/^([\s\S]*\|\s*(비교표|비교|장단점)\s*\|)(.*?)(?=\s*\|\s*(공학적 의미\/한계성|공학적 의미 및 한계성|의미\/한계성|직관적의미|직관적)\s*\||$)/i);
                                                                        if (match) {
                                                                          let nestedPart = match[3].trim();
                                                                          if (nestedPart.endsWith('|')) {
                                                                            nestedPart = nestedPart.slice(0, -1).trim();
                                                                          }
                                                                          newContent = ov.content.replace(nestedPart, newCompTableMd.trim());
                                                                          replaced = true;
                                                                        }
                                                                      }
                                                                      
                                                                      if (replaced) {
                                                                        const updated = formulaOverviews.map(item => item.id === ov.id ? { ...item, content: newContent } : item);
                                                                        setFormulaOverviews(updated);
                                                                        handleSaveFormulaOverviews(updated, false);
                                                                      }
                                                                      setActiveEditCell(null);
                                                                    }
                                                                  }}
                                                                  className="w-full text-center bg-transparent border-none outline-none focus:outline-none focus:ring-0 text-slate-200 font-extrabold p-0 text-[12px] sm:text-[14px] resize-none block align-middle overflow-hidden"
                                                                  rows={1}
                                                                  autoFocus
                                                                />
                                                              ) : (
                                                                <LatexRenderer text={h} katexLoaded={katexLoaded} />
                                                              )}
                                                            </th>
                                                          );
                                                        })}
                                                        {!((selectedTopic?.id && typeof selectedTopic.id === 'string' && selectedTopic.id.startsWith('mixed_')) && !showFormulaExam) && !lockedOverviewIds[ov.id] && (
                                                          <th className="p-2 sm:p-2.5 font-extrabold text-rose-400 select-none whitespace-nowrap w-16">
                                                            비고
                                                          </th>
                                                        )}
                                                      </tr>
                                                    </thead>
                                                    <tbody>
                                                      {rows.map((row, rIdx) => (
                                                        <tr key={rIdx} className="border-b border-slate-800 last:border-b-0 hover:bg-slate-900/20 group">
                                                          {row.map((cell, cIdx) => {
                                                            const isHeader = cIdx === 0;
                                                            const isMixed = (selectedTopic?.id && typeof selectedTopic.id === 'string' && selectedTopic.id.startsWith('mixed_')) && !showFormulaExam;
                                                            if (isHeader) {
                                                              return (
                                                                <td key={cIdx} className="p-2 sm:p-2.5 border-r border-slate-800 font-extrabold text-slate-300 select-text whitespace-normal break-words align-middle text-left bg-slate-950/20">
                                                                  <LatexRenderer text={cell} katexLoaded={katexLoaded} />
                                                                </td>
                                                              );
                                                            }
                                                            return (
                                                              <td key={cIdx} className={`p-2 sm:p-2.5 border-r border-slate-800 ${isMixed && cIdx === row.length - 1 ? 'last:border-r-0' : ''} text-slate-200 select-text whitespace-normal break-words align-middle text-center`}>
                                                                <LatexRenderer text={cell} katexLoaded={katexLoaded} />
                                                              </td>
                                                            );
                                                          })}
                                                          {!((selectedTopic?.id && typeof selectedTopic.id === 'string' && selectedTopic.id.startsWith('mixed_')) && !showFormulaExam) && !lockedOverviewIds[ov.id] && (
                                                              <td className="p-2 sm:p-2.5 text-center align-middle whitespace-nowrap bg-slate-950/10">
                                                                <button
                                                                  onClick={() => {
                                                                    if (lockedOverviewIds[ov.id]) return;
                                                                    if (window.confirm(`'${row[0] || '이 행'}' 행을 삭제하시겠습니까?`)) {
                                                                    const updatedRows = rows.filter((_, idx) => idx !== rIdx);
                                                                    const newCompTableMd = rebuildMarkdownTable(headers, updatedRows, '<br>');
                                                                    let newContent = ov.content;
                                                                    let replaced = false;

                                                                    const lines = ov.content.split('\n');
                                                                    const compIdx = lines.findIndex(line => line.trim().match(/^\|\s*(비교표|비교|장단점)\s*\|/i));

                                                                    if (compIdx !== -1) {
                                                                      const line = lines[compIdx].trim();
                                                                      const match = line.match(/^(\|\s*(비교표|비교|장단점)\s*\|)(.*)\|$/i);
                                                                      if (match) {
                                                                        lines[compIdx] = `${match[1]} ${newCompTableMd.trim()} |`;
                                                                        newContent = lines.join('\n');
                                                                        replaced = true;
                                                                      }
                                                                    }

                                                                    if (!replaced) {
                                                                      const match = ov.content.match(/^([\s\S]*\|\s*(비교표|비교|장단점)\s*\|)(.*?)(?=\s*\|\s*(공학적 의미\/한계성|공학적 의미 및 한계성|의미\/한계성|직관적의미|직관적)\s*\||$)/i);
                                                                      if (match) {
                                                                        let nestedPart = match[3].trim();
                                                                        if (nestedPart.endsWith('|')) {
                                                                          nestedPart = nestedPart.slice(0, -1).trim();
                                                                        }
                                                                        newContent = ov.content.replace(nestedPart, newCompTableMd.trim());
                                                                        replaced = true;
                                                                      }
                                                                    }

                                                                    const updated = formulaOverviews.map(item => item.id === ov.id ? { ...item, content: newContent } : item);
                                                                    setFormulaOverviews(updated);
                                                                    handleSaveFormulaOverviews(updated, false);
                                                                    showNotification('행이 삭제되었습니다.', 'info');
                                                                  }
                                                                }}
                                                                className="p-1 rounded bg-slate-850 hover:bg-rose-950 text-slate-400 hover:text-rose-400 cursor-pointer transition-all border border-slate-800 hover:border-rose-500/20 md:opacity-0 md:group-hover:opacity-100 opacity-100 flex items-center justify-center mx-auto shrink-0"
                                                                title="행 삭제"
                                                              >
                                                                <Trash2 size={11} />
                                                              </button>
                                                            </td>
                                                          )}
                                                        </tr>
                                                      ))}
                                                    </tbody>
                                                  </table>
                                                </div>
                                              </div>
                                            );
                                          }
                                          return (
                                            <div className="text-slate-200 text-[14px] md:text-[16px] leading-relaxed text-left animate-fade-in py-1.5 px-0.5">
                                              <span className="text-[10px] text-emerald-400 font-black block mb-1.5 uppercase tracking-wider select-none">⚖️ 비교표 / 장단점</span>
                                              <div className="text-slate-250 leading-relaxed font-normal">
                                                <LatexRenderer text={parsed.comparison} katexLoaded={katexLoaded} isMarkdown={true} hideTableWrapper={true} />
                                              </div>
                                            </div>
                                          );
                                        })()}

                                        {/* 공학적 의미/한계성 */}
                                        {parsed.significance && (
                                          <div className="text-slate-200 text-[14px] md:text-[16px] leading-relaxed text-left animate-fade-in py-1.5 px-0.5">
                                            <span className="text-[10px] text-rose-400 font-black block mb-1.5 uppercase tracking-wider select-none">⚠️ 공학적 의미 및 한계성</span>
                                            <div className="text-slate-250 leading-relaxed font-semibold">
                                              <LatexRenderer text={parsed.significance} katexLoaded={katexLoaded} isMarkdown={true} />
                                            </div>
                                          </div>
                                        )}

                                        {/* 3. 직관적 의미 */}
                                        {parsed.intuitive && (
                                          <div className="text-slate-355 text-[14px] md:text-[16px] font-medium leading-relaxed text-left py-1.5 px-0.5">
                                            <span className="text-[10px] text-violet-400 font-extrabold block mb-1.5 uppercase tracking-wider select-none">💡 직관적 본질 (비유)</span>
                                            <div className="text-slate-300 leading-relaxed">
                                              <LatexRenderer text={parsed.intuitive} katexLoaded={katexLoaded} isMarkdown={true} />
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  }

                                  // Fallback for old overview text content
                                  return (
                                    <div className="text-slate-300 text-[14px] md:text-[16px] leading-relaxed whitespace-pre-wrap select-text border border-slate-800 bg-slate-950/40 p-4 rounded-xl animate-fade-in markdown-body text-left">
                                      <LatexRenderer text={ov.content} isMarkdown={true} formulaSource="tutor" hideTableWrapper={true} />
                                    </div>
                                  );
                                })()}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

  );
}

export default FormulaOverviewsTab;
