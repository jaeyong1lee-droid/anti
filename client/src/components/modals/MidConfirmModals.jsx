import React, { useEffect, useRef, useState } from 'react';
import { getModelDisplayName } from '../../utils/appHelpers';
import { ChunkErrorBoundary } from '../ChunkErrorBoundary';
import { LatexRenderer } from '../LatexRenderer';
import { Brain, CheckCircle, RefreshCw, X } from 'lucide-react';

export function MidConfirmModals({
  StandardsManagerModal,
  chatBodyRef,
  engineeringStandardsMgr,
  exportAddedTarget,
  formulaAddedTarget,
  formulaConfirmTarget,
  generationStandardsMgr,
  getStageModel,
  gradingStandardsMgr,
  handleAddSpecificFormula,
  handleHintHeaderMouseDown,
  handleHintHeaderTouchStart,
  handleResetReview,
  hintModalPos,
  hintText,
  isHintLoading,
  katexLoaded,
  lockscreenStandardsMgr,
  mobileChatInputRef,
  otherStandardsMgr,
  realTimeChatBodyRef,
  realTimeTutorInputRef,
  resetConfirmTarget,
  setExamMobileTab,
  setExportAddedTarget,
  setFormulaAddedTarget,
  setFormulaConfirmTarget,
  setFormulaSubTab,
  setIsRealTimeTutorOpen,
  setRealTimeTutorInput,
  setResetConfirmTarget,
  setReviewMobileTab,
  setSelectedTopic,
  setShowAcronymPromptModal,
  setShowAnswerSheet,
  setShowExam,
  setShowFormulaExam,
  setShowHintModal,
  setShowOverviewPromptModal,
  setTutorAttachedFormula,
  setViewMode,
  showHintModal,
  showNotification,
  sidebarChatInputRef,
  topicInstructionsMgr
}) {

  return (
    <>
      {/* 💡 힌트 보기 모달 (Hint Modal) -> Non-blocking 팝업으로 재설계 */}
      {showHintModal && (
        <div 
          className="fixed right-4 top-24 z-[200] w-full max-w-sm bg-slateCustom-900 border border-white/20 rounded-2xl overflow-hidden shadow-2xl p-5 space-y-3 animate-scale-up text-left" 
          style={{ transform: `translate(${hintModalPos.x}px, ${hintModalPos.y}px)` }}
        >
            {/* Modal Header */}
            <div 
              className="flex items-center justify-between pb-2 border-b border-slate-800 cursor-move select-none"
              onMouseDown={handleHintHeaderMouseDown}
              onTouchStart={handleHintHeaderTouchStart}
            >
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-amber-500/10 text-amber-400 rounded-lg">
                  <Brain size={18} className="text-amber-500 animate-pulse" />
                </div>
                <h3 className="text-sm font-extrabold text-white">💡 문제 풀이 힌트</h3>
              </div>
              <button
                onClick={() => setShowHintModal(false)}
                className="w-6 h-6 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 flex items-center justify-center transition-all cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="py-2 text-slate-300 leading-relaxed text-xs max-h-[60vh] overflow-y-auto min-h-[100px] flex flex-col justify-center select-text">
              {isHintLoading ? (
                <div className="flex flex-col items-center justify-center py-6 gap-2 w-full">
                  <div className="w-5 h-5 border-2 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
                  <span className="text-[10px] text-amber-400 font-bold animate-pulse">{getModelDisplayName(getStageModel('tutor'))} 모델이 힌트를 생성 중입니다...</span>
                </div>
              ) : (
                <div className="whitespace-pre-wrap prose prose-invert prose-xs max-w-none">
                  {hintText ? (
                    <LatexRenderer text={hintText} katexLoaded={katexLoaded} />
                  ) : (
                    '생성된 힌트가 없습니다.'
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                onClick={() => setShowHintModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        )
      }

      {/* ⚙️ 공학/채점/문제생성/락스크린/기타/토픽 전용 지침 통합 관리 모달 */}
      {[engineeringStandardsMgr, gradingStandardsMgr, generationStandardsMgr, lockscreenStandardsMgr, otherStandardsMgr, topicInstructionsMgr].some(m => m.showManage || m.showEdit) && (
        <ChunkErrorBoundary onClose={() => [engineeringStandardsMgr, gradingStandardsMgr, generationStandardsMgr, lockscreenStandardsMgr, otherStandardsMgr, topicInstructionsMgr].forEach(m => { m.closeEdit(); m.closeManage(); })}>
          <React.Suspense fallback={null}>
            <StandardsManagerModal manager={engineeringStandardsMgr} />
            <StandardsManagerModal manager={gradingStandardsMgr} />
            <StandardsManagerModal manager={generationStandardsMgr} />
            <StandardsManagerModal manager={lockscreenStandardsMgr} />
            <StandardsManagerModal manager={otherStandardsMgr} />
            <StandardsManagerModal manager={topicInstructionsMgr} />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}

      {formulaConfirmTarget && (
        <div className="fixed inset-0 z-[200000] overflow-y-auto flex items-center justify-center p-4 bg-black/35 transition-all duration-300 animate-fade-in">
          <div className="w-full max-w-[340px] bg-slateCustom-900 border border-white/20 rounded-2xl overflow-hidden shadow-2xl p-5 text-center space-y-4 animate-scale-up">
            
            {/* Modal Icon and Title */}
            <div className="flex flex-col items-center gap-2.5">
              <div className="p-2.5 bg-violet-500/10 text-violet-400 rounded-full">
                <Brain size={22} className="text-violet-500 animate-pulse" />
              </div>
              <h3 className="text-base font-extrabold text-white">
                {formulaConfirmTarget.source === 'tutor' ? '필수공식 추가' : '수식 선택 작업'}
              </h3>
              <p className="text-[11px] text-slate-400 leading-relaxed font-semibold">
                {formulaConfirmTarget.source === 'tutor' 
                  ? '선택한 수식을 필수공식 리스트에 추가하시겠습니까?' 
                  : '선택한 수식에 대해 수행할 작업을 골라주세요.'}
              </p>
              <div className="bg-slateCustom-950/60 p-3 border border-slate-800/80 rounded-xl w-full text-center overflow-x-auto select-text">
                <LatexRenderer text={`$$${formulaConfirmTarget.math}$$`} katexLoaded={katexLoaded} />
              </div>
            </div>

            {/* Buttons */}
            <div className="flex flex-col gap-2 w-full">
              <button
                onClick={() => {
                  const target = formulaConfirmTarget;
                  setFormulaConfirmTarget(null);
                  handleAddSpecificFormula(target.math, target.fullText);
                }}
                className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-extrabold text-xs tracking-wide transition-all duration-200 hover:scale-[1.02] active:scale-98 cursor-pointer shadow-md shadow-violet-600/10"
              >
                필수공식 추가하기
              </button>
              <button
                onClick={() => {
                  const target = formulaConfirmTarget;
                  setFormulaConfirmTarget(null);
                  
                  // Switch tabs on mobile
                  setReviewMobileTab('tutor');
                  setExamMobileTab('tutor');

                  // Set sidebar tutor's attached formula
                  setTutorAttachedFormula(target.math);

                  // Scroll chat body to bottom and focus the sidebar input field
                  setTimeout(() => {
                    if (chatBodyRef.current) {
                      chatBodyRef.current.scrollTop = chatBodyRef.current.scrollHeight;
                    }
                    sidebarChatInputRef.current?.focus();
                    mobileChatInputRef.current?.focus();
                  }, 150);
                }}
                className="w-full py-2.5 rounded-xl bg-slate-300 hover:bg-slate-200 text-slate-900 font-extrabold text-xs tracking-wide transition-all duration-200 hover:scale-[1.02] active:scale-98 cursor-pointer shadow-md shadow-slate-300/10"
              >
                AI 튜터로 전송
              </button>
              <button
                onClick={() => {
                  const target = formulaConfirmTarget;
                  setFormulaConfirmTarget(null);
                  
                  // Open real-time tutor popup
                  setIsRealTimeTutorOpen(true);

                  // Populate real-time tutor input
                  setRealTimeTutorInput(prev => {
                    const suffix = `$${target.math}$`;
                    return prev ? `${prev} ${suffix}` : suffix;
                  });

                  // Scroll real-time chat body to bottom and focus the input field
                  setTimeout(() => {
                    if (realTimeChatBodyRef.current) {
                      realTimeChatBodyRef.current.scrollTop = realTimeChatBodyRef.current.scrollHeight;
                    }
                    realTimeTutorInputRef.current?.focus();
                  }, 150);
                }}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs tracking-wide transition-all duration-200 hover:scale-[1.02] active:scale-98 cursor-pointer shadow-md shadow-indigo-600/10"
              >
                AI 팝업튜터로 전송
              </button>
              <button
                onClick={async () => {
                  const target = formulaConfirmTarget;
                  setFormulaConfirmTarget(null);
                  try {
                    await navigator.clipboard.writeText(target.math);
                    showNotification('수식이 클립보드에 복사되었습니다.', 'success');
                  } catch (err) {
                    showNotification('클립보드 복사에 실패했습니다.', 'error');
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-extrabold text-xs tracking-wide transition-all duration-200 hover:scale-[1.02] active:scale-98 cursor-pointer shadow-md shadow-slate-700/10"
              >
                수식 복사하기
              </button>
              <button
                onClick={() => setFormulaConfirmTarget(null)}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-extrabold text-xs tracking-wide transition-all duration-200 active:scale-98 cursor-pointer"
              >
                취소
              </button>
            </div>
            
          </div>
        </div>
      )}

      {/* 공식 추가 완료 및 이동 확인 모달 (Formula Added Modal) */}
      {formulaAddedTarget && (
        <div className="fixed inset-0 z-[200100] overflow-y-auto flex items-center justify-center p-4 bg-black/35 transition-all duration-300 animate-fade-in">
          <div className="w-full max-w-[340px] bg-slateCustom-900 border border-white/20 rounded-2xl overflow-hidden shadow-2xl p-5 text-center space-y-4 animate-scale-up">
            
            {/* Modal Icon and Title */}
            <div className="flex flex-col items-center gap-2.5">
              <div className="p-2.5 bg-emerald-500/10 text-emerald-400 rounded-full">
                <CheckCircle size={22} className="text-emerald-500" />
              </div>
              <h3 className="text-base font-extrabold text-white">추가 완료!</h3>
              <p className="text-[11px] text-slate-400 leading-relaxed font-semibold">
                [<span className="text-brand-400">{formulaAddedTarget.title}</span>] 공식이 필수공식 리스트에 추가되었습니다.
              </p>
              <div className="bg-slateCustom-950/60 p-3 border border-slate-800/80 rounded-xl text-[10.5px] text-emerald-300 font-bold leading-normal w-full">
                지금 필수공식 탭으로 이동하여 학습/퀴즈를 진행하시겠습니까?
              </div>
            </div>

            {/* Buttons */}
            <div className="flex gap-2.5 justify-center">
              <button
                onClick={() => {
                  setFormulaAddedTarget(null);
                  setSelectedTopic(null);
                  setShowExam(false);
                  setShowAnswerSheet(false);
                  setShowFormulaExam(true);
                  setViewMode('dashboard');
                  setIsRealTimeTutorOpen(false);
                }}
                className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs tracking-wide transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer shadow-md"
              >
                이동하기
              </button>
              <button
                onClick={() => setFormulaAddedTarget(null)}
                className="flex-1 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-extrabold text-xs tracking-wide transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer"
              >
                계속 학습하기
              </button>
            </div>
            
          </div>
        </div>
      )}

      {/* 내보내기 완료 및 이동 확인 모달 (Export Added Modal) */}
      {exportAddedTarget && (
        <div className="fixed inset-0 z-[200200] overflow-y-auto flex items-center justify-center p-4 bg-black/35 transition-all duration-300 animate-fade-in">
          <div className="w-full max-w-[340px] bg-slateCustom-900 border border-white/20 rounded-2xl overflow-hidden shadow-2xl p-5 text-center space-y-4 animate-scale-up">
            
            {/* Modal Icon and Title */}
            <div className="flex flex-col items-center gap-2.5">
              <div className="p-2.5 bg-emerald-500/10 text-emerald-400 rounded-full">
                <CheckCircle size={22} className="text-emerald-500" />
              </div>
              <h3 className="text-base font-extrabold text-white">내보내기 완료!</h3>
              <p className="text-[11px] text-slate-400 leading-relaxed font-semibold">
                [<span className="text-brand-400">{exportAddedTarget.title}</span>] {
                  exportAddedTarget.type === 'table' ? '표가 필수암기 표 리스트' :
                  exportAddedTarget.type === 'acronym' ? '앞글자가 필수암기 앞글자 리스트' :
                  '개요가 필수암기 개요 리스트'
                }에 추가되었습니다.
              </p>
              <div className="bg-slateCustom-950/60 p-3 border border-slate-800/80 rounded-xl text-[10.5px] text-emerald-300 font-bold leading-normal w-full">
                지금 {
                  exportAddedTarget.type === 'table' ? '필수암기 표' : 
                  exportAddedTarget.type === 'acronym' ? '필수암기 앞글자' : 
                  '필수암기 개요'
                } 탭으로 이동하여 확인하시겠습니까?
              </div>
            </div>

            {/* Buttons */}
            <div className="flex gap-2.5 justify-center">
              <button
                onClick={() => {
                  const type = exportAddedTarget.type;
                  setExportAddedTarget(null);
                  setSelectedTopic(null);
                  setShowExam(false);
                  setShowAnswerSheet(false);
                  setShowFormulaExam(true); // Must be true to show formula view
                  setViewMode('dashboard'); // Navigation target
                  setFormulaSubTab(type); // 'table', 'acronym', 'overview'
                  setIsRealTimeTutorOpen(false);
                  setShowAcronymPromptModal(false);
                  setShowOverviewPromptModal(false);
                }}
                className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs tracking-wide transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer shadow-md"
              >
                이동하기
              </button>
              <button
                onClick={() => {
                  setExportAddedTarget(null);
                  setShowAcronymPromptModal(false);
                  setShowOverviewPromptModal(false);
                }}
                className="flex-1 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-extrabold text-xs tracking-wide transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer"
              >
                현재 화면 대기
              </button>
            </div>
            
          </div>
        </div>
      )}

      {/* 복습 초기화 확인 모달 (Reset Review Confirmation Modal) */}
      {resetConfirmTarget && (
        <div className="fixed inset-0 z-[100] overflow-y-auto flex items-center justify-center p-4 bg-slateCustom-950/80 backdrop-blur-sm transition-all duration-300">
          <div className="w-full max-w-md bg-slateCustom-900 border border-white/20 rounded-3xl overflow-hidden shadow-2xl p-6 text-center space-y-6 animate-scale-up">
            
            {/* Modal Icon and Title */}
            <div className="flex flex-col items-center gap-3">
              <div className="p-4 bg-amber-500/10 text-amber-400 rounded-full">
                <RefreshCw size={28} className="animate-spin-slow text-amber-500" />
              </div>
              <h3 className="text-lg font-extrabold text-white">복습을 다시 하겠습니까?</h3>
              <p className="text-xs text-slate-400 leading-relaxed font-semibold">
                [<span className="text-brand-400">{resetConfirmTarget.topicTitle}</span>]의 <strong>{resetConfirmTarget.round}회차 복습</strong>을 다시 수행하시겠습니까?
              </p>
              <div className="bg-slateCustom-950/60 p-3.5 border border-slate-800/80 rounded-2xl text-[11px] text-amber-300 font-bold leading-normal w-full">
                ※ 완료 상태가 <span className="underline text-amber-400">대기</span>로 환원되며,<br/>
                <strong>오늘의 복습 리스트</strong>에 해당 항목이 다시 생성됩니다!
              </div>
            </div>

            {/* Buttons */}
            <div className="flex gap-3 justify-center">
              <button
                onClick={() => handleResetReview(resetConfirmTarget.scheduleId, resetConfirmTarget.topicTitle, resetConfirmTarget.round)}
                className="flex-1 px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs tracking-wide transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer shadow-md"
              >
                예
              </button>
              <button
                onClick={() => setResetConfirmTarget(null)}
                className="flex-1 px-5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-extrabold text-xs tracking-wide transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer"
              >
                아니오
              </button>
            </div>
            
          </div>
        </div>
      )}
    </>
  );
}

export default MidConfirmModals;
