import React, { useEffect, useRef, useState } from 'react';
import { LatexRenderer } from '../LatexRenderer';
import { ChevronDown, ChevronUp, HelpCircle, Lock, RefreshCw, RotateCcw, Search, Trash2, Type, Unlock } from 'lucide-react';

export function FormulaAcronymsTab({
  acronymKeywordInputs,
  activeEditAcronymCell,
  editingAcronymId,
  editingAcronymText,
  editingAcronymValue,
  expandedAcronymIds,
  formulaAcronyms,
  formulaSearchQuery,
  getAcronymRows,
  handleAddAcronymKeyword,
  handleAddAcronymRow,
  handleDeleteAcronymCard,
  handleDeleteAcronymRow,
  handleMoveAcronymRow,
  handleOptimizeAcronym,
  handleRecommendKeywordClick,
  handleRegenerateAcronym,
  handleSaveFormulaAcronyms,
  handleUpdateAcronymRowCell,
  handleUpdateAcronymSentence,
  katexLoaded,
  loadingFormulaAcronyms,
  lockedAcronymIds,
  setAcronymKeywordInputs,
  setActiveEditAcronymCell,
  setEditingAcronymId,
  setEditingAcronymText,
  setEditingAcronymValue,
  setExpandedAcronymIds,
  setFormulaAcronyms,
  setFormulaSearchQuery,
  setLockedAcronymIds,
  setQuizPopupItem,
  setQuizPopupType,
  showNotification
}) {

  return (

(
                    loadingFormulaAcronyms ? (
                      <div className="py-32 flex flex-col items-center justify-center gap-4 text-center animate-fade-in">
                        <RefreshCw className="animate-spin text-rose-500" size={32} />
                        <span className="text-sm font-bold text-white">앞글자 데이터를 로드하는 중...</span>
                      </div>
                    ) : formulaAcronyms.length === 0 ? (
                      <div className="py-24 text-center flex flex-col items-center justify-center gap-4 text-center animate-scale-up">
                        <div className="p-5 bg-slateCustom-950/60 border border-slate-800 text-slate-500 rounded-full flex items-center justify-center">
                          <Type size={32} className="text-slate-500" />
                        </div>
                        <div>
                          <h4 className="text-lg font-bold text-white">저장된 앞글자 암기법이 없습니다</h4>
                          <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto leading-relaxed">
                            중요한 핵심 개념을 앞글자(두문자) 키워드를 사용해 쉽게 암기할 수 있는 공간입니다.
                          </p>
                        </div>
                      </div>
                    ) : formulaAcronyms.filter(ac => {
                      return (ac.title || '').toLowerCase().includes(formulaSearchQuery.toLowerCase()) || 
                             (ac.content || '').toLowerCase().includes(formulaSearchQuery.toLowerCase());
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
                        {formulaAcronyms
                          .filter(ac => {
                            return (ac.title || '').toLowerCase().includes(formulaSearchQuery.toLowerCase()) || 
                                   (ac.content || '').toLowerCase().includes(formulaSearchQuery.toLowerCase());
                          })
                          .map((ac, idx) => {
                            if (ac.isLoading && !ac.content) {
                              return (
                                <div key={ac.id || idx} className="bg-slateCustom-900 border border-slate-800 rounded-2xl p-5 md:p-6 space-y-4 animate-pulse select-none w-full">
                                  <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
                                    <span className="text-[11px] font-black bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded border border-emerald-500/20 shrink-0">
                                      AI
                                    </span>
                                    <h4 className="text-sm font-black text-white flex items-center gap-2">
                                      [{ac.title}] 앞글자 암기법을 생성하는 중...
                                    </h4>
                                  </div>
                                  <div className="flex flex-col items-center justify-center py-6 gap-3">
                                    <RefreshCw className="animate-spin text-emerald-400" size={24} />
                                    <p className="text-[11px] text-slate-400 text-center">
                                      AI 튜터가 최적의 앞글자 단어 조합과 마크다운 비교표를 구성하고 있습니다. 잠시만 기다려 주세요.
                                    </p>
                                  </div>
                                </div>
                              );
                            }
                            const isExpanded = !!expandedAcronymIds[ac.id];
                            const isEditing = editingAcronymId === ac.id;
                            return (
                              <div key={ac.id || idx} className="bg-slateCustom-900 border border-slate-800 rounded-2xl p-5 md:p-6 space-y-4 relative overflow-hidden">

                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
                                  <div className="flex items-start gap-2.5 md:flex-1 min-w-0">
                                    <span className="text-[11px] font-black bg-emerald-950/80 text-emerald-400 px-2.5 py-1 rounded-lg border border-emerald-500/20 shrink-0 select-none">
                                      A{idx + 1}
                                    </span>
                                    <div className="flex-1 min-w-0">
                                      {isEditing ? (
                                        <div className="flex items-center gap-2 w-full">
                                          <input
                                            type="text"
                                            value={editingAcronymText}
                                            onChange={(e) => setEditingAcronymText(e.target.value)}
                                            className="flex-1 bg-slate-950 border border-slate-700 text-white rounded px-2 py-1 text-sm font-bold focus:outline-none focus:border-violet-500"
                                            autoFocus
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                const updated = formulaAcronyms.map(item => item.id === ac.id ? { ...item, title: editingAcronymText } : item);
                                                setFormulaAcronyms(updated);
                                                handleSaveFormulaAcronyms(updated, false);
                                                setEditingAcronymId(null);
                                              } else if (e.key === 'Escape') {
                                                setEditingAcronymId(null);
                                              }
                                            }}
                                          />
                                          <button
                                            onClick={() => {
                                              const updated = formulaAcronyms.map(item => item.id === ac.id ? { ...item, title: editingAcronymText } : item);
                                              setFormulaAcronyms(updated);
                                              handleSaveFormulaAcronyms(updated, false);
                                              setEditingAcronymId(null);
                                            }}
                                            className="px-2 py-1 bg-emerald-600 text-white text-xs font-bold rounded hover:bg-emerald-500 transition-colors shrink-0 cursor-pointer"
                                          >
                                            저장
                                          </button>
                                          <button
                                            onClick={() => setEditingAcronymId(null)}
                                            className="px-2 py-1 bg-slate-800 text-slate-300 border border-slate-700 text-xs font-bold rounded hover:bg-slate-700 transition-colors shrink-0 cursor-pointer"
                                          >
                                            취소
                                          </button>
                                        </div>
                                      ) : (
                                        <div className="flex flex-wrap items-center gap-2 w-full min-w-0">
                                          <span
                                            onClick={() => {
                                              setEditingAcronymId(ac.id);
                                              setEditingAcronymText(ac.title || '');
                                            }}
                                            className="text-[14px] md:text-[16px] font-extrabold text-white leading-snug cursor-pointer hover:text-emerald-400 hover:underline transition-all whitespace-normal break-words max-w-full inline-block"
                                            title="클릭하여 제목 수정"
                                          >
                                            {ac.title}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* Action Buttons Group */}
                                  <div className="flex items-center gap-2 self-end md:self-auto shrink-0 select-none">
                                    {/* 🔒 자물쇠 잠금/잠금해제 버튼 (완전변경 바로 왼쪽) */}
                                    <button
                                      onClick={() => {
                                        setLockedAcronymIds(prev => ({
                                          ...prev,
                                          [ac.id]: !prev[ac.id]
                                        }));
                                      }}
                                      className={`p-1.5 rounded-lg border transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1 shrink-0 ${
                                        lockedAcronymIds[ac.id]
                                          ? "text-amber-400 border-amber-500/40 bg-amber-950/50 hover:bg-amber-900/60 shadow-xs"
                                          : "text-slate-400 border-slate-700/50 bg-slate-800/40 hover:text-slate-200 hover:bg-slate-700/50"
                                      }`}
                                      title={lockedAcronymIds[ac.id] ? "두문자 편집 잠금 상태 (클릭 시 잠금 해제)" : "두문자 편집 가능 상태 (클릭 시 수정 잠금)"}
                                    >
                                      {lockedAcronymIds[ac.id] ? <Lock size={12} className="text-amber-400" /> : <Unlock size={12} className="text-slate-400" />}
                                      <span>{lockedAcronymIds[ac.id] ? "잠김" : "잠금"}</span>
                                    </button>

                                    {/* 완전변경 버튼 */}
                                    <button
                                      onClick={() => {
                                        if (lockedAcronymIds[ac.id]) {
                                          showNotification('두문자가 잠겨 있어 완전변경할 수 없습니다.', 'warning');
                                          return;
                                        }
                                        handleRegenerateAcronym(ac.id);
                                      }}
                                      disabled={ac.isLoading || ac.isOptimizing || lockedAcronymIds[ac.id]}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-amber-400 hover:bg-amber-500/10 hover:border-amber-500/20 border border-slate-700/50 bg-slate-800/40 transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
                                      title="현재 생성된 데이터를 소거하고 AI가 완전 새로 생성합니다"
                                    >
                                      <RotateCcw size={12} className={ac.isLoading ? "animate-spin text-amber-400" : ""} />
                                      <span>완전변경</span>
                                    </button>

                                    {/* 새로고침(재조합) 버튼 */}
                                    <button
                                      onClick={() => {
                                        if (lockedAcronymIds[ac.id]) {
                                          showNotification('두문자가 잠겨 있어 재조합할 수 없습니다.', 'warning');
                                          return;
                                        }
                                        handleOptimizeAcronym(ac.id);
                                      }}
                                      disabled={ac.isOptimizing || lockedAcronymIds[ac.id]}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-cyan-500/10 hover:border-cyan-500/20 border border-slate-700/50 bg-slate-800/40 transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
                                      title="외우기 쉬운 최적의 조합으로 재구성"
                                    >
                                      <RefreshCw size={12} className={ac.isOptimizing ? "animate-spin text-cyan-400" : ""} />
                                      <span>재조합</span>
                                    </button>

                                    {/* 문제출제 팝업 버튼 */}
                                    <button
                                      onClick={() => {
                                        setQuizPopupItem(ac);
                                        setQuizPopupType('acronym');
                                      }}
                                      className="p-1.5 rounded-lg text-cyan-300 hover:text-white hover:bg-cyan-500/20 border border-cyan-500/30 bg-cyan-950/40 transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1 shrink-0 shadow-xs"
                                      title="두문자 퀴즈 문제 출제 및 풀기 (채점)"
                                    >
                                      <HelpCircle size={12} className="text-cyan-400" />
                                      <span>문제출제</span>
                                    </button>

                                    {/* 열기/접기 버튼 */}
                                    <button
                                      onClick={() => {
                                        setExpandedAcronymIds(prev => {
                                          const nextVal = !prev[ac.id];
                                          return nextVal ? { [ac.id]: true } : {};
                                        });
                                      }}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 hover:border-emerald-500/20 border border-slate-700/50 bg-slate-800/40 transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1"
                                      title={isExpanded ? "접기" : "열기"}
                                    >
                                      {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                      <span>{isExpanded ? "접기" : "열기"}</span>
                                    </button>

                                    {/* 삭제 버튼 */}
                                    <button
                                      onClick={() => handleDeleteAcronymCard(ac.id, ac.title)}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-450 hover:bg-rose-500/10 hover:border-rose-500/20 border border-slate-700/50 bg-slate-800/40 transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1"
                                      title="앞글자 삭제"
                                    >
                                      <Trash2 size={12} />
                                      <span>삭제</span>
                                    </button>
                                  </div>
                                </div>

                                {isExpanded && (() => {
                                  const rows = getAcronymRows(ac.content);
                                  if (rows.length === 0) {
                                    return (
                                      <div className="text-slate-350 text-sm leading-relaxed whitespace-pre-wrap select-text border border-slate-800 bg-slate-950/40 p-4 rounded-xl animate-fade-in">
                                        {ac.content}
                                      </div>
                                    );
                                  }
                                  const acronymHeaderMatch = ac.content.match(/^두문자:\s*([^\n]+)/m);
                                  const acronymHeaderText = acronymHeaderMatch ? acronymHeaderMatch[1].trim() : rows.map(r => r.acronym).join('');
                                  const sentenceMatch = ac.content.match(/^연상문장:\s*([^\n]+)/m);
                                  const sentenceText = sentenceMatch ? sentenceMatch[1] : '';

                                  return (
                                    <div className="space-y-3 animate-fade-in">
                                      <div className="flex flex-col md:flex-row md:items-center gap-2.5 w-full">
                                        <div className="text-xs font-black text-emerald-400 bg-emerald-950/40 px-3 py-1.5 rounded-lg border border-emerald-500/20 shrink-0">
                                          두문자 조합: {acronymHeaderText}
                                        </div>
                                        <div className="flex-1 flex items-center gap-2 bg-slate-950/45 border border-slate-800/80 rounded-xl px-3 py-1.5 focus-within:border-emerald-500/40 transition-all">
                                          <span className="text-[11px] font-black text-emerald-400 shrink-0 select-none">💡 연상문장:</span>
                                          <input
                                            type="text"
                                            value={sentenceText}
                                            onChange={(e) => handleUpdateAcronymSentence(ac.id, e.target.value)}
                                            placeholder="예: 동해를 '차단'하기 위해 '배치'했다"
                                            readOnly={lockedAcronymIds[ac.id]}
                                            disabled={lockedAcronymIds[ac.id]}
                                            className="w-full bg-transparent border-0 text-[11px] text-slate-200 focus:outline-none p-0"
                                          />
                                        </div>
                                        {/* 추가 키워드 입력창 */}
                                        <div className="flex items-center gap-1.5 shrink-0 bg-slate-950/45 border border-slate-800/80 rounded-xl px-3 py-1.5 focus-within:border-emerald-500/40 transition-all w-full md:w-56">
                                          <span 
                                            onClick={() => {
                                            if (lockedAcronymIds[ac.id]) return;
                                            handleRecommendKeywordClick(ac);
                                          }}
                                            className="text-[11px] font-black text-emerald-400 shrink-0 select-none cursor-pointer hover:text-emerald-300 active:scale-95 transition-all"
                                            title="클릭하여 추천 키워드 입력 (다시 누르면 다음 단어)"
                                          >
                                            ➕ 키워드 추가:
                                          </span>
                                          <input
                                            type="text"
                                            placeholder="키워드 입력 후 Enter"
                                            value={acronymKeywordInputs[ac.id] || ''}
                                            onChange={(e) => setAcronymKeywordInputs(prev => ({ ...prev, [ac.id]: e.target.value }))}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter' && e.target.value.trim()) {
                                                handleAddAcronymKeyword(ac.id, e.target.value.trim(), ac.title, ac.content);
                                                setAcronymKeywordInputs(prev => ({ ...prev, [ac.id]: '' }));
                                              }
                                            }}
                                            className="w-full bg-transparent border-0 text-[11px] text-slate-200 focus:outline-none p-0 font-bold"
                                          />
                                        </div>
                                      </div>
                                      <div className="overflow-x-auto w-full border border-slate-800 bg-slate-950/40 rounded-xl">
                                        <table className="w-full text-left border-collapse text-[14px] select-text table-fixed min-w-[548px]">
                                          <colgroup>
                                            <col style={{ width: '48px' }} />
                                            <col style={{ width: '380px' }} />
                                            <col style={{ width: '120px' }} />
                                          </colgroup>
                                          <thead>
                                            <tr className="border-b border-slate-800/80 bg-slateCustom-950/60">
                                              <th className="p-2 md:p-2.5 font-black text-slate-200 text-center select-none border-r border-slate-800/80">두</th>
                                              <th className="p-2 md:p-2.5 font-black text-slate-200 select-none border-r border-slate-800/80">내용 (암기단어 : 설명)</th>
                                              <th className="p-2 md:p-2.5 font-black text-slate-200 text-center select-none">
                                                <div className="flex items-center justify-center gap-2">
                                                  <button
                                                    onClick={() => handleAddAcronymRow(ac.id)}
                                                    className="px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[9px] font-black cursor-pointer transition-all active:scale-95 border border-emerald-500/20"
                                                    title="새 암기 행 추가"
                                                  >
                                                    + 행추가
                                                  </button>
                                                  <span>순서 변경</span>
                                                </div>
                                              </th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {rows.map((row, rIdx) => {
                                              const combinedValue = row.word && row.description 
                                                ? `${row.word} : ${row.description}` 
                                                : (row.word || row.description || '');
                                              return (
                                                <tr key={rIdx} className="border-b border-slate-800/80 hover:bg-slate-900/10 transition-colors">
                                                  <td className="p-1 md:p-1.5 text-center border-r border-slate-800/60 align-middle">
                                                    <input
                                                      type="text"
                                                      value={row.acronym}
                                                      onChange={(e) => handleUpdateAcronymRowCell(ac.id, rIdx, 'acronym', e.target.value)}
                                                      className="w-full text-center bg-transparent border-0 text-emerald-400 font-extrabold focus:outline-none focus:ring-0 p-1 text-[14px]"
                                                    />
                                                  </td>
                                                  <td 
                                                    className="p-1 md:p-1.5 border-r border-slate-800/60 align-middle cursor-pointer min-h-[38px]"
                                                    onClick={() => {
                                                      if (lockedAcronymIds[ac.id]) return;
                                                      const isEditingCombined = activeEditAcronymCell && activeEditAcronymCell.acronymId === ac.id && activeEditAcronymCell.rIdx === rIdx && activeEditAcronymCell.type === 'combined';
                                                      if (!isEditingCombined) {
                                                        setActiveEditAcronymCell({ acronymId: ac.id, rIdx, type: 'combined' });
                                                        setEditingAcronymValue(combinedValue);
                                                      }
                                                    }}
                                                  >
                                                    {(() => {
                                                      const isEditingCombined = activeEditAcronymCell && activeEditAcronymCell.acronymId === ac.id && activeEditAcronymCell.rIdx === rIdx && activeEditAcronymCell.type === 'combined';
                                                      return isEditingCombined ? (
                                                        <textarea
                                                          value={editingAcronymValue}
                                                          onChange={(e) => {
                                                            setEditingAcronymValue(e.target.value);
                                                            e.target.style.height = 'auto';
                                                            e.target.style.height = `${e.target.scrollHeight}px`;
                                                          }}
                                                          onBlur={() => {
                                                            handleUpdateAcronymRowCell(ac.id, rIdx, 'combined', editingAcronymValue);
                                                            setActiveEditAcronymCell(null);
                                                          }}
                                                          onKeyDown={(e) => {
                                                            e.stopPropagation();
                                                            if (e.key === 'Escape') {
                                                              setActiveEditAcronymCell(null);
                                                            }
                                                          }}
                                                          ref={(el) => {
                                                            if (el) {
                                                              el.focus();
                                                              el.style.height = 'auto';
                                                              el.style.height = `${el.scrollHeight}px`;
                                                            }
                                                          }}
                                                          rows={1}
                                                          className="w-full bg-slateCustom-950 border border-slate-700 focus:outline-none focus:ring-0 text-slate-200 font-medium text-[14px] md:text-[16px] resize-none overflow-hidden block py-1.5 px-2 rounded-lg"
                                                          placeholder="암기단어 : 설명"
                                                        />
                                                      ) : (
                                                        <div className="w-full py-1.5 px-2 text-slate-200 font-medium text-[14px] md:text-[16px] text-left hover:bg-slate-800/40 rounded transition-colors">
                                                          {combinedValue ? (
                                                            <LatexRenderer text={combinedValue} katexLoaded={katexLoaded} isMarkdown={true} />
                                                          ) : (
                                                            <span className="text-slate-500 italic">암기단어 : 설명</span>
                                                          )}
                                                        </div>
                                                      );
                                                    })()}
                                                  </td>
                                                  <td className="p-2 md:p-2.5 text-center select-none align-middle">
                                                    <div className="flex items-center justify-center gap-1">
                                                      <button
                                                        onClick={() => handleMoveAcronymRow(ac.id, rIdx, 'up')}
                                                        disabled={rIdx === 0}
                                                        className="p-1 rounded bg-slate-800/60 hover:bg-slate-700/80 text-slate-300 hover:text-emerald-400 disabled:opacity-20 disabled:hover:text-slate-300 disabled:cursor-not-allowed cursor-pointer transition-all border border-slate-700/50"
                                                        title="위로 이동"
                                                      >
                                                        ▲
                                                      </button>
                                                      <button
                                                        onClick={() => handleMoveAcronymRow(ac.id, rIdx, 'down')}
                                                        disabled={rIdx === rows.length - 1}
                                                        className="p-1 rounded bg-slate-800/60 hover:bg-slate-700/80 text-slate-300 hover:text-emerald-400 disabled:opacity-20 disabled:hover:text-slate-300 disabled:cursor-not-allowed cursor-pointer transition-all border border-slate-700/50"
                                                        title="아래로 이동"
                                                      >
                                                        ▼
                                                      </button>
                                                      <button
                                                        onClick={() => handleDeleteAcronymRow(ac.id, rIdx)}
                                                        className="p-1 rounded bg-slate-800/60 hover:bg-rose-950/75 text-slate-400 hover:text-rose-450 cursor-pointer transition-all border border-slate-700/50 hover:border-rose-500/20"
                                                        title="행 삭제"
                                                      >
                                                        <Trash2 size={11} />
                                                      </button>
                                                    </div>
                                                  </td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  );
                                })()}
                              </div>
                            );
                          })}
                      </div>
                    )
)

  );
}

export default FormulaAcronymsTab;
