import React, { useEffect, useRef, useState } from 'react';
import { LatexRenderer } from '../LatexRenderer';
import { Copy, Paperclip, Presentation, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { safeLocalStorage } from '../../utils/storage';

const localStorage = safeLocalStorage;

export function GlobalTutorPopups({
  generatingSlideTopicIds,
  handleClearRealTimeAttachedImage,
  handleDragAiSubmit,
  handlePopupDragStart,
  handleRealTimeChatScroll,
  handleRealTimeDragOver,
  handleRealTimeDrop,
  handleRealTimeImageAttachment,
  handleRealTimeMoveStart,
  handleRealTimePasteImage,
  handleRealTimeResizeStart,
  handleSendRealTimeMessage,
  handleStartSlideGeneration,
  isDesktop,
  isRealTimeChatLoading,
  isRealTimeTutorOpen,
  katexLoaded,
  onConsumeRealTimeTutorFocus,
  realTimeAttachedImage,
  realTimeChatBodyRef,
  realTimeChatHistory,
  realTimeFileInputRef,
  realTimeTutorFocusReq,
  realTimeTutorInput,
  realTimeTutorInputRef,
  scrollToLastTutorResponse,
  selectedTopic,
  selectionPopup,
  setIsRealTimeTutorOpen,
  setRealTimeChatHistory,
  setRealTimeTutorInput,
  setSelectionPopup,
  showLockscreenQuiz,
  showNotification,
  showTopicSlideModal
}) {
  const [isInitialChatMount, setIsInitialChatMount] = useState(true);
  useEffect(() => {
    if (!isRealTimeTutorOpen) return;
    if (realTimeChatBodyRef?.current) {
      if (isInitialChatMount) {
        if (!realTimeTutorFocusReq) {
          const saved = localStorage.getItem('anti_realtime_chat_scroll');
          if (saved !== null) {
            setTimeout(() => {
              if (realTimeChatBodyRef.current) realTimeChatBodyRef.current.scrollTop = parseFloat(saved);
            }, 100);
          } else {
            setTimeout(() => {
              if (realTimeChatBodyRef.current) realTimeChatBodyRef.current.scrollTop = realTimeChatBodyRef.current.scrollHeight;
            }, 100);
          }
        }
        setIsInitialChatMount(false);
        return;
      }
      const history = realTimeChatHistory || [];
      if (history.length > 0 && history[history.length - 1].role === 'model') {
        scrollToLastTutorResponse(realTimeChatBodyRef.current);
      } else {
        realTimeChatBodyRef.current.scrollTop = realTimeChatBodyRef.current.scrollHeight;
      }
    }
  }, [isRealTimeTutorOpen, realTimeChatHistory, isRealTimeChatLoading, isInitialChatMount]);

  useEffect(() => {
    if (!isRealTimeTutorOpen || !realTimeTutorFocusReq) return;
    const timer = setTimeout(() => {
      if (realTimeChatBodyRef?.current) {
        realTimeChatBodyRef.current.scrollTop = realTimeChatBodyRef.current.scrollHeight;
      }
      realTimeTutorInputRef?.current?.focus?.();
      if (typeof onConsumeRealTimeTutorFocus === 'function') onConsumeRealTimeTutorFocus();
    }, 80);
    return () => clearTimeout(timer);
  }, [isRealTimeTutorOpen, realTimeTutorFocusReq]);
  return (
    <>
      {/* Drag Selection AI Tutor Popup */}
      {selectionPopup.show && (
        <div
          id="drag-ai-popup"
          style={{
            position: 'fixed',
            left: `${selectionPopup.x}px`,
            top: `${selectionPopup.y}px`,
            zIndex: 100050,
            animation: 'dragPopupFadeIn 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards'
          }}
          className="w-[calc(100vw-32px)] sm:w-[320px] bg-slate-900/95 border border-white/20 rounded-2xl shadow-2xl p-3.5 backdrop-blur-md flex flex-col gap-2.5 font-sans select-none"
        >
          <style>{`
            @keyframes dragPopupFadeIn {
              from {
                opacity: 0;
                transform: translateY(8px) scale(0.95);
                pointer-events: none;
              }
              99% {
                pointer-events: none;
              }
              to {
                opacity: 1;
                transform: translateY(0) scale(1);
                pointer-events: auto;
              }
            }
          `}</style>
          
          {/* Header */}
          <div 
            onMouseDown={handlePopupDragStart}
            onTouchStart={handlePopupDragStart}
            className="flex items-center justify-between text-[11px] font-black text-rose-400 select-none cursor-grab active:cursor-grabbing"
          >
            <span className="flex items-center gap-1.5">
              💬 AI 튜터 질문하기
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(selectionPopup.text);
                    showNotification('대상 문구가 복사되었습니다.', 'success');
                  } catch (err) {
                    showNotification('복사에 실패했습니다.', 'warning');
                  }
                }}
                className="text-slate-400 hover:text-slate-100 text-xs font-bold w-5 h-5 flex items-center justify-center rounded-full hover:bg-slate-800 transition-all cursor-pointer border-none bg-transparent"
                title="대상 문구 복사"
              >
                <Copy size={11} />
              </button>
              <button
                onClick={() => setSelectionPopup(prev => ({ ...prev, show: false }))}
                className="text-slate-400 hover:text-slate-100 text-xs font-bold w-5 h-5 flex items-center justify-center rounded-full hover:bg-slate-800 transition-all cursor-pointer border-none bg-transparent"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Table Context Breadcrumb Badge */}
          {selectionPopup.tableContext && (selectionPopup.tableContext.colHeader || selectionPopup.tableContext.rowHeader) && (
            <div className="text-[10.5px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-2.5 py-1 font-bold flex items-center gap-1 flex-wrap shadow-sm">
              <span className="text-amber-400/80 font-black">📌</span>
              {selectionPopup.tableContext.tableTitle && (
                <span className="text-slate-300 font-semibold">{selectionPopup.tableContext.tableTitle} &gt;</span>
              )}
              {selectionPopup.tableContext.colHeader && (
                <span className="text-amber-300 font-extrabold">[{selectionPopup.tableContext.colHeader}]</span>
              )}
              {selectionPopup.tableContext.colHeader && selectionPopup.tableContext.rowHeader && (
                <span className="text-slate-500 font-bold">/</span>
              )}
              {selectionPopup.tableContext.rowHeader && (
                <span className="text-amber-300 font-extrabold">[{selectionPopup.tableContext.rowHeader}]</span>
              )}
            </div>
          )}

          {/* Selected Text Preview */}
          <div className="text-[11px] text-slate-300 bg-slateCustom-950/60 border border-slate-800/80 rounded-xl px-2.5 py-2 max-h-[50px] overflow-y-auto leading-relaxed select-none font-medium custom-vertical-scrollbar">
            <span className="text-slate-400 font-extrabold mr-1">대상 문구:</span>
            "{selectionPopup.text}"
          </div>

          {/* Quick Preset Buttons (Preset 1 + 3) */}
          <div className="grid grid-cols-4 gap-1 w-full pt-0.5 select-none">
            <button
              onClick={() => handleDragAiSubmit("이 항목의 핵심 역학적/공학적 거동 원리를 초보자도 이해하기 쉽게 직관적으로 설명해줘.")}
              className="py-1 px-1 bg-slate-800/80 hover:bg-slate-700/80 text-amber-400 border border-amber-500/25 text-[10px] font-black rounded-lg transition-all cursor-pointer active:scale-95 flex items-center justify-center gap-0.5"
              title="원리/메커니즘 쉽게 설명"
            >
              💡 메커니즘
            </button>
            <button
              onClick={() => handleDragAiSubmit("기술사 서술형 답안지에 이 항목을 녹여 쓸 때의 핵심 득점 키워드와 기술사 서술 팁을 알려줘.")}
              className="py-1 px-1 bg-slate-800/80 hover:bg-slate-700/80 text-sky-400 border border-sky-500/25 text-[10px] font-black rounded-lg transition-all cursor-pointer active:scale-95 flex items-center justify-center gap-0.5"
              title="기술사 답안 서술 팁"
            >
              📝 답안서술
            </button>
            <button
              onClick={() => handleDragAiSubmit("이 항목의 핵심 개념을 안 헷갈리고 오래 기억할 수 있는 암기법을 알려줘.")}
              className="py-1 px-1 bg-slate-800/80 hover:bg-slate-700/80 text-emerald-400 border border-emerald-500/25 text-[10px] font-black rounded-lg transition-all cursor-pointer active:scale-95 flex items-center justify-center gap-0.5"
              title="두문자/암기법 팁"
            >
              🧠 암기팁
            </button>
            <button
              onClick={() => handleDragAiSubmit("이 항목과 표 내 인접 열/행 상응 항목 간의 결정적 역학적/시공적 차이점을 비교해줘.")}
              className="py-1 px-1 bg-slate-800/80 hover:bg-slate-700/80 text-rose-400 border border-rose-500/25 text-[10px] font-black rounded-lg transition-all cursor-pointer active:scale-95 flex items-center justify-center gap-0.5"
              title="상응 항목과의 대조 비교"
            >
              ⚖️ 대조비교
            </button>
          </div>

          {/* Input & Submit */}
          <div className="flex gap-1.5 items-center">
            <input
              type="text"
              value={selectionPopup.question}
              onChange={(e) => setSelectionPopup(prev => ({ ...prev, question: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleDragAiSubmit();
                }
              }}
              placeholder="질문 입력..."
              className="flex-1 min-w-[90px] bg-slateCustom-950 border border-slate-850 focus:border-rose-500/50 text-white text-xs rounded-xl px-2 py-2 focus:outline-none transition-all font-bold placeholder-slate-500"
            />
            <button
              onClick={() => handleDragAiSubmit("이 문구의 핵심 개념을 지반공학 기술사 관점에서 초보자도 바로 이해할 수 있게 직관적이고 알기 쉽게 쉽게 설명해줘.")}
              className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 text-amber-400 border border-amber-500/30 text-xs font-black rounded-xl transition-all cursor-pointer active:scale-95 flex-shrink-0 shadow-sm"
              title="초보자도 알기 쉽게 직관적 설명 요청"
            >
              직관
            </button>
            <button
              onClick={() => handleDragAiSubmit()}
              className="px-3.5 py-2 bg-gradient-to-r from-violet-600 to-rose-600 hover:from-violet-500 hover:to-rose-500 text-white text-xs font-extrabold rounded-xl transition-all cursor-pointer active:scale-95 shadow-md border-none flex-shrink-0"
            >
              전송
            </button>
          </div>
        </div>
      )}

      {/* Real-time Global AI Tutor Popup Modal */}
      {isRealTimeTutorOpen && (
        <div
          id="realtime-ai-tutor"
          onDragOver={handleRealTimeDragOver}
          onDrop={handleRealTimeDrop}
          style={(!isDesktop) ? {
            position: 'fixed',
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            zIndex: (showLockscreenQuiz || showTopicSlideModal) ? 10000002 : 99999,
            display: 'flex',
            flexDirection: 'column',
          } : {
            position: 'fixed',
            left: 'var(--realtime-tutor-x)',
            top: 'var(--realtime-tutor-y)',
            width: 'var(--realtime-tutor-w)',
            height: 'var(--realtime-tutor-h)',
            zIndex: (showLockscreenQuiz || showTopicSlideModal) ? 10000002 : 99999,
            display: 'flex',
            flexDirection: 'column',
          }}
          className={`bg-slate-900/95 shadow-2xl backdrop-blur-md font-sans overflow-hidden select-none animate-dragPopupFadeIn ${
            (!isDesktop) ? '' : 'border border-white/20 rounded-2xl'
          }`}
        >
          {/* Header */}
          <div
            onMouseDown={(!isDesktop) ? undefined : handleRealTimeMoveStart}
            onTouchStart={(!isDesktop) ? undefined : handleRealTimeMoveStart}
            className="flex items-center justify-between px-4 py-3 bg-slate-800/80 border-b border-slate-700/50 cursor-grab active:cursor-grabbing select-none"
          >
            <div className="flex items-center gap-2">
              <span className="text-base select-none leading-none">🤖</span>
              <span className="text-sm md:text-base font-extrabold text-white" style={{ fontSize: isDesktop ? '16px' : '14px' }}>실시간 AI 튜터</span>
            </div>
            <div className="flex items-center gap-1">
              {/* Reset Chat History */}
              {realTimeChatHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('대화 기록을 모두 초기화하시겠습니까?')) {
                      setRealTimeChatHistory([]);
                      localStorage.removeItem('anti_realtime_chat_history');
                    }
                  }}
                  className="p-1 hover:bg-slate-700/60 text-slate-400 hover:text-rose-400 rounded-lg transition-colors cursor-pointer border-none bg-transparent"
                  title="대화 기록 초기화"
                >
                  <Trash2 size={14} />
                </button>
              )}
              {/* Close Button */}
              <button
                type="button"
                onClick={() => setIsRealTimeTutorOpen(false)}
                className="p-1 hover:bg-slate-700/60 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer border-none bg-transparent"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Chat Messages */}
          <div
            ref={realTimeChatBodyRef}
            className="flex-grow overflow-y-auto overflow-x-hidden p-4 flex flex-col gap-3.5 select-text scrollbar-thin w-full max-w-full min-w-0"
            style={{ scrollbarWidth: 'thin' }}
            onScroll={handleRealTimeChatScroll}
          >
            {realTimeChatHistory.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center p-6 gap-3 select-none">
                <div className="p-4 bg-slate-800/60 rounded-3xl text-3xl animate-bounce">🤖</div>
                <div className="text-sm md:text-base font-extrabold text-slate-200" style={{ fontSize: isDesktop ? '16px' : '14px' }}>반갑습니다! 실시간 AI 튜터입니다.</div>
                <div className="text-xs md:text-sm text-slate-400 max-w-[280px] leading-relaxed" style={{ fontSize: isDesktop ? '16px' : '14px' }}>
                  Spaced Repetition 복습 스케줄러를 학습하며 생기는 이론적인 질문, 학습 팁 등 어떤 것이든 편하게 여쭤보세요! 👦👧
                </div>
              </div>
            ) : (
              realTimeChatHistory.map((msg, i) => (
                <div
                  key={i}
                  className={`flex flex-col gap-1 min-w-0 max-w-full ${msg.role === 'user' ? 'max-w-[85%] self-end items-end' : 'max-w-[98%] self-start items-start w-full tutor-msg-bubble-container'}`}
                >
                  {msg.role === 'user' ? (
                    <>
                      {msg.image && (
                        <div className="rounded-xl overflow-hidden border border-slate-700/60 max-w-[150px] mb-1">
                          <img src={`data:${msg.image.mimeType};base64,${msg.image.data}`} alt="attachment" className="w-full h-auto" />
                        </div>
                      )}
                      <div 
                        className="px-3.5 py-2 bg-indigo-600 text-white rounded-2xl rounded-tr-none text-sm md:text-base font-semibold leading-relaxed break-words shadow-sm max-w-full overflow-hidden whitespace-pre-wrap"
                        style={{ fontSize: isDesktop ? '16px' : '14px' }}
                      >
                        {msg.text?.includes('$') ? (
                          <LatexRenderer 
                            text={msg.text} 
                            katexLoaded={katexLoaded} 
                            isMarkdown={false} 
                            enableAddFormula={false} 
                          />
                        ) : (
                          msg.text
                        )}
                      </div>
                    </>
                  ) : (
                    <div 
                      className="px-3.5 py-2 bg-slate-800 text-slate-100 border border-slate-700/40 rounded-2xl rounded-tl-none text-sm md:text-base font-medium leading-relaxed break-words shadow-sm w-full min-w-0 overflow-hidden"
                      style={{ fontSize: isDesktop ? '16px' : '14px' }}
                    >
                      <LatexRenderer 
                        text={msg.text} 
                        katexLoaded={katexLoaded} 
                        isMarkdown={true} 
                        enableAddFormula={true} 
                        formulaSource="tutor" 
                        isRealTimeTutor={true} 
                      />
                      <div className="flex items-center gap-2 mt-2 pt-2 border-t border-slate-700/50">
                        {(() => {
                          const queryMsg = realTimeChatHistory[i - 1]?.text || selectedTopic?.title || 'AI 튜터 학습 토픽';
                          const cleanQueryTitle = queryMsg.split('\n')[0].replace(/[#*`]/g, '').trim().slice(0, 30);
                          const isSlideGen = !!generatingSlideTopicIds[cleanQueryTitle] || (selectedTopic && !!generatingSlideTopicIds[String(selectedTopic.id)]);
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                handleStartSlideGeneration(cleanQueryTitle, cleanQueryTitle, msg.text);
                              }}
                              className={`flex items-center gap-1.5 px-2.5 py-1 ${
                                isSlideGen 
                                  ? 'bg-amber-500/30 text-amber-200 border-amber-400 animate-pulse' 
                                  : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30 hover:border-amber-400/50'
                              } border rounded-lg text-xs font-bold transition-all cursor-pointer shadow-sm active:scale-95`}
                              title="이 AI 튜터 답변 내용으로 5장 PPT 슬라이드 덱 생성하기"
                            >
                              {isSlideGen ? (
                                <RefreshCw size={12} className="text-amber-400 animate-spin" />
                              ) : (
                                <Presentation size={12} className="text-amber-400" />
                              )}
                              <span>{isSlideGen ? 'PPT ⏳작성중' : '이 답변으로 PPT 만들기'}</span>
                            </button>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}

            {isRealTimeChatLoading && (
              <div 
                className="self-start flex items-center gap-2 bg-slate-800/50 border border-slate-700/30 px-3.5 py-2 rounded-2xl rounded-tl-none text-xs md:text-base text-slate-400 font-medium"
                style={{ fontSize: isDesktop ? '16px' : '14px' }}
              >
                <span className="flex gap-1">
                  <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                  <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                  <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
                </span>
                <span>답변을 생성하고 있습니다...</span>
              </div>
            )}
          </div>

          {/* Footer Input Area */}
          <form
            onSubmit={handleSendRealTimeMessage}
            className="p-3 bg-slate-800/40 border-t border-slate-700/40 flex flex-col gap-2 flex-shrink-0"
          >
            {realTimeAttachedImage && (
              <div className="flex items-center gap-2 bg-slate-800/80 border border-slate-700/50 p-1.5 rounded-xl self-start">
                <img
                  src={`data:${realTimeAttachedImage.mimeType};base64,${realTimeAttachedImage.data}`}
                  alt="preview"
                  className="w-8 h-8 rounded object-cover"
                />
                <span className="text-[10px] text-slate-300 truncate max-w-[120px] font-bold">{realTimeAttachedImage.name}</span>
                <button
                  type="button"
                  onClick={handleClearRealTimeAttachedImage}
                  className="text-[10px] text-rose-400 hover:text-rose-300 font-bold border-none bg-transparent cursor-pointer ml-1"
                >
                  ✕
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => realTimeFileInputRef.current?.click()}
                disabled={isRealTimeChatLoading}
                className="w-8 h-8 hover:bg-slate-700/50 text-slate-400 hover:text-slate-200 rounded-xl flex items-center justify-center transition-all cursor-pointer active:scale-95 flex-shrink-0 border-none bg-transparent"
                title="이미지 첨부"
              >
                <Paperclip size={14} />
              </button>
              <input
                type="file"
                ref={realTimeFileInputRef}
                onChange={handleRealTimeImageAttachment}
                accept="image/*"
                className="hidden"
              />

              <textarea
                ref={realTimeTutorInputRef}
                value={realTimeTutorInput}
                onChange={(e) => {
                  setRealTimeTutorInput(e.target.value);
                  e.target.style.height = 'auto';
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                }}
                onPaste={handleRealTimePasteImage}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (isDesktop && !e.shiftKey) {
                      e.preventDefault();
                      if ((realTimeTutorInput.trim() || realTimeAttachedImage) && !isRealTimeChatLoading) {
                        handleSendRealTimeMessage(e);
                      }
                    }
                  }
                }}
                disabled={isRealTimeChatLoading}
                placeholder="실시간 튜터에게 질문하기..."
                rows={1}
                className="flex-grow bg-slate-950 border border-slate-800 focus:border-brand-500/80 text-white text-sm md:text-base rounded-xl px-3 py-2 focus:outline-none transition-all placeholder-slate-500 resize-none overflow-y-auto min-h-[40px] max-h-[120px] leading-relaxed"
                style={{ fontSize: isDesktop ? '16px' : '14px' }}
              />

              <button
                type="submit"
                disabled={(!realTimeTutorInput.trim() && !realTimeAttachedImage) || isRealTimeChatLoading}
                className="w-8 h-8 bg-gradient-to-tr from-brand-600 to-indigo-500 hover:from-brand-500 hover:to-indigo-400 text-white rounded-xl flex items-center justify-center transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer active:scale-95 flex-shrink-0 border-none"
              >
                <Send size={13} />
              </button>
            </div>
          </form>

          {/* Resize Handle */}
          {(isDesktop) && (
            <div
              onMouseDown={handleRealTimeResizeStart}
              onTouchStart={handleRealTimeResizeStart}
              className="absolute bottom-0 right-0 w-5 h-5 cursor-se-resize flex items-end justify-end p-0.5 select-none"
              style={{ zIndex: 100000 }}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" className="text-slate-500 hover:text-slate-300 transition-colors">
                <path d="M10,0 L0,10 M10,3 L3,10 M10,6 L6,10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>
          )}
        </div>
      )}
    </>
  );
}

export default GlobalTutorPopups;
