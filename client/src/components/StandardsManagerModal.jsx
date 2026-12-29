import React from 'react';
import { Edit2, Sliders, Trash2, X } from 'lucide-react';

const ACCENT_CLASSES = {
  violet: {
    iconWrap: 'bg-violet-500/10 text-violet-400',
    icon: 'text-violet-500',
    spinner: 'border-violet-500',
    loadingText: 'text-violet-400',
    editBtn: 'bg-violet-600/10 border-violet-500/20 hover:bg-violet-600/20 hover:border-violet-500/40 text-violet-400',
    editIconBtn: 'text-violet-400 hover:text-violet-300',
    primaryBtn: 'bg-violet-600 hover:bg-violet-500',
    inputFocus: 'focus:border-violet-500/80 focus:ring-violet-500'
  },
  amber: {
    iconWrap: 'bg-amber-500/10 text-amber-400',
    icon: 'text-amber-500',
    spinner: 'border-amber-500',
    loadingText: 'text-amber-400',
    editBtn: 'bg-amber-600/10 border-amber-500/20 hover:bg-amber-600/20 hover:border-amber-500/40 text-amber-400',
    editIconBtn: 'text-amber-400 hover:text-amber-300',
    primaryBtn: 'bg-amber-600 hover:bg-amber-500',
    inputFocus: 'focus:border-amber-500/80 focus:ring-amber-500'
  },
  emerald: {
    iconWrap: 'bg-emerald-500/10 text-emerald-400',
    icon: 'text-emerald-500',
    spinner: 'border-emerald-500',
    loadingText: 'text-emerald-400',
    editBtn: 'bg-emerald-600/10 border-emerald-500/20 hover:bg-emerald-600/20 hover:border-emerald-500/40 text-emerald-400',
    editIconBtn: 'text-emerald-400 hover:text-emerald-300',
    primaryBtn: 'bg-emerald-600 hover:bg-emerald-500',
    inputFocus: 'focus:border-emerald-500/80 focus:ring-emerald-500'
  },
  indigo: {
    iconWrap: 'bg-indigo-500/10 text-indigo-400',
    icon: 'text-indigo-500',
    spinner: 'border-indigo-500',
    loadingText: 'text-indigo-400',
    editBtn: 'bg-indigo-600/10 border-indigo-500/20 hover:bg-indigo-600/20 hover:border-indigo-500/40 text-indigo-400',
    editIconBtn: 'text-indigo-400 hover:text-indigo-300',
    primaryBtn: 'bg-indigo-600 hover:bg-indigo-500',
    inputFocus: 'focus:border-indigo-500/80 focus:ring-indigo-500'
  },
  teal: {
    iconWrap: 'bg-teal-500/10 text-teal-400',
    icon: 'text-teal-500',
    spinner: 'border-teal-500',
    loadingText: 'text-teal-400',
    editBtn: 'bg-teal-600/10 border-teal-500/20 hover:bg-teal-600/20 hover:border-teal-500/40 text-teal-400',
    editIconBtn: 'text-teal-400 hover:text-teal-300',
    primaryBtn: 'bg-teal-600 hover:bg-teal-500',
    inputFocus: 'focus:border-teal-500/80 focus:ring-teal-500'
  }
};

