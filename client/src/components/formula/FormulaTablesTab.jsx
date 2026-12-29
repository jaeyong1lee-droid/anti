import React, { useEffect, useRef, useState } from 'react';
import { parseHtmlTable, rebuildTableHtml } from '../../utils/tableParsers';
import { LatexRenderer } from '../LatexRenderer';
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, HelpCircle, Lock, RefreshCw, Search, Trash2, Unlock } from 'lucide-react';

export function FormulaTablesTab({
  activeEditCell,
  editingCellValue,
  editingTableIdx,
  editingTableText,
  expandedTableIds,
  formulaSearchQuery,
  formulaTables,
  handleAddColumn,
  handleAddRow,
  handleDeleteColumn,
  handleMoveColumn,
  handleMoveRow,
  handleRegenerateTable,
  handleSaveFormulaTables,
  katexLoaded,
  loadingFormulaTables,
  lockedTableIds,
  setActiveEditCell,
  setEditingCellValue,
  setEditingTableIdx,
  setEditingTableText,
  setExpandedTableIds,
  setFormulaSearchQuery,
  setFormulaTables,
  setLockedTableIds,
  setQuizPopupItem,
  setQuizPopupType,
  showNotification,
  tableRegeneratingIds
}) {

  return (

(
                    loadingFormulaTables ? (
                      <div className="py-32 flex flex-col items-center justify-center gap-4 text-center animate-fade-in">
                        <RefreshCw className="animate-spin text-rose-500" size={32} />
                        <span className="text-sm font-bold text-white">표 데이터를 로드하는 중...</span>
                      </div>
                    ) : formulaTables.length === 0 ? (
                      <div className="py-24 text-center flex flex-col items-center justify-center gap-4 text-center animate-scale-up">
                        <div className="p-5 bg-slateCustom-950/60 border border-slate-800 text-slate-500 rounded-full flex items-center justify-center">
                          <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-slate-500"><path d="M3 3h18v18H3Z"></path><path d="M21 9H3"></path><path d="M21 15H3"></path><path d="M12 3v18"></path></svg>
                        </div>
                        <div>
                          <h4 className="text-lg font-bold text-white">저장된 표가 없습니다</h4>
                          <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto leading-relaxed">
                            AI 튜터의 답변 중 유용한 비교표를 마크다운 표 우측 상단의 <strong>[표 내보내기]</strong> 버튼을 눌러 여기에 보관할 수 있습니다.
                          </p>
                        </div>
                      </div>
                    ) : formulaTables.filter(t => {
                      const query = formulaSearchQuery.toLowerCase();
                      return (t.title || '').toLowerCase().includes(query) ||
                             (t.html || '').toLowerCase().includes(query);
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
                      <div className="w-full bg-slateCustom-900 border border-slate-800 rounded-2xl divide-y divide-slate-800/80 overflow-hidden animate-fade-in">
                        {formulaTables
                          .filter(t => {
                            const query = formulaSearchQuery.toLowerCase();
                            return (t.title || '').toLowerCase().includes(query) ||
                                   (t.html || '').toLowerCase().includes(query);
                          })
                          .map((t) => {
                            const idx = formulaTables.indexOf(t);
                            const isExpanded = !!expandedTableIds[t.id];
                            return (
                              <div key={t.id} className="px-2.5 py-4 sm:p-5 md:p-6 space-y-4 w-full">
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
                                  <div className="flex items-start gap-2.5 md:flex-1 min-w-0">
                                    {/* T 번호 배지 */}
                                    <span className="text-[11px] font-black bg-violet-950/80 text-violet-400 px-2.5 py-1 rounded-lg border border-violet-500/20 shrink-0 select-none">
                                      T{idx + 1}
                                    </span>

                                    {/* Title & Editor */}
                                    <div className="flex-grow min-w-0">
                                      {editingTableIdx === idx ? (
                                        <div className="flex items-center gap-2 w-full">
                                          <input
                                            type="text"
                                            value={editingTableText}
                                            onChange={(e) => setEditingTableText(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                const trimmed = editingTableText.trim();
                                                if (trimmed) {
                                                  const updated = formulaTables.map((item, i) => i === idx ? { ...item, title: trimmed } : item);
                                                  setFormulaTables(updated);
                                                  handleSaveFormulaTables(updated, false);
                                                  setEditingTableIdx(null);
                                                  showNotification('표 제목이 저장되었습니다.', 'success');
                                                }
                                              } else if (e.key === 'Escape') {
                                                setEditingTableIdx(null);
                                              }
                                            }}
                                            className="bg-slateCustom-950 border border-slate-700 text-white text-[16px] font-bold rounded-lg px-2.5 py-1 focus:outline-none focus:border-rose-500 w-full max-w-[360px]"
                                            autoFocus
                                          />
                                          <button
                                            onClick={() => {
                                              const trimmed = editingTableText.trim();
                                              if (trimmed) {
                                                const updated = formulaTables.map((item, i) => i === idx ? { ...item, title: trimmed } : item);
                                                setFormulaTables(updated);
                                                handleSaveFormulaTables(updated, false);
                                                setEditingTableIdx(null);
                                                showNotification('표 제목이 저장되었습니다.', 'success');
                                              }
                                            }}
                                            className="px-2 py-1 bg-emerald-900/60 text-emerald-300 border border-emerald-500/30 text-xs font-bold rounded hover:bg-emerald-800/60 transition-colors shrink-0 cursor-pointer"
                                          >
                                            저장
                                          </button>
                                          <button
                                            onClick={() => setEditingTableIdx(null)}
                                            className="px-2 py-1 bg-slate-800 text-slate-300 border border-slate-700 text-xs font-bold rounded hover:bg-slate-700 transition-colors shrink-0 cursor-pointer"
                                          >
                                            취소
                                          </button>
                                        </div>
                                      ) : (
                                        <div className="flex flex-wrap items-center gap-2 w-full min-w-0">
                                          <span
                                            onDoubleClick={() => {
                                              setEditingTableIdx(idx);
                                              setEditingTableText(t.title || '');
                                            }}
                                            className="text-[14px] md:text-[16px] font-extrabold text-white leading-snug cursor-pointer hover:text-violet-400 hover:underline transition-all whitespace-normal break-words max-w-full inline-block"
                                          >
                                            {t.title}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* Action Buttons Group */}
                                  <div className="flex items-center gap-2 self-end md:self-auto shrink-0 select-none">
                                    {/* 행/열 추가 버튼 (잠금 해제 상태에서만 표시, 잠금버튼 왼쪽) */}
                                    {isExpanded && !lockedTableIds[t.id] && (
                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            e.preventDefault();
                                            const parsed = parseHtmlTable(t.html);
                                            handleAddRow(t.id, parsed);
                                          }}
                                          className="px-1.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] sm:text-[11px] font-black cursor-pointer transition-all active:scale-95 border border-emerald-500/30 shadow-sm flex items-center gap-0.5"
                                          title="행 추가 (아래에 빈 행 1줄을 만듭니다)"
                                        >
                                          + 행 추가
                                        </button>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            e.preventDefault();
                                            const parsed = parseHtmlTable(t.html);
                                            handleAddColumn(t.id, parsed);
                                          }}
                                          className="px-1.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[10px] sm:text-[11px] font-black cursor-pointer transition-all active:scale-95 border border-sky-500/30 shadow-sm flex items-center gap-0.5"
                                          title="열 추가 (우측에 새 열 1개를 만듭니다)"
                                        >
                                          + 열 추가
                                        </button>
                                      </div>
                                    )}

                                    {/* 🔒 자물쇠 잠금/잠금해제 버튼 (AI 재작성 바로 왼쪽) */}
                                    {isExpanded && (
                                      <button
                                        onClick={() => {
                                          setLockedTableIds(prev => ({
                                            ...prev,
                                            [t.id]: !prev[t.id]
                                          }));
                                        }}
                                        className={`p-1.5 rounded-lg border transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1 shrink-0 ${
                                          lockedTableIds[t.id]
                                            ? "text-amber-400 border-amber-500/40 bg-amber-950/50 hover:bg-amber-900/60 shadow-xs"
                                            : "text-slate-400 border-slate-700/50 bg-slate-800/40 hover:text-slate-200 hover:bg-slate-700/50"
                                        }`}
                                        title={lockedTableIds[t.id] ? "표 편집 잠금 상태 (클릭 시 잠금 해제)" : "표 편집 가능 상태 (클릭 시 수정 잠금)"}
                                      >
                                        {lockedTableIds[t.id] ? <Lock size={12} className="text-amber-400" /> : <Unlock size={12} className="text-slate-400" />}
                                        <span>{lockedTableIds[t.id] ? "잠김" : "잠금"}</span>
                                      </button>
                                    )}

                                    {/* 새로고침 버튼 */}
                                    {isExpanded && (
                                      <button
                                        onClick={() => {
                                          if (lockedTableIds[t.id]) {
                                            showNotification('표가 잠겨 있어 재작성할 수 없습니다.', 'warning');
                                            return;
                                          }
                                          handleRegenerateTable(t.id);
                                        }}
                                        disabled={tableRegeneratingIds[t.id] || lockedTableIds[t.id]}
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 hover:border-emerald-500/20 border border-slate-700/50 bg-slate-800/40 transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1 disabled:opacity-50 disabled:pointer-events-none"
                                        title="AI 표 내용 재작성"
                                      >
                                        <RefreshCw size={12} className={tableRegeneratingIds[t.id] ? "animate-spin text-emerald-400" : ""} />
                                        <span>AI 재작성</span>
                                      </button>
                                    )}

                                    {/* 문제출제 팝업 버튼 */}
                                    <button
                                      onClick={() => {
                                        setQuizPopupItem(t);
                                        setQuizPopupType('table');
                                      }}
                                      className="p-1.5 rounded-lg text-violet-300 hover:text-white hover:bg-violet-500/20 border border-violet-500/30 bg-violet-950/40 transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1 shrink-0 shadow-xs"
                                      title="비교표 퀴즈 문제 출제 및 풀기 (채점)"
                                    >
                                      <HelpCircle size={12} className="text-violet-400" />
                                      <span>문제출제</span>
                                    </button>

                                    {/* 열기/접기 버튼 */}
                                    <button
                                      onClick={() => {
                                        setExpandedTableIds(prev => {
                                          const nextVal = !prev[t.id];
                                          return nextVal ? { [t.id]: true } : {};
                                        });
                                      }}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-violet-400 hover:bg-violet-500/10 hover:border-violet-500/20 border border-slate-700/50 bg-slate-800/40 transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1"
                                      title={isExpanded ? "접기" : "열기"}
                                    >
                                      {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                      <span>{isExpanded ? "접기" : "열기"}</span>
                                    </button>

                                    {/* 삭제 버튼 */}
                                    <button
                                      onClick={() => {
                                        if (window.confirm(`[${t.title}] 표를 필수암기 리스트에서 삭제하시겠습니까?`)) {
                                          const updated = formulaTables.filter(x => x.id !== t.id);
                                          setFormulaTables(updated);
                                          handleSaveFormulaTables(updated, false);
                                          showNotification(`[${t.title}] 표가 삭제되었습니다.`, 'info');
                                        }
                                      }}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-450 hover:bg-rose-500/10 hover:border-rose-500/20 border border-slate-700/50 bg-slate-800/40 transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1"
                                      title="표 삭제"
                                    >
                                      <Trash2 size={12} />
                                      <span>삭제</span>
                                    </button>
                                  </div>
                                </div>

                                {isExpanded && (
                                  <div className="table-quiz-container overflow-x-auto rounded-xl border border-white/20 bg-slate-950/40 p-0 select-text animate-fade-in relative min-h-[150px]">

                                    {(() => {
                                      const parsed = parseHtmlTable(t.html);
                                      return (
                                        <table className="table-quiz-table w-full table-auto text-center border-collapse text-[14px] md:text-[16px] min-w-full">
                                          <thead>
                                            <tr className="bg-slate-900/80 text-slate-355 border-b border-white/20">
                                              {parsed.headers.map((h, hIdx) => {
                                                const isEditing = activeEditCell && activeEditCell.tableId === t.id && activeEditCell.type === 'header' && activeEditCell.colIdx === hIdx;
                                                return (
                                                  <th 
                                                    key={hIdx} 
                                                    className={`relative p-1.5 border-r border-white/20 last:border-r-0 align-middle ${lockedTableIds[t.id] ? 'cursor-text' : 'cursor-pointer'} min-w-[90px] ${(hIdx > 0 && (!h || !h.trim())) ? 'bg-white/[0.05]' : ''}`}
                                                    onClick={() => {
                                                      if (lockedTableIds[t.id]) return;
                                                      if (!isEditing) {
                                                        setActiveEditCell({ tableId: t.id, type: 'header', colIdx: hIdx });
                                                        setEditingCellValue(h);
                                                      }
                                                    }}
                                                  >
                                                    {lockedTableIds[t.id] && (
                                                      <div 
                                                        className="markdown-table-resize-handle" 
                                                        title="더블클릭: 자동 너비 맞춤(1열은 등간격 배분) / 드래그: 너비 조절"
                                                        onDoubleClick={(e) => {
                                                          if(window.__handleTableColumnDoubleClick) { 
                                                            window.__handleTableColumnDoubleClick(e, e.currentTarget, hIdx);
                                                          }
                                                        }}
                                                        onMouseDown={(e) => {
                                                          if(window.__startMarkdownTableResize) { 
                                                            window.__startMarkdownTableResize(e, e.currentTarget, hIdx, false);
                                                          }
                                                        }}
                                                        onTouchStart={(e) => {
                                                          if(window.__startMarkdownTableResize) { 
                                                            window.__startMarkdownTableResize(e, e.currentTarget, hIdx, true);
                                                          }
                                                        }}
                                                      ></div>
                                                    )}
                                                    {isEditing ? (
                                                      <textarea
                                                        value={editingCellValue}
                                                        onChange={(e) => {
                                                          setEditingCellValue(e.target.value);
                                                          e.target.style.height = 'auto';
                                                          e.target.style.height = `${e.target.scrollHeight}px`;
                                                        }}
                                                        onBlur={() => {
                                                          const updatedHeaders = parsed.headers.map((hdr, idx) => idx === hIdx ? editingCellValue : hdr);
                                                          const newHtml = rebuildTableHtml(updatedHeaders, parsed.rows);
                                                          const updatedTables = formulaTables.map(item => item.id === t.id ? { ...item, html: newHtml } : item);
                                                          setFormulaTables(updatedTables);
                                                          handleSaveFormulaTables(updatedTables, false);
                                                          setActiveEditCell(null);
                                                        }}
                                                        onKeyDown={(e) => {
                                                          if (e.key === 'Enter' && !e.shiftKey) {
                                                            e.preventDefault();
                                                            const updatedHeaders = parsed.headers.map((hdr, idx) => idx === hIdx ? editingCellValue : hdr);
                                                            const newHtml = rebuildTableHtml(updatedHeaders, parsed.rows);
                                                            const updatedTables = formulaTables.map(item => item.id === t.id ? { ...item, html: newHtml } : item);
                                                            setFormulaTables(updatedTables);
                                                            handleSaveFormulaTables(updatedTables, false);
                                                            setActiveEditCell(null);
                                                          }
                                                        }}
                                                        className="w-full text-center bg-transparent border-0 border-none outline-none focus:outline-none focus:ring-0 text-slate-200 font-black p-0 text-[14px] md:text-[16px] resize-none block align-middle overflow-hidden"
                                                        rows={1}
                                                        ref={(el) => {
                                                          if (el) {
                                                            if (!el.dataset.focused) {
                                                              el.dataset.focused = 'true';
                                                              el.focus();
                                                              const len = el.value.length;
                                                              el.setSelectionRange(len, len);
                                                            }
                                                            el.style.height = 'auto';
                                                            el.style.height = `${el.scrollHeight}px`;
                                                          }
                                                        }}
                                                      />
                                                    ) : (
                                                      <div className="inline-flex items-center justify-center gap-1.5 flex-wrap">
                                                         <span className="text-[14px] md:text-[16px] text-slate-200 font-black select-text">
                                                           <LatexRenderer text={h} katexLoaded={katexLoaded} className="inline" />
                                                         </span>
                                                         <div className="flex items-center gap-1 select-none shrink-0" onClick={(e) => e.stopPropagation()}>
                                                           {hIdx > 1 && (
                                                             <button 
                                                               onClick={(e) => { e.stopPropagation(); handleMoveColumn(t.id, hIdx, 'left'); }} 
                                                               className="p-0.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white border-none bg-transparent cursor-pointer flex items-center justify-center"
                                                               title="왼쪽으로 이동"
                                                             >
                                                               <ChevronLeft size={11} />
                                                             </button>
                                                           )}
                                                           {hIdx < parsed.headers.length - 1 && (
                                                             <button 
                                                               onClick={(e) => { e.stopPropagation(); handleMoveColumn(t.id, hIdx, 'right'); }} 
                                                               className="p-0.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white border-none bg-transparent cursor-pointer flex items-center justify-center"
                                                               title="오른쪽으로 이동"
                                                             >
                                                               <ChevronRight size={11} />
                                                             </button>
                                                           )}
                                                           {hIdx > 0 && (
                                                             <button 
                                                               onClick={(e) => { 
                                                                 e.stopPropagation(); 
                                                                 if (window.confirm('이 열을 삭제하시겠습니까?')) {
                                                                   handleDeleteColumn(t.id, hIdx);
                                                                 }
                                                                }} 
                                                               className="p-0.5 rounded hover:bg-rose-500/10 text-rose-450 hover:text-rose-350 border-none bg-transparent cursor-pointer flex items-center justify-center"
                                                               title="열 삭제"
                                                             >
                                                               <Trash2 size={11} />
                                                             </button>
                                                           )}
                                                         </div>
                                                       </div>
                                                    )}
                                                  </th>
                                                );
                                              })}
                                              <th className="p-2 md:p-2.5 font-black text-rose-400 w-24 select-none align-middle">
                                                <span>삭제</span>
                                              </th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {parsed.rows.map((row, rIdx) => (
                                              <tr key={rIdx} className="border-b border-white/20 last:border-b-0 hover:bg-slate-900/10 transition-colors">
                                                {row.map((cell, cIdx) => {
                                                  const isEditing = activeEditCell && activeEditCell.tableId === t.id && activeEditCell.type === 'cell' && activeEditCell.rIdx === rIdx && activeEditCell.colIdx === cIdx;
                                                  return (
                                                    <td 
                                                      key={cIdx} 
                                                      className={`p-1 border-r border-white/20 last:border-r-0 align-middle cursor-pointer min-w-[100px] ${(!cell || !cell.trim()) ? 'bg-white/[0.05]' : ''}`}
                                                      onClick={() => {
                                                         if (lockedTableIds[t.id]) return;
                                                         if (!isEditing) {
                                                           setActiveEditCell({ tableId: t.id, type: 'cell', rIdx, colIdx: cIdx });
                                                          setEditingCellValue(cell);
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
                                                            const updatedRows = parsed.rows.map((rowVal, rIdx2) => 
                                                              rIdx2 === rIdx 
                                                                ? rowVal.map((cellVal, cIdx2) => cIdx2 === cIdx ? editingCellValue : cellVal)
                                                                : rowVal
                                                            );
                                                            const newHtml = rebuildTableHtml(parsed.headers, updatedRows);
                                                            const updatedTables = formulaTables.map(item => item.id === t.id ? { ...item, html: newHtml } : item);
                                                            setFormulaTables(updatedTables);
                                                            handleSaveFormulaTables(updatedTables, false);
                                                            setActiveEditCell(null);
                                                          }}
                                                          onKeyDown={(e) => {
                                                            if (e.key === 'Enter' && !e.shiftKey) {
                                                              e.preventDefault();
                                                              const updatedRows = parsed.rows.map((rowVal, rIdx2) => 
                                                                rIdx2 === rIdx 
                                                                  ? rowVal.map((cellVal, cIdx2) => cIdx2 === cIdx ? editingCellValue : cellVal)
                                                                  : rowVal
                                                              );
                                                              const newHtml = rebuildTableHtml(parsed.headers, updatedRows);
                                                              const updatedTables = formulaTables.map(item => item.id === t.id ? { ...item, html: newHtml } : item);
                                                              setFormulaTables(updatedTables);
                                                              handleSaveFormulaTables(updatedTables, false);
                                                              setActiveEditCell(null);
                                                            }
                                                          }}
                                                          className="w-full text-center bg-transparent border-0 border-none outline-none focus:outline-none focus:ring-0 text-slate-200 font-semibold p-0 text-[14px] md:text-[16px] resize-none block align-middle overflow-hidden"
                                                          rows={1}
                                                          ref={(el) => {
                                                            if (el) {
                                                              if (!el.dataset.focused) {
                                                                el.dataset.focused = 'true';
                                                                el.focus();
                                                                const len = el.value.length;
                                                                el.setSelectionRange(len, len);
                                                              }
                                                              el.style.height = 'auto';
                                                              el.style.height = `${el.scrollHeight}px`;
                                                            }
                                                          }}
                                                        />
                                                      ) : (
                                                        <div className="w-full text-center p-1 text-[14px] md:text-[16px] text-slate-200 font-semibold select-text">
                                                          <LatexRenderer text={cell} katexLoaded={katexLoaded} className="inline" />
                                                        </div>
                                                      )}
                                                    </td>
                                                  );
                                                })}
                                                <td className="p-2 md:p-2.5 text-center align-middle w-24 select-none">
                                                  <div className="flex items-center justify-center gap-1 mx-auto">
                                                    <button
                                                      onClick={() => handleMoveRow(t.id, rIdx, 'up')}
                                                      disabled={rIdx === 0}
                                                      className="p-1 rounded bg-slate-850 hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer disabled:opacity-30 disabled:pointer-events-none transition-all border border-slate-700/50 flex items-center justify-center"
                                                      title="위로 이동"
                                                    >
                                                      <ArrowUp size={11} />
                                                    </button>
                                                    <button
                                                      onClick={() => handleMoveRow(t.id, rIdx, 'down')}
                                                      disabled={rIdx === parsed.rows.length - 1}
                                                      className="p-1 rounded bg-slate-850 hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer disabled:opacity-30 disabled:pointer-events-none transition-all border border-slate-700/50 flex items-center justify-center"
                                                      title="아래로 이동"
                                                    >
                                                      <ArrowDown size={11} />
                                                    </button>
                                                    <button
                                                      onClick={() => {
                                                        if (window.confirm('이 행을 삭제하시겠습니까?')) {
                                                          const updatedRows = parsed.rows.filter((_, idx) => idx !== rIdx);
                                                          const newHtml = rebuildTableHtml(parsed.headers, updatedRows);
                                                          const updatedTables = formulaTables.map(item => item.id === t.id ? { ...item, html: newHtml } : item);
                                                          setFormulaTables(updatedTables);
                                                          handleSaveFormulaTables(updatedTables, false);
                                                          showNotification('행이 삭제되었습니다.', 'info');
                                                        }
                                                      }}
                                                      className="p-1 rounded bg-slate-850 hover:bg-rose-950/75 text-slate-400 hover:text-rose-455 cursor-pointer transition-all border border-slate-700/50 hover:border-rose-500/20 flex items-center justify-center"
                                                      title="행 삭제"
                                                    >
                                                      <Trash2 size={11} />
                                                    </button>
                                                  </div>
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      );
                                    })()}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                      </div>
                    )
)

  );
}

export default FormulaTablesTab;
