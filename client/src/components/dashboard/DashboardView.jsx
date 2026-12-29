import { Brain, Check, CheckCircle, Clock, Copy, FileCode, FileText, Image, PlusCircle, RefreshCw, Trash2 } from 'lucide-react';
import { extractTitleFromHtml } from '../../utils/appHelpers';
import React from 'react';

export function DashboardView({
  autoExtractedTitleRef,
  calculationImageFiles,
  calculationImagePreviews,
  category,
  editingTitleText,
  editingTopicId,
  formulaAcronyms,
  formulaTables,
  getCategoryBadgeText,
  getRoundBadgeStyle,
  handleCompleteReview,
  handleOpenAIQuestions,
  handleRegisterTopic,
  handleRemoveImage,
  handleRequestMixedReview,
  handleRequestWeakPoints,
  handleSaveTopicTitle,
  handleSuggestTitleFromHtml,
  handleSuggestTitleFromImage,
  hiddenBonusTopicIds,
  htmlTextareaRef,
  isDesktop,
  loadingReviews,
  loadingWeakPoints,
  referenceDate,
  setCalculationImageFiles,
  setCalculationImagePreviews,
  setCategory,
  setEditingTitleText,
  setEditingTopicId,
  setTitle,
  showNotification,
  submitLoading,
  suggestTitleLoading,
  title,
  todayReviews
}) {
  return (
    <>
          {/* DASHBOARD VIEW (Two Column) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch lg:h-[calc(100vh-325px)] lg:overflow-hidden">
            
            {/* LEFT: Today's review items list */}
            <section className="lg:col-span-7 space-y-5 flex flex-col lg:h-full lg:min-h-0">
              <div className="flex justify-between items-center flex-wrap gap-3">
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Clock size={20} className="text-brand-400" />
                    <h2 className="text-lg font-bold text-white">오늘의 복습 토픽 목록</h2>
                  </div>
                  <button
                    onClick={handleRequestWeakPoints}
                    disabled={loadingWeakPoints}
                    className="text-[10px] px-2.5 py-1.5 rounded-lg font-black transition-all cursor-pointer flex items-center gap-1 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed bg-amber-950/60 hover:bg-amber-900/60 text-amber-300 border border-amber-500/30 glow-amber-hover"
                    title="이전 복습 성적이 낮았던 약점 토픽을 추가 추천받아 복습"
                  >
                    {loadingWeakPoints ? '⏳ 불러오는 중...' : '💡 약점'}
                  </button>
                  
                  {(() => {
                    const hasItems = formulaTables.length > 0 || formulaAcronyms.length > 0;
                    return (
                      <button
                        onClick={handleRequestMixedReview}
                        disabled={!hasItems}
                        className={`text-[10px] px-2.5 py-1.5 rounded-lg font-black transition-all cursor-pointer flex items-center gap-1 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed bg-violet-950/60 hover:bg-violet-900/60 text-violet-300 border border-violet-500/30 glow-purple-hover`}
                        title="금회(오늘) 추가 및 저장한 표, 앞글자, 개요, 그림 리스트를 조합하여 10개 복습 문제를 출제합니다."
                      >
                        📝 믹스
                      </button>
                    );
                  })()}
                </div>
                {isDesktop && (
                  <span className="text-xs font-bold text-slate-400 bg-slateCustom-900 border border-slate-800 rounded-lg px-2.5 py-1">
                    총 {todayReviews.filter(r => !(r.isBonus && hiddenBonusTopicIds.includes(r.topic_id))).length}개 대기 중
                  </span>
                )}
              </div>

              {loadingReviews ? (
                <div className="glass-panel rounded-3xl p-12 border border-slate-800 flex flex-col items-center justify-center gap-4">
                  <RefreshCw className="animate-spin text-brand-500" size={32} />
                  <p className="text-sm font-medium text-slate-400">데이터를 불러오는 중입니다...</p>
                </div>
              ) : todayReviews.filter(r => !(r.isBonus && hiddenBonusTopicIds.includes(r.topic_id))).length === 0 ? (
                /* Empty state */
                <div className="glass-panel rounded-3xl p-12 border border-slate-800 text-center flex flex-col items-center justify-center">
                  <div className="p-4 bg-emerald-950/30 text-emerald-400 rounded-full mb-4 animate-pulse-slow">
                    <CheckCircle size={36} />
                  </div>
                  <h3 className="text-lg font-bold text-white mb-2">오늘 예정된 복습이 모두 완료되었습니다!</h3>
                  <p className="text-sm text-slate-400 max-w-sm leading-relaxed">
                    에빙하우스 망각곡선 필터 기준, 복습 대상인 토픽이 없습니다. 새로운 학습 토픽을 등록하거나 복습 기준일을 미래 날짜로 변경하여 테스트해 보세요.
                  </p>
                </div>
              ) : (
                /* Card List */
                <div className="space-y-4 lg:flex-1 lg:min-h-0 lg:overflow-y-auto md:max-h-[calc(100vh-300px)] overflow-y-auto md:pr-2 custom-vertical-scrollbar">
                  {todayReviews.map((item) => {
                    if (item.isBonus && hiddenBonusTopicIds.includes(item.topic_id)) {
                      return null;
                    }
                    return (
                      <div 
                        key={item.schedule_id || `bonus_${item.topic_id}`}
                        className="glass-panel rounded-2xl p-5 border border-slate-800 hover:border-slate-700/80 transition-all duration-200 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 glow-purple-hover"
                      >
                      <div className="space-y-2.5 flex-grow min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          {item.isBonus ? (
                            <span className="text-[10px] bg-amber-950/60 text-amber-300 border border-amber-500/30 font-extrabold px-2.5 py-1 rounded-full flex items-center gap-1">
                              💡 약점 보완 추천 {item.score !== undefined && item.score !== null ? `(이전 점수: ${item.score}점)` : ''}
                            </span>
                          ) : (
                            <span className={`text-[10px] font-black px-2.5 py-1 rounded-full uppercase tracking-wider ${getRoundBadgeStyle(item.review_round)}`}>
                              {item.review_round}회차 복습
                            </span>
                          )}
                          {!item.isBonus && !(typeof item.topic_id === 'string' && item.topic_id.startsWith('mixed_')) && item.planned_date < referenceDate && (() => {
                            const p = new Date(item.planned_date);
                            const r = new Date(referenceDate);
                            const diffDays = Math.round((r.getTime() - p.getTime()) / (1000 * 60 * 60 * 24));
                            return (
                              <span className="text-[10px] bg-rose-950/60 text-rose-300 border border-rose-500/30 font-bold px-2 py-0.5 rounded-full">
                                {diffDays}일 지연
                              </span>
                            );
                          })()}
                          {item.pdf_name && (
                            <span className="text-[10px] bg-slate-900 text-slate-400 border border-slate-800 font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                              {(() => {
                                const name = item.pdf_name.toLowerCase();
                                if (name.endsWith('.html') || name.endsWith('.htm')) {
                                  return (
                                    <>
                                      <FileCode size={10} />
                                      <span>HTML 첨부</span>
                                    </>
                                  );
                                }
                                if (name.endsWith('.png') || name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.gif') || name.endsWith('.webp')) {
                                  return (
                                    <>
                                      <Image size={10} />
                                      <span>그림 첨부</span>
                                    </>
                                  );
                                }
                                return (
                                  <>
                                    <FileText size={10} />
                                    <span>PDF 첨부</span>
                                  </>
                                );
                              })()}
                            </span>
                          )}
                        </div>

                        {editingTopicId === item.topic_id ? (
                          <div className="flex items-center gap-1.5 w-full select-text max-w-md" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              value={editingTitleText}
                              onChange={(e) => setEditingTitleText(e.target.value)}
                              className="flex-grow bg-slate-950 border border-violet-500 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveTopicTitle(item.topic_id);
                                else if (e.key === 'Escape') setEditingTopicId(null);
                              }}
                            />
                            <button
                              onClick={() => handleSaveTopicTitle(item.topic_id)}
                              className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded text-[10px] font-bold cursor-pointer transition-colors"
                            >
                              저장
                            </button>
                            <button
                              onClick={() => setEditingTopicId(null)}
                              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[10px] font-bold cursor-pointer transition-colors"
                            >
                              취소
                            </button>
                          </div>
                        ) : (
                          <h3 
                            onClick={() => {
                              setEditingTopicId(item.topic_id);
                              setEditingTitleText(item.title);
                            }}
                            className="text-base md:text-lg font-bold text-white tracking-tight cursor-pointer hover:text-violet-400 decoration-dotted hover:underline"
                            title="클릭 시 제목을 수정합니다."
                          >
                            {item.category === '계산' ? (
                              <span className="inline-flex items-center bg-violet-950/40 text-violet-400 border border-violet-500/20 px-1.5 py-0.5 rounded text-[10px] font-black select-none mr-2 align-middle">
                                {getCategoryBadgeText('계산', item.pdf_name, item.title, item.keywords)}
                              </span>
                            ) : (
                              <span className="inline-flex items-center bg-slate-950/40 text-slate-400 border border-slate-800 px-1.5 py-0.5 rounded text-[10px] font-black select-none mr-2 align-middle">
                                {getCategoryBadgeText('일반', item.pdf_name, item.title, item.keywords)}
                              </span>
                            )}
                            <span className="align-middle break-all">{item.title}</span>
                          </h3>
                        )}

                        {/* Keyword list */}
                        {item.keywords && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {item.keywords.split(/[,#\s]+/).filter(Boolean).map((kw, i) => (
                              <span key={i} className="text-xs bg-slateCustom-900 text-slate-400 border border-slate-800/80 px-2 py-0.5 rounded-md font-medium">
                                #{kw}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex flex-row flex-nowrap items-center gap-2 w-full md:w-auto pt-3 md:pt-0 border-t border-slate-800/60 md:border-t-0 justify-end shrink-0">
                        {/* 소스 + Gemini 복습 */}
                        <button
                          onClick={() => handleOpenAIQuestions(item.topic_id, item.title, item.keywords, item.pdf_name, 'ai', item.schedule_id, item.review_round, item.isBonus, false, item.category)}
                          className="flex-grow md:flex-grow-0 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-violet-950/60 hover:bg-violet-900/60 text-violet-300 border border-violet-500/20 text-xs font-bold transition-all duration-200 animate-pulse-slow"
                          title="소스 + Gemini AI로 고난도 문제 생성"
                        >
                          <Brain size={13} />
                          🧠 복습하기
                        </button>
                        {/* 복습 완료 */}
                        <button
                          onClick={() => handleCompleteReview(item.schedule_id, item.title, item.review_round, item.isBonus, item.topic_id)}
                          className="flex-grow md:flex-grow-0 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-bold transition-all duration-200 hover:scale-105 active:scale-95"
                        >
                          <Check size={13} />
                          복습완료
                        </button>
                      </div>
                    </div>
                  ); })}
                </div>
              )}
            </section>

            {/* RIGHT: Today's study registration form */}
            <section className="hidden lg:block w-full lg:col-span-5 glass-panel rounded-3xl p-5 md:p-6 border border-slate-800/80 shadow-xl mt-6 lg:mt-0 lg:h-full lg:overflow-y-auto">
              <div className="flex items-center gap-2 mb-6">
                <PlusCircle size={20} className="text-brand-400" />
                <h2 className="text-lg font-bold text-white">오늘 공부한 토픽 등록</h2>
              </div>

              <form onSubmit={handleRegisterTopic} className="space-y-5">
                <div>
                  <label className="block text-xs font-bold text-slate-400 mb-2 uppercase tracking-wider">
                    토픽 제목 <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input 
                      type="text" 
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="예: B-Tree와 B+Tree 구조 및 비교"
                      className="w-full bg-slateCustom-900/90 border border-slate-800 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 outline-none transition-all duration-200"
                      required
                    />
                    {suggestTitleLoading && (
                      <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-xs text-brand-400 font-bold select-none bg-slateCustom-900 pl-2">
                        <RefreshCw className="animate-spin text-brand-400" size={13} />
                        <span>제목 추천 중...</span>
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-400 mb-2 uppercase tracking-wider">
                    토픽 구분
                  </label>
                  <div className="flex bg-slateCustom-900/60 p-1.5 rounded-xl border border-slate-800 gap-1.5 w-full">
                    <button
                      type="button"
                      onClick={() => setCategory('일반')}
                      className={`flex-1 py-2 text-center text-xs font-extrabold rounded-lg transition-all duration-200 cursor-pointer select-none ${
                        category === '일반'
                          ? 'bg-gradient-to-r from-brand-600 to-indigo-600 text-white shadow-md'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slateCustom-900/40'
                      }`}
                    >
                      일반토픽
                    </button>
                    <button
                      type="button"
                      onClick={() => setCategory('계산')}
                      className={`flex-1 py-2 text-center text-xs font-extrabold rounded-lg transition-all duration-200 cursor-pointer select-none ${
                        category === '계산'
                          ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-md'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slateCustom-900/40'
                      }`}
                    >
                      계산문제
                    </button>
                  </div>
                </div>

                {category === '계산' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-400 mb-2 uppercase tracking-wider">
                      계산문제 업로드
                    </label>
                    
                    <div className="w-full">
                      {/* Clipboard Paste Zone */}
                      <div 
                        tabIndex={0}
                        onPaste={(e) => {
                          const items = e.clipboardData?.items;
                          if (!items) return;
                          
                          const wasEmpty = calculationImageFiles.length === 0;
                          let imageCount = 0;

                          for (let i = 0; i < items.length; i++) {
                            if (items[i].type.indexOf('image') !== -1) {
                              const blob = items[i].getAsFile();
                              if (blob) {
                                imageCount++;
                                const file = new window.File([blob], `screenshot_${Date.now()}_${imageCount}.png`, { type: blob.type });
                                setCalculationImageFiles(prev => [...prev, file]);
                                setCategory('계산');
                                const reader = new FileReader();
                                reader.onload = (event) => {
                                  const result = event.target.result;
                                  setCalculationImagePreviews(prev => [...prev, result]);
                                  if (wasEmpty && imageCount === 1) {
                                    handleSuggestTitleFromImage(result, blob.type);
                                  }
                                };
                                reader.readAsDataURL(file);
                                showNotification('클립보드에서 스크린샷 이미지를 성공적으로 가져왔습니다!');
                                e.preventDefault();
                              }
                            }
                          }
                        }}
                        className="border border-dashed border-slate-800 rounded-xl p-4 text-center cursor-pointer flex flex-col items-center justify-center transition-all duration-200 bg-slateCustom-900/30 hover:bg-slateCustom-900/50 hover:border-violet-500/50 outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 min-h-[120px]"
                      >
                        {calculationImagePreviews.length === 0 ? (
                          <>
                            <Copy size={20} className="text-slate-500 mb-1.5" />
                            <p className="text-xs font-bold text-slate-300">클립보드 스크린샷</p>
                            <p className="text-[10px] text-slate-500 mt-1">클릭 후 Ctrl+V로 붙여넣기</p>
                          </>
                        ) : (
                          <div className="flex flex-col items-center gap-3.5 w-full">
                            <div className="flex flex-wrap items-center justify-center gap-3">
                              {calculationImagePreviews.map((preview, idx) => (
                                <div key={idx} className="relative group shrink-0" onClick={(e) => e.stopPropagation()}>
                                  <img 
                                    src={preview} 
                                    alt={`Pasted ${idx}`} 
                                    className="h-16 w-auto object-contain rounded-lg border border-slate-700 bg-slate-950/80 shadow-md" 
                                  />
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleRemoveImage(idx);
                                    }}
                                    className="absolute -top-1.5 -right-1.5 w-4.5 h-4.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg transition-all duration-200 border border-slate-900 active:scale-90 cursor-pointer"
                                    title="이미지 제거"
                                  >
                                    <Trash2 size={9} />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider">
                    HTML 코딩 직접 입력
                  </label>
                  <textarea
                    ref={htmlTextareaRef}
                    onChange={(e) => {
                      const extracted = extractTitleFromHtml(e.target.value);
                      if (extracted && (title === '' || title === autoExtractedTitleRef.current)) {
                        setTitle(extracted);
                        autoExtractedTitleRef.current = extracted;
                      }
                    }}
                    onBlur={(e) => handleSuggestTitleFromHtml(e.target.value)}
                    rows={6}
                    placeholder="HTML 코드 내용을 여기에 직접 붙여넣거나 코딩하여 토픽 자료로 등록하세요."
                    className="w-full bg-slateCustom-900/90 border border-slate-800 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 rounded-xl px-4 py-3 text-xs font-mono text-slate-100 placeholder-slate-500 outline-none transition-all duration-200 resize-none"
                  />
                </div>

                <button 
                  type="submit" 
                  disabled={submitLoading}
                  className="w-full bg-gradient-to-r from-brand-600 to-indigo-600 text-white rounded-xl py-3.5 font-black text-sm hover:from-brand-500 hover:to-indigo-500 transition-all duration-300 shadow-lg shadow-brand-950/40 border border-brand-500/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed glow-purple-hover"
                >
                  {submitLoading ? (
                    <>
                      <RefreshCw className="animate-spin" size={16} />
                      토픽 등록 스케줄링 중...
                    </>
                  ) : (
                    <>
                      <PlusCircle size={16} />
                      오늘 공부 토픽으로 등록
                    </>
                  )}
                </button>
              </form>
            </section>
          </div>
    </>
  );
}

export default DashboardView;