export function StandardsManagerModal({ manager }) {
  const {
    spec,
    showManage,
    showEdit,
    items,
    editingItem,
    editingTitle,
    editingContent,
    setEditingTitle,
    setEditingContent,
    isSaving,
    isLoading,
    hasLoaded,
    titleRef,
    contentRef,
    openManage,
    closeManage,
    openAdd,
    openEdit,
    closeEdit,
    deleteItem,
    saveEdit
  } = manager;

  const theme = ACCENT_CLASSES[spec.accent] || ACCENT_CLASSES.violet;
  const visibleItems = items.filter((std) => !std.isDeleted);
  const isFull = spec.contentDisplay === 'full';
  const isSticky = Boolean(spec.stickyHeader);

  return (
    <>
      {showManage && (
        <div
          className="fixed inset-0 z-[200] overflow-y-auto flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm transition-all duration-300 animate-fade-in"
          onClick={closeManage}
        >
          <div
            className={`w-full ${spec.maxWidthClass || 'max-w-4xl'} bg-slateCustom-900 border border-white/20 rounded-2xl overflow-hidden shadow-2xl p-6 space-y-4 animate-scale-up text-left`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className={`p-1.5 ${theme.iconWrap} rounded-lg`}>
                  <Sliders size={18} className={`${theme.icon} animate-pulse`} />
                </div>
                <h3 className="text-sm font-extrabold text-white">{spec.manageTitle}</h3>
              </div>
              <button
                onClick={closeManage}
                className="w-6 h-6 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 flex items-center justify-center transition-all cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            <div className="py-2 space-y-3">
              <p className="text-[11px] text-slate-400 leading-relaxed font-semibold">
                {spec.manageDescription}
              </p>

              {isLoading ? (
                <div className="flex flex-col items-center justify-center py-16 gap-2 w-full">
                  <div className={`w-6 h-6 border-2 ${theme.spinner} border-t-transparent rounded-full animate-spin`} />
                  <span className={`text-[10px] ${theme.loadingText} font-bold animate-pulse`}>{spec.loadingText}</span>
                </div>
              ) : !hasLoaded ? (
                <div className="flex flex-col items-center justify-center py-12 gap-3 border border-rose-500/30 bg-rose-950/20 rounded-xl w-full">
                  <span className="text-xs text-rose-300 font-bold">{spec.loadErrorText}</span>
                  <button
                    type="button"
                    onClick={openManage}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg text-[11px] font-bold transition-all cursor-pointer"
                  >
                    다시 불러오기
                  </button>
                </div>
              ) : (
                <div className={`overflow-x-auto border border-slate-800 rounded-xl ${isSticky ? 'max-h-[60vh] overflow-y-auto' : ''}`}>
                  <table className={`w-full text-xs text-slate-300 divide-y divide-slate-800 ${isSticky ? 'table-fixed' : ''}`}>
                    <thead className={`bg-slate-950/60 font-black text-slate-400 select-none ${isSticky ? 'sticky top-0 z-10 backdrop-blur-md' : ''}`}>
                      <tr>
                        <th className={`px-4 py-3 text-left ${isSticky ? 'w-14 shrink-0' : 'w-12'}`}>번호</th>
                        <th className={`px-4 py-3 text-left ${isSticky ? 'w-52 shrink-0' : 'w-48'}`}>{spec.colTitleHeader}</th>
                        <th className={`px-4 py-3 text-left ${isSticky ? 'w-auto' : ''}`}>{spec.colContentHeader}</th>
                        <th className={`px-4 py-3 text-center ${isSticky ? 'w-20 shrink-0' : spec.actionStyle === 'icon' ? 'w-24' : 'w-36'}`}>{spec.colActionHeader}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 bg-slate-900/20">
                      {visibleItems.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-8 text-center text-slate-500 font-semibold">
                            {spec.emptyText}
                          </td>
                        </tr>
                      ) : (
                        visibleItems.map((std, idx) => (
                          <tr key={std.id || idx} className="hover:bg-slate-800/30 transition-colors">
                            <td className={`px-4 py-3 font-semibold text-slate-500 ${isFull ? 'font-mono font-bold text-left' : ''} ${isSticky ? 'align-top' : ''}`}>
                              {idx + 1}
                            </td>
                            <td
                              className={`px-4 py-3 font-bold ${isFull ? 'text-slate-200 text-left' : 'text-white max-w-[190px]'} whitespace-nowrap overflow-hidden text-ellipsis ${isSticky ? 'align-top' : ''}`}
                              title={std.title}
                            >
                              {std.title}
                            </td>
                            <td
                              className={
                                isFull
                                  ? `px-4 py-3 text-left font-medium leading-relaxed whitespace-pre-wrap ${isSticky ? 'text-slate-300 align-top break-words' : 'text-slate-400 max-w-md'}`
                                  : 'px-4 py-3 text-slate-400 max-w-[300px] overflow-hidden text-ellipsis whitespace-nowrap'
                              }
                              title={isFull ? undefined : std.content}
                            >
                              {isFull
                                ? std.content
                                : std.content
                                ? std.content.trim().replace(/\n/g, ' ').slice(0, 100) + (std.content.trim().length > 100 ? '...' : '')
                                : ''}
                            </td>
                            <td className={`px-4 py-3 text-center ${isSticky ? 'align-top' : ''}`}>
                              <div className="flex items-center justify-center gap-1.5">
                                {spec.actionStyle === 'icon' ? (
                                  <>
                                    <button
                                      onClick={() => openEdit(std)}
                                      className={`p-1.5 hover:bg-slate-800 rounded-lg ${theme.editIconBtn} transition-colors cursor-pointer`}
                                      title="지침 수정"
                                      disabled={!hasLoaded || isSaving}
                                    >
                                      <Edit2 size={13} />
                                    </button>
                                    <button
                                      onClick={() => deleteItem(std.id)}
                                      className="p-1.5 hover:bg-slate-800 rounded-lg text-rose-400 hover:text-rose-300 transition-colors cursor-pointer"
                                      title="지침 삭제"
                                      disabled={!hasLoaded || isSaving}
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openEdit(std)}
                                      className={`px-2 py-1 border rounded-lg transition-all text-[10px] font-black cursor-pointer active:scale-95 flex items-center gap-1 ${theme.editBtn}`}
                                      disabled={!hasLoaded || isSaving}
                                    >
                                      <span>✏️ 수정</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => deleteItem(std.id)}
                                      className="px-2 py-1 bg-rose-600/10 border border-rose-500/20 hover:bg-rose-600/20 hover:border-rose-500/40 text-rose-400 rounded-lg transition-all text-[10px] font-black cursor-pointer active:scale-95 flex items-center gap-1"
                                      disabled={!hasLoaded || isSaving}
                                    >
                                      <span>❌ 삭제</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex justify-between items-center pt-2 border-t border-slate-800">
              <button
                onClick={openAdd}
                disabled={!hasLoaded || isLoading || isSaving}
                className={`px-4 py-2 ${theme.primaryBtn} disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer flex items-center gap-1.5`}
              >
                <span>{spec.addButtonLabel}</span>
              </button>
              <button
                onClick={closeManage}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer"
              >
                {spec.closeButtonLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {showEdit && (
        <div
          className="fixed inset-0 z-[210] overflow-y-auto flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm transition-all duration-300 animate-fade-in"
          onClick={closeEdit}
        >
          <div
            className="w-full max-w-2xl bg-slateCustom-900 border border-white/20 rounded-2xl overflow-hidden shadow-2xl p-6 space-y-4 animate-scale-up text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className={`p-1.5 ${theme.iconWrap} rounded-lg`}>
                  <Sliders size={18} className={theme.icon} />
                </div>
                <h3 className="text-sm font-extrabold text-white">
                  {editingItem ? spec.editTitle : spec.addTitle}
                </h3>
              </div>
              <button
                onClick={closeEdit}
                className="w-6 h-6 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 flex items-center justify-center transition-all cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            <div className="py-2 space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-400">{spec.titleLabel}</label>
                <input
                  ref={titleRef}
                  type="text"
                  value={editingTitle}
                  onChange={(e) => setEditingTitle(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  placeholder={spec.titlePlaceholder}
                  className={`w-full bg-slate-950/60 border border-slate-800 ${theme.inputFocus} rounded-xl px-3 py-2.5 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:ring-1 transition-all font-semibold`}
                  disabled={isSaving}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-400">{spec.contentLabel}</label>
                <textarea
                  ref={contentRef}
                  value={editingContent}
                  onChange={(e) => setEditingContent(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  placeholder={spec.contentPlaceholder}
                  className={`w-full h-80 bg-slate-950/60 border border-slate-800 ${theme.inputFocus} rounded-xl p-3 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:ring-1 transition-all font-mono leading-relaxed resize-none`}
                  disabled={isSaving}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={closeEdit}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer"
                disabled={isSaving}
              >
                취소
              </button>
              <button
                onClick={saveEdit}
                disabled={!hasLoaded || isSaving}
                className={`px-4 py-2 ${theme.primaryBtn} disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer flex items-center gap-1.5`}
              >
                {isSaving ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>저장 중...</span>
                  </>
                ) : (
                  <span>{spec.saveButtonLabel}</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default StandardsManagerModal;
