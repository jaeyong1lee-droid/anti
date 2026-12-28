import React, { useState, useEffect, useRef } from 'react';
import { safeLocalStorage } from '../utils/storage';

export function DraggableFloatingButton({ currentTab, onToggle, theme = 'violet', onPullMove, onPullEnd }) {
  const [isCover, setIsCover] = useState(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    return h > 0 && w > 0 && (h / w < 1.5);
  });

  const [pos, setPos] = useState(() => {
    const w = window.innerWidth && window.innerWidth > 50 ? window.innerWidth : 320;
    const h = window.innerHeight && window.innerHeight > 50 ? window.innerHeight : 480;
    const isCoverMode = h / w < 1.5;
    const key = isCoverMode ? `anti_fab_pos_${theme}_cover` : `anti_fab_pos_${theme}`;
    const saved = safeLocalStorage.getItem(key);
    
    // Top-left defaults (below mobile headers)
    const initialX = 16; 
    const initialY = 70; 

    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (
          typeof parsed.x === 'number' && Number.isFinite(parsed.x) &&
          typeof parsed.y === 'number' && Number.isFinite(parsed.y)
        ) {
          const x = Math.max(10, Math.min(parsed.x, w - 100));
          const y = Math.max(10, Math.min(parsed.y, h - 60));
          return { x, y };
        }
      } catch (e) {
        console.warn('[DraggableFloatingButton] parse saved pos failed:', e?.message || e);
      }
    }
    return { x: initialX, y: initialY };
  });

  const dragStart = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    const clampPos = () => {
      const wVal = window.innerWidth || 0;
      const hVal = window.innerHeight || 0;
      setIsCover(hVal > 0 && wVal > 0 && (hVal / wVal < 1.5));
      setPos(prev => {
        const btnWidth = buttonRef.current?.clientWidth || 100;
        const btnHeight = buttonRef.current?.clientHeight || 52;
        const w = window.innerWidth && window.innerWidth > 50 ? window.innerWidth : 320;
        const h = window.innerHeight && window.innerHeight > 50 ? window.innerHeight : 480;
        const x = Math.min(prev.x, w - btnWidth - 10);
        const y = Math.min(prev.y, h - btnHeight - 10);
        const nextX = Math.max(10, x);
        const nextY = Math.max(10, y);
        if (Number.isFinite(nextX) && Number.isFinite(nextY)) {
          return { x: nextX, y: nextY };
        }
        return prev;
      });
    };
    
    // Immediate clamp on mount
    clampPos();
    // Also clamp after a short timeout to ensure the layout is fully ready and clientWidth/clientHeight are populated
    const timer = setTimeout(clampPos, 100);

    const handleResize = () => {
      clampPos();
    };
    window.addEventListener('resize', handleResize);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  const handleStart = (clientX, clientY) => {
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return;
    dragStart.current = {
      startX: clientX,
      startY: clientY,
      startPosX: pos.x,
      startPosY: pos.y,
      isDragging: false,
      dy: 0,
    };
  };

  const handleMove = (clientX, clientY) => {
    if (!dragStart.current) return;
    const { startX, startY, startPosX, startPosY } = dragStart.current;
    const dx = clientX - startX;
    const dy = clientY - startY;

    if (Math.hypot(dx, dy) > 6) {
      dragStart.current.isDragging = true;
    }

    dragStart.current.dy = dy;

    if (onPullMove) {
      onPullMove(dy);
    }

    let newX = startPosX + dx;
    let newY = startPosY + dy;

    const btnWidth = buttonRef.current?.clientWidth || 100;
    const btnHeight = buttonRef.current?.clientHeight || 52;
    const w = window.innerWidth && window.innerWidth > 50 ? window.innerWidth : 320;
    const h = window.innerHeight && window.innerHeight > 50 ? window.innerHeight : 480;

    newX = Math.max(10, Math.min(newX, w - btnWidth - 10));
    newY = Math.max(10, Math.min(newY, h - btnHeight - 10));

    if (Number.isFinite(newX) && Number.isFinite(newY)) {
      setPos({ x: newX, y: newY });
    }
  };

  const handleEnd = (targetElement) => {
    if (!dragStart.current) return;
    const dy = dragStart.current.dy || 0;

    if (onPullEnd) {
      onPullEnd(dy);
    }

    if (!dragStart.current.isDragging) {
      if (targetElement) {
        const btn = targetElement.closest('[data-tab]');
        if (btn) {
          const targetTab = btn.getAttribute('data-tab');
          if (targetTab && currentTab !== targetTab) {
            onToggle(targetTab);
          }
        }
      }
    } else {
      const w = window.innerWidth && window.innerWidth > 50 ? window.innerWidth : 320;
      const h = window.innerHeight && window.innerHeight > 50 ? window.innerHeight : 480;
      const isCoverMode = h / w < 1.5;
      const key = isCoverMode ? `anti_fab_pos_${theme}_cover` : `anti_fab_pos_${theme}`;
      if (Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
        safeLocalStorage.setItem(key, JSON.stringify(pos));
      }
    }
    dragStart.current = null;
  };

  const onTouchStart = (e) => {
    const touch = e.touches[0];
    handleStart(touch.clientX, touch.clientY);
  };

  const onTouchMove = (e) => {
    if (e.cancelable) e.preventDefault();
    const touch = e.touches[0];
    handleMove(touch.clientX, touch.clientY);
  };

  const onTouchEnd = (e) => {
    handleEnd(e.target);
  };

  const onMouseDown = (e) => {
    if (e.button !== 0) return;
    handleStart(e.clientX, e.clientY);

    const onMouseMove = (moveEvent) => {
      handleMove(moveEvent.clientX, moveEvent.clientY);
    };

    const onMouseUp = (upEvent) => {
      handleEnd(upEvent.target);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const isList = currentTab === 'list';

  return (
    <div
      ref={buttonRef}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onMouseDown={onMouseDown}
      style={{
        position: 'fixed',
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        touchAction: 'none',
      }}
      className={`z-[9999] ${isCover ? '' : 'md:hidden '} flex flex-row items-center gap-2.5 p-1.5 rounded-full border bg-slateCustom-950/90 border-slate-800 shadow-2xl backdrop-blur-md cursor-grab active:cursor-grabbing select-none`}
    >
      <div
        data-tab="list"
        className={`w-9 h-9 rounded-full flex items-center justify-center text-lg transition-all duration-200 cursor-pointer ${
          isList
            ? theme === 'amber'
              ? 'bg-amber-600 text-white shadow-md shadow-amber-500/30'
              : theme === 'rose'
                ? 'bg-rose-600 text-white shadow-md shadow-rose-500/30'
                : 'bg-violet-600 text-white shadow-md shadow-violet-500/30'
            : 'bg-slate-800/80 text-slate-500 hover:text-slate-300'
        }`}
        title="문제 풀이"
      >
        📝
      </div>
      <div
        data-tab="tutor"
        className={`w-9 h-9 rounded-full flex items-center justify-center text-lg transition-all duration-200 cursor-pointer ${
          !isList
            ? theme === 'amber'
              ? 'bg-amber-600 text-white shadow-md shadow-amber-500/30'
              : theme === 'rose'
                ? 'bg-rose-600 text-white shadow-md shadow-rose-500/30'
                : 'bg-violet-600 text-white shadow-md shadow-violet-500/30'
            : 'bg-slate-800/80 text-slate-500 hover:text-slate-300'
        }`}
        title="제미나이 AI 튜터"
      >
        💬
      </div>
    </div>
  );
}

export default DraggableFloatingButton;
