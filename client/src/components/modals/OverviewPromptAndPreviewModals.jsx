import React, { useEffect, useRef, useState } from 'react';
import { API_BASE } from '../../utils/config';
import { X } from 'lucide-react';

export function OverviewPromptAndPreviewModals({
  formulaOverviews,
  handleGenerateOverviewSubmit,
  handleGeneratorPopupMoveStart,
  isDesktop,
  isOverviewRecommending,
  overviewPromptTopic,
  overviewRecommendations,
  previewModalImageUrl,
  setIsOverviewRecommending,
  setOverviewPromptTopic,
  setOverviewRecommendations,
  setPreviewModalImageUrl,
  setShowOverviewPromptModal,
  showOverviewPromptModal
}) {

  return (
    <>
      {/* Custom Overview Prompt Modal */}
      {showOverviewPromptModal && (
        <div 
          id="overview-prompt-popup"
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
        >
          <div 
            onMouseDown={isDesktop ? handleGeneratorPopupMoveStart : undefined}
            onTouchStart={isDesktop ? handleGeneratorPopupMoveStart : undefined}
            className="flex items-center justify-between border-b border-slate-800 pb-3 cursor-grab active:cursor-grabbing select-none"
          >
              <h3 className="text-sm font-black text-rose-450 flex items-center gap-2">
                <span className="px-1.5 py-0.5 bg-rose-500/10 rounded text-[10px] font-black">AI</span>
                주제 개요 생성기
              </h3>
              <button 
                onClick={() => setShowOverviewPromptModal(false)}
                className="text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
          </div>
          
          <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-400">주제 (토픽) 제목</label>
                <input
                  type="text"
                  placeholder="예: 지반조사, 흙의 동해 등"
                  value={overviewPromptTopic}
                  onChange={(e) => setOverviewPromptTopic(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-500/50 focus:ring-1 focus:ring-rose-500/30 transition-all font-bold"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && overviewPromptTopic.trim()) {
                      handleGenerateOverviewSubmit();
                    }
                  }}
                />
              </div>

              {/* 추천 단어 영역 */}
              <div className="space-y-2 pt-1 border-t border-slate-800/40">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black text-slate-400">💡 토질및기초기술사 추천 키워드</span>
                  <button
                    type="button"
                    disabled={isOverviewRecommending}
                    onClick={async () => {
                      if (isOverviewRecommending) return;
                      setIsOverviewRecommending(true);
                      try {
                        const res = await fetch(`${API_BASE}/api/recommend-topics`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            type: 'overview',
                            existingTitles: formulaOverviews.map(ov => ov.title)
                          })
                        });
                        const data = await res.json();
                        if (data.success && Array.isArray(data.recommendations)) {
                          setOverviewRecommendations(data.recommendations);
                        }
                      } catch (e) {
                        console.warn('Failed to fetch overview recommendations:', e);
                      } finally {
                        setIsOverviewRecommending(false);
                      }
                    }}
                    className="text-[10px] text-rose-450 hover:underline cursor-pointer font-bold disabled:opacity-50"
                  >
                    {isOverviewRecommending ? '추천 단어 생성 중...' : '토픽 추천 받기'}
                  </button>
                </div>
                {overviewRecommendations.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {overviewRecommendations.map((rec, rIdx) => (
                      <button
                        key={rIdx}
                        type="button"
                        onClick={() => {
                          setOverviewPromptTopic(rec);
                        }}
                        className="px-2 py-1 bg-rose-950/40 border border-rose-500/20 text-rose-300 rounded-lg text-[10px] font-bold hover:bg-rose-900/40 active:scale-95 transition-all cursor-pointer"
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
                onClick={() => setShowOverviewPromptModal(false)}
                className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700/60 rounded-xl text-xs font-black text-slate-300 hover:text-white cursor-pointer active:scale-95 transition-all text-center"
              >
                취소
              </button>
              <button
                onClick={handleGenerateOverviewSubmit}
                disabled={!overviewPromptTopic.trim()}
                className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-black cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 transition-all text-center shadow-lg shadow-rose-900/20"
              >
                생성하기
              </button>
            </div>
        </div>
      )}

      {/* 이미지 미리보기 모달 */}
      {previewModalImageUrl && (
        <div 
          className="fixed inset-0 z-[9999999] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4 select-none cursor-pointer"
          onClick={() => setPreviewModalImageUrl(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh] flex flex-col items-center" onClick={e => e.stopPropagation()}>
            <button 
              onClick={() => setPreviewModalImageUrl(null)} 
              className="absolute -top-10 right-0 text-white hover:text-rose-400 font-bold text-sm bg-slate-800/80 px-3 py-1 rounded-full cursor-pointer transition-colors"
            >
              닫기 ✕
            </button>
            <img 
              src={previewModalImageUrl} 
              alt="첨부 이미지 확대" 
              className="max-w-full max-h-[85vh] object-contain rounded-xl shadow-2xl border border-slate-700 select-none" 
            />
          </div>
        </div>
      )}
    </>
  );
}

export default OverviewPromptAndPreviewModals;
