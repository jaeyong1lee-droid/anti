import React from 'react';
import { Activity, Cpu, Sparkles, X } from 'lucide-react';
import { API_BASE } from '../utils/config';
import { safeLocalStorage } from '../utils/storage';
import {
  ALL_SELECTABLE_MODELS,
  DEFAULT_STAGE_MODELS,
  STAGE_META_LIST,
  getModelDisplayName
} from '../utils/appHelpers';

export function AiControlModals({
  aiHistory,
  allowGradingFallback,
  executeRegenerateQuestion,
  handleStageModelChange,
  handleToggleGradingFallback,
  modelPopupPos,
  setAiHistory,
  setRegenTargetInfo,
  setShowAiHistoryModal,
  setShowModelSelectModal,
  setShowRegenTypeModal,
  showAiHistoryModal,
  showModelSelectModal,
  showRegenTypeModal,
  stageModels
}) {
  return (
    <>
      {/* 문제 변환 타입 선택 모달 */}
      {showRegenTypeModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md transition-all duration-300 animate-fadeIn" onClick={() => { setShowRegenTypeModal(false); setRegenTargetInfo(null); }}>
          <div className="relative w-full max-w-sm flex flex-col bg-slate-900/95 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden glassmorphism text-slate-100 font-sans" onClick={(e) => e.stopPropagation()}>
            
            {/* 헤더 */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800/80 bg-slate-950/45">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-400">
                  <Sparkles size={16} />
                </div>
                <div className="text-left">
                  <h3 className="text-sm font-black tracking-tight text-white">문제 변환 유형 선택</h3>
                  <p className="text-[10px] text-slate-400 mt-0.5">원하시는 형태의 문제 유형을 선택하십시오.</p>
                </div>
              </div>
              <button
                onClick={() => { setShowRegenTypeModal(false); setRegenTargetInfo(null); }}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-all cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* 본문 버튼 리스트 */}
            <div className="p-5 flex flex-col gap-3">
              <button
                onClick={() => executeRegenerateQuestion('mc')}
                className="w-full py-3 px-4 rounded-xl border border-violet-500/30 bg-violet-950/40 hover:bg-violet-900 text-violet-300 hover:text-white text-xs font-black transition-all active:scale-[0.98] cursor-pointer flex items-center justify-between shadow-md"
              >
                <span>1. 객관식 (4지선다)</span>
                <span className="text-[10px] text-violet-400/80">선택</span>
              </button>
              <button
                onClick={() => executeRegenerateQuestion('subj')}
                className="w-full py-3 px-4 rounded-xl border border-amber-500/30 bg-amber-950/40 hover:bg-amber-900 text-amber-300 hover:text-white text-xs font-black transition-all active:scale-[0.98] cursor-pointer flex items-center justify-between shadow-md"
              >
                <span>2. 주관식 (개념/대책 랜덤)</span>
                <span className="text-[10px] text-amber-400/80">선택</span>
              </button>
              <button
                onClick={() => executeRegenerateQuestion('table')}
                className="w-full py-3 px-4 rounded-xl border border-emerald-500/30 bg-emerald-950/40 hover:bg-emerald-900 text-emerald-350 hover:text-white text-xs font-black transition-all active:scale-[0.98] cursor-pointer flex items-center justify-between shadow-md"
              >
                <span>3. 칸채우기 (비교 표채우기)</span>
                <span className="text-[10px] text-emerald-400/80">선택</span>
              </button>
              <button
                onClick={() => executeRegenerateQuestion('refresh')}
                className="w-full py-3 px-4 rounded-xl border border-sky-500/30 bg-sky-950/40 hover:bg-sky-900 text-sky-300 hover:text-white text-xs font-black transition-all active:scale-[0.98] cursor-pointer flex items-center justify-between shadow-md"
              >
                <span>4. 변환 (그 자체 문제 새로고침)</span>
                <span className="text-[10px] text-sky-400/80">선택</span>
              </button>
            </div>

            {/* 푸터 */}
            <div className="px-5 py-3.5 border-t border-slate-800/80 bg-slate-950/30 flex justify-end">
              <button
                onClick={() => { setShowRegenTypeModal(false); setRegenTargetInfo(null); }}
                className="px-3.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-black transition-all cursor-pointer active:scale-95"
              >
                취소
              </button>
            </div>

          </div>
        </div>
      )}

      {/* 중요 단계별 API 모델 현황 및 드롭다운 선택 팝업 */}
      {showModelSelectModal && (
        <>
          {/* 투명 백드롭 (배경 블러 없음) */}
          <div className="fixed inset-0 z-[9998]" onClick={() => setShowModelSelectModal(false)} />
          <div
            className="fixed z-[9999] w-[320px] sm:w-[350px] flex flex-col bg-slate-900/98 border border-slate-700/70 rounded-2xl shadow-2xl overflow-hidden animate-fadeIn"
            style={
              modelPopupPos
                ? {
                    top: `${Math.min(modelPopupPos.top, (typeof window !== 'undefined' ? window.innerHeight : 800) - 390)}px`,
                    left: `${Math.max(175, Math.min(modelPopupPos.left, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 180))}px`,
                    transform: 'translateX(-50%)'
                  }
                : { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }
            }
            onClick={(e) => e.stopPropagation()}
          >
            {/* 헤더 */}
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800 bg-slate-950/70">
              <div className="flex items-center gap-2">
                <Cpu size={14} className="text-emerald-400" />
                <span className="text-xs font-black text-white tracking-tight">중요 단계별 API 모델 현황</span>
              </div>
              <button
                type="button"
                onClick={() => setShowModelSelectModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                title="닫기"
              >
                <X size={14} />
              </button>
            </div>

            {/* 단계별 현황 및 드롭다운 목록 */}
            <div className="p-3 flex flex-col gap-2.5">
              {STAGE_META_LIST.map((stageItem) => {
                const selectedVal = (stageModels && stageModels[stageItem.key]) || DEFAULT_STAGE_MODELS[stageItem.key];
                const isClaude = selectedVal && selectedVal.startsWith('claude-');
                return (
                  <div
                    key={stageItem.key}
                    className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700/80 transition-colors"
                  >
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black text-slate-100 whitespace-nowrap">{stageItem.label}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold whitespace-nowrap border ${
                            isClaude
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          {isClaude ? '클로드' : '제미나이'}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 truncate mt-0.5">{stageItem.desc}</span>
                    </div>

                    <select
                      value={selectedVal}
                      onChange={(e) => handleStageModelChange(stageItem.key, e.target.value)}
                      className={`w-[155px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-900 border outline-none cursor-pointer transition-colors ${
                        isClaude
                          ? 'text-amber-300 border-amber-500/40 focus:border-amber-400'
                          : 'text-emerald-300 border-emerald-500/40 focus:border-emerald-400'
                      }`}
                    >
                      <optgroup label="Claude API (클로드)" className="bg-slate-900 text-amber-300">
                        {ALL_SELECTABLE_MODELS.filter(m => m.startsWith('claude-')).map(m => (
                          <option key={m} value={m} className="bg-slate-900 text-slate-100 font-semibold">
                            {getModelDisplayName(m)}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Gemini API (제미나이)" className="bg-slate-900 text-emerald-300">
                        {ALL_SELECTABLE_MODELS.filter(m => m.startsWith('gemini-')).map(m => (
                          <option key={m} value={m} className="bg-slate-900 text-slate-100 font-semibold">
                            {getModelDisplayName(m)}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                );
              })}

              {/* 옵션 B: 채점 시 타 모델 자동 폴백 허용 토글 */}
              <div className="mt-1 pt-2.5 border-t border-slate-800/90 flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800/80">
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-black text-slate-100 whitespace-nowrap">채점 모델 자동 폴백</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold whitespace-nowrap border ${
                        allowGradingFallback
                          ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      }`}
                    >
                      {allowGradingFallback ? '백업 허용' : '모델 고정'}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 leading-snug mt-0.5">
                    {allowGradingFallback
                      ? '오류/한도 시 백업 모델로 자동 전환'
                      : '선택 모델 고정 (다중 API 키만 회전)'}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={allowGradingFallback}
                  onClick={handleToggleGradingFallback}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    allowGradingFallback ? 'bg-sky-500' : 'bg-slate-700'
                  }`}
                  title="채점 중 오류/할당량 초과 발생 시 다른 모델로 자동 전환할지 여부"
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      allowGradingFallback ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* AI 작업이력 팝업 모달 */}
      {showAiHistoryModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5 bg-slate-950/85 backdrop-blur-md transition-all duration-300 animate-fadeIn" onClick={() => setShowAiHistoryModal(false)}>
          <div className="relative w-full max-w-[96vw] max-h-[92vh] h-[92vh] flex flex-col bg-slate-900/95 border border-slate-700/60 rounded-2xl shadow-2xl overflow-hidden glassmorphism text-slate-100 font-sans" onClick={(e) => e.stopPropagation()}>
            
            {/* 헤더 */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/45">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-violet-500/10 border border-violet-500/30 rounded-xl text-violet-400">
                  <Activity size={20} className="animate-pulse" />
                </div>
                <div className="text-left">
                  <h3 className="text-lg font-black tracking-tight text-white">AI 작업 이력 및 검수 로그</h3>
                  <p className="text-xs text-slate-400 mt-0.5">시스템이 실행한 실시간 AI 호출 상태와 자가검증(Self-Healing) 교정 이력을 모니터링합니다.</p>
                </div>
              </div>
              <button
                onClick={() => setShowAiHistoryModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-all cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* 본문 */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4 min-h-[300px] text-left">
              {aiHistory.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-500 space-y-3">
                  <span className="text-4xl">📭</span>
                  <p className="text-sm font-medium">기록된 AI 작업 이력이 없습니다.</p>
                </div>
              ) : (
                aiHistory.map((item) => {
                  const isRunning = item.status === 'running';
                  const isSuccess = item.status === 'success';
                  
                  return (
                    <div 
                      key={item.id} 
                      className={`group border rounded-xl overflow-hidden transition-all duration-200 ${
                        isRunning ? 'bg-amber-950/10 border-amber-500/30 shadow-lg shadow-amber-500/5' :
                        isSuccess ? 'bg-slate-900/40 border-slate-800/80 hover:border-slate-700/80' :
                        'bg-rose-950/10 border-rose-500/20'
                      }`}
                    >
                      {/* 카드 상단 헤더 */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 gap-2 bg-slate-950/20 border-b border-slate-800/40">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          {/* 작업 구분 배지 */}
                          <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
                            isRunning ? 'bg-amber-500/20 text-amber-300 border border-amber-500/35 animate-pulse' :
                            isSuccess ? 'bg-violet-500/20 text-violet-300 border border-violet-500/20' :
                            'bg-rose-500/20 text-rose-300 border border-rose-500/20'
                          }`}>
                            {item.taskName}
                          </span>
                          
                          <h4 className="text-sm font-bold text-white tracking-tight">{item.topicTitle}</h4>
                          
                          {/* 모델명 */}
                          <span className="text-[10px] font-medium font-mono text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700">
                            {item.modelName || 'gemini-3.5-flash-lite'}
                          </span>
                        </div>
                        
                        <div className="flex items-center gap-3 text-xs text-slate-400">
                          {/* 실행 시간 */}
                          <span>
                            {new Date(item.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                          </span>
                          
                          {/* 상태 표시 */}
                          <span className={`flex items-center gap-1 font-bold ${
                            isRunning ? 'text-amber-400' :
                            isSuccess ? 'text-emerald-400' :
                            'text-rose-400'
                          }`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${
                              isRunning ? 'bg-amber-400 animate-ping' :
                              isSuccess ? 'bg-emerald-400' :
                              'bg-rose-400'
                            }`} />
                            {isRunning ? `실행 중 (${item.percent}%)` : isSuccess ? '완료' : '오류'}
                          </span>
                        </div>
                      </div>
                      
                      {/* 카드 바디 (로그 전개 영역) */}
                      <div className="p-4 space-y-4 text-xs">
                        
                        {/* 3분할 패널: [1] 지금의 정보 (진행 타임라인 로그) | [2] 위키피디아 검색사항 | [3] KCSC 검색사항 */}
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 items-stretch">
                          {/* 창 1: 지금의 정보 (진행 타임라인 로그) */}
                          <div className="flex flex-col bg-slate-950/60 border border-slate-800/90 rounded-xl overflow-hidden shadow-inner">
                            <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-900/70 border-b border-slate-800/80">
                              <span className="font-bold text-slate-200 flex items-center gap-1.5 text-xs">
                                <span className="text-violet-400">⏳</span> 1. 진행 타임라인 로그
                              </span>
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700/60">
                                {(item.timeline || []).length}개 기록
                              </span>
                            </div>
                            <div className="p-3 font-mono text-[11px] leading-relaxed text-slate-350 space-y-1.5 max-h-[220px] overflow-y-auto flex-1">
                              {(item.timeline || []).length === 0 ? (
                                <div className="text-slate-500 italic py-6 text-center">기록된 타임라인이 없습니다.</div>
                              ) : (
                                (item.timeline || []).map((line, idx) => (
                                  <div key={idx} className="flex gap-2 items-start">
                                    <span className="text-slate-500 select-none text-[10px] mt-0.5 font-sans">[{idx + 1}]</span>
                                    <span className={idx === (item.timeline || []).length - 1 && isRunning ? 'text-amber-300 font-medium' : 'text-slate-300'}>
                                      {line}
                                    </span>
                                  </div>
                                ))
                              )}
                            </div>
                          </div>

                          {/* 창 2: 위키피디아 검색사항 */}
                          <div className="flex flex-col bg-slate-950/60 border border-sky-500/25 rounded-xl overflow-hidden shadow-inner">
                            <div className="flex items-center justify-between px-3.5 py-2.5 bg-sky-950/30 border-b border-sky-500/20">
                              <span className="font-bold text-sky-300 flex items-center gap-1.5 text-xs">
                                <span>📚</span> 2. 위키피디아 검색사항
                              </span>
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-900/40 text-sky-300 border border-sky-500/30">
                                Wikipedia Grounding
                              </span>
                            </div>
                            <div className="p-3 text-[11px] leading-relaxed text-slate-300 max-h-[220px] overflow-y-auto flex-1">
                              {item.wikiGrounding ? (
                                <div className="whitespace-pre-wrap font-sans text-sky-200/90 text-left space-y-1">
                                  {item.wikiGrounding}
                                </div>
                              ) : (
                                <div className="flex flex-col items-center justify-center py-6 text-slate-500 space-y-2 text-center h-full">
                                  <span className="text-xs">위키피디아 지식 검색 내역이 비어 있습니다.</span>
                                    <button
                                      type="button"
                                      onClick={async (e) => {
                                        e.stopPropagation();
                                        const q = item.queryText || item.topicTitle || '지반공학';
                                        try {
                                          const res = await fetch(`${API_BASE}/api/wiki/grounding?q=${encodeURIComponent(q)}`);
                                          const json = await res.json();
                                          if (json && json.groundingContext) {
                                            setAiHistory(prev => {
                                              const updated = prev.map(h => h.id === item.id ? { ...h, wikiGrounding: json.groundingContext } : h);
                                              safeLocalStorage.setItem('anti_ai_history', JSON.stringify(updated));
                                              return updated;
                                            });
                                          }
                                        } catch (err) {
                                          console.warn('Manual wiki fetch error:', err);
                                        }
                                      }}
                                      className="px-2.5 py-1 text-[11px] bg-sky-600/30 hover:bg-sky-600/50 text-sky-200 border border-sky-500/40 rounded-lg transition-all cursor-pointer font-bold active:scale-95"
                                    >
                                      🔍 위키피디아 즉시 조회
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* 창 3: KCSC 검색사항 */}
                            <div className="flex flex-col bg-slate-950/60 border border-emerald-500/25 rounded-xl overflow-hidden shadow-inner">
                              <div className="flex items-center justify-between px-3.5 py-2.5 bg-emerald-950/30 border-b border-emerald-500/20">
                                <span className="font-bold text-emerald-300 flex items-center gap-1.5 text-xs">
                                  <span>🏛️</span> 3. KCSC 검색사항
                                </span>
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-900/40 text-emerald-300 border border-emerald-500/30">
                                  KDS / KCS 기준값
                                </span>
                              </div>
                              <div className="p-3 text-[11px] leading-relaxed text-slate-300 max-h-[220px] overflow-y-auto flex-1">
                                {item.kcscGrounding ? (
                                  <div className="whitespace-pre-wrap font-sans text-emerald-200/90 text-left space-y-1">
                                    {item.kcscGrounding}
                                  </div>
                                ) : (
                                  <div className="flex flex-col items-center justify-center py-6 text-slate-500 space-y-2 text-center h-full">
                                    <span className="text-xs">KCSC 국가건설기준 검색 내역이 비어 있습니다.</span>
                                    <button
                                      type="button"
                                      onClick={async (e) => {
                                        e.stopPropagation();
                                        const q = item.queryText || item.topicTitle || '지반공학';
                                        try {
                                          const res = await fetch(`${API_BASE}/api/kcsc/grounding?q=${encodeURIComponent(q)}`);
                                          const json = await res.json();
                                          if (json && json.groundingContext) {
                                            setAiHistory(prev => {
                                              const updated = prev.map(h => h.id === item.id ? { ...h, kcscGrounding: json.groundingContext } : h);
                                              safeLocalStorage.setItem('anti_ai_history', JSON.stringify(updated));
                                              return updated;
                                            });
                                          }
                                        } catch (err) {
                                          console.warn('Manual kcsc fetch error:', err);
                                        }
                                      }}
                                      className="px-2.5 py-1 text-[11px] bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-200 border border-emerald-500/40 rounded-lg transition-all cursor-pointer font-bold active:scale-95"
                                    >
                                      🔍 KCSC 기준 즉시 조회
                                    </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* 자가 검증 및 교정 로그 (Self-Healing) */}
                        {item.validationLogs && item.validationLogs.length > 0 && (
                          <div className="mt-3">
                            <div className="flex items-center gap-1 mb-1.5 text-emerald-400 font-bold">
                              <span>🛠️ AI 실시간 자가 검증 및 교정(Self-Healing) 보고서</span>
                            </div>
                            <div className="bg-emerald-950/10 border border-emerald-500/25 rounded-lg p-3 space-y-1.5 max-h-[160px] overflow-y-auto">
                              {item.validationLogs.map((log, idx) => {
                                const isRepair = log.includes('보정') || log.includes('재작성') || log.includes('교정');
                                return (
                                  <div key={idx} className="flex gap-2 text-[11px] items-start">
                                    <span className="text-emerald-500 select-none mt-0.5">✔</span>
                                    <span className={isRepair ? 'text-amber-300 font-medium' : 'text-slate-300'}>
                                      {log}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* 푸터 */}
            <div className="flex items-center justify-between px-6 py-4 border-t border-slate-800 bg-slate-950/45">
              <button
                onClick={() => {
                  if (window.confirm('모든 AI 작업 이력을 삭제하시겠습니까?')) {
                    setAiHistory([]);
                    safeLocalStorage.removeItem('anti_ai_history');
                  }
                }}
                className="px-3 py-1.5 text-xs font-bold text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-all cursor-pointer"
              >
                이력 전체 삭제
              </button>
              <button
                onClick={() => setShowAiHistoryModal(false)}
                className="px-5 py-1.5 text-xs font-black bg-slate-800 hover:bg-slate-700 text-white rounded-lg transition-all cursor-pointer active:scale-95"
              >
                닫기
              </button>
            </div>

          </div>
        </div>
      )}
    </>
  );
}

export default AiControlModals;
