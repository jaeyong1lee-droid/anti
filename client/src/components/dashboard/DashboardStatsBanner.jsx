import { CheckCircle, Clock } from 'lucide-react';
import React from 'react';

export function DashboardStatsBanner({
  allTopics,
  handleOpenLastActiveReview,
  isDesktop,
  lastActiveReview,
  loadingReviews,
  overallProgressPercent,
  todayReviews,
  viewMode
}) {
  return (
    <>
            {(isDesktop || viewMode !== 'all_topics') && (
              <section className="grid grid-cols-1 md:grid-cols-4 gap-5 mb-8">
            <div className="glass-panel rounded-2xl p-5 border border-slate-800 flex items-center gap-4 glow-purple">
              <div className="p-3 bg-violet-950/60 text-violet-400 rounded-xl">
                <Clock size={24} />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-400">오늘 복습 대상 토픽</p>
                <h3 className="text-2xl font-black text-white mt-1">
                  {loadingReviews ? '-' : `${todayReviews.length}개`}
                </h3>
              </div>
            </div>

            <div className="hidden md:flex glass-panel rounded-2xl p-5 border border-slate-800 items-center gap-4">
              <div className="p-3 bg-emerald-950/60 text-emerald-400 rounded-xl">
                <CheckCircle size={24} />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-400">학습 시작한 토픽</p>
                <h3 className="text-2xl font-black text-white mt-1">
                  {allTopics.length}개
                </h3>
              </div>
            </div>

            <button
              onClick={handleOpenLastActiveReview}
              className="hidden md:flex bg-light-rainbow-animate border rounded-2xl p-5 items-center gap-4 cursor-pointer transition-all duration-300 hover:scale-[1.03] active:scale-95 text-left shadow-[0_4px_20px_rgba(0,0,0,0.12)] relative overflow-hidden group select-none w-full"
              title={lastActiveReview ? `가장 최근 진행한 복습: [${lastActiveReview.title}] (클릭 시 이어서 학습)` : "최근 복습 진행 내역이 없습니다."}
            >
              <div className="absolute inset-0 bg-gradient-to-tr from-white/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
              <div className="p-3 bg-slate-950/10 text-slate-900 rounded-xl group-hover:bg-slate-950/15 transition-all duration-300 flex-shrink-0 relative">
                <Clock size={24} className="animate-pulse-slow text-slate-950" />
              </div>
              <div className="min-w-0 flex-grow relative text-slate-950">
                <h3 className="text-[15px] font-black text-slate-950 truncate leading-tight">
                  {lastActiveReview ? lastActiveReview.title : '최근 복습 내역 없음'}
                </h3>
              </div>
            </button>

            <div className="hidden md:block glass-panel rounded-2xl p-5 border border-slate-800">
              <div className="flex justify-between items-center mb-2">
                <p className="text-xs font-medium text-slate-400">전체 스케줄 완료율</p>
                <span className="text-xs font-black text-brand-400">{overallProgressPercent}%</span>
              </div>
              <div className="w-full bg-slateCustom-900 rounded-full h-2">
                <div 
                  className="bg-gradient-to-r from-brand-600 to-indigo-500 h-2 rounded-full transition-all duration-500 ease-out" 
                  style={{ width: `${overallProgressPercent}%` }}
                ></div>
              </div>
               <p className="text-[10px] text-slate-500 mt-2">각 토픽의 1일, 4일, 7일, 14일, 35일, 60일 복습 달성률</p>
            </div>
          </section>
        )}
    </>
  );
}

export default DashboardStatsBanner;
