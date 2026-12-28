import React from 'react';
import { MessageSquare, Trash2, X } from 'lucide-react';
import { LatexRenderer } from './LatexRenderer';
import { TutorChatComposer } from './TutorChatComposer';
import { safeLocalStorage } from '../utils/storage';

/**
 * Shared AI Tutor Chat Sidebar used by both Review and Comprehensive Exam modals.
 * Mode-specific desktop buttons are injected via headerActionsSlot / subHeaderSlot.
 */
export function AiTutorSidebar({
  isDesktop,
  isMobileLandscape,
  isMobileVisible,
  headerActionsSlot,
  subHeaderSlot,
  showFloatingCalculator,
  toggleOrFocusCalculator,
  handleTogglePreferredModel,
  onExitToMain,
  chatBodyRef,
  chatHistory,
  setChatHistory,
  setTutorAnswers,
  setTutorInputText,
  setAttachedImage,
  setRealTimeChatHistory,
  forceSaveActiveSessions,
  katexLoaded,
  tutorAttachedFormula,
  setTutorAttachedFormula,
  isChatLoading,
  attachedImages,
  handleRemoveAttachedImage,
  handleClearAttachedImage,
  composerRef,
  chatInputRef,
  fileInputRef,
  handleComposerSubmit,
  handleComposerImageAttach,
  handleComposerPasteImage,
  accentTheme = 'violet',
  composerTheme = 'violet',
  userBubbleClass = 'tutor-msg-text px-3 py-2 rounded-2xl max-w-[90%] leading-relaxed bg-indigo-600 text-white rounded-br-sm min-w-0',
  modelBubbleClass = 'tutor-msg-text leading-relaxed text-slate-200 md:bg-slate-800 md:border md:border-slate-700 md:rounded-bl-sm md:px-3 md:py-2 md:rounded-2xl md:max-w-[99%] bg-transparent border-0 p-0 max-w-full w-full min-w-0 [&_svg]:w-full [&_svg]:max-w-full [&_svg]:h-auto',
  loadingBubblePaddingClass = 'md:px-3 md:py-2'
}) {
  const accentLabelClass = accentTheme === 'amber' ? 'text-amber-400' : 'text-violet-400';
  const accentDotClass = accentTheme === 'amber' ? 'bg-amber-500' : 'bg-violet-500';

  return (
    <div
      style={isDesktop ? { width: 'var(--right-sidebar-width)' } : isMobileLandscape ? { width: '50%' } : {}}
      className={`min-w-0 shrink-0 md:shrink snap-start h-full bg-slate-900 md:border-l border-slate-800/30 flex flex-col overflow-x-hidden ${
        isMobileLandscape
          ? 'w-1/2 flex-1'
          : isDesktop
          ? 'w-full md:w-[24vw]'
          : `w-full ${!isMobileVisible ? 'hidden' : ''}`
      }`}
    >
      {/* Sidebar Header */}
      <div className="p-3 border-b border-slate-800 flex flex-col gap-2 bg-slateCustom-950 flex-shrink-0 cover-hide">
        <div className="flex items-center justify-end">
          <div className="flex items-center gap-2">
            {headerActionsSlot}
            <button
              onClick={toggleOrFocusCalculator}
              className={`px-2.5 py-1 text-[10px] font-black rounded-lg transition-all cursor-pointer active:scale-95 shadow-md hidden md:flex items-center justify-center ${
                showFloatingCalculator
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                  : 'bg-slateCustom-900 text-slate-300 hover:text-white border border-slate-800/80 hover:bg-slate-800/50'
              }`}
              title="공학용 계산기 토글"
            >
              <span>calc</span>
            </button>
            <button
              type="button"
              onClick={handleTogglePreferredModel}
              className="px-2.5 py-1 text-[10px] font-black bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 hover:text-white border border-emerald-500/40 rounded-lg transition-all cursor-pointer active:scale-95 shadow-md flex md:hidden items-center justify-center gap-1 select-none"
              title="단계별 API 모델 설정 (Claude / 3.5 Lite · 3.8 Flash · 4 Hydrogen · Helium · 4 Neon · 4 Carbon)"
            >
              <span className="text-emerald-300">⚡</span>
              <span>API</span>
            </button>
            <button
              type="button"
              onClick={onExitToMain}
              className="px-2.5 py-1 text-[10px] font-black bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 rounded-lg transition-all cursor-pointer active:scale-95 shadow-md flex md:hidden items-center justify-center gap-1"
              title="메인 화면(대시보드)으로 나가기"
            >
              <span>🏠 메인</span>
            </button>
            <button
              onClick={async () => {
                if (window.confirm('튜터 대화 기록과 저장된 캐시 찌꺼기를 모두 삭제하시겠습니까?')) {
                  setChatHistory([]);
                  setTutorAnswers({});
                  setTutorInputText({});
                  setAttachedImage(null);
                  try {
                    const saved = safeLocalStorage.getItem('anti_app_state');
                    if (saved) {
                      const parsed = JSON.parse(saved);
                      parsed.chatHistory = [];
                      parsed.tutorAnswers = {};
                      parsed.tutorInputText = {};
                      safeLocalStorage.setItem('anti_app_state', JSON.stringify(parsed));
                    }
                  } catch (e) {
                    console.warn('Failed to clean anti_app_state:', e);
                  }
                  setChatHistory([]);
                  setTutorAnswers({});
                  setTutorInputText({});
                  setRealTimeChatHistory([]);
                  safeLocalStorage.removeItem('anti_realtime_chat_history');
                  await forceSaveActiveSessions(false, true, {
                    chatHistory: [],
                    tutorAnswers: {},
                    tutorInputText: {}
                  });
                  alert('튜터 데이터가 초기화되었습니다.');
                }
              }}
              className="px-2.5 py-1 text-[10px] font-black bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 hover:text-white border border-rose-800/80 hover:border-rose-700/80 rounded-lg transition-all cursor-pointer active:scale-95 shadow-md flex items-center justify-center"
              title="튜터 관련 대화 내용, 캐시 및 저장메모리 청소"
            >
              <span>클린</span>
            </button>
          </div>
        </div>
        {subHeaderSlot}
      </div>

      <div ref={chatBodyRef} className="flex-1 overflow-y-auto overflow-x-hidden p-3 space-y-3 scroll-smooth">
        {chatHistory.map((msg, i) => (
          <div
            key={i}
            id={`chat-msg-${i}`}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'} w-full min-w-0 ${msg.role === 'model' ? 'tutor-msg-bubble-container' : ''}`}
          >
            <div className={`text-[10px] mb-1 font-bold ${msg.role === 'user' ? 'text-indigo-400 mr-1' : `${accentLabelClass} ml-1`}`}>
              {msg.role === 'user' ? '나' : 'Gemini'}
            </div>
            <div className={msg.role === 'user' ? userBubbleClass : modelBubbleClass}>
              {msg.role === 'user' ? (
                <div className="flex flex-col gap-2">
                  {(msg.images && msg.images.length > 0 ? msg.images : (msg.image ? [msg.image] : [])).length > 0 && (
                    <div className={`grid gap-2 my-1 ${(msg.images?.length || 1) === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                      {(msg.images && msg.images.length > 0 ? msg.images : [msg.image]).map((img, imgIdx) => (
                        <img
                          key={imgIdx}
                          src={`data:${img.mimeType};base64,${img.data}`}
                          alt={`첨부 이미지 ${imgIdx + 1}`}
                          className="max-w-full max-h-48 rounded-xl object-contain border border-indigo-400/40 shadow-md bg-slate-950/60"
                        />
                      ))}
                    </div>
                  )}
                  {msg.text && (
                    <div className="whitespace-pre-wrap">
                      <LatexRenderer
                        text={msg.text}
                        katexLoaded={katexLoaded}
                        enableAddFormula={false}
                        isMarkdown={true}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <LatexRenderer
                  text={msg.text?.replace(/^\s*\$(?=[가-힣])/g, '').trimStart()}
                  katexLoaded={katexLoaded}
                  enableAddFormula={true}
                  formulaSource="tutor"
                  isMarkdown={true}
                />
              )}
            </div>
          </div>
        ))}

        {tutorAttachedFormula && (
          <div className="w-full bg-slate-900/60 p-4 rounded-xl border border-slate-800 text-center relative animate-fade-in">
            <button
              type="button"
              onClick={() => setTutorAttachedFormula(null)}
              className="absolute top-2 right-2 text-slate-400 hover:text-slate-200 text-[10px] cursor-pointer font-bold w-4 h-4 flex items-center justify-center rounded-full bg-slate-800"
              title="공식 제거"
            >
              ✕
            </button>
            <div className="overflow-x-auto p-2 bg-slate-950/60 border border-slate-800 rounded-lg">
              <LatexRenderer text={`$${tutorAttachedFormula}$`} katexLoaded={katexLoaded} />
            </div>
          </div>
        )}

        {chatHistory.length === 0 && !tutorAttachedFormula && (
          <div className="flex flex-col gap-4 w-full">
            <div className="text-center py-10 opacity-50">
              <MessageSquare size={32} className="mx-auto mb-2 text-slate-500" />
              <p className="text-[11px] text-slate-400">문제 풀이 중 궁금한 점을<br />무엇이든 물어보세요!</p>
            </div>
          </div>
        )}
        {isChatLoading && (
          <div className="flex flex-col items-start w-full">
            <div className={`text-[10px] mb-1 font-bold ${accentLabelClass} ml-1`}>Gemini</div>
            <div className={`${loadingBubblePaddingClass} md:rounded-2xl md:bg-slate-800 md:border md:border-slate-700 md:rounded-bl-sm bg-transparent border-0 p-0 text-slate-400 text-xs flex gap-1 items-center`}>
              <div className={`w-1.5 h-1.5 ${accentDotClass} rounded-full animate-bounce`} />
              <div className={`w-1.5 h-1.5 ${accentDotClass} rounded-full animate-bounce delay-75`} />
              <div className={`w-1.5 h-1.5 ${accentDotClass} rounded-full animate-bounce delay-150`} />
            </div>
          </div>
        )}
      </div>

      <div className="p-3 border-t border-slate-800 bg-slateCustom-950 flex-shrink-0">
        {attachedImages.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5 animate-fade-in max-h-36 overflow-y-auto pr-1">
            {attachedImages.map((img, idx) => (
              <div
                key={img.id || idx}
                className="p-1.5 bg-slate-900/90 border border-slate-800 rounded-xl flex items-center justify-between gap-1.5 shadow-sm shrink-0"
              >
                <div className="flex items-center gap-1.5 overflow-hidden">
                  <img
                    src={`data:${img.mimeType};base64,${img.data}`}
                    alt="미리보기"
                    className="w-7 h-7 rounded-lg object-contain bg-slate-950 border border-slate-800 shrink-0"
                  />
                  <span className="text-[10.5px] text-slate-300 truncate max-w-[130px] font-semibold">
                    {img.name || `image_${idx + 1}.jpg`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveAttachedImage(img.id || idx)}
                  className="w-4 h-4 rounded-md bg-slate-800 hover:bg-rose-900/60 hover:text-rose-300 text-slate-400 flex items-center justify-center cursor-pointer transition-all active:scale-95 ml-1"
                  title="삭제"
                >
                  <X size={10} />
                </button>
              </div>
            ))}
            {attachedImages.length > 1 && (
              <button
                type="button"
                onClick={handleClearAttachedImage}
                className="px-2 py-1 text-[10px] font-bold text-rose-400 hover:text-rose-300 bg-rose-950/40 hover:bg-rose-950/70 border border-rose-800/40 rounded-lg flex items-center gap-1 self-center transition-all cursor-pointer"
                title="전체 비우기"
              >
                <Trash2 size={10} />
                <span>전체 비우기</span>
              </button>
            )}
          </div>
        )}

        <TutorChatComposer
          ref={composerRef}
          theme={composerTheme}
          isLoading={isChatLoading}
          hasAttachedImages={attachedImages.length > 0}
          inputValueRef={chatInputRef}
          fileInputRef={fileInputRef}
          onSubmit={handleComposerSubmit}
          onImageAttach={handleComposerImageAttach}
          onPasteImage={handleComposerPasteImage}
        />
      </div>
    </div>
  );
}

export default AiTutorSidebar;
