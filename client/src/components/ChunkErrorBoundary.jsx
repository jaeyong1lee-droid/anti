import React from 'react';

export class ChunkErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || '화면을 불러오는 중 오류가 발생했습니다.'
    };
  }

  componentDidCatch(error, info) {
    console.error('[ChunkErrorBoundary] Lazy chunk render failed:', error, info?.componentStack || '');
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    const { hasError, errorMessage } = this.state;
    const { isOpen = true, fullScreen = false, onClose = null, children } = this.props;

    if (!hasError) return children;
    if (!isOpen) return null;

    const wrapperClass = fullScreen
      ? 'fixed inset-0 z-[200050] bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-4'
      : 'fixed inset-x-4 bottom-6 sm:inset-auto sm:right-6 sm:bottom-6 z-[200050] flex items-center justify-center';

    return (
      <div className={wrapperClass}>
        <div className="w-full max-w-sm bg-slate-900 border border-rose-500/40 rounded-2xl shadow-2xl p-5 text-center space-y-3">
          <div className="text-sm font-extrabold text-rose-300">화면을 불러오지 못했습니다</div>
          <p className="text-[11px] text-slate-400 leading-relaxed break-words">
            네트워크 일시 오류 또는 신규 배포 업데이트가 감지되었습니다. 새로고침하면 최신 화면을 다시 불러옵니다.
          </p>
          {errorMessage && (
            <div className="text-[10px] text-slate-500 font-mono bg-slate-950/60 border border-slate-800 rounded-lg px-2 py-1.5 break-all">
              {errorMessage.slice(0, 140)}
            </div>
          )}
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleReload}
              className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer"
            >
              새로고침
            </button>
            {typeof onClose === 'function' && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer"
              >
                닫기
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}

export default ChunkErrorBoundary;
