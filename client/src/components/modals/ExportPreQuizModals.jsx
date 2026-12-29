import React, { useEffect, useRef, useState } from 'react';
import { API_BASE } from '../../utils/config';
import { parseHtmlTable, parseOverviewContent } from '../../utils/tableParsers';
import { LatexRenderer } from '../LatexRenderer';
import { Image, RefreshCw, Type, X } from 'lucide-react';

export function ExportPreQuizModals({
  acronymConfirmTarget,
  acronymPromptCount,
  acronymPromptImage,
  acronymPromptTopic,
  acronymRecommendations,
  activeAnswerPopupData,
  formulaAcronyms,
  getAcronymRows,
  handleAcronymClipboardRead,
  handleAcronymPaste,
  handleAnswerPopupMoveStart,
  handleConfirmAcronymExport,
  handleConfirmTableExport,
  handleGenerateAcronymSubmit,
  handleGeneratorPopupMoveStart,
  isAcronymRecommending,
  isDesktop,
  katexLoaded,
  setAcronymConfirmTarget,
  setAcronymPromptCount,
  setAcronymPromptImage,
  setAcronymPromptTopic,
  setAcronymRecommendations,
  setActiveAnswerPopupData,
  setIsAcronymRecommending,
  setShowAcronymPromptModal,
  setTableConfirmTarget,
  showAcronymPromptModal,
  tableConfirmTarget
}) {

  return (
    <>
      {/* Table Export Confirmation Modal */}
      {tableConfirmTarget && (
        <div className="fixed inset-0 bg-slateCustom-950/80 backdrop-blur-sm z-[200150] flex items-center justify-center p-4 animate-fade-in select-none">
          <div className="bg-slateCustom-900 border border-white/20 rounded-3xl p-6 max-w-md w-full space-y-4 shadow-[0_20px_50px_rgba(0,0,0,0.6)] animate-scale-up">
            <div className="flex items-center gap-3 text-rose-400">
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3h18v18H3Z"></path><path d="M21 9H3"></path><path d="M21 15H3"></path><path d="M12 3v18"></path></svg>
              <h3 className="text-lg font-black text-white">필수암기 표로 내보내기</h3>
            </div>
            
            <p className="text-xs text-slate-400 leading-relaxed">
              이 비교표를 필수암기(구 필수공식) '표' 서브 탭으로 저장하여 언제든 간편하게 복습하실 수 있습니다. 저장할 표의 제목을 지정해 주세요.
            </p>

            {tableConfirmTarget.isLoading ? (
              <div className="flex flex-col items-center justify-center py-8 space-y-4 animate-pulse">
                <RefreshCw className="animate-spin text-rose-500" size={28} />
                <div className="space-y-1 text-center">
                  <p className="text-sm font-black text-white">AI가 표 제목과 내용을 정제하는 중...</p>
                  <p className="text-[10px] text-slate-400 font-bold leading-relaxed">
                    실시간 AI 튜터창의 대화 맥락과 주제를 분석하여<br />
                    표의 명칭을 명확히 하고, 내용을 최적화하고 있습니다.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400">표 제목</label>
                  <input
                    type="text"
                    value={tableConfirmTarget.title}
                    onChange={(e) => setTableConfirmTarget(prev => ({ ...prev, title: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-700/60 focus:border-rose-500 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none transition-all font-bold"
                    placeholder="비교표 제목을 입력하세요"
                  />
                  <p className="text-[9px] text-emerald-450 font-bold flex items-center gap-1 select-none">
                    ✨ AI가 실시간 튜터 대화 맥락에 기반해 표 제목과 내용을 최적화했습니다.
                  </p>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    onClick={() => setTableConfirmTarget(null)}
                    className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-350 font-black rounded-xl text-xs transition-all border border-slate-700/60 cursor-pointer active:scale-95"
                  >
                    취소
                  </button>
                  <button
                    onClick={handleConfirmTableExport}
                    className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-black rounded-xl text-xs transition-all cursor-pointer active:scale-95 shadow-md shadow-rose-600/20 border border-rose-500/30"
                  >
                    내보내기
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Acronym Export Confirmation Modal */}
      {acronymConfirmTarget && (
        <div className="fixed inset-0 bg-slateCustom-950/80 backdrop-blur-sm z-[200150] flex items-center justify-center p-4 animate-fade-in select-none">
          <div className="bg-slateCustom-900 border border-white/20 rounded-3xl p-6 max-w-md w-full space-y-4 shadow-[0_20px_50px_rgba(0,0,0,0.6)] animate-scale-up">
            <div className="flex items-center gap-3 text-emerald-400">
              <Type size={24} />
              <h3 className="text-lg font-black text-white">앞글자 암기법 내보내기</h3>
            </div>
            
            <p className="text-xs text-slate-400 leading-relaxed">
              이 앞글자 암기법을 필수암기 '앞글자' 서브 탭으로 저장하여 언제든 복습하실 수 있습니다. 저장할 앞글자의 제목을 지정해 주세요.
            </p>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-slate-400">암기법 제목</label>
              <input
                type="text"
                value={acronymConfirmTarget.title}
                onChange={(e) => setAcronymConfirmTarget(prev => ({ ...prev, title: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-700/60 focus:border-emerald-500 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none transition-all font-bold"
                placeholder="암기법 제목을 입력하세요"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setAcronymConfirmTarget(null)}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-black rounded-xl text-xs transition-all border border-slate-700/60 cursor-pointer active:scale-95"
              >
                취소
              </button>
              <button
                onClick={handleConfirmAcronymExport}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-black rounded-xl text-xs transition-all cursor-pointer active:scale-95 shadow-md shadow-emerald-600/20 border border-emerald-500/30"
              >
                내보내기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Acronym Prompt Modal */}
      {showAcronymPromptModal && (
        <div 
          id="acronym-prompt-popup"
          style={isDesktop ? {
            position: 'fixed',
            left: 'var(--generator-popup-x, 50%)',
            top: 'var(--generator-popup-y, 50%)',
            transform: 'translate(0, 0)',
            zIndex: 99999,
            width: '24rem',
          } : {
            position: 'fixed',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 99999,
            width: 'calc(100% - 32px)',
            maxWidth: '384px',
          }}
          className="bg-slate-900/95 border border-white/20 rounded-3xl p-6 space-y-5 shadow-[0_20px_50px_rgba(0,0,0,0.6)] glassmorphism animate-scale-up text-left select-text"
          onPaste={handleAcronymPaste}
        >
          <div 
            onMouseDown={isDesktop ? handleGeneratorPopupMoveStart : undefined}
            onTouchStart={isDesktop ? handleGeneratorPopupMoveStart : undefined}
            className="flex items-center justify-between border-b border-slate-800 pb-3 cursor-grab active:cursor-grabbing select-none"
          >
              <h3 className="text-sm font-black text-emerald-400 flex items-center gap-2">
                <span className="px-1.5 py-0.5 bg-emerald-500/10 rounded text-[10px] font-black">AI</span>
                앞글자(두문자) 암기법 생성기
              </h3>
              <div className="flex items-center gap-2">
                <div className="w-px h-4 bg-slate-700 mx-1"></div>
                <button 
                  onClick={() => setShowAcronymPromptModal(false)}
                  className="text-slate-400 hover:text-white transition-colors cursor-pointer p-1.5 hover:bg-slate-800 rounded-lg"
                >
                  <X size={16} />
                </button>
              </div>
          </div>
          
          <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-400">암기 토픽 제목</label>
                <input
                  type="text"
                  placeholder="예: 흙의 동해 방지대책, 지반조사 단계 등"
                  value={acronymPromptTopic}
                  onChange={(e) => setAcronymPromptTopic(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && acronymPromptTopic.trim()) {
                      handleGenerateAcronymSubmit();
                    }
                  }}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/30 transition-all font-bold"
                  autoFocus
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-400">만들어야 되는 문장 수 (암기 항목 수)</label>
                <input
                  type="number"
                  min="1"
                  max="15"
                  placeholder="예: 4"
                  value={acronymPromptCount}
                  onChange={(e) => setAcronymPromptCount(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && acronymPromptTopic.trim()) {
                      handleGenerateAcronymSubmit();
                    }
                  }}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/30 transition-all font-bold"
                />
              </div>

              {/* 스크린샷 첨부 영역 */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-400">참고 스크린샷 (선택)</label>
                {acronymPromptImage ? (
                  <div className="relative w-full h-24 bg-slate-950 border border-slate-800 rounded-xl overflow-hidden group">
                    <img src={acronymPromptImage.preview} alt="첨부된 이미지" className="w-full h-full object-contain" />
                    <button 
                      onClick={() => setAcronymPromptImage(null)}
                      className="absolute top-1.5 right-1.5 p-1.5 bg-rose-500/80 text-white rounded-lg hover:bg-rose-500 transition-colors opacity-0 group-hover:opacity-100"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <div 
                    tabIndex={0}
                    onDoubleClick={handleAcronymClipboardRead}
                    className="w-full h-16 bg-slate-950/50 border border-dashed border-slate-700 focus:border-emerald-500/50 hover:border-emerald-500/50 rounded-xl flex flex-col items-center justify-center cursor-pointer transition-colors text-slate-500 hover:text-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-500/30"
                  >
                    <div className="flex items-center gap-2">
                      <Image size={16} />
                      <span className="text-[11px] font-bold">더블클릭 또는 <kbd className="bg-slate-800 px-1.5 py-0.5 rounded text-[10px] mx-0.5 font-sans border border-slate-700">Ctrl + V</kbd>로 붙여넣기</span>
                    </div>
                  </div>
                )}
              </div>

              {/* 추천 단어 영역 */}
              <div className="space-y-2 pt-1 border-t border-slate-800/40">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black text-slate-400">💡 토질및기초기술사 추천 키워드</span>
                  <button
                    type="button"
                    disabled={isAcronymRecommending}
                    onClick={async () => {
                      if (isAcronymRecommending) return;
                      setIsAcronymRecommending(true);
                      try {
                        const res = await fetch(`${API_BASE}/api/recommend-topics`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            type: 'acronym',
                            existingTitles: formulaAcronyms.map(ac => ac.title)
                          })
                        });
                        const data = await res.json();
                        if (data.success && Array.isArray(data.recommendations)) {
                          setAcronymRecommendations(data.recommendations);
                        }
                      } catch (e) {
                        console.warn('Failed to fetch acronym recommendations:', e);
                      } finally {
                        setIsAcronymRecommending(false);
                      }
                    }}
                    className="text-[10px] text-emerald-400 hover:underline cursor-pointer font-bold disabled:opacity-50"
                  >
                    {isAcronymRecommending ? '추천 단어 생성 중...' : '토픽 추천 받기'}
                  </button>
                </div>
                {acronymRecommendations.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {acronymRecommendations.map((rec, rIdx) => (
                      <button
                        key={rIdx}
                        type="button"
                        onClick={() => {
                          setAcronymPromptTopic(rec);
                        }}
                        className="px-2 py-1 bg-emerald-950/40 border border-emerald-500/20 text-emerald-300 rounded-lg text-[10px] font-bold hover:bg-emerald-900/40 active:scale-95 transition-all cursor-pointer"
                      >
                        {rec}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-[10px] text-slate-500 italic">추천을 눌러 시험 필수 암기 토픽을 확인해 보세요.</p>
                )}
              </div>
            </div>

            <div className="flex gap-2.5 pt-2">
              <button
                onClick={() => setShowAcronymPromptModal(false)}
                className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700/60 rounded-xl text-xs font-black text-slate-300 hover:text-white cursor-pointer active:scale-95 transition-all text-center"
              >
                취소
              </button>
              <button
                onClick={handleGenerateAcronymSubmit}
                disabled={!acronymPromptTopic.trim()}
                className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 transition-all text-center shadow-lg shadow-emerald-900/20"
              >
                생성하기
              </button>
            </div>
        </div>
      )}

      {/* Answer Popup Modal */}
      {activeAnswerPopupData && (() => {
        const renderAnswerPopupContent = () => (
          <>
            {activeAnswerPopupData.type === 'overview' && (() => {
              const parsed = parseOverviewContent(activeAnswerPopupData.content.content);
              const steps = parsed.mechanism ? parsed.mechanism.split(/\s*->\s*/).filter(Boolean) : [];
              return (
                <div className="space-y-4">
                  {parsed.definition && (
                    <div className="text-left py-1.5 px-0.5">
                      <span className="text-[10px] text-slate-400 font-black block mb-1.5 uppercase tracking-wider select-none">📖 학술적 정의</span>
                      <div className="font-bold text-white text-sm leading-relaxed">
                        <LatexRenderer text={parsed.definition} katexLoaded={katexLoaded} isMarkdown={true} />
                      </div>
                    </div>
                  )}
                  {steps.length > 0 && (
                    <div className="space-y-2 text-left">
                      <span className="text-[10px] text-rose-455 font-black block mb-1.5 uppercase tracking-wider select-none">⚙️ 공학적 작동 메커니즘</span>
                      <div className="flex flex-col gap-1.5 w-full">
                        {steps.map((step, sIdx) => (
                          <React.Fragment key={sIdx}>
                            <div className="text-slate-200 text-xs sm:text-sm font-semibold leading-relaxed py-1 px-0.5">
                              <div className="flex gap-2.5 items-start">
                                <span className="flex items-center justify-center w-5 h-5 rounded-full bg-rose-500/10 text-rose-400 text-[10px] font-black border border-rose-500/20 shrink-0 mt-0.5 select-none">
                                  {sIdx + 1}
                                </span>
                                <div className="flex-grow text-slate-250 leading-relaxed">
                                  <LatexRenderer text={step} katexLoaded={katexLoaded} isMarkdown={true} />
                                </div>
                              </div>
                            </div>
                            {sIdx < steps.length - 1 && (
                              <div className="flex justify-center my-0.5 select-none">
                                <span className="text-rose-500/40 text-[11px] font-black">↓</span>
                              </div>
                            )}
                          </React.Fragment>
                        ))}
                      </div>
                    </div>
                  )}
                  {parsed.comparison && (
                    <div className="text-slate-200 text-xs sm:text-sm leading-relaxed text-left py-1.5 px-0.5">
                      <span className="text-[10px] text-emerald-400 font-black block mb-1.5 uppercase tracking-wider select-none">⚖️ 비교표 / 장단점</span>
                      <div className="text-slate-250 text-sm leading-relaxed font-normal">
                        <LatexRenderer text={parsed.comparison} katexLoaded={katexLoaded} isMarkdown={true} hideTableWrapper={true} />
                      </div>
                    </div>
                  )}
                  {parsed.significance && (
                    <div className="text-left py-1.5 px-0.5">
                      <span className="text-[10px] text-rose-400 font-black block mb-1.5 uppercase tracking-wider select-none">⚠️ 공학적 의미 및 한계성</span>
                      <div className="text-slate-250 text-sm leading-relaxed font-semibold">
                        <LatexRenderer text={parsed.significance} katexLoaded={katexLoaded} isMarkdown={true} />
                      </div>
                    </div>
                  )}
                  {parsed.intuitive && (
                    <div className="text-left py-1.5 px-0.5">
                      <span className="text-[10px] text-violet-400 font-extrabold block mb-1.5 uppercase tracking-wider select-none">💡 직관적 본질 (비유)</span>
                      <div className="text-slate-300 text-sm leading-relaxed">
                        <LatexRenderer text={parsed.intuitive} katexLoaded={katexLoaded} isMarkdown={true} />
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {activeAnswerPopupData.type === 'table' && (() => {
              const parsed = parseHtmlTable(activeAnswerPopupData.content.html);
              return (
                <div className="table-quiz-container overflow-x-auto rounded-2xl border border-white/20 bg-slate-955/40 p-0 text-left">
                  <table className="table-quiz-table w-full table-auto text-center border-collapse text-[13px] sm:text-[14px]">
                    <thead>
                      <tr className="bg-slate-955/80 text-slate-355 border-b border-white/20">
                        {parsed.headers.map((h, hIdx) => (
                          <th key={hIdx} className="p-2.5 border-r border-white/20 last:border-r-0 font-extrabold">
                            <LatexRenderer text={h} katexLoaded={katexLoaded} />
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {parsed.rows.map((row, rIdx) => (
                        <tr key={rIdx} className="border-b border-white/20 last:border-b-0 hover:bg-slate-900/10">
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="p-3 border-r border-white/20 last:border-r-0 text-slate-200 align-middle">
                              <LatexRenderer text={cell} katexLoaded={katexLoaded} />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })()}

            {activeAnswerPopupData.type === 'acronym' && (() => {
              const rows = getAcronymRows(activeAnswerPopupData.content.content);
              const acronymHeaderMatch = activeAnswerPopupData.content.content.match(/^두문자:\s*([^\n]+)/m);
              const acronymHeaderText = acronymHeaderMatch ? acronymHeaderMatch[1].trim() : rows.map(r => r.acronym).join('');
              const sentenceMatch = activeAnswerPopupData.content.content.match(/^연상문장:\s*([^\n]+)/m);
              const sentenceText = sentenceMatch ? sentenceMatch[1].trim() : '';
              return (
                <div className="space-y-4">
                  <div className="flex flex-col gap-2 bg-slate-955/40 border border-white/20 rounded-2xl p-4 text-left">
                    <div className="text-xs font-black text-emerald-400 bg-emerald-950/40 px-3 py-1.5 rounded-lg border border-emerald-500/20 w-fit">
                      두문자 조합: {acronymHeaderText}
                    </div>
                    {sentenceText && (
                      <div className="mt-2 text-sm text-slate-255 leading-relaxed font-semibold">
                        <span className="text-emerald-400">💡 연상문장:</span> {sentenceText}
                      </div>
                    )}
                  </div>
                  {rows.length > 0 && (
                    <div className="overflow-x-auto w-full border border-white/20 bg-slate-955/40 rounded-2xl">
                      <table className="w-full text-left border-collapse text-[13px] sm:text-[14px]">
                        <thead>
                          <tr className="border-b border-white/20 bg-slate-955/80 text-slate-355">
                            <th className="p-2.5 font-black text-center border-r border-white/20 w-16">두문자</th>
                            <th className="p-2.5 font-black border-r border-white/20">암기단어</th>
                            <th className="p-2.5 font-black">설명</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row, rIdx) => (
                            <tr key={rIdx} className="border-b border-white/20 last:border-b-0 hover:bg-slate-900/10">
                              <td className="p-2.5 text-center font-extrabold text-emerald-400 border-r border-white/20">{row.acronym}</td>
                              <td className="p-2.5 font-bold text-white border-r border-white/20">{row.word}</td>
                              <td className="p-2.5 text-slate-300">{row.description}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })()}

            {activeAnswerPopupData.type === 'formula' && (
              <div className="space-y-4 text-left">
                {activeAnswerPopupData.content.concept && (
                  <div className="bg-slate-955/40 border border-slate-800/60 p-4 rounded-2xl">
                    <span className="text-[10px] text-slate-400 font-black block mb-1.5 uppercase tracking-wider">🔬 핵심 개념</span>
                    <div className="text-sm font-semibold text-white leading-relaxed">
                      <LatexRenderer text={activeAnswerPopupData.content.concept} katexLoaded={katexLoaded} isMarkdown={true} />
                    </div>
                  </div>
                )}
                {activeAnswerPopupData.content.formula && (
                  <div className="bg-slate-955/60 border border-slate-800/80 p-4 rounded-2xl">
                    <span className="text-[10px] text-rose-455 font-black block mb-1.5 uppercase tracking-wider">📐 관계 공식 및 기호 정의</span>
                    <div className="text-sm text-slate-200 leading-relaxed overflow-x-auto">
                      <LatexRenderer text={activeAnswerPopupData.content.formula} katexLoaded={katexLoaded} isMarkdown={true} />
                    </div>
                  </div>
                )}
                {activeAnswerPopupData.content.structure && (
                  <div className="bg-violet-955/15 border border-violet-500/10 p-4 rounded-2xl">
                    <span className="text-[10px] text-violet-400 font-extrabold block mb-1.5 uppercase tracking-wider">⚙️ 공식의 물리적 구성 구조</span>
                    <div className="text-sm text-slate-300 leading-relaxed">
                      <LatexRenderer text={activeAnswerPopupData.content.structure} katexLoaded={katexLoaded} isMarkdown={true} />
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        );

        return (
          <div
            id="answer-popup-modal"
            style={{
              position: 'fixed',
              left: 'var(--answer-popup-x, 16px)',
              top: 'var(--answer-popup-y, 80px)',
              width: 'min(768px, calc(100vw - 32px))',
              maxHeight: '75vh',
              zIndex: 9999,
              display: 'flex',
              flexDirection: 'column',
            }}
            className="bg-slate-900/95 border border-indigo-500/30 rounded-3xl shadow-2xl overflow-hidden glassmorphism select-text animate-fade-in pointer-events-auto"
          >
            {/* Modal Header (Draggable) */}
            <div
              onMouseDown={handleAnswerPopupMoveStart}
              onTouchStart={handleAnswerPopupMoveStart}
              className="flex items-center justify-between px-6 py-4 border-b border-slate-800/80 bg-slate-955/60 cursor-grab active:cursor-grabbing select-none"
            >
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase px-2.5 py-1 rounded-lg bg-indigo-950/60 border border-indigo-500/20 text-indigo-400">
                  {activeAnswerPopupData.type === 'overview' ? '📖 개요 답안' :
                   activeAnswerPopupData.type === 'table' ? '⚖️ 비교표 답안' :
                   activeAnswerPopupData.type === 'acronym' ? '💡 두문자 답안' : '🔬 공식 답안'}
                </span>
                <h2 className="text-base font-extrabold text-white truncate max-w-[200px] sm:max-w-md">
                  {activeAnswerPopupData.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveAnswerPopupData(null)}
                className="p-1.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {renderAnswerPopupContent()}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-800/80 bg-slate-955/60 flex justify-end select-none">
              <button
                type="button"
                onClick={() => setActiveAnswerPopupData(null)}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        );
      })()}
    </>
  );
}

export default ExportPreQuizModals;
