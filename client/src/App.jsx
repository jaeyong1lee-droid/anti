// Force deploy: 2026-07-07T23:16
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { healQuizQuestionObject, healFormulaQuestionObject, parseLlmJson } from './utils/latexUtils';
import { compressImage, compressImageFile } from './utils/imageUtils';
import { LatexRenderer } from './components/LatexRenderer';
import { createTableColumnWidthManager } from './utils/tableColumnWidthManager';
import { createDebouncedScrollSaver } from './utils/scrollPersistence';
import { PopoutWindow } from './components/PopoutWindow';
import { getSelectionTextWithLatex, getTableScoreColorTheme, isOverviewReview, getAnswerValue, getGradingResult, getCorrectAnswerForInput, getCanonicalModelAnswer } from './utils/renderingHelpers';
import { Brain, CheckCircle, Calendar, List, FileText, FileCode, Sparkles, PlusCircle, RefreshCw, Trash2, Clock, ChevronRight, Award, BookOpen, Layers, Info, Check, MessageSquare, X, Copy, Image, Lock, ChevronLeft } from 'lucide-react';
import { API_BASE } from './utils/config';
import { safeLocalStorage, safeSessionStorage } from './utils/storage';
import { DEFAULT_STAGE_MODELS, getModelDisplayName, sanitizeSelectableModel, getSanitizedMcAnswer, formatReviewDate, getSeededRandom, extractTitleFromHtml, getOrCreateSessionId, generateRandomQuizQuestion, safeFetchJson } from './utils/appHelpers';
import { parseHtmlTable, rebuildTableHtml, parseOverviewContent, parseAcronymContent, parseMarkdownTable } from './utils/tableParsers';
import { isFlowchartQuestion } from './utils/flowchartPredicates';
import { DraggableFloatingButton } from './components/DraggableFloatingButton';
import { useStandardsManager, STANDARDS_SPECS } from './hooks/useStandardsManager';
import { ChunkErrorBoundary } from './components/ChunkErrorBoundary';

export { getSanitizedMcAnswer };

// Shadow the global variables locally for the scope of this module
const localStorage = safeLocalStorage;
const sessionStorage = safeSessionStorage;

// ── Lazy-loaded heavy components (excluded from initial bundle) ──
const InteractiveQuizModal = React.lazy(() =>
  import('./components/InteractiveQuizModal').then(m => ({ default: m.InteractiveQuizModal }))
);
const TopicSlidePlugin = React.lazy(() => import('./components/TopicSlidePlugin'));
const AnswerSheetModal = React.lazy(() => import('./components/AnswerSheetModal').then(m => ({ default: m.AnswerSheetModal })));
const AiControlModals = React.lazy(() => import('./components/AiControlModals').then(m => ({ default: m.AiControlModals })));
const StandardsManagerModal = React.lazy(() => import('./components/StandardsManagerModal').then(m => ({ default: m.StandardsManagerModal })));
const SvgZoomModal = React.lazy(() => import('./components/SvgZoomModal'));
const FULL_SCREEN_FALLBACK = <div className="fixed inset-0 z-50 bg-slate-950 flex items-center justify-center text-xs font-bold text-slate-400">로딩 중...</div>;
const LOCKSCREEN_FALLBACK = <div className="fixed inset-0 z-[9999999] bg-slate-950 flex items-center justify-center text-xs font-bold text-slate-400">로딩 중...</div>;
const LockscreenOverlays = React.lazy(() => import('./components/LockscreenOverlays').then(m => ({ default: m.LockscreenOverlays })));
const FormulaExamModal = React.lazy(() => import('./components/formula/FormulaExamModal').then(m => ({ default: m.FormulaExamModal })));
const ReviewModal = React.lazy(() => import('./components/study/ReviewModal').then(m => ({ default: m.ReviewModal })));
const ComprehensiveExamModal = React.lazy(() => import('./components/study/ComprehensiveExamModal').then(m => ({ default: m.ComprehensiveExamModal })));
const HtmlEditModal = React.lazy(() => import('./components/modals/HtmlEditModal').then(m => ({ default: m.HtmlEditModal })));
const MidConfirmModals = React.lazy(() => import('./components/modals/MidConfirmModals').then(m => ({ default: m.MidConfirmModals })));
const GlobalTutorPopups = React.lazy(() => import('./components/modals/GlobalTutorPopups').then(m => ({ default: m.GlobalTutorPopups })));
const ExportPreQuizModals = React.lazy(() => import('./components/modals/ExportPreQuizModals').then(m => ({ default: m.ExportPreQuizModals })));
const OverviewPromptAndPreviewModals = React.lazy(() => import('./components/modals/OverviewPromptAndPreviewModals').then(m => ({ default: m.OverviewPromptAndPreviewModals })));
const FloatingCalculator = React.lazy(() =>
  import('./components/ScientificCalculator').then(m => ({ default: m.FloatingCalculator }))
);
const FloatingMemorization = React.lazy(() =>
  import('./components/FloatingMemorization').then(m => ({ default: m.FloatingMemorization }))
);


// Trigger fresh frontend rebuild timestamp
export default function App() {
  const buildTimeMs = typeof __BUILD_TIME_MS__ !== 'undefined' ? __BUILD_TIME_MS__ : Date.now();
  const buildTimeStr = typeof __BUILD_TIME_STR__ !== 'undefined' ? __BUILD_TIME_STR__ : 'local_dev';
  const [isRecentBuild, setIsRecentBuild] = useState(() => {
    const diff = Date.now() - buildTimeMs;
    return diff >= 0 && diff < 60000;
  });

  const [activeAnswerPopupData, setActiveAnswerPopupData] = useState(null);
  const [quizPopupItem, setQuizPopupItem] = useState(null);
  const [quizPopupType, setQuizPopupType] = useState(null);

  const [svgZoomContent, setSvgZoomContent] = useState(null);

  useEffect(() => {
    window.openSvgZoomModal = (btnElement) => {
      const container = btnElement.parentElement.nextElementSibling;
      const svgElement = container?.querySelector('svg');
      if (svgElement) {
        setSvgZoomContent(svgElement.outerHTML);
      }
    };
    return () => {
      delete window.openSvgZoomModal;
    };
  }, []);

  // Database Warm-up Ping (Prevent Neon Serverless Cold Start Timeout)
  useEffect(() => {
    const pingDb = async () => {
      try {
        await fetch(`${import.meta.env.VITE_API_URL || ''}/api/health-db`);
      } catch (err) {
        // Ignore errors, it's just a background ping
      }
    };
    // Initial ping on load
    pingDb();
    // Ping every 3.5 minutes (210,000 ms) to keep the 5-minute Neon suspend timer refreshed
    const timer = setInterval(pingDb, 210000);
    return () => clearInterval(timer);
  }, []);

  const [answerPopupPos, setAnswerPopupPos] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_answer_popup_pos');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') return parsed;
      }
    } catch (e) {} // anti-lens: ok storage access fallback
    const width = Math.min(window.innerWidth - 32, 768);
    const height = Math.min(window.innerHeight - 32, window.innerHeight * 0.85);
    const x = Math.max(16, (window.innerWidth - width) / 2);
    const y = Math.max(16, (window.innerHeight - height) / 2);
    return { x, y };
  });

  const latestAnswerPopupPosRef = useRef({ x: 100, y: 100 });

  useEffect(() => {
    document.documentElement.style.setProperty('--answer-popup-x', `${answerPopupPos.x}px`);
    document.documentElement.style.setProperty('--answer-popup-y', `${answerPopupPos.y}px`);
    latestAnswerPopupPosRef.current = answerPopupPos;
  }, [answerPopupPos]);

  // Global horizontal scroll/swipe drag locking on mobile portrait view
  useEffect(() => {
    let touchStartX = 0;
    let touchStartY = 0;

    const handleTouchStart = (e) => {
      if (e.touches && e.touches.length > 0) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }
    };

    const handleTouchMove = (e) => {
      // Check if it is mobile portrait view
      const isMobilePortrait = window.innerWidth < 768 && window.innerHeight > window.innerWidth;
      if (!isMobilePortrait) return;

      if (!e.touches || e.touches.length === 0) return;

      const deltaX = e.touches[0].clientX - touchStartX;
      const deltaY = e.touches[0].clientY - touchStartY;

      // If the movement is primarily horizontal, prevent default browser swipe/elastic drag
      if (Math.abs(deltaX) > Math.abs(deltaY)) {
        // Exception: allow horizontal scrolling ONLY inside table containers that have overflow
        let target = e.target;
        let isTableScrollable = false;
        while (target && target !== document.body) {
          if (target.classList) {
            const isTableWrapper = target.classList.contains('table-quiz-container') || 
                                   target.classList.contains('overflow-x-auto') || 
                                   target.classList.contains('overflow-auto') ||
                                   target.tagName?.toLowerCase() === 'table';
            if (isTableWrapper && target.scrollWidth > target.clientWidth) {
              isTableScrollable = true;
              break;
            }
          }
          target = target.parentElement;
        }

        if (!isTableScrollable && e.cancelable) {
          e.preventDefault();
        }
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
    };
  }, []);

  useEffect(() => {
    const handleWidthChange = (e) => {
      const width = e.detail?.width;
      if (width) {
        document.documentElement.style.setProperty('--global-mobile-first-col-width', width);
      }
    };
    window.addEventListener('firstColWidthChanged', handleWidthChange);

    // Initialize from localStorage for common column counts (2 to 6)
    for (let c = 2; c <= 6; c++) {
      const val = localStorage.getItem(`anti_mobile_first_col_width_${c}`);
      if (val) {
        document.documentElement.style.setProperty('--global-mobile-first-col-width', val);
        break;
      }
    }

    return () => window.removeEventListener('firstColWidthChanged', handleWidthChange);
  }, []);

  const handleAnswerPopupMoveStart = (e) => {
    if (e.target.closest('button, svg, path, input, textarea')) return;

    const isTouch = e.type === 'touchstart';
    const clientX = isTouch ? e.touches[0].clientX : e.clientX;
    const clientY = isTouch ? e.touches[0].clientY : e.clientY;

    const startXPos = latestAnswerPopupPosRef.current.x;
    const startYPos = latestAnswerPopupPosRef.current.y;
    const startX = clientX;
    const startY = clientY;

    // Standard drag state lock
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';

    // Temporarily disable pointer-events on all iframes to prevent event interception
    const iframes = document.querySelectorAll('iframe');
    iframes.forEach(iframe => {
      iframe.style.pointerEvents = 'none';
    });

    let answerPopupMoveRafId = null;

    const handleMove = (moveEvent) => {
      const currentX = (moveEvent.touches && moveEvent.touches.length > 0) ? moveEvent.touches[0].clientX : moveEvent.clientX;
      const currentY = (moveEvent.touches && moveEvent.touches.length > 0) ? moveEvent.touches[0].clientY : moveEvent.clientY;

      const dx = currentX - startX;
      const dy = currentY - startY;

      const newX = Math.max(0, Math.min(window.innerWidth - 100, startXPos + dx));
      const newY = Math.max(0, Math.min(window.innerHeight - 50, startYPos + dy));

      latestAnswerPopupPosRef.current = { x: newX, y: newY };

      if (answerPopupMoveRafId) cancelAnimationFrame(answerPopupMoveRafId);
      answerPopupMoveRafId = requestAnimationFrame(() => {
        document.documentElement.style.setProperty('--answer-popup-x', `${newX}px`);
        document.documentElement.style.setProperty('--answer-popup-y', `${newY}px`);
      });
    };

    const handleMoveEnd = () => {
      if (answerPopupMoveRafId) cancelAnimationFrame(answerPopupMoveRafId);
      
      // Restore iframe pointer-events and text selection
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      const iframes = document.querySelectorAll('iframe');
      iframes.forEach(iframe => {
        iframe.style.pointerEvents = 'auto';
      });

      const finalPos = latestAnswerPopupPosRef.current;
      setAnswerPopupPos(finalPos);
      localStorage.setItem('anti_answer_popup_pos', JSON.stringify(finalPos));
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleMoveEnd);
      window.removeEventListener('touchmove', handleMove, { passive: false });
      window.removeEventListener('touchend', handleMoveEnd);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleMoveEnd);
    window.addEventListener('touchmove', handleMove, { passive: false });
    window.addEventListener('touchend', handleMoveEnd);
  };

  const [generatorPopupPos, setGeneratorPopupPos] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_generator_popup_pos');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') return parsed;
      }
    } catch (e) {} // anti-lens: ok storage access fallback
    const width = 384;
    const height = 300;
    const x = Math.max(16, (window.innerWidth - width) / 2);
    const y = Math.max(16, (window.innerHeight - height) / 2);
    return { x, y };
  });

  const latestGeneratorPopupPosRef = useRef({ x: 100, y: 100 });

  useEffect(() => {
    document.documentElement.style.setProperty('--generator-popup-x', `${generatorPopupPos.x}px`);
    document.documentElement.style.setProperty('--generator-popup-y', `${generatorPopupPos.y}px`);
    latestGeneratorPopupPosRef.current = generatorPopupPos;
  }, [generatorPopupPos]);

  const handleGeneratorPopupMoveStart = (e) => {
    if (e.target.closest('button, svg, path, input, textarea')) return;

    const isTouch = e.type === 'touchstart';
    const clientX = isTouch ? e.touches[0].clientX : e.clientX;
    const clientY = isTouch ? e.touches[0].clientY : e.clientY;

    const startXPos = latestGeneratorPopupPosRef.current.x;
    const startYPos = latestGeneratorPopupPosRef.current.y;
    const startX = clientX;
    const startY = clientY;

    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';

    const iframes = document.querySelectorAll('iframe');
    iframes.forEach(iframe => {
      iframe.style.pointerEvents = 'none';
    });

    let generatorPopupMoveRafId = null;

    const handleMove = (moveEvent) => {
      const currentX = (moveEvent.touches && moveEvent.touches.length > 0) ? moveEvent.touches[0].clientX : moveEvent.clientX;
      const currentY = (moveEvent.touches && moveEvent.touches.length > 0) ? moveEvent.touches[0].clientY : moveEvent.clientY;

      const dx = currentX - startX;
      const dy = currentY - startY;

      const newX = Math.max(0, Math.min(window.innerWidth - 100, startXPos + dx));
      const newY = Math.max(0, Math.min(window.innerHeight - 50, startYPos + dy));

      latestGeneratorPopupPosRef.current = { x: newX, y: newY };

      if (generatorPopupMoveRafId) cancelAnimationFrame(generatorPopupMoveRafId);
      generatorPopupMoveRafId = requestAnimationFrame(() => {
        document.documentElement.style.setProperty('--generator-popup-x', `${newX}px`);
        document.documentElement.style.setProperty('--generator-popup-y', `${newY}px`);
      });
    };

    const handleMoveEnd = () => {
      if (generatorPopupMoveRafId) cancelAnimationFrame(generatorPopupMoveRafId);

      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      const iframes = document.querySelectorAll('iframe');
      iframes.forEach(iframe => {
        iframe.style.pointerEvents = 'auto';
      });

      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleMoveEnd);
      window.removeEventListener('touchmove', handleMove, { passive: false });
      window.removeEventListener('touchend', handleMoveEnd);

      setGeneratorPopupPos(latestGeneratorPopupPosRef.current);
      try {
        localStorage.setItem('anti_generator_popup_pos', JSON.stringify(latestGeneratorPopupPosRef.current));
      } catch (e) {} // anti-lens: ok storage access fallback
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleMoveEnd);
    window.addEventListener('touchmove', handleMove, { passive: false });
    window.addEventListener('touchend', handleMoveEnd);
  };

  const handleOpenAnswerPopup = (q) => {
    if (!q) return;
    const rawQuestion = q.question || q.title || '';
    const cleanTitle = rawQuestion.replace(/^\[.*?\]\s*/, '').trim();
    const lowerQuestion = rawQuestion.toLowerCase();
    
    let matchedType = '';
    if (rawQuestion.startsWith('[개요 복습]') || q.mixedType === 'overview' || q.subtype === '개요') {
      matchedType = 'overview';
    } else if (rawQuestion.startsWith('[표 복습]') || q.mixedType === 'table' || q.subtype === '표채우기') {
      matchedType = 'table';
    } else if (rawQuestion.startsWith('[앞글자 복습]') || q.mixedType === 'acronym' || q.subtype === '앞글자') {
      matchedType = 'acronym';
    } else if (rawQuestion.startsWith('[공식 복습]') || q.type === '주관식 (공식)' || q.type === '계산' || q.subtype === '공식') {
      matchedType = 'formula';
    } else {
      if (lowerQuestion.includes('개요')) matchedType = 'overview';
      else if (lowerQuestion.includes('표')) matchedType = 'table';
      else if (lowerQuestion.includes('두문자') || lowerQuestion.includes('앞글자')) matchedType = 'acronym';
      else matchedType = 'formula';
    }

    const topicId = q.topic_id || q.originalId || selectedTopic?.id || examTopic?.id;
    
    let matchedContent = null;
    if (matchedType === 'overview') {
      matchedContent = formulaOverviews.find(ov => ov.id === topicId || ov.title === cleanTitle) 
        || formulaOverviews.find(ov => (ov.title && ov.title.includes(cleanTitle)) || (cleanTitle && cleanTitle.includes(ov.title)));
    } else if (matchedType === 'table') {
      matchedContent = formulaTables.find(t => t.id === topicId || t.title === cleanTitle)
        || formulaTables.find(t => (t.title && t.title.includes(cleanTitle)) || (cleanTitle && cleanTitle.includes(t.title)));
    } else if (matchedType === 'acronym') {
      matchedContent = formulaAcronyms.find(ac => ac.id === topicId || ac.title === cleanTitle)
        || formulaAcronyms.find(ac => (ac.title && ac.title.includes(cleanTitle)) || (cleanTitle && cleanTitle.includes(ac.title)));
    } else {
      matchedContent = formulaQuestions.find(f => f.id === topicId || f.title === cleanTitle)
        || formulaQuestions.find(f => (f.title && f.title.includes(cleanTitle)) || (cleanTitle && cleanTitle.includes(f.title)));
    }
    
    if (matchedContent) {
      setActiveAnswerPopupData({
        type: matchedType,
        title: matchedContent.title || cleanTitle || '답안 정보',
        content: matchedContent
      });
    } else {
      const anyOverview = formulaOverviews.find(ov => ov.title === cleanTitle || (cleanTitle && ov.title && ov.title.includes(cleanTitle)) || (cleanTitle && ov.title && cleanTitle.includes(ov.title)));
      const anyTable = formulaTables.find(t => t.title === cleanTitle || (cleanTitle && t.title && t.title.includes(cleanTitle)) || (cleanTitle && t.title && cleanTitle.includes(t.title)));
      const anyAcronym = formulaAcronyms.find(ac => ac.title === cleanTitle || (cleanTitle && ac.title && ac.title.includes(cleanTitle)) || (cleanTitle && ac.title && cleanTitle.includes(ac.title)));
      const anyFormula = formulaQuestions.find(f => f.title === cleanTitle || (cleanTitle && f.title && f.title.includes(cleanTitle)) || (cleanTitle && f.title && cleanTitle.includes(f.title)));
      
      if (matchedType === 'overview' && anyOverview) {
        setActiveAnswerPopupData({ type: 'overview', title: anyOverview.title, content: anyOverview });
      } else if (matchedType === 'table' && anyTable) {
        setActiveAnswerPopupData({ type: 'table', title: anyTable.title, content: anyTable });
      } else if (matchedType === 'acronym' && anyAcronym) {
        setActiveAnswerPopupData({ type: 'acronym', title: anyAcronym.title, content: anyAcronym });
      } else if (anyFormula) {
        setActiveAnswerPopupData({ type: 'formula', title: anyFormula.title, content: anyFormula });
      } else {
        const firstMatch = anyOverview || anyTable || anyAcronym || anyFormula;
        if (firstMatch) {
          let type = 'formula';
          if (anyOverview && firstMatch === anyOverview) type = 'overview';
          else if (anyTable && firstMatch === anyTable) type = 'table';
          else if (anyAcronym && firstMatch === anyAcronym) type = 'acronym';
          setActiveAnswerPopupData({ type, title: firstMatch.title || '답안 정보', content: firstMatch });
        } else {
          showNotification('해당 토픽의 학습 자료를 찾을 수 없습니다.', 'error');
        }
      }
    }
  };

  useEffect(() => {
    const diff = Date.now() - buildTimeMs;
    setIsRecentBuild(diff >= 0 && diff < 60000);

    if (diff >= 0 && diff < 60000) {
      const remaining = 60000 - diff;
      const timer = setTimeout(() => {
        setIsRecentBuild(false);
      }, remaining);
      return () => clearTimeout(timer);
    }
  }, [buildTimeMs]);

  const getSubjectiveColorClasses = (idx, isRevd) => {
    if (!isRevd) return 'border-slate-750 text-white';
    
    const activeAnswers = showExam ? examTableAnswers : tableAnswers;
    const activeGradingResults = showExam ? examTableGradingResults : tableGradingResults;
    const hasAnswer = !!activeAnswers[`${idx}_INPUT`];
    if (!hasAnswer) return 'border-emerald-500/30 bg-emerald-950/10 text-emerald-300/40 italic font-medium';
    
    const score = activeGradingResults[`${idx}_INPUT`]?.score;
    if (score === undefined) return 'border-slate-750 text-white';
    if (score >= 9) return 'border-emerald-500 bg-emerald-950/20 text-emerald-300 font-medium';
    if (score >= 8) return 'border-yellow-500 bg-yellow-950/20 text-yellow-300 font-medium';
    if (score >= 5) return 'border-orange-500 bg-orange-950/20 text-orange-300 font-medium';
    return 'border-rose-500 bg-rose-950/20 text-rose-300 font-medium';
  };

  const getSubjectiveContainerClasses = (idx, isRevd) => {
    if (!isRevd) return 'sm:border-slate-800 sm:bg-slate-950/40';
    const activeGradingResults = showExam ? examTableGradingResults : tableGradingResults;
    const score = activeGradingResults[`${idx}_INPUT`]?.score;
    if (score === undefined) return 'sm:border-slate-800 sm:bg-slate-950/40';
    if (score >= 9) return 'sm:border-emerald-500/30 sm:bg-emerald-950/25';
    if (score >= 8) return 'sm:border-yellow-500/30 sm:bg-yellow-950/25';
    if (score >= 5) return 'sm:border-orange-500/30 sm:bg-orange-950/25';
    return 'sm:border-rose-500/30 sm:bg-rose-950/25';
  };

  const getTableContainerClasses = (idx, q, isRevd) => {
    if (!isRevd) return 'sm:border-slate-800 sm:bg-slate-950/40';
    const score = getTableAverageScore(idx, q);
    if (score === undefined) return 'sm:border-slate-800 sm:bg-slate-950/40';
    if (score >= 9) return 'sm:border-emerald-500/30 sm:bg-emerald-950/25';
    if (score >= 8) return 'sm:border-yellow-500/30 sm:bg-yellow-950/25';
    if (score >= 5) return 'sm:border-orange-500/30 sm:bg-orange-950/25';
    return 'sm:border-rose-500/30 sm:bg-rose-950/25';
  };

  const getSubjectiveTextColorClass = (idx) => {
    const activeGradingResults = showExam ? examTableGradingResults : tableGradingResults;
    const score = activeGradingResults[`${idx}_INPUT`]?.score;
    if (score === undefined) return 'text-slate-355';
    if (score >= 9) return 'text-emerald-400';
    if (score >= 8) return 'text-yellow-400';
    if (score >= 5) return 'text-orange-400';
    return 'text-rose-400';
  };


  const getSubjectiveStatusText = (idx) => {
    const activeGradingResults = showExam ? examTableGradingResults : tableGradingResults;
    const score = activeGradingResults[`${idx}_INPUT`]?.score;
    if (score === undefined) return '채점 완료';
    if (score >= 9) return '✅ 정답 인정';
    if (score >= 8) return '⚠️ 부분 인정 (우수)';
    if (score >= 5) return '⚠️ 부분 인정 (보통)';
    return '❌ 오답 판정';
  };


  const getTableAverageScore = (idx, q) => {
    if (q.type === '주관식 (앞글자)') {
      let sumScore = 0;
      let count = 0;
      const activeGradingResults = showExam ? examTableGradingResults : tableGradingResults;
      
      const comb = activeGradingResults[`${idx}_ACRONYM_COMB`];
      if (comb && comb.score !== undefined) {
        sumScore += comb.score;
        count++;
      }
      
      const rowCount = q.tableData?.rows?.length || 0;
      for (let rIdx = 0; rIdx < rowCount; rIdx++) {
        const rowG = activeGradingResults[`${idx}_ROW_${rIdx}_COMB`];
        if (rowG && rowG.score !== undefined) {
          sumScore += rowG.score;
          count++;
        }
      }
      if (count === 0) return undefined;
      return sumScore / count;
    }

    const inputIds = Object.keys(q.answers || {});
    if (inputIds.length === 0) return 10;
    
    const activeGradingResults = showExam ? examTableGradingResults : tableGradingResults;
    let sumScore = 0;
    let gradedCount = 0;
    inputIds.forEach(inputId => {
      const grading = activeGradingResults[`${idx}_${inputId}`];
      if (grading && grading.score !== undefined) {
        sumScore += grading.score;
        gradedCount++;
      }
    });
    
    if (gradedCount === 0) return undefined;
    return sumScore / gradedCount;
  };


  const getTableBannerTitleClasses = (idx, q) => {
    const score = getTableAverageScore(idx, q);
    if (score === undefined) return 'text-slate-300';
    if (score >= 9) return 'text-emerald-400';
    if (score >= 8) return 'text-yellow-400';
    if (score >= 5) return 'text-orange-400';
    return 'text-rose-400';
  };

  const getTableBannerStatusText = (idx, q) => {
    const score = getTableAverageScore(idx, q);
    if (score === undefined) return '💡 모범 답안';
    if (score >= 9) return '✅ 채점 피드백 (정답인정)';
    if (score >= 8) return '⚠️ 채점 피드백 (우수)';
    if (score >= 5) return '⚠️ 채점 피드백 (보통)';
    return '❌ 감점 및 오답 사유 피드백';
  };

  const renderDetailedTableFeedback = (idx, q, weight = 10) => {
    const calcInputIds = (q.calcItems && Array.isArray(q.calcItems) && q.calcItems.length > 0)
      ? q.calcItems.map(it => it.id)
      : Object.keys(q.answers || {});

    if (calcInputIds.length === 0) return null;
    const inputIds = calcInputIds;

    const isOverview = isOverviewReview(q);
    let filteredInputIds = inputIds;
    if (isOverview) {
      const secondTableInputs = [];
      if (q.comparisonTableData && q.comparisonTableData.rows) {
        q.comparisonTableData.rows.forEach(row => {
          row.forEach(cell => {
            if (typeof cell === 'string' && cell.includes('[INPUT_')) {
              const inputId = cell.replace('[', '').replace(']', '').trim();
              secondTableInputs.push(inputId);
            }
          });
        });
      }
      filteredInputIds = secondTableInputs;
    }
    
    const activeAnswers = showExam ? examTableAnswers : tableAnswers;
    const activeGradingResults = showExam ? examTableGradingResults : tableGradingResults;
    
    return (
      <div className="mt-4 pt-3 border-t border-current/10 space-y-3">
        <span className="font-extrabold text-amber-400 text-[14px] sm:text-[16px]">💡 빈칸별 상세 피드백:</span>


        <div className="divide-y divide-slate-800/80 mt-1">
          {filteredInputIds.map((inputId) => {
            const value = getAnswerValue(activeAnswers, idx, inputId, isOverview);
            const gradingResult = getGradingResult(activeGradingResults, idx, inputId, isOverview);
            const canonicalAns = getCorrectAnswerForInput(q, inputId) || q.answers?.[inputId] || '';
            const correctAnswer = (gradingResult?.suggestedModelAnswer && !/^(success|ok|true|false)$/i.test(gradingResult.suggestedModelAnswer.trim()))
              ? gradingResult.suggestedModelAnswer
              : (canonicalAns || '');
            
            const inputIdx = inputIds.indexOf(inputId);
            const inputLetter = String.fromCharCode(65 + (inputIdx !== -1 ? inputIdx : 0));
            
            const normalize = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, '');
            const isCorrect = gradingResult 
              ? gradingResult.isCorrect 
              : (normalize(value) === normalize(correctAnswer));
            const theme = getTableScoreColorTheme(gradingResult, isCorrect, value);
            
            const cellObtained = gradingResult && gradingResult.score !== undefined
              ? (gradingResult.score / 10) * (weight / inputIds.length)
              : 0;
            const displayScore = Math.round(cellObtained * 10) / 10;
            
            let rowHeader = '';
            let colHeader = '';
            if (q.calcItems && Array.isArray(q.calcItems)) {
              const calcItem = q.calcItems.find(it => it.id === inputId) || q.calcItems[inputIdx];
              if (calcItem && calcItem.label) {
                rowHeader = calcItem.label;
              }
            }
            if (!rowHeader && q.tableData && q.tableData.rows && q.tableData.headers) {
              q.tableData.rows.forEach((row) => {
                row.forEach((cell, colIdx) => {
                  if (typeof cell === 'string' && cell.includes(`[${inputId}]`)) {
                    rowHeader = row[0] || '';
                    colHeader = q.tableData.headers[colIdx] || '';
                  }
                });
              });
            }
            if (!rowHeader && q.comparisonTableData && q.comparisonTableData.rows && q.comparisonTableData.headers) {
              q.comparisonTableData.rows.forEach((row) => {
                row.forEach((cell, colIdx) => {
                  if (typeof cell === 'string' && cell.includes(`[${inputId}]`)) {
                    rowHeader = row[0] || '';
                    colHeader = q.comparisonTableData.headers[colIdx] || '';
                  }
                });
              });
            }
            
            let displayRowHeader = rowHeader;
            let displayColHeader = colHeader;
            if (rowHeader) {
              const cleanRow = rowHeader.trim().replace(/[()]/g, '').toLowerCase();
              const cleanLetter = inputLetter.toLowerCase();
              if (cleanRow === cleanLetter) {
                displayRowHeader = '';
              }
            }
            if (colHeader && (colHeader.trim() === '입력 답안' || colHeader.trim() === '입력답안' || colHeader.trim() === '답안')) {
              displayColHeader = '';
            }
            
            return (
              <div key={inputId} className="py-3.5 first:pt-1 last:pb-1 text-[14px] sm:text-[16px] space-y-1.5 w-full text-left">
                {(displayRowHeader || displayColHeader) && (
                  <div className="text-[14px] sm:text-[16px] text-slate-400 flex items-center flex-wrap gap-1.5 font-medium mb-1.5 bg-slate-900/30 px-2 py-0.5 rounded border border-slate-800/40 w-fit">
                    <span className="text-slate-100 font-bold text-[14px] sm:text-[16px] bg-slate-800/60 px-1.5 py-0.5 rounded mr-1">({inputLetter})</span>
                    {displayRowHeader && (
                      <span className="text-slate-300 font-semibold">
                        <LatexRenderer text={displayRowHeader} katexLoaded={katexLoaded} className="inline" />
                      </span>
                    )}
                    {displayRowHeader && displayColHeader && <span className="text-slate-500">/</span>}
                    {displayColHeader && (
                      <span className="text-slate-300 font-semibold">
                        <LatexRenderer text={displayColHeader} katexLoaded={katexLoaded} className="inline" />
                      </span>
                    )}
                  </div>
                )}
                <div className="flex justify-between items-center font-extrabold border-b border-slate-800/40 pb-1 mb-1.5">
                  <div className="flex items-center gap-1.5">
                    {!(displayRowHeader || displayColHeader) && <span className={theme.text}>({inputLetter})</span>}
                    <span className={`font-bold ${theme.text}`}>내 답변:</span>
                    <span className={`font-semibold ${theme.text}`}>{value || '(미입력)'}</span>
                  </div>
                  {gradingResult && gradingResult.score !== undefined && (
                    <button
                      type="button"
                      disabled={gradingLoading[`${idx}_${inputId}`] || gradingLoading[idx]}
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (gradingLoading[`${idx}_${inputId}`] || gradingLoading[idx]) return;
                        await gradeTableQuestion(idx, q, [inputId], true);
                      }}
                      className={`text-xs px-2 py-0.5 rounded-lg font-black transition-all cursor-pointer flex items-center gap-1 border shadow-sm ${
                        isCorrect || (gradingResult.score !== undefined && gradingResult.score >= 8)
                          ? 'bg-emerald-950/60 text-emerald-400 border-emerald-500/50 hover:bg-emerald-900/80 active:scale-95'
                          : (gradingResult.score !== undefined && gradingResult.score >= 5
                              ? 'bg-yellow-950/60 text-yellow-400 border-yellow-500/50 hover:bg-yellow-900/80 active:scale-95'
                              : 'bg-rose-950/60 text-rose-400 border-rose-500/50 hover:bg-rose-900/80 active:scale-95')
                      }`}
                      title="클릭 시 이 수치/빈칸 항목만 AI 개별 재채점 수행"
                    >
                      {gradingLoading[`${idx}_${inputId}`] || gradingLoading[idx] ? (
                        <span className="animate-spin text-[10px]">⏳</span>
                      ) : null}
                      <span>{displayScore}점</span>
                      <span className="text-[10px] opacity-75">🔄</span>
                    </button>
                  )}
                </div>
                {gradingResult?.reason && (
                  <div>
                    <span className={`mr-1.5 font-bold ${theme.text}`}>피드백:</span>
                    <span className={`font-normal leading-relaxed inline ${theme.text}`}>
                      <LatexRenderer text={gradingResult.reason} katexLoaded={katexLoaded} isMarkdown={true} highlightBold={true} className="inline" />
                    </span>
                  </div>
                )}
                <div>
                  <span className="text-slate-100 mr-1.5 font-bold">정답:</span>
                  <div className="text-slate-100 font-semibold mt-1">
                    <LatexRenderer 
                      text={correctAnswer} 
                      katexLoaded={katexLoaded} 
                      isMarkdown={true} 
                      highlightBold={true} 
                      enableAddFormula={true} 
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderDetailedAcronymFeedback = (idx, q, weight = 10) => {
    const rowCount = q.tableData?.rows?.length || 0;
    const activeAnswers = showExam ? examTableAnswers : tableAnswers;
    const activeGradingResults = showExam ? examTableGradingResults : tableGradingResults;
    
    return (
      <div className="mt-4 pt-3 border-t border-current/10 space-y-3">
        <span className="font-extrabold text-amber-400 text-[14px] sm:text-[16px]">💡 항목별 상세 피드백:</span>
        <div className="divide-y divide-slate-800/80 mt-1">
          {(() => {
            const val = activeAnswers[`${idx}_ACRONYM_COMB`] || Array.from({ length: rowCount })
              .map((_, rIdx) => (activeAnswers[`${idx}_ROW_${rIdx}_ACRONYM`] || '').trim())
              .join('');
            const grading = activeGradingResults[`${idx}_ACRONYM_COMB`];
            const isCorrect = grading ? grading.isCorrect : false;
            
            // Calculate total acronym letters score: sum of ROW_rIdx_ACRONYM scores
            let totalAcronymScore = 0;
            for (let rIdx = 0; rIdx < rowCount; rIdx++) {
              const letterGrading = activeGradingResults[`${idx}_ROW_${rIdx}_ACRONYM`];
              totalAcronymScore += ((letterGrading?.score || 0) / 10) * (weight / (rowCount * 2));
            }
            const displayScore = Math.round(totalAcronymScore * 10) / 10;
            const maxAcronymScore = weight / 2;
            
            return (
              <div key="acronym_comb" className="py-3.5 first:pt-1 last:pb-1 text-[14px] sm:text-[16px] space-y-1 w-full text-left">
                <div className="flex justify-between items-center font-extrabold border-b border-slate-800/40 pb-1 mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-100 font-bold">두문자 조합 입력</span>
                  </div>
                  <span className={isCorrect ? 'text-emerald-400' : 'text-rose-400'}>
                    {displayScore} / {Math.round(maxAcronymScore * 10) / 10}점
                  </span>
                </div>
                <div className="text-slate-300">내 답변: <span className={`font-semibold ${isCorrect ? 'text-emerald-400' : 'text-rose-400'}`}>{val || '(미입력)'}</span></div>
                <div className="text-slate-300 flex items-start gap-1">
                  <span>모범답안:</span>
                  <span className="font-semibold text-slate-100">
                    <LatexRenderer text={q.acronym} katexLoaded={katexLoaded} forceInline={true} />
                  </span>
                </div>
                {grading?.reason && (
                  <div className="mt-1 text-slate-400">
                    <span className="font-bold text-slate-300">피드백:</span> <LatexRenderer text={grading.reason} katexLoaded={katexLoaded} isMarkdown={true} highlightBold={true} className="inline" />
                  </div>
                )}
              </div>
            );
          })()}
          
          {(() => {
            const userLetters = Array.from({ length: rowCount }).map((_, rIdx) => activeAnswers[`${idx}_ROW_${rIdx}_ACRONYM`] || '');
            const mappedCorrectRows = matchUserRowsToCorrectRows(userLetters, q.correctRows);

            return Array.from({ length: rowCount }).map((_, rIdx) => {
              const userLetter = userLetters[rIdx];
              const userContent = activeAnswers[`${idx}_ROW_${rIdx}_COMB`] || '';
              
              const acronymGrading = activeGradingResults[`${idx}_ROW_${rIdx}_ACRONYM`];
              const combGrading = activeGradingResults[`${idx}_ROW_${rIdx}_COMB`];
              
              const isContentCorrect = combGrading ? combGrading.isCorrect : false;
              
              // Match the scoring of AcronymQuiz rows
              const acronymScore = ((acronymGrading?.score || 0) / 10) * (weight / (rowCount * 2));
              const combScore = ((combGrading?.score || 0) / 10) * (weight / (rowCount * 2));
              const rowTotalScore = Math.round((acronymScore + combScore) * 10) / 10;
              const rowMaxScore = weight / rowCount;
              
              const correctRow = mappedCorrectRows[rIdx];
              
              return (
                <div key={rIdx} className="py-3.5 first:pt-1 last:pb-1 text-[14px] sm:text-[16px] space-y-1 w-full text-left">
                  <div className="flex justify-between items-center font-extrabold border-b border-slate-800/40 pb-1 mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-100 font-bold">행 {rIdx + 1} ({userLetter || '미입력'})</span>
                    </div>
                    <span className={isContentCorrect ? 'text-emerald-400' : 'text-rose-400'}>
                      {rowTotalScore} / {Math.round(rowMaxScore * 10) / 10}점
                    </span>
                  </div>
                  <div className="text-slate-300">입력내용: <span className={`font-semibold ${isContentCorrect ? 'text-emerald-400' : 'text-rose-400'}`}>{userContent || '(미입력)'}</span></div>
                  <div className="text-slate-300 flex items-start gap-1">
                    <span>모범답안:</span> {correctRow ? (
                      <span className="font-semibold text-slate-100">
                        <LatexRenderer text={`${correctRow.word} : ${correctRow.description}`} katexLoaded={katexLoaded} forceInline={true} />
                      </span>
                    ) : (
                      <span className="font-semibold text-rose-400">(올바른 두문자 매칭 필요)</span>
                    )}
                  </div>
                  {combGrading?.reason && (
                    <div className="mt-1 text-slate-400">
                      <span className="font-bold text-slate-300">피드백:</span> <LatexRenderer text={combGrading.reason} katexLoaded={katexLoaded} isMarkdown={true} highlightBold={true} className="inline" />
                    </div>
                  )}
                </div>
              );
            });
          })()}
        </div>
      </div>
    );
  };

  const gradeAcronymQuestion = async (qIdx, q, isReevaluation = false) => {
    setGradingLoading(prev => ({ ...prev, [qIdx]: true }));
    
    const activeAnswersRef = showExam ? examTableAnswersRef : tableAnswersRef;
    const activeSetGradingResults = showExam ? setExamTableGradingResults : setTableGradingResults;
    const activeGradingRef = showExam ? examTableGradingResultsRef : tableGradingResultsRef;

    const rowCount = q.tableData?.rows?.length || q.correctRows?.length || 0;
    const userAcronym = Array.from({ length: rowCount })
      .map((_, rIdx) => (activeAnswersRef.current[`${qIdx}_ROW_${rIdx}_ACRONYM`] || '').trim())
      .join('');
    const correctAcronym = (q.acronym || '').trim();
    
    const clean = (s) => [...(s || '')].map(c => c.trim()).filter(Boolean).sort().join('');
    const isAcronymCorrect = clean(userAcronym) === clean(correctAcronym);
    
    const results = {};
    results[`${qIdx}_ACRONYM_COMB`] = {
      isCorrect: isAcronymCorrect,
      score: isAcronymCorrect ? 10 : 0,
      reason: isAcronymCorrect ? '두문자 조합이 올바릅니다.' : `두문자 조합이 올바르지 않습니다. (모범답안: ${correctAcronym})`
    };
    
    const userRows = Array.from({ length: rowCount }).map((_, rIdx) => {
      return {
        acronym: (activeAnswersRef.current[`${qIdx}_ROW_${rIdx}_ACRONYM`] || '').trim(),
        combined: (activeAnswersRef.current[`${qIdx}_ROW_${rIdx}_COMB`] || '').trim()
      };
    });
    
    const progressId = 'grade_acronym_' + Math.random().toString(36).substring(2, 9);
    const activeGradingModel = getEffectiveGradingModel();
    const isBatchAcronym = userRows.filter(r => !!r.acronym).length > 1;
    startProgressPolling(progressId, null, activeGradingModel, { suppressServerPoll: isBatchAcronym });
    
    const userLetters = userRows.map(r => r.acronym);
    const mappedCorrectRows = matchUserRowsToCorrectRows(userLetters, q.correctRows);
    const cellResponses = [];
    const acronymQueue = userRows.map((userRow, rIdx) => ({ userRow, rIdx }));
    let completedAcronymCount = 0;
    const totalAcronymTargets = acronymQueue.filter(item => !!item.userRow.acronym).length;

    const processAcronymRow = async ({ userRow, rIdx }) => {
      const userLetter = userRow.acronym;
      const userContent = userRow.combined;
      
      const correctRow = mappedCorrectRows[rIdx] || {};
      
      if (!userLetter) {
        results[`${qIdx}_ROW_${rIdx}_ACRONYM`] = { isCorrect: false, score: 0, reason: '두문자 미입력' };
        results[`${qIdx}_ROW_${rIdx}_COMB`] = { isCorrect: false, score: 0, reason: '내용 미입력' };
        return;
      }
      
      const isLetterCorrect = correctRow.acronym === userLetter;
      results[`${qIdx}_ROW_${rIdx}_ACRONYM`] = {
        isCorrect: isLetterCorrect,
        score: isLetterCorrect ? 10 : 0,
        reason: isLetterCorrect ? `두문자 매칭 성공` : `두문자 불일치 (입력: ${userLetter}, 모범답안: ${correctRow.acronym})`
      };
      
      const correctAnswer = correctRow.word ? `${correctRow.word} : ${correctRow.description}` : (q.explanation || '');
      
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 45000);

        const res = await fetch(`${API_BASE}/api/grade-subjective`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify(buildGradingRequestPayload({
            question: `${q.question} (두문자: ${userLetter})`,
            correctAnswer,
            userAnswer: userContent,
            rowHeader: userLetter,
            colHeader: '암기단어 및 설명',
            explanation: correctAnswer,
            category: '앞글자',
            temperature: isReevaluation ? 0.55 : 0.2,
            isReevaluation: !!isReevaluation,
            progressId,
            suppressSharedProgress: isBatchAcronym
          }))
        });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        cellResponses.push(data);
        results[`${qIdx}_ROW_${rIdx}_COMB`] = {
          isCorrect: data.isCorrect,
          score: data.score,
          isError: Boolean(data.isError || data.score === null),
          reason: data.reason,
          suggestedModelAnswer: data.suggestedModelAnswer,
          modelUsed: data.modelUsed,
          modelRequested: data.modelRequested,
          failoverOccurred: Boolean(data.failoverOccurred)
        };
      } catch (err) {
        console.error('Acronym grading error:', err);
        const normalize = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, '');
        const isCorrect = normalize(userContent) === normalize(correctAnswer);
        results[`${qIdx}_ROW_${rIdx}_COMB`] = {
          isCorrect,
          score: isCorrect ? 10 : null,
          isError: !isCorrect,
          reason: isCorrect ? '단순 일치(로컬 채점)' : 'AI 채점 일시 지연 (재평가 버튼을 눌러주세요)'
        };
      } finally {
        completedAcronymCount++;
        if (isBatchAcronym && totalAcronymTargets > 1) {
          const pct = Math.min(95, Math.floor(15 + (completedAcronymCount / totalAcronymTargets) * 80));
          setAiProgressPercent(pct);
          setAiProgressMessage(`1단계: [${getModelDisplayName(activeGradingModel)}] 앞글자 주관식 채점 중... (${completedAcronymCount}/${totalAcronymTargets} 완료)`);
        }
      }
    };

    const acronymWorkers = Array.from({ length: Math.min(3, acronymQueue.length) }).map(async () => {
      while (acronymQueue.length > 0) {
        const nextItem = acronymQueue.shift();
        if (nextItem) await processAcronymRow(nextItem);
      }
    });
    await Promise.all(acronymWorkers);

    const acronymTelemetry = summarizeBatchGradingTelemetry(cellResponses, activeGradingModel);
    recordStickyGradingModel(acronymTelemetry);
    stopProgressPolling('앞글자 채점 완료!', 100, true, acronymTelemetry);
    setGradingLoading(prev => ({ ...prev, [qIdx]: false }));
    
    const updatedGrading = { ...activeGradingRef.current, ...results };
    activeSetGradingResults(updatedGrading);
    activeGradingRef.current = updatedGrading;
    
    if (!showExam && selectedTopic && selectedTopic.id && aiQuestions.length > 0 && !selectedTopic.isReadOnly) {
      lastSyncStateRef.current.revealedQuestions = { ...revealedQuestionsRef.current, [qIdx]: true };
      lastSyncStateRef.current.tableGradingResults = updatedGrading;
      forceSaveActiveSessions(false, false, { tableGradingResults: updatedGrading, revealedQuestions: { ...revealedQuestionsRef.current, [qIdx]: true } });
    }
    
    return results;
  };

  const scrollToLastSolvedQuestion = (isExam = false) => {
    const questions = isExam ? examQuestions : aiQuestions;
    if (questions.length === 0) return;
    
    let lastIndex = 0;
    questions.forEach((q, idx) => {
      let solved = false;
      const isMC = q.type === '객관식' || (q.options && q.options.length > 0);
      if (isMC) {
        solved = isExam ? (examAnswers[idx] !== undefined) : (selectedAnswers[idx] !== undefined);
      } else if (q.tableData || q.comparisonTableData) {
        const inputIds = Object.keys(q.answers || {});
        solved = inputIds.some(inputId => {
          const normalizedId = /^[A-F]$/i.test(inputId) ? `INPUT_${inputId.toUpperCase().charCodeAt(0) - 65 + 1}` : inputId;
          return tableAnswers[`${idx}_${normalizedId}`];
        });
      } else {
        solved = !!tableAnswers[`${idx}_INPUT`];
      }
      if (solved) {
        lastIndex = idx;
      }
    });

    const bodyRef = isExam ? examBodyRef : quizBodyRef;
    const cardClass = isExam ? '.exam-card-item' : '.quiz-card-item';
    const cards = bodyRef.current?.querySelectorAll(cardClass);
    if (cards && cards[lastIndex]) {
      bodyRef.current?.scrollTo({ top: cards[lastIndex].offsetTop, behavior: 'smooth' });
    }
  };

  // Dynamic KaTeX Loader State
  const [katexLoaded, setKatexLoaded] = useState(false);
  useEffect(() => {
    if (!document.getElementById('katex-css')) {
      const link = document.createElement('link');
      link.id = 'katex-css';
      link.rel = 'stylesheet';
      link.href = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css';
      document.head.appendChild(link);
    }

    const loadCopyTex = () => {
      if (!document.getElementById('katex-copy-tex')) {
        const copyScript = document.createElement('script');
        copyScript.id = 'katex-copy-tex';
        copyScript.src = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/contrib/copy-tex.min.js';
        document.head.appendChild(copyScript);
      }
    };

    if (window.katex) {
      setKatexLoaded(true);
      loadCopyTex();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js';
    script.onload = () => {
      setKatexLoaded(true);
      loadCopyTex();
    };
    document.head.appendChild(script);
  }, []);
  
  // Views: 'dashboard' (today's tasks) or 'all_topics' (all materials tracker)
  const [viewMode, setViewMode] = useState('dashboard');
  const [lastSyncTime, setLastSyncTime] = useState(() => {
    const saved = localStorage.getItem('anti_last_sync_time');
    return saved ? new Date(saved) : null;
  });
  const updateSyncTime = (date) => {
    setLastSyncTime(date);
    if (date) {
      localStorage.setItem('anti_last_sync_time', date.toISOString());
    }
  };
  const [lastNeonSyncTime, setLastNeonSyncTime] = useState(() => {
    const saved = localStorage.getItem('anti_last_neon_sync_time');
    if (saved) return new Date(saved);
    const vercelSaved = localStorage.getItem('anti_last_sync_time');
    return vercelSaved ? new Date(vercelSaved) : null;
  });
  const updateNeonSyncTime = (date) => {
    setLastNeonSyncTime(date);
    if (date) {
      localStorage.setItem('anti_last_neon_sync_time', date.toISOString());
    }
  };
  const [showFloatingCalculator, setShowFloatingCalculator] = useState(() => {
    return localStorage.getItem('anti_show_floating_calculator') === 'true';
  });

  const toggleOrFocusCalculator = () => {
    if (showFloatingCalculator) {
      window.dispatchEvent(new CustomEvent('focus-popout-anti_popout_calculator'));
    } else {
      setShowFloatingCalculator(true);
    }
  };

  const [showFloatingMemorization, setShowFloatingMemorization] = useState(() => {
    return localStorage.getItem('anti_show_floating_memorization') === 'true';
  });
  const [focusedQuestion, setFocusedQuestion] = useState(null);
  const [showRegenTypeModal, setShowRegenTypeModal] = useState(false);
  const [regenTargetInfo, setRegenTargetInfo] = useState(null);
  const [lastActiveReview, setLastActiveReview] = useState(null);
    useEffect(() => {
    // Clean up corrupted/extremely long local backup keys to free space
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && (k.startsWith("anti_review_progress_") || k.startsWith("anti_session_id_") || k.startsWith("anti_mixed_completed_") || k.startsWith("anti_app_state") || k.startsWith("anti_last_active_review"))) {
          if (k.length > 200 || k.includes("_sess_sess_") || (k.match(/_sess_/g) || []).length > 1) {
            console.log("[Cleanup] Removing corrupted key: " + k);
            localStorage.removeItem(k);
          }
        }
      }
    } catch (e) {
      console.warn("[Cleanup] Failed to clean localStorage:", e);
    }

    const saved = localStorage.getItem("anti_last_active_review");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed) {
          if (parsed.topicId && typeof parsed.topicId === "string" && parsed.topicId.startsWith("mixed_") && parsed.topicId.includes("_sess_")) {
            parsed.topicId = parsed.topicId.split("_sess_")[0];
          }
          if (parsed.scheduleId && typeof parsed.scheduleId === "string" && parsed.scheduleId.startsWith("mixed_") && parsed.scheduleId.includes("_sess_")) {
            parsed.scheduleId = parsed.scheduleId.split("_sess_")[0];
          }
          setLastActiveReview(parsed);
        }
      } catch (e) {} // anti-lens: ok non-fatal fallback guard
    }

    // Always fetch last active review from database to sync in real-time
    fetch(`${API_BASE}/api/session/last-active-review`)
      .then(res => res.json())
      .then(data => {
        if (data.success && data.lastActive) {
          const parsed = data.lastActive;
          if (parsed.topicId && typeof parsed.topicId === "string" && parsed.topicId.startsWith("mixed_") && parsed.topicId.includes("_sess_")) {
            parsed.topicId = parsed.topicId.split("_sess_")[0];
          }
          if (parsed.scheduleId && typeof parsed.scheduleId === "string" && parsed.scheduleId.startsWith("mixed_") && parsed.scheduleId.includes("_sess_")) {
            parsed.scheduleId = parsed.scheduleId.split("_sess_")[0];
          }
          setLastActiveReview(parsed);
          localStorage.setItem("anti_last_active_review", JSON.stringify(parsed));
        }
      })
      .catch(err => console.warn("Failed to load last active review:", err));
  }, []);
  const [editingFormulaIdx, setEditingFormulaIdx] = useState(null);
  const [editingFormulaText, setEditingFormulaText] = useState("");
  const [refreshingFormulaIdx, setRefreshingFormulaIdx] = useState(null);
  const [formulaConfirmTarget, setFormulaConfirmTarget] = useState(null);
  useEffect(() => {
    if (!formulaConfirmTarget) {
      window.__isFormulaConfirmOpen = false;
    }
  }, [formulaConfirmTarget]);
  const [tutorAttachedFormula, setTutorAttachedFormula] = useState(null);
  const [formulaAddedTarget, setFormulaAddedTarget] = useState(null);

  
  // Date selector for easy testing (defaults to today's local date 'YYYY-MM-DD')
  const getTodayString = () => {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };
  const [referenceDate, setReferenceDate] = useState(getTodayString());

  // Lists
  const [todayReviews, setTodayReviews] = useState([]);
  const [completedTopicIds, setCompletedTopicIds] = useState([]);
  const [allTopics, setAllTopics] = useState([]);
  const [topicFilter, setTopicFilter] = useState('전체');
  const [editingTopicId, setEditingTopicId] = useState(null);
  const [editingTitleText, setEditingTitleText] = useState('');
  const [preferredModel, setPreferredModel] = useState(() => {
    const saved = localStorage.getItem('anti_preferred_model');
    const sanitized = sanitizeSelectableModel(saved, 'gemini-3.5-flash-lite');
    if (saved && sanitized !== saved) {
      localStorage.setItem('anti_preferred_model', sanitized);
    }
    return sanitized;
  });
  const preferredModelRef = useRef(preferredModel);
  useEffect(() => {
    preferredModelRef.current = preferredModel;
  }, [preferredModel]);
  const [stageModels, setStageModels] = useState(() => {
    try {
      const savedRaw = localStorage.getItem('anti_stage_models');
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw);
        if (parsed && typeof parsed === 'object') {
          const sanitized = { ...DEFAULT_STAGE_MODELS };
          let changed = false;
          for (const k of ['ppt', 'question', 'grading', 'tutor']) {
            if (parsed[k] !== undefined) {
              sanitized[k] = sanitizeSelectableModel(parsed[k], DEFAULT_STAGE_MODELS[k]);
              if (sanitized[k] !== parsed[k]) changed = true;
            }
          }
          if (changed) localStorage.setItem('anti_stage_models', JSON.stringify(sanitized));
          return sanitized;
        }
      }
    } catch (e) {} // anti-lens: ok storage access fallback
    return { ...DEFAULT_STAGE_MODELS };
  });
  const stageModelsRef = useRef(stageModels);
  useEffect(() => {
    stageModelsRef.current = stageModels;
  }, [stageModels]);
  const getStageModel = (stageKey = 'tutor') => {
    const cur = stageModelsRef.current || stageModels || DEFAULT_STAGE_MODELS;
    return cur[stageKey] || DEFAULT_STAGE_MODELS[stageKey] || 'gemini-3.5-flash-lite';
  };
  const [allowGradingFallback, setAllowGradingFallback] = useState(() => {
    return localStorage.getItem('anti_grading_allow_fallback') === 'true';
  });
  const allowGradingFallbackRef = useRef(allowGradingFallback);
  useEffect(() => {
    allowGradingFallbackRef.current = allowGradingFallback;
  }, [allowGradingFallback]);

  const stickyGradingModelRef = useRef({ model: null, baseModel: null, expiresAt: 0 });
  const getEffectiveGradingModel = () => {
    const baseModel = getStageModel('grading');
    if (!allowGradingFallbackRef.current) return baseModel;
    const sticky = stickyGradingModelRef.current;
    if (sticky && sticky.model && sticky.baseModel === baseModel && Date.now() < sticky.expiresAt) {
      return sticky.model;
    }
    return baseModel;
  };
  const recordStickyGradingModel = (telemetry) => {
    if (!allowGradingFallbackRef.current || !telemetry) return;
    if (telemetry.isError || telemetry.gradingUnavailable) return;
    const usedRaw = String(telemetry.modelUsed || '').split(',')[0].trim();
    if (!usedRaw || usedRaw === 'fast_track' || usedRaw === 'null') return;
    const baseModel = getStageModel('grading');
    if (usedRaw === baseModel) return;
    const prev = stickyGradingModelRef.current;
    const now = Date.now();
    const hasActiveSamePin = Boolean(prev && prev.model === usedRaw && prev.baseModel === baseModel && now < prev.expiresAt);
    if (hasActiveSamePin) {
      return;
    }
    if (telemetry.failoverOccurred || usedRaw !== baseModel) {
      stickyGradingModelRef.current = {
        model: usedRaw,
        baseModel,
        expiresAt: now + 10 * 60 * 1000
      };
      showNotification(`일시적 한도/오류로 백업 모델(${getModelDisplayName(usedRaw)})로 전환되어 10분간 유지됩니다.`, 'info');
    }
  };

  const buildGradingRequestPayload = (extraFields = {}) => {
    const baseStages = stageModelsRef.current || stageModels || DEFAULT_STAGE_MODELS;
    const effectiveGradingModel = getEffectiveGradingModel();
    return {
      preferredModel: effectiveGradingModel,
      stageModels: {
        ...baseStages,
        grading: effectiveGradingModel
      },
      allowGradingFallback: Boolean(allowGradingFallbackRef.current),
      ...extraFields
    };
  };

  const summarizeBatchGradingTelemetry = (cellResponses = [], fallbackRequested = getEffectiveGradingModel()) => {
    const valid = (cellResponses || []).filter(Boolean);
    const usedModels = [...new Set(valid.map(r => r.modelUsed).filter(Boolean))];
    const failoverOccurred = valid.some(r => Boolean(r.failoverOccurred));
    const modelRequested = valid.find(r => r.modelRequested)?.modelRequested || fallbackRequested;
    const modelUsed = usedModels.length === 1
      ? usedModels[0]
      : (usedModels.length > 1 ? usedModels.join(', ') : modelRequested);
    return {
      modelRequested,
      modelUsed,
      usedModels,
      failoverOccurred
    };
  };
  const [isLockscreenQuizEnabled, setIsLockscreenQuizEnabled] = useState(() => {
    return localStorage.getItem('anti_lockscreen_quiz_enabled') !== 'false';
  });


  const [isLockscreenPoolModalOpen, setIsLockscreenPoolModalOpen] = useState(false);
  const [lockscreenPool, setLockscreenPool] = useState([]);
  const [isLoadingPool, setIsLoadingPool] = useState(false);
  const [selectedPoolQuestion, setSelectedPoolQuestion] = useState(null);

  const fetchLockscreenPool = async () => {
    setIsLoadingPool(true);
    try {
      const res = await fetch(`${API_BASE}/api/lockscreen/pool`);
      const data = await res.json();
      if (data.success) {
        setLockscreenPool(data.pool || []);
      } else {
        console.error('Failed to load lockscreen pool:', data.error);
      }
    } catch (err) {
      console.error('Failed to fetch lockscreen pool:', err);
    } finally {
      setIsLoadingPool(false);
    }
  };


  const handleOpenQuestionPreview = (question) => {
    setSelectedPoolQuestion(question);
  };

  // Topic Slide Deck (NotebookLM PPT) Modal States
  const [showTopicSlideModal, setShowTopicSlideModal] = useState(false);
  const [topicSlideModalId, setTopicSlideModalId] = useState(null);
  const [topicSlideModalTitle, setTopicSlideModalTitle] = useState('');
  const [generatingSlideTopicIds, setGeneratingSlideTopicIds] = useState({});
  const [slideRefreshTick, setSlideRefreshTick] = useState(0);

  const handleStartSlideGeneration = async (topicId, topicTitle, customSourceText = '') => {
    if (!topicId) return;
    let finalTopicId = topicId;
    let finalTitle = topicTitle || '';

    if (typeof finalTopicId !== 'number' && typeof allTopics !== 'undefined' && Array.isArray(allTopics)) {
      const match = allTopics.find(t => String(t.id) === String(finalTopicId) || (t.title && (t.title === finalTopicId || t.title.includes(finalTopicId))));
      if (match) {
        finalTopicId = match.id;
        if (!finalTitle) finalTitle = match.title;
      }
    }

    const topicKey = String(finalTopicId);
    const titleKey = String(finalTitle || topicTitle || finalTopicId);

    if (generatingSlideTopicIds[topicKey] || generatingSlideTopicIds[titleKey]) {
      showNotification(`[${finalTitle || topicTitle}] 이미 백그라운드에서 슬라이드 덱을 작성 중입니다.`, 'warning');
      return;
    }

    setGeneratingSlideTopicIds(prev => ({ ...prev, [topicKey]: true, [titleKey]: true }));
    showNotification(`⚡ [${finalTitle || topicTitle}] 6장 슬라이드 작성을 백그라운드에서 시작했습니다. 창을 닫고 다른 작업을 계속하실 수 있습니다.`, 'info');

    try {
      const maxRetries = 2;
      let attempt = 0;
      let res = null;
      let lastErr = null;

      while (attempt <= maxRetries) {
        try {
          res = await fetch(`${API_BASE}/api/topics/${encodeURIComponent(finalTopicId)}/slides/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sourceText: customSourceText || undefined,
              topicTitle: finalTitle,
              preferredModel: getStageModel('ppt')
            })
          });
          break;
        } catch (fetchErr) {
          lastErr = fetchErr;
          attempt++;
          if (attempt <= maxRetries) {
            console.warn(`[Background Slide Generation] 네트워크 일시 중단 감지, 재시도 중 (${attempt}/${maxRetries}):`, fetchErr.message);
            await new Promise(r => setTimeout(r, 1500));
          }
        }
      }

      if (!res) {
        throw lastErr || new Error('네트워크 연결이 일시적으로 원활하지 않습니다.');
      }

      if (res.ok) {
        showNotification(`🎉 [${finalTitle || topicTitle}] 6장 프레젠테이션 슬라이드(PPT) 완성이 완료되었습니다!`, 'success');
        setSlideRefreshTick(t => t + 1);
        // ✨ 생성이 완료되면 사용자 화면에 완성된 6장 슬라이드 덱 팝업을 즉시 오픈!
        setTopicSlideModalId(finalTopicId);
        setTopicSlideModalTitle(finalTitle || topicTitle);
        setShowTopicSlideModal(true);
      } else if (res.status === 409) {
        showNotification(`[${finalTitle || topicTitle}] 이미 슬라이드 덱이 작성 중입니다.`, 'info');
      } else {
        const err = await res.json().catch(() => ({}));
        showNotification(`[${finalTitle || topicTitle}] 슬라이드 생성 중 오류: ${err.error || ''}`, 'error');
      }
    } catch (err) {
      console.error('[Background Slide Generation Error]:', err);
      showNotification(`[${finalTitle || topicTitle}] 슬라이드 덱 통신 오류가 발생했습니다: ${err.message || ''}`, 'error');
    } finally {
      setGeneratingSlideTopicIds(prev => {
        const copy = { ...prev };
        delete copy[topicKey];
        delete copy[titleKey];
        return copy;
      });
      setSlideRefreshTick(t => t + 1);
    }
  };

  const resolveTopicInfo = (topicIdOrQuestion, fallbackTitle = '') => {
    let resolvedId = null;
    let resolvedTitle = fallbackTitle || '';

    if (topicIdOrQuestion && typeof topicIdOrQuestion === 'object') {
      const q = topicIdOrQuestion;
      resolvedTitle = q.question || q.fullTitle || q.sessionName || fallbackTitle || '토픽 슬라이드 자료';
      if (q.topic_id || q.topicId) {
        resolvedId = q.topic_id || q.topicId;
      } else {
        const qText = (q.question || q.fullTitle || q.sessionName || '').trim();
        if (qText && typeof allTopics !== 'undefined' && Array.isArray(allTopics) && allTopics.length > 0) {
          const match = allTopics.find(t => t.title && (qText.includes(t.title) || t.title.includes(qText)));
          if (match) {
            resolvedId = match.id;
            resolvedTitle = match.title;
          } else {
            const kwMatch = allTopics.find(t => {
              if (!t.keywords) return false;
              const kws = t.keywords.split(/[,;\s]+/).map(k => k.trim()).filter(Boolean);
              return kws.some(k => k.length >= 2 && qText.includes(k));
            });
            if (kwMatch) {
              resolvedId = kwMatch.id;
              resolvedTitle = kwMatch.title;
            }
          }
        }
      }
    } else if (topicIdOrQuestion !== undefined && topicIdOrQuestion !== null) {
      resolvedId = topicIdOrQuestion;
      if (!resolvedTitle && typeof allTopics !== 'undefined' && Array.isArray(allTopics)) {
        const found = allTopics.find(t => String(t.id) === String(resolvedId));
        if (found) resolvedTitle = found.title;
      }
    }

    return {
      topicId: resolvedId,
      topicTitle: resolvedTitle || '토픽 슬라이드 자료'
    };
  };

  const handleOpenTopicSlides = async (topicIdOrQuestion, fallbackTitle = '') => {
    try {
      const { topicId, topicTitle } = resolveTopicInfo(topicIdOrQuestion, fallbackTitle);
      const finalId = topicId || topicTitle;
      const finalTitle = topicTitle || '토픽 슬라이드 자료';
      const topicKey = String(finalId);
      const titleKey = String(finalTitle);

      // 1. 이미 백그라운드에서 작성 중인 경우: 팝업을 띄우지 않고 토스트 알림으로만 상태 안내
      if (generatingSlideTopicIds[topicKey] || generatingSlideTopicIds[titleKey]) {
        showNotification(`⏳ [${finalTitle}] 현재 6장 PPT 슬라이드를 작성 중입니다. 완성이 끝나면 알림과 함께 버튼으로 바로 열어보실 수 있습니다.`, 'info');
        return;
      }

      // 2. 서버에 슬라이드가 이미 준비되어 있는지 확인
      try {
        const checkRes = await fetch(`${API_BASE}/api/topics/${encodeURIComponent(finalId)}/slides`);
        if (checkRes.ok) {
          const slideData = await checkRes.json();
          const hasReadySlide = slideData.has_file || 
                                (slideData.slide_deck && Array.isArray(slideData.slide_deck.slides) && slideData.slide_deck.slides.length > 0) ||
                                Boolean(slideData.slide_url);

          if (hasReadySlide) {
            // 이미 완성된 PPT가 있으면 바로 팝업 오픈!
            setTopicSlideModalId(slideData.topic_id || finalId);
            setTopicSlideModalTitle(slideData.title || finalTitle);
            setShowTopicSlideModal(true);
            return;
          }
        }
      } catch (checkErr) {
        console.warn('Failed to pre-check slide availability:', checkErr);
      }

      // 3. 슬라이드가 아직 없는 경우: 빈 팝업을 띄우지 않고, 즉시 백그라운드 작성 시작 + 버튼 아이콘 회전 액션!
      handleStartSlideGeneration(finalId, finalTitle);

    } catch (err) {
      console.error('[handleOpenTopicSlides Error]:', err);
    }
  };

  // Lockscreen Subjective Quiz States
  const [showLockscreenQuiz, setShowLockscreenQuiz] = useState(() => {
    try {
      return sessionStorage.getItem('anti_lockscreen_modal_open') === 'true';
    } catch (e) {
      return false;
    }
  });
  const showLockscreenQuizRef = useRef(false);
  useEffect(() => {
    showLockscreenQuizRef.current = showLockscreenQuiz;
    try {
      if (showLockscreenQuiz) {
        sessionStorage.setItem('anti_lockscreen_modal_open', 'true');
      } else {
        sessionStorage.removeItem('anti_lockscreen_modal_open');
      }
    } catch (e) {} // anti-lens: ok storage access fallback
  }, [showLockscreenQuiz]);

  const lockscreenScrollRef = useRef(null);

  const getClientKSTYymmdd = () => {
    const d = new Date(Date.now() + 9 * 60 * 60 * 1000); // KST UTC+9
    const year = d.getUTCFullYear();
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${String(year).slice(-2)}${month}${day}`;
  };

  const getLockscreenQuestionKey = (q) => {
    if (!q) return '';
    if (q.id) return String(q.id);
    if (q.sessionName && q.number) return `${q.sessionName}_${q.number}`;
    if (q.question) return q.question.trim().slice(0, 50);
    return 'default';
  };

  const getLockscreenAnswersMap = () => {
    try {
      const raw = localStorage.getItem('anti_lockscreen_answers_map');
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  };

  const lockscreenSyncTimeoutRef = useRef(null);
  const syncLockscreenAnswerToServer = (userAnswer, gradingResult, hint, question) => {
    if (lockscreenSyncTimeoutRef.current) {
      clearTimeout(lockscreenSyncTimeoutRef.current);
    }
    const targetKey = getLockscreenQuestionKey(question);
    lockscreenSyncTimeoutRef.current = setTimeout(async () => {
      // Guard: Make sure the user hasn't switched to another question during the delay!
      const currentQ = lockscreenQuestionRef.current;
      const currentKey = getLockscreenQuestionKey(currentQ);
      if (targetKey && currentKey && targetKey !== currentKey) {
        console.log(`[Lockscreen Sync] Aborted delayed sync: question switched from ${targetKey} to ${currentKey}`);
        return;
      }
      try {
        await fetch(`${API_BASE}/api/lockscreen/active`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userAnswer, gradingResult, hint, question })
        });
      } catch (e) {
        console.warn('Failed to sync lockscreen answer to server:', e);
      }
    }, 1000);
  };

  // Recent 10 lockscreen questions list state & dropdown toggle
  const [showRecentLockscreenDropdown, setShowRecentLockscreenDropdown] = useState(false);
  const recentLockscreenDropdownRef = useRef(null);

  const [recentLockscreenQuestions, setRecentLockscreenQuestions] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_lockscreen_recent_questions');
      if (saved) return JSON.parse(saved);
    } catch (e) {} // anti-lens: ok storage access fallback
    return [];
  });
  const recentLockscreenQuestionsRef = useRef(recentLockscreenQuestions);
  useEffect(() => {
    recentLockscreenQuestionsRef.current = recentLockscreenQuestions;
    try {
      localStorage.setItem('anti_lockscreen_recent_questions', JSON.stringify(recentLockscreenQuestions));
    } catch (e) {} // anti-lens: ok storage access fallback
  }, [recentLockscreenQuestions]);

  const updateRecentQuestionsList = (q, userAnswer, gradingResult, hint) => {
    if (!q) return;
    const score = gradingResult?.score;
    const hasValidScore = typeof score === 'number' && !(score === 0 && gradingResult?.reason?.includes('입력되지 않았습니다'));
    const hasAnswer = typeof userAnswer === 'string' && userAnswer.trim().length > 0;
    if (!hasValidScore && !hasAnswer) return;

    const qId = q.id || (q.sessionName && q.number ? `${q.sessionName}_${q.number}` : q.question);
    setRecentLockscreenQuestions(prev => {
      const list = Array.isArray(prev) ? [...prev] : [];
      const existingIdx = list.findIndex(item => {
        const itemQId = item.question?.id || (item.question?.sessionName && item.question?.number ? `${item.question?.sessionName}_${item.question?.number}` : item.question?.question);
        return itemQId === qId;
      });

      const entry = {
        id: qId,
        question: { ...q },
        userAnswer: typeof userAnswer === 'string' ? userAnswer : '',
        gradingResult: gradingResult || null,
        hint: hint || '',
        updatedAt: Date.now()
      };

      if (existingIdx >= 0) {
        list[existingIdx] = {
          ...list[existingIdx],
          ...entry,
          userAnswer: entry.userAnswer || list[existingIdx].userAnswer || '',
          gradingResult: entry.gradingResult || list[existingIdx].gradingResult || null,
          hint: entry.hint || list[existingIdx].hint || ''
        };
        // Keep position fixed! Do NOT splice & unshift to prevent reordering
      } else {
        list.unshift(entry);
      }
      return list.slice(0, 10);
    });
  };

  const fetchRecentLockscreenQuestions = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/lockscreen/recent?t=${Date.now()}`);
      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = await res.json();
          if (data && data.success && Array.isArray(data.recent)) {
            const validRecent = data.recent.filter(item => {
              if (!item || !item.question) return false;
              const score = item.gradingResult?.score;
              const hasValidScore = typeof score === 'number' && !(score === 0 && item.gradingResult?.reason?.includes('입력되지 않았습니다'));
              const hasAnswer = typeof item.userAnswer === 'string' && item.userAnswer.trim().length > 0;
              return hasValidScore || hasAnswer;
            });
            const existingMap = getLockscreenAnswersMap();
            validRecent.forEach(item => {
              const key = getLockscreenQuestionKey(item.question);
              if (key) {
                const prev = existingMap[key];
                const isDiffLockId = Boolean(
                  item.question?.lockscreen_id &&
                  prev?.question?.lockscreen_id &&
                  item.question.lockscreen_id !== prev.question.lockscreen_id
                );
                const isUngradedReset = !item.gradingResult && Boolean(prev?.gradingResult);
                existingMap[key] = {
                  question: item.question,
                  userAnswer: (isDiffLockId || isUngradedReset)
                    ? (item.userAnswer || '')
                    : (item.userAnswer || prev?.userAnswer || ''),
                  gradingResult: item.gradingResult || null,
                  hint: (isDiffLockId || isUngradedReset)
                    ? (item.hint || '')
                    : (item.hint || prev?.hint || ''),
                  updatedAt: item.updatedAt || Date.now()
                };
              }
            });

            // Purge unsubmitted today's assignments from existingMap and lockscreenHistory
            const todayYymmdd = getClientKSTYymmdd();
            Object.keys(existingMap).forEach(k => {
              const entry = existingMap[k];
              const lid = entry?.question?.lockscreen_id;
              if (lid && String(lid).startsWith(`LOCK${todayYymmdd}_`)) {
                const isCur = lockscreenQuestionRef.current?.lockscreen_id === lid;
                const score = entry?.gradingResult?.score;
                const hasScore = typeof score === 'number' && !(score === 0 && entry?.gradingResult?.reason?.includes('입력되지 않았습니다'));
                if (!isCur && !hasScore) {
                  delete existingMap[k];
                }
              }
            });

            try {
              localStorage.setItem('anti_lockscreen_answers_map', JSON.stringify(existingMap));
            } catch (e) {} // anti-lens: ok storage access fallback

            setLockscreenHistory(prev => {
              if (!Array.isArray(prev)) return prev;
              const filtered = prev.filter(q => {
                if (!q) return false;
                const lid = q.lockscreen_id;
                const isCur = Boolean(lid && lockscreenQuestionRef.current?.lockscreen_id === lid);
                const key = getLockscreenQuestionKey(q);
                const entry = existingMap[key];
                const score = entry?.gradingResult?.score;
                const hasScore = typeof score === 'number' && !(score === 0 && entry?.gradingResult?.reason?.includes('입력되지 않았습니다'));
                return isCur || hasScore;
              });
              const clampedIdx = filtered.length > 0 ? Math.min(Math.max(0, lockscreenHistoryIndexRef.current), filtered.length - 1) : -1;
              if (clampedIdx !== lockscreenHistoryIndexRef.current) {
                lockscreenHistoryIndexRef.current = clampedIdx;
                setLockscreenHistoryIndex(clampedIdx);
              }
              try {
                localStorage.setItem('anti_current_lockscreen_history', JSON.stringify(filtered));
              } catch (e) {} // anti-lens: ok storage access fallback
              return filtered;
            });

            setRecentLockscreenQuestions(validRecent.slice(0, 10));
          }
        }
      }
    } catch (e) {
      console.warn('Failed to fetch recent lockscreen questions:', e);
    }
  };

  useEffect(() => {
    if (showLockscreenQuiz) {
      fetchRecentLockscreenQuestions();
    }
  }, [showLockscreenQuiz]);

  // Click outside listener for recent questions dropdown
  useEffect(() => {
    if (!showRecentLockscreenDropdown) return;
    const handleClickOutside = (e) => {
      if (recentLockscreenDropdownRef.current && !recentLockscreenDropdownRef.current.contains(e.target)) {
        setShowRecentLockscreenDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [showRecentLockscreenDropdown]);

  const handleSelectRecentQuestion = (recentEntry) => {
    if (!recentEntry || !recentEntry.question) return;
    if (lockscreenSyncTimeoutRef.current) {
      clearTimeout(lockscreenSyncTimeoutRef.current);
      lockscreenSyncTimeoutRef.current = null;
    }
    const q = recentEntry.question;
    setLockscreenQuestion(q);
    const todayYymmdd = getClientKSTYymmdd();
    const isTodayAssignment = Boolean(q.lockscreen_id && q.lockscreen_id.startsWith(`LOCK${todayYymmdd}_`));
    if (isTodayAssignment) {
      try {
        localStorage.setItem('anti_current_unsolved_lockscreen_question', JSON.stringify(q));
      } catch (e) {} // anti-lens: ok storage access fallback
    }

    const key = getLockscreenQuestionKey(q);
    const map = getLockscreenAnswersMap();
    const mapEntry = map[key];
    const isSameLockId = !q.lockscreen_id || !mapEntry?.question?.lockscreen_id || q.lockscreen_id === mapEntry.question.lockscreen_id;
    const isUngradedReset = !recentEntry.gradingResult && Boolean(mapEntry?.gradingResult);

    const ans = recentEntry.userAnswer || ((isSameLockId && !isUngradedReset) ? mapEntry?.userAnswer : '') || '';
    const res = recentEntry.gradingResult || ((isSameLockId && !isUngradedReset) ? mapEntry?.gradingResult : null) || null;
    const hnt = recentEntry.hint || ((isSameLockId && !isUngradedReset) ? mapEntry?.hint : '') || '';

    setLockscreenUserAnswer(ans);
    setLockscreenGradingResult(res);
    setLockscreenHint(hnt);
    setShowLockscreenHint(false);

    try {
      localStorage.setItem('anti_current_lockscreen_user_answer', ans);
      if (res) {
        localStorage.setItem('anti_current_lockscreen_grading_result', JSON.stringify(res));
      } else {
        localStorage.removeItem('anti_current_lockscreen_grading_result');
      }
      if (key) {
        localStorage.setItem('anti_current_lockscreen_qkey', key);
      }
    } catch (e) {} // anti-lens: ok storage access fallback

    // 오늘 날짜의 과제인 경우에만 서버의 활성 과제로 동기화 (과거 문제 조회가 오늘의 일일 퀴즈를 훼손하지 않음)
    if (isTodayAssignment) {
      fetch(`${API_BASE}/api/lockscreen/select`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, userAnswer: ans, gradingResult: res, hint: hnt })
      }).catch(err => console.warn('Failed to sync selected lockscreen question to server:', err));
    }

    setShowRecentLockscreenDropdown(false);
    scrollToLockscreenTop(true);
  };

  // Helper to safely unwrap JSON model answer (fixes {"suggestgedModelAnswer": "..."} display)
  const cleanSuggestedModelAnswer = (raw) => {
    if (!raw) return '';
    let text = typeof raw === 'string' ? raw.trim() : String(raw);

    if (text.startsWith('{') || text.includes('suggestedModelAnswer') || text.includes('suggestgedModelAnswer') || text.includes('"answer"')) {
      try {
        const parsed = parseLlmJson(text) || JSON.parse(text);
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === 'string' && v.trim().length > 0) {
              const lowerK = k.toLowerCase().replace(/_/g, '');
              if (lowerK.includes('answer') || lowerK.includes('suggest') || lowerK.includes('model') || lowerK.includes('content') || lowerK.includes('response')) {
                text = v.trim();
                break;
              }
            }
          }
          if (text.startsWith('{')) {
            const strVals = Object.values(parsed).filter(v => typeof v === 'string' && v.trim().length > 10);
            if (strVals.length > 0) {
              strVals.sort((a, b) => b.length - a.length);
              text = strVals[0].trim();
            }
          }
        }
      } catch (e) {
        const match = text.match(/"(?:suggestedModelAnswer|suggestgedModelAnswer|modelAnswer|answer|response|content)"\s*:\s*"([\s\S]*?)"\s*(?:,\s*"|\}$)/i);
        if (match && match[1]) {
          text = match[1]
            .replace(/\\"/g, '"')
            .replace(/\\\\/g, '\\')
            .replace(/(?:\\r\\n|\\n(?!u\b|abla|eq\b|eg\b|otin|geq|leq|sim|cong|parallel|oindent|ot\b|ewline))/g, '\n')
            .trim();
        }
      }
    }

    text = text.replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```$/, '').trim();
    if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
      text = text.substring(1, text.length - 1).trim();
    }
    text = text.replace(/([^\n])\s*(💡\s*(?:\*\*)?직관적\s*의미(?:\*\*)?\s*[:：])/g, '$1\n\n$2');
    return text;
  };

  const saveLockscreenAnswerForQuestion = (q, userAnswer, gradingResult, hint) => {
    if (!q) return;
    try {
      const key = getLockscreenQuestionKey(q);
      if (!key) return;
      const map = getLockscreenAnswersMap();
      const existing = map[key] || {};
      map[key] = {
        question: q,
        userAnswer: typeof userAnswer === 'string' ? userAnswer : (existing.userAnswer || ''),
        gradingResult: gradingResult !== undefined ? gradingResult : (existing.gradingResult || null),
        hint: hint !== undefined ? hint : (existing.hint || ''),
        updatedAt: Date.now()
      };
      localStorage.setItem('anti_lockscreen_answers_map', JSON.stringify(map));
      localStorage.setItem('anti_current_lockscreen_user_answer', map[key].userAnswer);
      if (map[key].gradingResult) {
        localStorage.setItem('anti_current_lockscreen_grading_result', JSON.stringify(map[key].gradingResult));
      } else {
        localStorage.removeItem('anti_current_lockscreen_grading_result');
      }
      localStorage.setItem('anti_current_lockscreen_qkey', key);

      // Save to recent submissions list
      updateRecentQuestionsList(q, map[key].userAnswer, map[key].gradingResult, map[key].hint);

      // Debounced real-time cross-device sync (PC <-> Mobile)
      if (q?.lockscreen_id) {
        syncLockscreenAnswerToServer(map[key].userAnswer, map[key].gradingResult, map[key].hint, q);
      }
    } catch (e) {
      console.warn('Failed to save lockscreen answer to localStorage:', e);
    }
  };

  const clearLockscreenAnswerForQuestion = (q) => {
    try {
      const key = getLockscreenQuestionKey(q);
      if (key) {
        const map = getLockscreenAnswersMap();
        delete map[key];
        localStorage.setItem('anti_lockscreen_answers_map', JSON.stringify(map));
      }
      localStorage.removeItem('anti_current_lockscreen_user_answer');
      localStorage.removeItem('anti_current_lockscreen_grading_result');
      localStorage.removeItem('anti_current_lockscreen_qkey');
    } catch (e) {} // anti-lens: ok storage access fallback
  };

  const scrollToLockscreenTop = (smooth = true) => {
    setTimeout(() => {
      if (lockscreenScrollRef.current) {
        lockscreenScrollRef.current.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
      }
      const headerEl = document.getElementById('lockscreen-header');
      if (headerEl) {
        headerEl.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
      }
    }, 40);
  };

  // Load existing unsolved lockscreen question and history from localStorage if present
  const [lockscreenQuestion, setLockscreenQuestion] = useState(() => {
    try {
      const todayYymmdd = getClientKSTYymmdd();
      const saved = localStorage.getItem('anti_current_unsolved_lockscreen_question');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.lockscreen_id?.startsWith(`LOCK${todayYymmdd}_`)) {
          return parsed;
        } else {
          localStorage.removeItem('anti_current_unsolved_lockscreen_question');
        }
      }
    } catch (e) {} // anti-lens: ok storage access fallback
    return null;
  });
  const lockscreenQuestionRef = useRef(lockscreenQuestion);
  useEffect(() => {
    lockscreenQuestionRef.current = lockscreenQuestion;
  }, [lockscreenQuestion]);

  const [hasLockscreenSlide, setHasLockscreenSlide] = useState(false);
  useEffect(() => {
    if (!showLockscreenQuiz || !lockscreenQuestion) {
      setHasLockscreenSlide(false);
      return;
    }
    let isCancelled = false;
    const checkSlide = async () => {
      try {
        const resolved = resolveTopicInfo(lockscreenQuestion, lockscreenQuestion?.question || lockscreenQuestion?.sessionName);
        const finalId = resolved.topicId || resolved.topicTitle;
        if (!finalId) {
          if (!isCancelled) setHasLockscreenSlide(false);
          return;
        }
        const res = await fetch(`${API_BASE}/api/topics/${encodeURIComponent(finalId)}/slides?t=${Date.now()}`);
        if (res.ok) {
          const slideData = await res.json();
          const hasReadySlide = Boolean(
            slideData.has_file || 
            (slideData.slide_deck && Array.isArray(slideData.slide_deck.slides) && slideData.slide_deck.slides.length > 0) ||
            slideData.slide_url
          );
          if (!isCancelled) {
            setHasLockscreenSlide(hasReadySlide);
          }
        } else {
          if (!isCancelled) setHasLockscreenSlide(false);
        }
      } catch (err) {
        if (!isCancelled) setHasLockscreenSlide(false);
      }
    };
    checkSlide();
    return () => {
      isCancelled = true;
    };
  }, [showLockscreenQuiz, lockscreenQuestion, slideRefreshTick]);

  const [lockscreenHistory, setLockscreenHistory] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_current_lockscreen_history');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const ansMap = getLockscreenAnswersMap();
          const curLockId = lockscreenQuestion?.lockscreen_id;
          return parsed.filter(q => {
            if (!q) return false;
            const lid = q.lockscreen_id;
            if (curLockId && lid === curLockId) return true;
            const k = getLockscreenQuestionKey(q);
            const mapEntry = ansMap[k];
            const score = mapEntry?.gradingResult?.score;
            const hasScore = typeof score === 'number' && !(score === 0 && mapEntry?.gradingResult?.reason?.includes('입력되지 않았습니다'));
            return hasScore;
          });
        }
      }
    } catch (e) {} // anti-lens: ok non-fatal fallback guard
    return lockscreenQuestion ? [lockscreenQuestion] : [];
  });

  const [lockscreenHistoryIndex, setLockscreenHistoryIndex] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_current_lockscreen_history_idx');
      if (saved !== null && lockscreenHistory.length > 0) {
        const parsedIdx = parseInt(saved, 10);
        if (!isNaN(parsedIdx)) {
          return Math.min(Math.max(0, parsedIdx), lockscreenHistory.length - 1);
        }
      }
    } catch (e) {} // anti-lens: ok storage access fallback
    return lockscreenHistory.length > 0 ? lockscreenHistory.length - 1 : -1;
  });

  const lockscreenHistoryRef = useRef(lockscreenHistory);
  const lockscreenHistoryIndexRef = useRef(lockscreenHistoryIndex);

  useEffect(() => {
    lockscreenHistoryRef.current = lockscreenHistory;
    try {
      localStorage.setItem('anti_current_lockscreen_history', JSON.stringify(lockscreenHistory));
    } catch (e) {} // anti-lens: ok storage access fallback
  }, [lockscreenHistory]);

  useEffect(() => {
    lockscreenHistoryIndexRef.current = lockscreenHistoryIndex;
    try {
      localStorage.setItem('anti_current_lockscreen_history_idx', String(lockscreenHistoryIndex));
    } catch (e) {} // anti-lens: ok storage access fallback
  }, [lockscreenHistoryIndex]);

  const isSameLockscreenQuestionRef = (a, b) => {
    if (!a || !b) return true;
    if (a.id && b.id) return a.id === b.id;
    return !a.question || !b.question || a.question.trim() === b.question.trim();
  };

  const syncLockscreenQuestionText = (qWithId, todayYymmdd) => {
    const currentQ = lockscreenQuestionRef.current;
    if (!currentQ?.id || !qWithId?.id || currentQ.id !== qWithId.id) return;
    if (qWithId.question === currentQ.question && qWithId.fullTitle === currentQ.fullTitle) return;
    lockscreenQuestionRef.current = qWithId;
    setLockscreenQuestion(qWithId);
    try {
      if (qWithId.lockscreen_id && qWithId.lockscreen_id.startsWith(`LOCK${todayYymmdd}_`)) {
        localStorage.setItem('anti_current_unsolved_lockscreen_question', JSON.stringify(qWithId));
      }
      const key = getLockscreenQuestionKey(qWithId);
      const map = getLockscreenAnswersMap();
      if (key && map[key]?.question) {
        map[key] = { ...map[key], question: { ...map[key].question, question: qWithId.question, fullTitle: qWithId.fullTitle } };
        localStorage.setItem('anti_lockscreen_answers_map', JSON.stringify(map));
      }
    } catch (syncErr) {
      console.warn('[Lockscreen] Failed to sync question text to localStorage:', syncErr?.message || syncErr);
    }
    const nextHist = lockscreenHistoryRef.current.map(item =>
      item?.lockscreen_id === qWithId.lockscreen_id && item?.id === qWithId.id
        ? { ...item, question: qWithId.question, fullTitle: qWithId.fullTitle }
        : item
    );
    lockscreenHistoryRef.current = nextHist;
    setLockscreenHistory(nextHist);
  };

  const [lockscreenUserAnswer, setLockscreenUserAnswer] = useState(() => {
    try {
      const savedQ = localStorage.getItem('anti_current_unsolved_lockscreen_question');
      if (savedQ) {
        const q = JSON.parse(savedQ);
        const key = getLockscreenQuestionKey(q);
        const map = getLockscreenAnswersMap();
        if (map[key]?.userAnswer !== undefined) {
          const entryLockId = map[key]?.question?.lockscreen_id;
          const currentLockId = q?.lockscreen_id;
          const lockMatches = !entryLockId || !currentLockId || entryLockId === currentLockId;
          if (lockMatches && isSameLockscreenQuestionRef(map[key]?.question, q)) {
            return map[key].userAnswer;
          }
        }
      }
    } catch (e) {} // anti-lens: ok non-fatal fallback guard
    return '';
  });

  const [lockscreenGradingResult, setLockscreenGradingResult] = useState(() => {
    try {
      const savedQ = localStorage.getItem('anti_current_unsolved_lockscreen_question');
      if (savedQ) {
        const q = JSON.parse(savedQ);
        const key = getLockscreenQuestionKey(q);
        const map = getLockscreenAnswersMap();
        if (map[key]?.gradingResult !== undefined) {
          const entryLockId = map[key]?.question?.lockscreen_id;
          const currentLockId = q?.lockscreen_id;
          const lockMatches = !entryLockId || !currentLockId || entryLockId === currentLockId;
          if (lockMatches && isSameLockscreenQuestionRef(map[key]?.question, q)) {
            return map[key].gradingResult;
          }
        }
      }
    } catch (e) {} // anti-lens: ok non-fatal fallback guard
    return null;
  });
  const lockscreenGradingResultRef = useRef(lockscreenGradingResult);
  useEffect(() => {
    lockscreenGradingResultRef.current = lockscreenGradingResult;
  }, [lockscreenGradingResult]);

  const [lockscreenGradingLoading, setLockscreenGradingLoading] = useState(false);
  const [lockscreenLoading, setLockscreenLoading] = useState(false);
  const lockscreenLoadingRef = useRef(false);
  const [showLockscreenHint, setShowLockscreenHint] = useState(false);
  const [lockscreenHint, setLockscreenHint] = useState('');
  const [lockscreenHintLoading, setLockscreenHintLoading] = useState(false);

  const loadQuestionAnswerState = (q, serverAssignment = null) => {
    if (!q) {
      setLockscreenUserAnswer('');
      setLockscreenGradingResult(null);
      setLockscreenHint('');
      setShowLockscreenHint(false);
      return;
    }
    const key = getLockscreenQuestionKey(q);
    const map = getLockscreenAnswersMap();
    const savedEntry = key ? map[key] : null;
    if (savedEntry) {
      // Validate that savedEntry actually belongs to this exact question AND lockscreen_id assignment
      const entryQ = savedEntry.question;
      const entryQText = entryQ?.question?.trim();
      const currentQText = q.question?.trim();
      const entryLockId = entryQ?.lockscreen_id;
      const currentLockId = q.lockscreen_id;
      const isTextMismatch = entryQ?.id && q?.id ? entryQ.id !== q.id : Boolean(entryQText && currentQText && entryQText !== currentQText);
      const isLockIdMismatch = Boolean(entryLockId && currentLockId && entryLockId !== currentLockId);
      const isServerReset = Boolean(serverAssignment && !serverAssignment.gradingResult && savedEntry.gradingResult);

      if (isTextMismatch || isLockIdMismatch || isServerReset) {
        console.warn(`[Lockscreen] Detected contaminated/old assignment answer in localStorage for ${key}, clearing mismatch.`);
        delete map[key];
        try {
          localStorage.setItem('anti_lockscreen_answers_map', JSON.stringify(map));
          localStorage.removeItem('anti_current_lockscreen_user_answer');
          localStorage.removeItem('anti_current_lockscreen_grading_result');
        } catch (e) {} // anti-lens: ok storage access fallback
        setLockscreenUserAnswer(serverAssignment?.userAnswer || '');
        setLockscreenGradingResult(null);
        setLockscreenHint(serverAssignment?.hint || '');
        setShowLockscreenHint(false);
        return;
      }
      setLockscreenUserAnswer(savedEntry.userAnswer || '');
      setLockscreenGradingResult(savedEntry.gradingResult || null);
      setLockscreenHint(savedEntry.hint || '');
    } else {
      setLockscreenUserAnswer('');
      setLockscreenGradingResult(null);
      setLockscreenHint('');
    }
    setShowLockscreenHint(false);
    scrollToLockscreenTop(false);
  };

  useEffect(() => {
    if (showLockscreenQuiz && lockscreenQuestion) {
      scrollToLockscreenTop(false);
    }
  }, [showLockscreenQuiz]);

  // Real-time synchronization check across devices on focus & visibilitychange (PC ↔ mobile)
  useEffect(() => {
    const handleFocusSync = async () => {
      if (typeof document !== 'undefined' && document.visibilityState && document.visibilityState !== 'visible') {
        return;
      }
      try {
        const res = await fetch(`${API_BASE}/api/lockscreen/random?t=${Date.now()}`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.success && data.question) {
            const serverId = data.assignment?.lockscreen_id || data.question.lockscreen_id;
            const currentId = lockscreenQuestionRef.current?.lockscreen_id;
            const qWithId = {
              ...data.question,
              lockscreen_id: serverId
            };
            const todayYymmdd = getClientKSTYymmdd();
            const isCurrentPastDate = Boolean(currentId && !currentId.startsWith(`LOCK${todayYymmdd}_`));
            if (serverId && serverId !== currentId) {
              // [🚨 절대 보호] 잠금화면 퀴즈 모달이 열려있고 오늘 날짜의 문제를 풀고 있는 중에는
              // 백그라운드 포커스 동기화로 인해 문제나 답안이 강제로 다른 문제로 넘어가지 않도록 원천 차단한다.
              if (showLockscreenQuizRef.current && !isCurrentPastDate) {
                return;
              }
              console.log(`[Lockscreen Sync] Detected active assignment changed to ${serverId}, syncing across devices...`);
              setLockscreenQuestion(qWithId);
              try {
                if (serverId.startsWith(`LOCK${todayYymmdd}_`)) {
                  localStorage.setItem('anti_current_unsolved_lockscreen_question', JSON.stringify(qWithId));
                }
              } catch (e) {} // anti-lens: ok storage access fallback
              const assignmentQ = data.assignment?.question;
              const assignmentMatches = !assignmentQ || !assignmentQ.question || (qWithId.question && assignmentQ.question.trim() === qWithId.question.trim());
              if (assignmentMatches && (data.assignment?.userAnswer || data.assignment?.gradingResult)) {
                setLockscreenUserAnswer(data.assignment.userAnswer || '');
                setLockscreenGradingResult(data.assignment.gradingResult || null);
                if (data.assignment.hint) setLockscreenHint(data.assignment.hint);
                saveLockscreenAnswerForQuestion(qWithId, data.assignment.userAnswer, data.assignment.gradingResult, data.assignment.hint);
              } else {
                loadQuestionAnswerState(qWithId, data.assignment);
              }
            } else if (serverId && serverId === currentId) {
              syncLockscreenQuestionText(qWithId, todayYymmdd);
              // Same question ID: if other device graded or updated answer
              const assignmentQ = data.assignment?.question;
              const assignmentMatches = isSameLockscreenQuestionRef(assignmentQ, qWithId);
              if (assignmentMatches && data.assignment?.gradingResult && !lockscreenGradingResultRef.current) {
                setLockscreenGradingResult(data.assignment.gradingResult);
                if (data.assignment.userAnswer) setLockscreenUserAnswer(data.assignment.userAnswer);
                saveLockscreenAnswerForQuestion(qWithId, data.assignment.userAnswer, data.assignment.gradingResult, data.assignment.hint);
              } else if (assignmentMatches && !data.assignment?.gradingResult && lockscreenGradingResultRef.current) {
                // Server state is ungraded/reset, clear stale client gradingResult
                clearLockscreenAnswerForQuestion(qWithId);
                setLockscreenGradingResult(null);
                setLockscreenUserAnswer(data.assignment?.userAnswer || '');
                setLockscreenHint(data.assignment?.hint || '');
              }
            }
          }
        }
      } catch (e) {} // anti-lens: ok non-fatal fallback guard
    };

    window.addEventListener('focus', handleFocusSync);
    document.addEventListener('visibilitychange', handleFocusSync);
    return () => {
      window.removeEventListener('focus', handleFocusSync);
      document.removeEventListener('visibilitychange', handleFocusSync);
    };
  }, []);

  const fetchLockscreenQuestion = async (addToHistory = true, forceNew = false) => {
    // 1) Fast optimistic load from localStorage for zero delay UI (오늘 날짜의 문제만 허용)
    if (!forceNew && !lockscreenQuestionRef.current) {
      try {
        const todayYymmdd = getClientKSTYymmdd();
        const saved = localStorage.getItem('anti_current_unsolved_lockscreen_question');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && (parsed.question || parsed.fullTitle) && parsed.lockscreen_id && parsed.lockscreen_id.startsWith(`LOCK${todayYymmdd}_`)) {
            setLockscreenQuestion(parsed);
            loadQuestionAnswerState(parsed);
            if (addToHistory && lockscreenHistoryRef.current.length === 0) {
              const initHist = [parsed];
              lockscreenHistoryRef.current = initHist;
              lockscreenHistoryIndexRef.current = 0;
              setLockscreenHistory(initHist);
              setLockscreenHistoryIndex(0);
            }
          } else {
            localStorage.removeItem('anti_current_unsolved_lockscreen_question');
          }
        }
      } catch (e) {} // anti-lens: ok storage access fallback
    }

    if (!lockscreenQuestionRef.current) {
      lockscreenLoadingRef.current = true;
      setLockscreenLoading(true);
    }

    try {
      const res = await fetch(`${API_BASE}/api/lockscreen/random?t=${Date.now()}${forceNew ? '&forceNew=true' : ''}`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.success && data.question) {
          const serverId = data.assignment?.lockscreen_id || data.question.lockscreen_id;
          const currentId = lockscreenQuestionRef.current?.lockscreen_id;
          const qWithId = {
            ...data.question,
            lockscreen_id: serverId
          };

          const todayYymmdd = getClientKSTYymmdd();
          const isCurrentPastDate = Boolean(currentId && !currentId.startsWith(`LOCK${todayYymmdd}_`));
          const hasUnsavedDraft = Boolean(lockscreenUserAnswer && lockscreenUserAnswer.trim().length > 0 && !lockscreenGradingResultRef.current);
          const shouldAdoptServerQuestion = forceNew || !currentId || isCurrentPastDate || (serverId !== currentId && !hasUnsavedDraft);
          if (!shouldAdoptServerQuestion && serverId && serverId === currentId) {
            syncLockscreenQuestionText(qWithId, todayYymmdd);
          }

          if (shouldAdoptServerQuestion) {
            setLockscreenQuestion(qWithId);
            try {
              if (serverId.startsWith(`LOCK${todayYymmdd}_`)) {
                localStorage.setItem('anti_current_unsolved_lockscreen_question', JSON.stringify(qWithId));
              } else {
                localStorage.removeItem('anti_current_unsolved_lockscreen_question');
              }
            } catch (e) {} // anti-lens: ok storage access fallback

            const assignmentQ = data.assignment?.question;
            const assignmentMatches = !assignmentQ || !assignmentQ.question || (qWithId.question && assignmentQ.question.trim() === qWithId.question.trim());

            if (assignmentMatches && (data.assignment?.userAnswer || data.assignment?.gradingResult)) {
              setLockscreenUserAnswer(data.assignment.userAnswer || '');
              setLockscreenGradingResult(data.assignment.gradingResult || null);
              if (data.assignment.hint) setLockscreenHint(data.assignment.hint);
              saveLockscreenAnswerForQuestion(qWithId, data.assignment.userAnswer, data.assignment.gradingResult, data.assignment.hint);
            } else {
              loadQuestionAnswerState(qWithId, data.assignment);
            }

            if (addToHistory) {
              const nextHistory = [
                ...lockscreenHistoryRef.current.slice(0, lockscreenHistoryIndexRef.current + 1),
                qWithId
              ];
              const nextIdx = nextHistory.length - 1;
              lockscreenHistoryRef.current = nextHistory;
              lockscreenHistoryIndexRef.current = nextIdx;
              setLockscreenHistory(nextHistory);
              setLockscreenHistoryIndex(nextIdx);
            }
          } else if (data.assignment?.gradingResult && !lockscreenGradingResultRef.current) {
            const assignmentQ = data.assignment?.question;
            const assignmentMatches = isSameLockscreenQuestionRef(assignmentQ, qWithId);
            if (assignmentMatches) {
              setLockscreenGradingResult(data.assignment.gradingResult);
              if (data.assignment.userAnswer) setLockscreenUserAnswer(data.assignment.userAnswer);
              saveLockscreenAnswerForQuestion(qWithId, data.assignment.userAnswer, data.assignment.gradingResult, data.assignment.hint);
            }
          } else if (!data.assignment?.gradingResult && lockscreenGradingResultRef.current) {
            const assignmentQ = data.assignment?.question;
            const assignmentMatches = isSameLockscreenQuestionRef(assignmentQ, qWithId);
            if (assignmentMatches) {
              clearLockscreenAnswerForQuestion(qWithId);
              setLockscreenGradingResult(null);
              setLockscreenUserAnswer(data.assignment?.userAnswer || '');
              setLockscreenHint(data.assignment?.hint || '');
            }
          }
          return qWithId;
        }
      }
    } catch (err) {
      console.warn('Failed to fetch lockscreen exam question:', err);
    } finally {
      lockscreenLoadingRef.current = false;
      setLockscreenLoading(false);
    }
    return null;
  };

  const handleOpenLockscreenHint = async () => {
    if (!lockscreenQuestion) return;
    setShowLockscreenHint(true);
    if (lockscreenHint && lockscreenHint.trim()) return; // Already fetched for this question

    setLockscreenHintLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/lockscreen/hint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: lockscreenQuestion,
          questionText: lockscreenQuestion.question,
          preferredModel: getStageModel('tutor')
        })
      });
      const data = await res.json();
      if (data && data.success && data.hint) {
        setLockscreenHint(data.hint);
        saveLockscreenAnswerForQuestion(lockscreenQuestion, lockscreenUserAnswer, lockscreenGradingResult, data.hint);
      } else {
        setLockscreenHint(data.error || '힌트를 생성하지 못했습니다.');
      }
    } catch (err) {
      console.error('Lockscreen hint fetch error:', err);
      setLockscreenHint('힌트를 불러오는 중 통신 오류가 발생했습니다.');
    } finally {
      setLockscreenHintLoading(false);
    }
  };

  useEffect(() => {
    if (!showLockscreenQuiz || !lockscreenQuestion || lockscreenGradingResult) return;
    const qText = lockscreenQuestion.question || lockscreenQuestion.fullTitle || '';
    if (!qText.trim()) return;
    fetch(`${API_BASE}/api/lockscreen/prewarm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildGradingRequestPayload({
        question: lockscreenQuestion
      }))
    }).catch((err) => { console.warn('[App] async operation failed:', err?.message || err); });
  }, [showLockscreenQuiz, lockscreenQuestion?.lockscreen_id, lockscreenQuestion?.question]);

  const handleGradeLockscreenAnswer = async () => {
    if (!lockscreenQuestion || !lockscreenUserAnswer.trim() || lockscreenGradingLoading) return;
    const targetQ = lockscreenQuestion;
    const targetKey = getLockscreenQuestionKey(targetQ);
    const targetAnswer = lockscreenUserAnswer.trim();
    const existingModelAns = (
      lockscreenGradingResult?.suggestedModelAnswer &&
      !lockscreenGradingResult?.modelAnswerIsFallback &&
      !lockscreenGradingResult.suggestedModelAnswer.includes('공학적 기준에 부합하는 표준 답안') &&
      lockscreenGradingResult.suggestedModelAnswer.trim().length >= 50
    ) ? lockscreenGradingResult.suggestedModelAnswer : undefined;
    setLockscreenGradingLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/lockscreen/grade`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildGradingRequestPayload({
          question: targetQ,
          userAnswer: targetAnswer,
          questionId: targetQ.id,
          existingModelAnswer: existingModelAns
        }))
      });
      const data = await res.json();
      if (data && data.success && data.result) {
        const currentActiveKey = getLockscreenQuestionKey(lockscreenQuestionRef.current);
        if (currentActiveKey === targetKey) {
          setLockscreenGradingResult(data.result);
          scrollToLockscreenTop(true);
        }
        // 🚨 [수정 2]: gradingUnavailable=true일 때 DB 저장 금지 및 재시도 안내
        if (!data.result.gradingUnavailable) {
          recordStickyGradingModel(data.result);
          saveLockscreenAnswerForQuestion(targetQ, targetAnswer, data.result, lockscreenHint);
          localStorage.setItem('anti_last_lockscreen_submit_time', String(Date.now()));
        } else {
          showNotification(data.result.reason || '모범답안 생성에 일시적으로 실패했습니다. 잠시 후 다시 채점해 주세요.', 'warning');
        }
      } else {
        showNotification(data.error || 'AI 채점 중 오류가 발생했습니다.', 'error');
      }
    } catch (err) {
      console.error('Lockscreen grading error:', err);
      showNotification('채점 서버 통신 오류가 발생했습니다.', 'error');
    } finally {
      setLockscreenGradingLoading(false);
    }
  };

  const handleUnlockLockscreen = async () => {
    if (lockscreenSyncTimeoutRef.current) {
      clearTimeout(lockscreenSyncTimeoutRef.current);
      lockscreenSyncTimeoutRef.current = null;
    }
    const qId = lockscreenQuestion?.id;
    const currentQ = lockscreenQuestion;
    const currentAns = lockscreenUserAnswer;
    const currentRes = lockscreenGradingResult;
    const currentHnt = lockscreenHint;

    localStorage.setItem('anti_last_lockscreen_submit_time', String(Date.now()));
    sessionStorage.removeItem('anti_lockscreen_modal_open');
    setShowLockscreenQuiz(false);
    showLockscreenQuizRef.current = false;
    setLockscreenQuestion(null);
    setLockscreenUserAnswer('');
    setLockscreenGradingResult(null);
    setLockscreenHint('');
    setShowLockscreenHint(false);
    setShowRecentLockscreenDropdown(false);

    // [🚨 절대 보호] 문제가 실제로 채점/풀이된 경우에만 서버에 solve를 전송하고 로컬 미해결 캐시를 정리
    const isSolved = currentRes && typeof currentRes.score === 'number' && !(currentRes.score === 0 && currentRes.reason?.includes('입력되지 않았습니다'));
    if (isSolved) {
      saveLockscreenAnswerForQuestion(currentQ, currentAns, currentRes, currentHnt);
      try {
        localStorage.removeItem('anti_current_unsolved_lockscreen_question');
        localStorage.removeItem('anti_current_lockscreen_user_answer');
        localStorage.removeItem('anti_current_lockscreen_grading_result');
        localStorage.removeItem('anti_current_lockscreen_qkey');
      } catch (e) {} // anti-lens: ok storage access fallback
      if (qId) {
        try {
          await fetch(`${API_BASE}/api/lockscreen/solve`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              id: qId,
              question: currentQ,
              userAnswer: currentAns,
              gradingResult: currentRes,
              hint: currentHnt
            })
          });
        } catch (e) {
          console.warn('Failed to record lockscreen solved:', e);
        }
      }
    }
  };

  const handleNextLockscreenQuestion = () => {
    if (lockscreenSyncTimeoutRef.current) {
      clearTimeout(lockscreenSyncTimeoutRef.current);
      lockscreenSyncTimeoutRef.current = null;
    }

    // [🚨 사용자 절대 철칙: "안 푼 문제가 있는데 새 문제가 계속 생기면 안 된다"]
    // 현재 배정된 문제를 다 풀어서 채점이 완료(isSolved)되기 전에는 다음 문제를 생성하거나 전진할 수 없다!
    const isCurrentSolved = lockscreenGradingResult && typeof lockscreenGradingResult.score === 'number' && !(lockscreenGradingResult.score === 0 && lockscreenGradingResult.reason?.includes('입력되지 않았습니다'));

    // Save current question state if solved or attempted
    if (lockscreenQuestionRef.current && (isCurrentSolved || (lockscreenUserAnswer && lockscreenUserAnswer.trim().length > 0))) {
      const curQ = lockscreenQuestionRef.current;
      saveLockscreenAnswerForQuestion(curQ, lockscreenUserAnswer, lockscreenGradingResult, lockscreenHint);
    }

    // If forward history exists
    if (lockscreenHistoryIndexRef.current < lockscreenHistoryRef.current.length - 1) {
      const nextIdx = lockscreenHistoryIndexRef.current + 1;
      const q = lockscreenHistoryRef.current[nextIdx];
      const todayYymmdd = getClientKSTYymmdd();
      const isForwardToday = q?.lockscreen_id && String(q.lockscreen_id).startsWith(`LOCK${todayYymmdd}_`);
      if (isForwardToday && !isCurrentSolved) {
        showNotification('현재 문제의 풀이 및 채점이 완료되어야 다음 문제를 받을 수 있습니다. 🔒', 'info');
        return;
      }
      lockscreenHistoryIndexRef.current = nextIdx;
      setLockscreenHistoryIndex(nextIdx);
      setLockscreenQuestion(q);
      try {
        localStorage.setItem('anti_current_unsolved_lockscreen_question', JSON.stringify(q));
      } catch (e) {} // anti-lens: ok storage access fallback
      loadQuestionAnswerState(q);
      return;
    }

    if (!isCurrentSolved) {
      showNotification('현재 문제의 풀이 및 채점이 완료되어야 다음 문제를 받을 수 있습니다. 🔒', 'info');
      return;
    }

    // 풀이가 완료된 경우에만 다음 문제 요청
    setLockscreenLoading(true);
    setLockscreenUserAnswer('');
    setLockscreenGradingResult(null);
    setLockscreenHint('');
    setShowLockscreenHint(false);
    setShowRecentLockscreenDropdown(false);
    fetchLockscreenQuestion(true, true).then(() => {
      setLockscreenLoading(false);
    });
  };

  const handlePrevLockscreenQuestion = () => {
    if (lockscreenSyncTimeoutRef.current) {
      clearTimeout(lockscreenSyncTimeoutRef.current);
      lockscreenSyncTimeoutRef.current = null;
    }
    // 이전 문제로 넘어가기 전 현재 작성 중인 답안 상태 안전하게 보관
    if (lockscreenQuestionRef.current) {
      const curQ = lockscreenQuestionRef.current;
      saveLockscreenAnswerForQuestion(curQ, lockscreenUserAnswer, lockscreenGradingResult, lockscreenHint);
    }
    if (lockscreenHistoryIndexRef.current > 0) {
      const prevIdx = lockscreenHistoryIndexRef.current - 1;
      lockscreenHistoryIndexRef.current = prevIdx;
      setLockscreenHistoryIndex(prevIdx);
      const q = lockscreenHistoryRef.current[prevIdx];
      setLockscreenQuestion(q);
      const todayYymmdd = getClientKSTYymmdd();
      if (q?.lockscreen_id?.startsWith(`LOCK${todayYymmdd}_`)) {
        try {
          localStorage.setItem('anti_current_unsolved_lockscreen_question', JSON.stringify(q));
        } catch (e) {} // anti-lens: ok storage access fallback
      }
      loadQuestionAnswerState(q);
    }
  };

  const triggerLockscreenQuiz = (force = false) => {
    // If already showing lockscreen quiz or currently loading, DO NOT switch questions
    if (showLockscreenQuizRef.current || lockscreenLoadingRef.current) return;
    if (!force && !isLockscreenQuizEnabled) return;

    setShowLockscreenQuiz(true);
    showLockscreenQuizRef.current = true;
    sessionStorage.setItem('anti_lockscreen_modal_open', 'true');

    // Check if we already have an unsolved question in memory or in localStorage for today
    const todayYymmdd = getClientKSTYymmdd();
    let existingQuestion = lockscreenQuestion;
    if (!existingQuestion) {
      try {
        const saved = localStorage.getItem('anti_current_unsolved_lockscreen_question');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.lockscreen_id?.startsWith(`LOCK${todayYymmdd}_`)) {
            existingQuestion = parsed;
          } else {
            localStorage.removeItem('anti_current_unsolved_lockscreen_question');
          }
        }
      } catch (e) {} // anti-lens: ok storage access fallback
    }

    if (existingQuestion && existingQuestion.lockscreen_id?.startsWith(`LOCK${todayYymmdd}_`)) {
      setLockscreenQuestion(existingQuestion);
      setLockscreenLoading(false);
      loadQuestionAnswerState(existingQuestion);
      if (lockscreenHistoryRef.current.length === 0) {
        lockscreenHistoryRef.current = [existingQuestion];
        lockscreenHistoryIndexRef.current = 0;
        setLockscreenHistory([existingQuestion]);
        setLockscreenHistoryIndex(0);
      }
      // Reconcile with server in background to ensure real-time PC <-> mobile sync
      fetchLockscreenQuestion(false, false);
      return;
    }

    setLockscreenQuestion(null);
    setLockscreenLoading(true);
    setLockscreenUserAnswer('');
    setLockscreenGradingResult(null);
    setLockscreenHint('');
    setShowLockscreenHint(false);

    fetchLockscreenQuestion(true, false).then(() => {
      setLockscreenLoading(false);
    });
  };


// HTML Edit Modal States
  const [showHtmlEditModal, setShowHtmlEditModal] = useState(false);
  const [editingHtmlTopicId, setEditingHtmlTopicId] = useState(null);
  const [editingHtmlTopicTitle, setEditingHtmlTopicTitle] = useState('');
  const [editingHtmlTopicCategory, setEditingHtmlTopicCategory] = useState('일반');
  const [editingHtmlCode, setEditingHtmlCode] = useState('');
  const [loadingHtmlCode, setLoadingHtmlCode] = useState(false);
  const [savingHtmlCode, setSavingHtmlCode] = useState(false);
  const [editImages, setEditImages] = useState([]);
  const editHtmlTextareaRef = useRef(null);
  
  // Loadings
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [loadingTopics, setLoadingTopics] = useState(false);
  const [submitLoading, setSubmitLoading] = useState(false);
  const [isQuizCompleting, setIsQuizCompleting] = useState(false);
  
  // Registration Form States
  const [title, setTitle] = useState('');
  const [keywords, setKeywords] = useState('');
  const [pdfFile, setPdfFile] = useState(null);
  const htmlTextareaRef = useRef(null);
  const fileInputRef = useRef(null);

  // Calculation Problem Image Upload States
  const [calculationImageFiles, setCalculationImageFiles] = useState([]);
  const [calculationImagePreviews, setCalculationImagePreviews] = useState([]);
  const handleRemoveImage = (index) => {
    setCalculationImageFiles(prev => prev.filter((_, idx) => idx !== index));
    setCalculationImagePreviews(prev => prev.filter((_, idx) => idx !== index));
  };
  const imageInputRef = useRef(null);
  const [category, setCategory] = useState('일반');
  const [suggestTitleLoading, setSuggestTitleLoading] = useState(false);
  
  // Custom Answersheet Title & Auto-Extraction tracking refs
  const [answersheetUploadTitle, setAnswersheetUploadTitle] = useState('');
  const autoExtractedTitleRef = useRef('');
  const answersheetAutoExtractedTitleRef = useRef('');

  // AI Modal States
  const [selectedTopic, setSelectedTopic] = useState(null);
  const [loadingAI, setLoadingAI] = useState(false);
  const [generatingTopicId, setGeneratingTopicId] = useState(null);
  const [isSavingSession, setIsSavingSession] = useState(false);
  const [aiQuestions, _setAiQuestions] = useState([]);
  const [reviewSessionId, setReviewSessionId] = useState('');
  const [restoringReviewSession, setRestoringReviewSession] = useState(true);
  const [selectionPopup, setSelectionPopup] = useState({
    show: false,
    text: '',
    x: 0,
    y: 0,
    question: '',
    questionKey: '',
    tutorType: 'sidebar', // 'sidebar' | 'card'
    tableContext: null
  });

  const selectionPopupRef = useRef(selectionPopup);
  useEffect(() => {
    selectionPopupRef.current = selectionPopup;
  }, [selectionPopup]);

  const isDraggingPopupRef = useRef(false);
  const latestDragPopupCoordsRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (selectionPopup.show) {
      document.documentElement.style.setProperty('--drag-popup-x', `${selectionPopup.x}px`);
      document.documentElement.style.setProperty('--drag-popup-y', `${selectionPopup.y}px`);
      latestDragPopupCoordsRef.current = { x: selectionPopup.x, y: selectionPopup.y };
    }
  }, [selectionPopup.show, selectionPopup.x, selectionPopup.y]);

  const [aiProgressMessage, setAiProgressMessage] = useState('');
  const [aiProgressPercent, setAiProgressPercent] = useState(0);
  const [showAiProgress, setShowAiProgress] = useState(false);
  const progressIntervalRef = useRef(null);
  const loadingTopicLockRef = useRef(false);

  // Real-Time Global AI Tutor States
  const [isRealTimeTutorOpen, setIsRealTimeTutorOpen] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_realtime_tutor_open');
      return saved === 'true';
    } catch (e) {
      return false;
    }
  });
  const [realTimeChatHistory, setRealTimeChatHistory] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_realtime_chat_history');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [realTimeTutorInput, setRealTimeTutorInput] = useState('');
  const [isRealTimeChatLoading, setIsRealTimeChatLoading] = useState(false);
  const [realTimeAttachedImage, setRealTimeAttachedImage] = useState(null);
  
  const [realTimeTutorSize, setRealTimeTutorSize] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_realtime_tutor_size');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.width && parsed.height) return parsed;
      }
    } catch (e) {} // anti-lens: ok storage access fallback
    const defaultWidth = Math.min(window.innerWidth - 32, 450);
    const defaultHeight = Math.min(window.innerHeight - 32, 600);
    return { width: defaultWidth, height: defaultHeight };
  });

  const [realTimeTutorPos, setRealTimeTutorPos] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_realtime_tutor_pos');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') return parsed;
      }
    } catch (e) {} // anti-lens: ok storage access fallback
    const w = Math.min(window.innerWidth - 32, 450);
    const h = Math.min(window.innerHeight - 32, 600);
    return { x: (window.innerWidth - w) / 2, y: (window.innerHeight - h) / 2 };
  });

  const latestRealTimeTutorSizeRef = useRef({ width: 450, height: 600 });
  const latestRealTimeTutorPosRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    document.documentElement.style.setProperty('--realtime-tutor-w', `${realTimeTutorSize.width}px`);
    document.documentElement.style.setProperty('--realtime-tutor-h', `${realTimeTutorSize.height}px`);
    latestRealTimeTutorSizeRef.current = realTimeTutorSize;
  }, [realTimeTutorSize, isRealTimeTutorOpen]);

  useEffect(() => {
    document.documentElement.style.setProperty('--realtime-tutor-x', `${realTimeTutorPos.x}px`);
    document.documentElement.style.setProperty('--realtime-tutor-y', `${realTimeTutorPos.y}px`);
    latestRealTimeTutorPosRef.current = realTimeTutorPos;
  }, [realTimeTutorPos, isRealTimeTutorOpen]);

  // Bounds check size and position when opening the real-time tutor popup
  useEffect(() => {
    if (isRealTimeTutorOpen) {
      const newW = Math.max(320, Math.min(window.innerWidth - 32, realTimeTutorSize.width));
      const newH = Math.max(400, Math.min(window.innerHeight - 32, realTimeTutorSize.height));
      const sizeChanged = newW !== realTimeTutorSize.width || newH !== realTimeTutorSize.height;
      if (sizeChanged) {
        const finalSize = { width: newW, height: newH };
        setRealTimeTutorSize(finalSize);
        localStorage.setItem('anti_realtime_tutor_size', JSON.stringify(finalSize));
      }

      const currentW = sizeChanged ? newW : realTimeTutorSize.width;
      const currentH = sizeChanged ? newH : realTimeTutorSize.height;
      const newX = Math.max(0, Math.min(window.innerWidth - currentW, realTimeTutorPos.x));
      const newY = Math.max(0, Math.min(window.innerHeight - currentH, realTimeTutorPos.y));
      if (newX !== realTimeTutorPos.x || newY !== realTimeTutorPos.y) {
        const finalPos = { x: newX, y: newY };
        setRealTimeTutorPos(finalPos);
        localStorage.setItem('anti_realtime_tutor_pos', JSON.stringify(finalPos));
      }
    }
  }, [isRealTimeTutorOpen]);

  const realTimeFileInputRef = useRef(null);
  const realTimeChatBodyRef = useRef(null);
  const realTimeTutorInputRef = useRef(null);
  const sidebarChatInputRef = useRef(null);
  const mobileChatInputRef = useRef(null);

  useEffect(() => {
    localStorage.setItem('anti_realtime_tutor_open', isRealTimeTutorOpen ? 'true' : 'false');
  }, [isRealTimeTutorOpen]);

  const isFirstRenderRealTimeRef = useRef(true);
  useEffect(() => {
    const stringified = JSON.stringify(realTimeChatHistory);
    localStorage.setItem('anti_realtime_chat_history', stringified);
    
    if (isFirstRenderRealTimeRef.current) {
      isFirstRenderRealTimeRef.current = false;
      return;
    }
    
    fetch(`${API_BASE}/api/options/realtime_chat_history`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: stringified })
    }).catch(err => console.warn('Failed to sync realtime_chat_history to db:', err));
  }, [realTimeChatHistory]);

  // Unified focus-request counter for RealTimeTutorModal (R2/R3: avoids stale focus on plain opens)
  const [realTimeTutorFocusReq, setRealTimeTutorFocusReq] = useState(0);
  const requestOpenRealTimeTutor = useCallback(() => {
    setIsRealTimeTutorOpen(true);
    setRealTimeTutorFocusReq(prev => prev + 1);
  }, []);
  const handleConsumeRealTimeTutorFocus = useCallback(() => {
    setRealTimeTutorFocusReq(0);
  }, []);
  const handleRealTimeChatScroll = (e) => {
    if (e.target) {
      localStorage.setItem('anti_realtime_chat_scroll', e.target.scrollTop);
    }
  };

  // AI History Tracking States
  const [aiHistory, setAiHistory] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_ai_history');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [showAiHistoryModal, setShowAiHistoryModal] = useState(false);
  const [showModelSelectModal, setShowModelSelectModal] = useState(false);
  const [modelPopupPos, setModelPopupPos] = useState(null);
  const [showMemoryTypeSelectPopup, setShowMemoryTypeSelectPopup] = useState(false);
  const [showMainMemoryTypePopup, setShowMainMemoryTypePopup] = useState(false);
  const [showMobileReviewMemoryPopup, setShowMobileReviewMemoryPopup] = useState(false);
  const [showMobileNavbarMemoryPopup, setShowMobileNavbarMemoryPopup] = useState(false);
  const activeProgressIdRef = useRef(null);

  const startProgressPolling = (progressId, customQueryOrTitle = null, overrideModelName = null, pollOptions = {}) => {
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
    const suppressServerPoll = Boolean(pollOptions && pollOptions.suppressServerPoll);
    const inferredProgressStage = progressId.startsWith('grade_')
      ? 'grading'
      : /^(gen_|ref_|exam_gen_|exam_ref_|recreate_|adj_)/.test(progressId)
        ? 'question'
        : progressId.startsWith('slide_')
          ? 'ppt'
          : 'tutor';
    const initialModelName = overrideModelName || getStageModel(inferredProgressStage);
    setAiProgressMessage(suppressServerPoll ? `1단계: [${getModelDisplayName(initialModelName)}] 채점 준비 중...` : '준비 중...');
    setAiProgressPercent(0);
    setShowAiProgress(true);

    activeProgressIdRef.current = progressId;

    // Determine the task name from the ID prefix
    const taskName = (() => {
      if (progressId.startsWith('grade_')) return '주관식 표 채우기 채점';
      if (progressId.startsWith('gen_')) return 'AI 복습 문제 생성';
      if (progressId.startsWith('ref_')) return 'AI 복습 문제 리프레쉬';
      if (progressId.startsWith('exp_')) return 'AI 보기 상세해설 생성';
      if (progressId.startsWith('hint_')) return 'AI 풀이 힌트 생성';
      if (progressId.startsWith('tutor_') || progressId.startsWith('realtime_tutor_')) return 'AI 튜터 질의응답';
      if (progressId.startsWith('guide_')) return 'AI 맞춤형 학습 가이드 생성';
      if (progressId.startsWith('exam_gen_')) return 'AI 종합평가 문제 생성';
      if (progressId.startsWith('exam_ref_')) return 'AI 종합평가 문제 리프레쉬';
      if (progressId.startsWith('recreate_')) return 'AI 개별 문항 재출제';
      return 'AI 분석 작업';
    })();

    const cleanCustomQuery = typeof customQueryOrTitle === 'string' && customQueryOrTitle.trim()
      ? customQueryOrTitle.trim().replace(/\s+/g, ' ').slice(0, 60)
      : null;

    const displayTitle = cleanCustomQuery
      ? (selectedTopic ? `${selectedTopic.title} (질문: ${cleanCustomQuery})` : cleanCustomQuery)
      : (selectedTopic ? selectedTopic.title : '지반공학 종합평가');

    const newRecord = {
      id: progressId,
      taskName,
      topicTitle: displayTitle,
      queryText: cleanCustomQuery || (selectedTopic ? selectedTopic.title : '지반공학'),
      startTime: new Date().toISOString(),
      endTime: null,
      status: 'running',
      modelName: initialModelName,
      percent: 0,
      timeline: [`[모델 지정] ${getModelDisplayName(initialModelName)} (${initialModelName}) 모델로 작업을 시작합니다.`],
      validationLogs: [],
      wikiGrounding: null,
      kcscGrounding: null
    };

    setAiHistory(prev => {
      const updated = [newRecord, ...prev].slice(0, 50);
      localStorage.setItem('anti_ai_history', JSON.stringify(updated));
      return updated;
    });

    if (suppressServerPoll) {
      return;
    }

    progressIntervalRef.current = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/api/progress/${progressId}`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.message && progressIntervalRef.current !== null) {
            setAiProgressMessage(data.message);
            setAiProgressPercent(data.percentage || 0);

            // Update history progress & timeline
            setAiHistory(prev => {
              const updated = prev.map(item => {
                if (item.id === progressId) {
                  const timeline = Array.isArray(item.timeline) ? [...item.timeline] : [];
                  if (timeline.length === 0 || timeline[timeline.length - 1] !== data.message) {
                    timeline.push(data.message);
                  }

                  // Infer engine model name from message text
                  let modelName = item.modelName;
                  const match = data.message.match(/([a-zA-Z0-9.-]+\s*엔진|[a-zA-Z0-9.-]+\s*Model|GEMINI-[a-zA-Z0-9.-]+|GPT-[a-zA-Z0-9.-]+)/i);
                  if (match) {
                    modelName = match[1].replace(/\s*엔진/i, '').trim().toLowerCase();
                  } else {
                    const fallbackMatch = data.message.match(/(gemini-[0-9.]+-flash(?:-lite)?|gemini-helium|gemini-4-(?:hydrogen|neon|carbon))/i);
                    if (fallbackMatch) {
                      modelName = fallbackMatch[1].toLowerCase();
                    }
                  }

                  return {
                    ...item,
                    percent: data.percentage || 0,
                    timeline,
                    modelName
                  };
                }
                return item;
              });
              localStorage.setItem('anti_ai_history', JSON.stringify(updated));
              return updated;
            });
          }
        }
      } catch (err) {
        console.warn('Error polling progress:', err);
      }
    }, 600);
  };

  const stopProgressPolling = (finalMessage = null, finalPercent = 100, isSuccess = true, data = null) => {
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
    if (finalMessage) {
      setAiProgressMessage(finalMessage);
      setAiProgressPercent(finalPercent);
      setTimeout(() => {
        setShowAiProgress(false);
      }, 1000);
    } else {
      setShowAiProgress(false);
    }

    const finishedId = activeProgressIdRef.current;
    if (finishedId) {
      setAiHistory(prev => {
        const updated = prev.map(item => {
          if (item.id === finishedId) {
            const timeline = Array.isArray(item.timeline) ? [...item.timeline] : [];
            
            // Extract model name from authoritative telemetry or fall back cleanly
            let modelName = item.modelName;
            if (data) {
              if (data.modelUsed) {
                modelName = data.modelUsed;
              } else if (data.result && data.result.modelUsed) {
                modelName = data.result.modelUsed;
              } else if (data.modelName) {
                modelName = data.modelName;
              } else if (data.questions && data.questions.some(q => q.modelName)) {
                modelName = data.questions.find(q => q.modelName).modelName;
              } else if (data.question && data.question.modelName) {
                modelName = data.question.modelName;
              }
            }
            if (!modelName) {
              modelName = finishedId.startsWith('grade_')
                ? getStageModel('grading')
                : (preferredModel || 'gemini-3.5-flash-lite');
            }
            if (data && (data.failoverOccurred || (Array.isArray(data.usedModels) && data.usedModels.length > 1))) {
              const reqM = data.modelRequested || getStageModel('grading');
              timeline.push(`[모델 전환 알림] 요청 모델(${reqM})의 일시적 한도/오류로 백업 모델(${modelName})이 대신 응답했습니다.`);
            }

            // Insert detailed timeline logs based on the scenario and actual data returned
            const hasQuestionsPayload = !!(data && (data.questions || data.question || data.isCached));
            if (hasQuestionsPayload) {
              if (data.isCached) {
                timeline.push(`[캐시 복원] 이전 세션의 문제 세트(${data.questions ? data.questions.length : 0}문항)와 사용자 상태를 즉시 복원했습니다. (API 호출 건너뜀)`);
                timeline.push(`[완료] 데이터 로드가 성공적으로 완료되었습니다.`);
              } else {
                // Real AI call
                const count = data.questions ? data.questions.length : (data.question ? 1 : 0);
                
                // Detailed generation log
                timeline.push(`[1단계: 문제 생성 완료] API 모델 (${modelName})을 사용하여 신규 문항 ${count}개를 성공적으로 생성했습니다.`);
                
                // Detailed validation log
                let repairCount = 0;
                if (Array.isArray(data.questions)) {
                  data.questions.forEach(q => {
                    if (q.validationLogs && q.validationLogs.some(log => log.includes('보정') || log.includes('재작성') || log.includes('교정') || log.includes('오류') || log.includes('이탈'))) {
                      repairCount++;
                    }
                  });
                }
                
                if (repairCount > 0) {
                  timeline.push(`[2단계: 자가 검증 완료] validationPlugin을 활성화하여 공학적 정합성 및 LaTeX 수식 검증을 완료했습니다. (총 ${repairCount}개 문항 결함 보정 및 교정 완료)`);
                } else {
                  timeline.push(`[2단계: 자가 검증 완료] validationPlugin을 활성화하여 공학적 정합성 및 LaTeX 수식 검증을 완료했습니다. (이상 없음, 통과)`);
                }
              }
            } else {
              // Custom details for other tools like grading, explanation, chat etc.
              const isGrading = finishedId.startsWith('grade_');
              const isExplanation = finishedId.startsWith('exp_');
              const isHint = finishedId.startsWith('hint_');
              const isTutor = finishedId.startsWith('tutor_') || finishedId.startsWith('realtime_tutor_');
              const isGuide = finishedId.startsWith('guide_');
              
              if (isGrading) {
                if (!timeline.some(t => t.includes('1단계: 제출 답안 분석'))) {
                  timeline.push(`[1단계: 제출 답안 분석] 사용자의 주관식 입력 데이터를 AI가 정밀 파싱했습니다.`);
                }
                if (!timeline.some(t => t.includes('2단계: 채점 및 첨삭 완료'))) {
                  timeline.push(`[2단계: 채점 및 첨삭 완료] 모델(${modelName})을 사용하여 지반공학 기술사 관점 평가를 완료했습니다.`);
                }
              } else if (isExplanation) {
                timeline.push(`[1단계: 오답지 분석] 선택지별 개념 구조를 분석했습니다.`);
                timeline.push(`[2단계: 상세 해설 완료] 모델(${modelName})을 사용하여 오답 원인 분석 해설서 작성을 완료했습니다.`);
              } else if (isHint) {
                timeline.push(`[1단계: 문제 힌트 추출] 문제에 적용된 개념적 공식을 도출했습니다.`);
                timeline.push(`[2단계: 힌트 생성 완료] 모델(${modelName})을 사용하여 단계별 접근 방법 및 힌트 생성을 완료했습니다.`);
              } else if (isTutor) {
                timeline.push(`[1단계: 질의 이해] 사용자의 질문 의도 및 전공 개념을 파악했습니다.`);
                timeline.push(`[2단계: 답변 피드백 완료] 모델(${modelName})을 사용하여 튜터링 답변 렌더링을 마쳤습니다.`);
              } else if (isGuide) {
                timeline.push(`[1단계: 취약 영역 진단] 오답 통계를 분석했습니다.`);
                timeline.push(`[2단계: 가이드 작성 완료] 모델(${modelName})을 사용하여 맞춤형 로드맵 가이드 작성을 완료했습니다.`);
              } else {
                const displayMsg = finalMessage || (isSuccess ? '작업이 성공적으로 종료되었습니다.' : '작업 수행 실패');
                if (timeline[timeline.length - 1] !== displayMsg) {
                  timeline.push(displayMsg);
                }
              }
            }

            // Extract validation/healing logs from questions data
            let validationLogs = [];
            if (data) {
              if (Array.isArray(data.questions)) {
                let checkCount = 0;
                data.questions.forEach((q, idx) => {
                  if (Array.isArray(q.validationLogs)) {
                    q.validationLogs.forEach(log => {
                      if (log.includes('보정') || log.includes('재작성') || log.includes('교정') || log.includes('오류') || log.includes('이탈')) {
                        validationLogs.push(`[${idx + 1}번 문제] ${log}`);
                      } else {
                        checkCount++;
                      }
                    });
                  }
                });
                if (validationLogs.length === 0 && checkCount > 0) {
                  validationLogs.push(`[전체 검수 완료] 총 ${data.questions.length}개 문항에 대해 공학적 정합성, LaTeX 수식 및 표 레이아웃 자가 검증을 진행하였으며, 발견된 결함이 없어 원본 규격 그대로 통과했습니다.`);
                }
              } else if (data.question && Array.isArray(data.question.validationLogs)) {
                data.question.validationLogs.forEach(log => {
                  validationLogs.push(`[문제] ${log}`);
                });
              }
            }

            let wikiGrounding = item.wikiGrounding;
            let kcscGrounding = item.kcscGrounding;
            if (data) {
              if (data.wikiGrounding) wikiGrounding = data.wikiGrounding;
              if (data.kcscGrounding) kcscGrounding = data.kcscGrounding;
            }

            return {
              ...item,
              endTime: new Date().toISOString(),
              status: isSuccess ? 'success' : 'failed',
              percent: finalPercent,
              timeline,
              modelName,
              validationLogs: validationLogs.length > 0 ? validationLogs : item.validationLogs,
              wikiGrounding: wikiGrounding || item.wikiGrounding || null,
              kcscGrounding: kcscGrounding || item.kcscGrounding || null
            };
          }
          return item;
        });
        localStorage.setItem('anti_ai_history', JSON.stringify(updated));
        return updated;
      });
      activeProgressIdRef.current = null;
    }
  };

  const handleCancelAiTask = useCallback(() => {
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
    setShowAiProgress(false);
    setLoadingAI(false);
    setGeneratingTopicId(null);
    setAiProgressMessage('태스크 취소됨');
    setAiProgressPercent(0);
    showNotification('AI 태스크 생성이 취소되었습니다.', 'error');
  }, []);
  const [revealedQuestions, setRevealedQuestions] = useState({}); // Stores which question answers are unblurred/revealed
  const [selectedAnswers, setSelectedAnswers] = useState({}); // Stores chosen options for multiple choice questions { [questionIdx]: optionString }
  const [tableAnswers, _setTableAnswers] = useState({}); // Stores user text inputs for table fill-in questions
  const tableAnswersRef = useRef({});
  const setTableAnswers = useCallback((val) => {
    _setTableAnswers(prev => {
      const next = typeof val === 'function' ? val(prev) : val;
      tableAnswersRef.current = next;
      return next;
    });
  }, []);

  const [tableGradingResults, _setTableGradingResults] = useState({});
  const tableGradingResultsRef = useRef({});
  const setTableGradingResults = useCallback((val) => {
    _setTableGradingResults(prev => {
      const next = typeof val === 'function' ? val(prev) : val;
      tableGradingResultsRef.current = next;
      return next;
    });
  }, []);
  const [floatedTableId, setFloatedTableId] = useState(null);

  const [examTableAnswers, _setExamTableAnswers] = useState({});
  const examTableAnswersRef = useRef({});
  const setExamTableAnswers = useCallback((val) => {
    _setExamTableAnswers(prev => {
      const next = typeof val === 'function' ? val(prev) : val;
      examTableAnswersRef.current = next;
      return next;
    });
  }, []);
  const [examTableGradingResults, _setExamTableGradingResults] = useState({});
  const examTableGradingResultsRef = useRef({});
  const setExamTableGradingResults = useCallback((val) => {
    _setExamTableGradingResults(prev => {
      const next = typeof val === 'function' ? val(prev) : val;
      examTableGradingResultsRef.current = next;
      return next;
    });
  }, []);
  const [showAnswersState, setShowAnswersState] = useState({});
  const [examShowAnswersState, setExamShowAnswersState] = useState({});
  const [gradingLoading, setGradingLoading] = useState({});

  const resolveFlowchartCellHeaders = (q, inputId) => {
    const qText = q?.question || '';
    const isFlowchart = qText && (qText.includes('┌──') || qText.includes('▼') || qText.includes('플로우차트') || qText.includes('흐름도'));
    if (!isFlowchart) return null;
    const match = String(inputId || '').match(/INPUT_(\d+)/);
    if (!match) return null;
    const index = parseInt(match[1], 10);
    const letter = String.fromCharCode(65 + index - 1);

    const rawLines = qText.split('\n');
    const lines = rawLines.flatMap(rawLine =>
      (rawLine.includes('┌') && (rawLine.includes('│') || rawLine.includes('└')))
        ? rawLine
            .replace(/([^\n])([┌└])/g, '$1\n$2')
            .replace(/([┐┘])\s+/g, '$1\n')
            .replace(/([│┃])\s+([│┃])/g, '$1\n$2')
            .split('\n')
        : [rawLine]
    );
    let boxCount = 0;
    let currentRowBase = 0;
    let currentRowBoxes = 0;
    let inBox = false;
    let foundBoxNum = null;
    let isTitle = false;
    let isBullet = false;
    const escapedLetter = letter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const titleMarkerRegex = new RegExp(`\\[\\s*(?:\\(\\s*)?${escapedLetter}(?:\\s*\\))?\\s*\\]`);

    for (const l of lines) {
      if (l.includes('┌')) {
        // 분기 연결선(┌──┴──┐ 등)은 단계 상자가 아니므로 카운트에서 제외
        if (l.includes('┴')) continue;
        const openings = (l.match(/┌/g) || []).length;
        currentRowBase = boxCount;
        currentRowBoxes = openings;
        boxCount += openings;
        inBox = true;
      } else if (l.includes('└')) {
        inBox = false;
        currentRowBoxes = 0;
      } else if (inBox && l.includes(`(${letter})`)) {
        const segments = l.split(/[│┃]/).map(s => s.trim()).filter(Boolean);
        const matchedSeg = segments.find(seg => seg.includes(`(${letter})`)) || l.trim();
        let slotIdx = 0;
        if (currentRowBoxes > 1 && segments.length > 1) {
          const segIdx = segments.findIndex(seg => seg.includes(`(${letter})`));
          if (segIdx !== -1) slotIdx = Math.min(segIdx, currentRowBoxes - 1);
        }
        foundBoxNum = currentRowBase + 1 + slotIdx;
        if (titleMarkerRegex.test(matchedSeg)) {
          isTitle = true;
        }
        if (/^[-•]/.test(matchedSeg) || matchedSeg.includes(`- (${letter})`) || matchedSeg.includes(`-(${letter})`)) {
          isBullet = true;
        }
        break;
      }
    }

    const roleName = isTitle ? '단계 제목(명칭)' : (isBullet ? '세부 활동/대책 내용' : '세부 활동');
    const stepLabel = foundBoxNum ? `${foundBoxNum}단계` : '';
    return {
      rowHeader: stepLabel ? `(${letter}) [${stepLabel} 상자의 ${roleName}]` : `(${letter}) [${roleName}]`,
      colHeader: isTitle ? '단계 제목 답안' : '세부 활동 답안'
    };
  };

  const gradeTableQuestion = async (qIdx, q, targetInputs = null, isReevaluation = false) => {
    if (targetInputs && Array.isArray(targetInputs) && targetInputs.length === 1) {
      const singleInputKey = `${qIdx}_${targetInputs[0]}`;
      setGradingLoading(prev => ({ ...prev, [singleInputKey]: true }));
    } else {
      setGradingLoading(prev => ({ ...prev, [qIdx]: true }));
    }

    let inputs = targetInputs;
    if (!inputs || (Array.isArray(inputs) && inputs.length === 0)) {
      if (isOverviewReview(q)) {
        const firstTableInputs = [];
        const secondTableInputs = [];
        if (q.tableData && q.tableData.rows) {
          q.tableData.rows.forEach(row => {
            row.forEach(cell => {
              if (typeof cell === 'string' && cell.includes('[INPUT_')) {
                firstTableInputs.push(cell.replace('[', '').replace(']', '').trim());
              }
            });
          });
        }
        if (q.comparisonTableData && q.comparisonTableData.rows) {
          q.comparisonTableData.rows.forEach(row => {
            row.forEach(cell => {
              if (typeof cell === 'string' && cell.includes('[INPUT_')) {
                secondTableInputs.push(cell.replace('[', '').replace(']', '').trim());
              }
            });
          });
        }
        const currentGrading = showExam ? examTableGradingResultsRef.current : tableGradingResultsRef.current;
        const isFirstGraded = (firstTableInputs.length > 0 && firstTableInputs.every(
          id => currentGrading && currentGrading[`${qIdx}_${id}`] !== undefined
        ));
        if (!isFirstGraded) {
          inputs = firstTableInputs.length > 0 ? firstTableInputs : Object.keys(q.answers || {});
        } else {
          inputs = secondTableInputs.length > 0 ? secondTableInputs : Object.keys(q.answers || {});
        }
      } else {
        const healedQ = healQuizQuestionObject(q);
        if (healedQ.calcItems && Array.isArray(healedQ.calcItems) && healedQ.calcItems.length > 0) {
          inputs = healedQ.calcItems.map(it => it.id);
        } else if (healedQ.answers && Object.keys(healedQ.answers).length > 0) {
          inputs = Object.keys(healedQ.answers);
        } else if (q.answers && Object.keys(q.answers).length > 0) {
          inputs = Object.keys(q.answers);
        } else {
          const isFlowchart = q.question && (q.question.includes('┌──') || q.question.includes('▼') || q.question.includes('플로우차트') || q.question.includes('흐름도'));
          if (isFlowchart) {
            const matches = q.question.match(/\(([A-F])\)/g);
            if (matches) {
              const ids = matches.map(m => {
                const letter = m.match(/\(([A-F])\)/)[1];
                const idx = letter.charCodeAt(0) - 65;
                return `INPUT_${idx + 1}`;
              });
              inputs = Array.from(new Set(ids));
            } else {
              inputs = [];
            }
          } else {
            inputs = [];
          }
        }
      }
    }
    const activeAnswers = showExam ? examTableAnswersRef.current : tableAnswersRef.current;
    const activeSetGradingResults = showExam ? setExamTableGradingResults : setTableGradingResults;
    
    const currentGrading = showExam 
      ? { ...examTableGradingResultsRef.current, ...examTableGradingResults } 
      : { ...tableGradingResultsRef.current, ...tableGradingResults };
    const nextGrading = { ...currentGrading };
    
    const progressId = 'grade_' + Math.random().toString(36).substring(2, 9);
    const activeGradingModel = getEffectiveGradingModel();
    const isBatchTable = inputs.length > 1;
    startProgressPolling(progressId, null, activeGradingModel, { suppressServerPoll: isBatchTable });

    let lastWikiGrounding = null;
    let lastKcscGrounding = null;
    const cellResponses = [];

    const processSingleInput = async (inputId) => {
      const userAnswer = getAnswerValue(activeAnswers, qIdx, inputId) || activeAnswers[`${qIdx}_${inputId}`] || '';
      const correctAnswer = getCorrectAnswerForInput(q, inputId);
      
      const cleanUser = userAnswer.trim();
      const cleanCorrect = correctAnswer.trim();
      const normalize = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, '');

      if (!cleanUser) {
        nextGrading[`${qIdx}_${inputId}`] = {
          isCorrect: false,
          score: 0,
          reason: '미입력 답안입니다.',
          suggestedModelAnswer: cleanCorrect
        };
        return;
      }

      // 정확 일치도 서버로 보내서 풍부한 모범 답안을 생성 (서버에서 채점 LLM 스킵 최적화 적용됨)
      
      let rowHeader = '';
      let colHeader = '';
      const resolveCalcItem = (items, targetId) => {
        if (!Array.isArray(items) || items.length === 0 || !targetId) return null;
        const strId = String(targetId).trim();
        let hit = items.find(it => String(it.id || '').trim() === strId);
        if (hit) return hit;

        const numMatch = strId.match(/\d+/);
        const targetNum = numMatch ? parseInt(numMatch[0], 10) : null;

        let targetLetter = null;
        const letterMatch = strId.match(/_([A-F])\b/i) || strId.match(/^([A-F])$/i) || strId.match(/([A-F])$/i);
        if (letterMatch) {
          targetLetter = letterMatch[1].toUpperCase();
        }
        const targetLetterIdx = targetLetter ? targetLetter.charCodeAt(0) - 65 + 1 : null;
        const targetIndex = targetNum || targetLetterIdx;

        if (targetIndex) {
          return items.find((it, idx) => {
            const itemStr = String(it.id || '').trim();
            const itemNum = (itemStr.match(/\d+/) || [])[0];
            const itemLetterMatch = itemStr.match(/_([A-F])\b/i) || itemStr.match(/^([A-F])$/i) || (it.label || '').match(/\(([A-F])\)/i);
            const itemLetter = itemLetterMatch ? itemLetterMatch[1].toUpperCase() : null;
            const itemLetterIdx = itemLetter ? itemLetter.charCodeAt(0) - 65 + 1 : null;

            const itemIdx = (itemNum ? parseInt(itemNum, 10) : null) || itemLetterIdx || (idx + 1);
            return itemIdx === targetIndex;
          }) || (targetIndex <= items.length ? items[targetIndex - 1] : null);
        }
        return null;
      };

      if (q.calcItems && Array.isArray(q.calcItems)) {
        const calcItem = resolveCalcItem(q.calcItems, inputId);
        if (calcItem && calcItem.label) {
          rowHeader = calcItem.label;
          colHeader = '수치 계산 답안';
        }
      }
      if (!rowHeader) {
        const healed = healQuizQuestionObject(q);
        if (healed.calcItems && Array.isArray(healed.calcItems)) {
          const calcItem = resolveCalcItem(healed.calcItems, inputId);
          if (calcItem && calcItem.label) {
            rowHeader = calcItem.label;
            colHeader = '수치 계산 답안';
          }
        }
      }
      if (!rowHeader) {
        const flowchartHeaders = resolveFlowchartCellHeaders(q, inputId);
        if (flowchartHeaders) {
          rowHeader = flowchartHeaders.rowHeader;
          colHeader = flowchartHeaders.colHeader;
        }
      }
      if (!rowHeader && q.tableData && q.tableData.rows && q.tableData.headers) {
        q.tableData.rows.forEach((row) => {
          row.forEach((cell, colIdx) => {
            if (typeof cell === 'string' && cell.includes(`[${inputId}]`)) {
              rowHeader = row[0] || '';
              colHeader = q.tableData.headers[colIdx] || '';
            }
          });
        });
      }
      if (!rowHeader && q.comparisonTableData && q.comparisonTableData.rows && q.comparisonTableData.headers) {
        q.comparisonTableData.rows.forEach((row) => {
          row.forEach((cell, colIdx) => {
            if (typeof cell === 'string' && cell.includes(`[${inputId}]`)) {
              rowHeader = row[0] || '';
              colHeader = q.comparisonTableData.headers[colIdx] || '';
            }
          });
        });
      }
      
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 45000);

        const res = await fetch(`${API_BASE}/api/grade-subjective`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify(buildGradingRequestPayload({
            question: q.question,
            correctAnswer: cleanCorrect,
            userAnswer: cleanUser,
            rowHeader,
            colHeader,
            explanation: q.explanation || q.extracted_text || (showExam ? (examTopic?.explanation || examTopic?.extracted_text) : (selectedTopic?.explanation || selectedTopic?.extracted_text)) || q.answer || '',
            category: showExam ? examTopic?.category : selectedTopic?.category,
            temperature: isReevaluation ? 0.55 : 0.2,
            isReevaluation: !!isReevaluation,
            progressId,
            suppressSharedProgress: inputs.length > 1
          }))
        });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        cellResponses.push(data);
        if (data.wikiGrounding) lastWikiGrounding = data.wikiGrounding;
        if (data.kcscGrounding) lastKcscGrounding = data.kcscGrounding;
        const suggestedModelAnswer = data.suggestedModelAnswer;
        nextGrading[`${qIdx}_${inputId}`] = {
          isCorrect: data.isCorrect,
          score: data.score,
          isError: Boolean(data.isError || data.score === null),
          reason: data.reason,
          suggestedModelAnswer,
          modelUsed: data.modelUsed,
          modelRequested: data.modelRequested,
          failoverOccurred: Boolean(data.failoverOccurred)
        };
      } catch (err) {
        console.warn('AI cell grading fallback:', inputId, err.message);
        const isMatch = normalize(cleanUser) === normalize(cleanCorrect);
        nextGrading[`${qIdx}_${inputId}`] = {
          isCorrect: isMatch,
          score: isMatch ? 10 : null,
          isError: !isMatch,
          reason: isMatch ? '단순 일치(로컬 채점)' : 'AI 채점 일시 지연 (재채점 버튼을 눌러주세요)',
          suggestedModelAnswer: cleanCorrect
        };
      }
    };

    try {
      const queue = [...inputs];
      let completedCount = 0;
      const totalCount = queue.length;
      const workers = Array.from({ length: Math.min(3, queue.length) }).map(async () => {
        while (queue.length > 0) {
          const item = queue.shift();
          if (item) {
            await processSingleInput(item);
            completedCount++;
            if (totalCount > 1) {
              const currentPercent = Math.min(95, Math.floor(15 + (completedCount / totalCount) * 80));
              setAiProgressPercent(currentPercent);
              setAiProgressMessage(`1단계: [${getModelDisplayName(activeGradingModel)}] 주관식 표 채우기 채점 중... (${completedCount}/${totalCount} 완료)`);
            }
          }
        }
      });
      await Promise.all(workers);
      
      activeSetGradingResults(nextGrading);
      if (showExam) {
        examTableGradingResultsRef.current = nextGrading;
        setExamQuestions(prev => (Array.isArray(prev) ? [...prev] : prev));
      } else {
        tableGradingResultsRef.current = nextGrading;
        setAiQuestions(prev => (Array.isArray(prev) ? [...prev] : prev));
      }

      // DB 저장 (제출/채점 시 즉시 저장)
      if (!showExam && selectedTopic && selectedTopic.id && aiQuestions.length > 0 && !selectedTopic.isReadOnly) {
        lastSyncStateRef.current.tableGradingResults = nextGrading;
        forceSaveActiveSessions(false, false, { tableGradingResults: nextGrading });
      }

      // 완료된 복습 세션(isReadOnly)에서도 재평가 결과 DB 즉시 저장
      if (!showExam && selectedTopic && selectedTopic.isReadOnly && selectedTopic.schedule_id) {
        fetch(`${API_BASE}/api/session/completed-review/${selectedTopic.schedule_id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            questions: aiQuestions,
            tableGradingResults: nextGrading
          })
        }).catch(err => console.warn('Failed to save re-evaluated completed review:', err.message));
      }

      if (showExam && examQuestions.length > 0 && !loadingExam) {
        forceSaveActiveSessions(false, false, { examTableGradingResults: nextGrading });
      }

      const batchTelemetry = summarizeBatchGradingTelemetry(cellResponses, activeGradingModel);
      recordStickyGradingModel(batchTelemetry);
      stopProgressPolling('2단계: 주관식 표 채우기 채점 완료!', 100, true, {
        wikiGrounding: lastWikiGrounding,
        kcscGrounding: lastKcscGrounding,
        ...batchTelemetry
      });
      return nextGrading;
    } catch (e) {
      stopProgressPolling('채점 실패', 100, false);
    } finally {
      if (targetInputs && Array.isArray(targetInputs) && targetInputs.length === 1) {
        const singleInputKey = `${qIdx}_${targetInputs[0]}`;
        setGradingLoading(prev => ({ ...prev, [singleInputKey]: false, [qIdx]: false }));
      } else {
        setGradingLoading(prev => ({ ...prev, [qIdx]: false }));
      }
    }
  };

  const [cellGradingLoading, setCellGradingLoading] = useState({});

  const gradeSingleAcronymCell = async (qIdx, q, rIdx, isReevaluation = false) => {
    const acronymKey = `${qIdx}_ROW_${rIdx}_ACRONYM`;
    const combKey = `${qIdx}_ROW_${rIdx}_COMB`;
    
    setCellGradingLoading(prev => ({ ...prev, [acronymKey]: true, [combKey]: true }));
    
    const activeAnswers = showExam ? examTableAnswersRef.current : tableAnswersRef.current;
    const activeSetGradingResults = showExam ? setExamTableGradingResults : setTableGradingResults;
    const currentGrading = showExam ? examTableGradingResultsRef.current : tableGradingResultsRef.current;
    const nextGrading = { ...currentGrading };
    
    const userLetter = (activeAnswers[acronymKey] || '').trim();
    const userContent = (activeAnswers[combKey] || '').trim();
    
    const rowCount = q.correctRows?.length || q.tableData?.rows?.length || 0;
    const userLetters = Array.from({ length: rowCount }).map((_, i) => (activeAnswers[`${qIdx}_ROW_${i}_ACRONYM`] || '').trim());
    const mappedCorrectRows = matchUserRowsToCorrectRows(userLetters, q.correctRows);
    const correctRow = mappedCorrectRows[rIdx] || {};
    
    if (!userLetter) {
      nextGrading[acronymKey] = { isCorrect: false, score: 0, reason: '두문자 미입력' };
      nextGrading[combKey] = { isCorrect: false, score: 0, reason: '내용 미입력' };
      activeSetGradingResults(nextGrading);
      setCellGradingLoading(prev => ({ ...prev, [acronymKey]: false, [combKey]: false }));
      return;
    }
    
    const isLetterCorrect = correctRow.acronym === userLetter;
    nextGrading[acronymKey] = {
      isCorrect: isLetterCorrect,
      score: isLetterCorrect ? 10 : 0,
      reason: isLetterCorrect ? `두문자 매칭 성공` : `두문자 불일치 (입력: ${userLetter}, 모범답안: ${correctRow.acronym})`
    };
    
    const correctAnswer = correctRow.word ? `${correctRow.word} : ${correctRow.description}` : (q.explanation || '');
    const progressId = 'grade_acronym_cell_' + Math.random().toString(36).substring(2, 9);
    const activeGradingModel = getEffectiveGradingModel();
    startProgressPolling(progressId, null, activeGradingModel);
    let singleAcronymData = null;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45000);

      const res = await fetch(`${API_BASE}/api/grade-subjective`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(buildGradingRequestPayload({
          question: `${q.question} (두문자: ${userLetter})`,
          correctAnswer,
          userAnswer: userContent,
          rowHeader: userLetter,
          colHeader: '암기단어 및 설명',
          explanation: correctAnswer,
          category: '앞글자',
          temperature: isReevaluation ? 0.55 : 0.2,
          isReevaluation: !!isReevaluation,
          progressId
        }))
      });
      clearTimeout(timeoutId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      singleAcronymData = data;
      recordStickyGradingModel(data);
      nextGrading[combKey] = {
        isCorrect: data.isCorrect,
        score: data.score,
        isError: Boolean(data.isError || data.score === null),
        reason: data.reason,
        suggestedModelAnswer: data.suggestedModelAnswer,
        modelUsed: data.modelUsed,
        modelRequested: data.modelRequested,
        failoverOccurred: Boolean(data.failoverOccurred)
      };
    } catch (err) {
      console.error('Acronym cell grading error:', err);
      const normalize = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, '');
      const isCorrect = normalize(userContent) === normalize(correctAnswer);
      nextGrading[combKey] = {
        isCorrect,
        score: isCorrect ? 10 : null,
        isError: !isCorrect,
        reason: isCorrect ? '단순 일치(로컬 채점)' : 'AI 채점 일시 지연 (재채점 버튼을 눌러주세요)'
      };
    }
    
    stopProgressPolling('재채점 완료!', 100, true, singleAcronymData);
    activeSetGradingResults(nextGrading);
    if (showExam) {
      examTableGradingResultsRef.current = nextGrading;
    } else {
      tableGradingResultsRef.current = nextGrading;
    }
    
    // DB 저장 (제출/채점 시 즉시 저장)
    if (!showExam && selectedTopic && selectedTopic.id && aiQuestions.length > 0 && !selectedTopic.isReadOnly) {
      lastSyncStateRef.current.tableGradingResults = nextGrading;
      forceSaveActiveSessions(false, false, { tableGradingResults: nextGrading });
    }
    
    if (showExam && examQuestions.length > 0 && !loadingExam) {
      forceSaveActiveSessions(false, false, { examTableGradingResults: nextGrading });
    }
    
    setCellGradingLoading(prev => ({ ...prev, [acronymKey]: false, [combKey]: false }));
  };

  const gradeSingleTableCell = async (qIdx, q, inputId, isReevaluation = false) => {
    const key = `${qIdx}_${inputId}`;
    setCellGradingLoading(prev => ({ ...prev, [key]: true }));

    const activeAnswers = showExam ? examTableAnswersRef.current : tableAnswersRef.current;
    const activeSetGradingResults = showExam ? setExamTableGradingResults : setTableGradingResults;
    const currentGrading = showExam ? examTableGradingResultsRef.current : tableGradingResultsRef.current;
    const nextGrading = { ...currentGrading };

    const progressId = 'grade_cell_' + Math.random().toString(36).substring(2, 9);
    startProgressPolling(progressId, null, getEffectiveGradingModel());

    const userAnswer = getAnswerValue(activeAnswers, qIdx, inputId) || activeAnswers[key] || '';
    const correctAnswer = getCorrectAnswerForInput(q, inputId);

    let rowHeader = '';
    let colHeader = '';

    const resolveCalcItem = (items, targetId) => {
      if (!Array.isArray(items) || items.length === 0 || !targetId) return null;
      const strId = String(targetId).trim();
      let hit = items.find(it => String(it.id || '').trim() === strId);
      if (hit) return hit;

      const numMatch = strId.match(/\d+/);
      const targetNum = numMatch ? parseInt(numMatch[0], 10) : null;
      let targetLetter = null;
      const letterMatch = strId.match(/_([A-F])\b/i) || strId.match(/^([A-F])$/i) || strId.match(/([A-F])$/i);
      if (letterMatch) {
        targetLetter = letterMatch[1].toUpperCase();
      }
      const targetLetterIdx = targetLetter ? targetLetter.charCodeAt(0) - 65 + 1 : null;
      const targetIndex = targetNum || targetLetterIdx;

      if (targetIndex) {
        return items.find((it, idx) => {
          const itemStr = String(it.id || '').trim();
          const itemNum = (itemStr.match(/\d+/) || [])[0];
          const itemLetterMatch = itemStr.match(/_([A-F])\b/i) || itemStr.match(/^([A-F])$/i) || (it.label || '').match(/\(([A-F])\)/i);
          const itemLetter = itemLetterMatch ? itemLetterMatch[1].toUpperCase() : null;
          const itemLetterIdx = itemLetter ? itemLetter.charCodeAt(0) - 65 + 1 : null;
          const itemIdx = (itemNum ? parseInt(itemNum, 10) : null) || itemLetterIdx || (idx + 1);
          return itemIdx === targetIndex;
        }) || (targetIndex <= items.length ? items[targetIndex - 1] : null);
      }
      return null;
    };

    if (q.calcItems && Array.isArray(q.calcItems)) {
      const calcItem = resolveCalcItem(q.calcItems, inputId);
      if (calcItem && calcItem.label) {
        rowHeader = calcItem.label;
        colHeader = '수치 계산 답안';
      }
    }
    if (!rowHeader) {
      const healed = healQuizQuestionObject(q);
      if (healed.calcItems && Array.isArray(healed.calcItems)) {
        const calcItem = resolveCalcItem(healed.calcItems, inputId);
        if (calcItem && calcItem.label) {
          rowHeader = calcItem.label;
          colHeader = '수치 계산 답안';
        }
      }
    }
    if (!rowHeader) {
      const flowchartHeaders = resolveFlowchartCellHeaders(q, inputId);
      if (flowchartHeaders) {
        rowHeader = flowchartHeaders.rowHeader;
        colHeader = flowchartHeaders.colHeader;
      }
    }

    if (!rowHeader && q.tableData && q.tableData.rows && q.tableData.headers) {
      q.tableData.rows.forEach((row) => {
        row.forEach((cell, colIdx) => {
          if (typeof cell === 'string' && cell.includes(`[${inputId}]`)) {
            rowHeader = row[0] || '';
            colHeader = q.tableData.headers[colIdx] || '';
          }
        });
      });
    }
    if (!rowHeader && q.comparisonTableData && q.comparisonTableData.rows && q.comparisonTableData.headers) {
      q.comparisonTableData.rows.forEach((row) => {
        row.forEach((cell, colIdx) => {
          if (typeof cell === 'string' && cell.includes(`[${inputId}]`)) {
            rowHeader = row[0] || '';
            colHeader = q.comparisonTableData.headers[colIdx] || '';
          }
        });
      });
    }

    let gradeData = null;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45000);

      const res = await fetch(`${API_BASE}/api/grade-subjective`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(buildGradingRequestPayload({
          question: q.question,
          correctAnswer,
          userAnswer,
          rowHeader,
          colHeader,
          explanation: q.explanation || q.extracted_text || (showExam ? (examTopic?.explanation || examTopic?.extracted_text) : (selectedTopic?.explanation || selectedTopic?.extracted_text)) || q.answer || '',
          category: showExam ? examTopic?.category : selectedTopic?.category,
          temperature: isReevaluation ? 0.55 : 0.2,
          isReevaluation: !!isReevaluation,
          progressId
        }))
      });
      clearTimeout(timeoutId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      gradeData = await res.json();
      recordStickyGradingModel(gradeData);
      const suggestedModelAnswer = gradeData.suggestedModelAnswer;
      nextGrading[key] = {
        isCorrect: gradeData.isCorrect,
        score: gradeData.score,
        isError: Boolean(gradeData.isError || gradeData.score === null),
        reason: gradeData.reason,
        suggestedModelAnswer,
        gradedAnswer: userAnswer,
        modelUsed: gradeData.modelUsed,
        modelRequested: gradeData.modelRequested,
        failoverOccurred: Boolean(gradeData.failoverOccurred)
      };
    } catch (err) {
      console.error('Single cell grading error:', err);
      const normalize = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, '');
      const isExactMatch = normalize(userAnswer) === normalize(correctAnswer);
      if (isExactMatch) {
        nextGrading[key] = {
          isCorrect: true,
          score: 10,
          reason: '모범 답안과 정확히 일치 (로컬 채점)',
          gradedAnswer: userAnswer
        };
      } else {
        nextGrading[key] = {
          isCorrect: false,
          score: null,
          isError: true,
          reason: 'AI 채점 일시 지연 (재채점 버튼을 눌러주세요)',
          gradedAnswer: userAnswer
        };
      }
    }

    activeSetGradingResults(nextGrading);
    if (showExam) {
      examTableGradingResultsRef.current = nextGrading;
    } else {
      tableGradingResultsRef.current = nextGrading;
    }

    // DB 저장 (제출/채점 시 즉시 저장)
    if (!showExam && selectedTopic && selectedTopic.id && aiQuestions.length > 0 && !selectedTopic.isReadOnly) {
      lastSyncStateRef.current.tableGradingResults = nextGrading;
      forceSaveActiveSessions(false, false, { tableGradingResults: nextGrading });
    }

    if (showExam && examQuestions.length > 0 && !loadingExam) {
      forceSaveActiveSessions(false, false, { examTableGradingResults: nextGrading });
    }

    stopProgressPolling('재채점 완료!', 100, true, gradeData);
    setCellGradingLoading(prev => ({ ...prev, [key]: false }));
  };

  const getReviewTotalScore = () => {
    let total = 0;
    const M = aiQuestions.length;
    if (M === 0) return 0;
    const baseWeight = Math.floor(100 / M);
    const remainder = 100 - (baseWeight * M);

    aiQuestions.forEach((q, idx) => {
      const W = idx < remainder ? (baseWeight + 1) : baseWeight;
      const isMC = q.type === '객관식' || (q.options && q.options.length > 0);

      if (isMC) {
        const userAnswer = selectedAnswers[idx];
        const targetAns = getSanitizedMcAnswer(q);
        const isCorrect = userAnswer !== undefined && (userAnswer === targetAns || userAnswer === q.answer);
        if (isCorrect) {
          total += W;
        }
      } else if (q.type === '주관식 (앞글자)') {
        let sumVal = 0;
        let countVal = 0;
        
        const rowCount = q.tableData?.rows?.length || 0;
        for (let rIdx = 0; rIdx < rowCount; rIdx++) {
          // Add acronym letter score (max 10)
          const letterGrading = tableGradingResults[`${idx}_ROW_${rIdx}_ACRONYM`];
          if (letterGrading && letterGrading.score !== undefined && letterGrading.score !== null) {
            sumVal += letterGrading.score;
          }
          countVal++;
          
          // Add content description score (max 10)
          const rowGrading = tableGradingResults[`${idx}_ROW_${rIdx}_COMB`];
          if (rowGrading && rowGrading.score !== undefined && rowGrading.score !== null) {
            sumVal += rowGrading.score;
          }
          countVal++;
        }
        if (countVal > 0) {
          total += (sumVal / (countVal * 10)) * W;
        }
      } else if (q.tableData || q.comparisonTableData) {
        const inputIds = Object.keys(q.answers || {});
        let sumVal = 0;
        let countVal = inputIds.length;
        inputIds.forEach(inputId => {
          const grading = tableGradingResults[`${idx}_${inputId}`];
          if (grading && grading.score !== undefined && grading.score !== null) {
            sumVal += grading.score;
          }
        });
        if (countVal > 0) {
          total += (sumVal / (countVal * 10)) * W;
        }
      } else {
        const flowchartKeys = Object.keys(tableGradingResults).filter(k => k.startsWith(`${idx}_INPUT_`));
        if (flowchartKeys.length > 0) {
          let sumVal = 0;
          let countVal = flowchartKeys.length;
          flowchartKeys.forEach(key => {
            const grading = tableGradingResults[key];
            if (grading && grading.score !== undefined && grading.score !== null) {
              sumVal += grading.score;
            }
          });
          if (countVal > 0) {
            total += (sumVal / (countVal * 10)) * W;
          }
        } else {
          const grading = tableGradingResults[`${idx}_INPUT`];
          if (grading && grading.score !== undefined && grading.score !== null) {
            total += (grading.score / 10) * W;
          }
        }
      }
    });
    return Math.round(total * 10) / 10;
  };

  const getDisplayReviewScore = () => {
    if (!selectedTopic) return 0;
    if (selectedTopic.isReadOnly) {
      const schedId = selectedTopic.schedule_id;
      if (schedId) {
        const todaySched = todayReviews.find(r => r.schedule_id === schedId);
        if (todaySched && todaySched.score !== undefined && todaySched.score !== null) {
          return todaySched.score;
        }
        for (const topic of allTopics) {
          if (topic.schedules) {
            const s = topic.schedules.find(x => x.id === schedId);
            if (s && s.score !== undefined && s.score !== null) {
              return s.score;
            }
          }
        }
      }
    }
    return getReviewTotalScore();
  };

  const getExamTotalScore = () => {
    let total = 0;
    const M = examQuestions.length;
    if (M === 0) return 0;
    const baseWeight = Math.floor(100 / M);
    const remainder = 100 - (baseWeight * M);

    examQuestions.forEach((q, idx) => {
      const W = idx < remainder ? (baseWeight + 1) : baseWeight;
      const isMC = q.type === '객관식' || (q.options && q.options.length > 0);

      if (isMC) {
        const userAnswer = examAnswers[idx];
        const normalizeAns = (s) => (s || '').replace(/^\d+\.(?!\d)\s*/, '').trim();
        const isCorrect = userAnswer !== undefined && normalizeAns(userAnswer) === normalizeAns(q.answer);
        if (isCorrect) {
          total += W;
        }
      } else if (q.tableData || q.comparisonTableData) {
        const inputIds = Object.keys(q.answers || {});
        let sumVal = 0;
        let countVal = inputIds.length;
        inputIds.forEach(inputId => {
          const grading = examTableGradingResults[`${idx}_${inputId}`];
          if (grading && grading.score !== undefined && grading.score !== null) {
            sumVal += grading.score;
          }
        });
        if (countVal > 0) {
          total += (sumVal / (countVal * 10)) * W;
        }
      } else {
        const flowchartKeys = Object.keys(examTableGradingResults).filter(k => k.startsWith(`${idx}_INPUT_`));
        if (flowchartKeys.length > 0) {
          let sumVal = 0;
          let countVal = flowchartKeys.length;
          flowchartKeys.forEach(key => {
            const grading = examTableGradingResults[key];
            if (grading && grading.score !== undefined && grading.score !== null) {
              sumVal += grading.score;
            }
          });
          if (countVal > 0) {
            total += (sumVal / (countVal * 10)) * W;
          }
        } else {
          const grading = examTableGradingResults[`${idx}_INPUT`];
          if (grading && grading.score !== undefined && grading.score !== null) {
            total += (grading.score / 10) * W;
          }
        }
      }
    });
    return Math.round(total * 10) / 10;
  };

  const gradeSubjectiveQuestion = async (qIdx, q, isReevaluation = false) => {
    setGradingLoading(prev => ({ ...prev, [qIdx]: true }));
    const activeAnswers = showExam ? examTableAnswersRef.current : tableAnswersRef.current;
    const activeSetGradingResults = showExam ? setExamTableGradingResults : setTableGradingResults;

    const userAnswer = activeAnswers[`${qIdx}_INPUT`] || '';
    const correctAnswer = getCanonicalModelAnswer(q);
    
    const progressId = 'grade_' + Math.random().toString(36).substring(2, 9);
    startProgressPolling(progressId, null, getEffectiveGradingModel());

    let newResult = null;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45000);

      const res = await fetch(`${API_BASE}/api/grade-subjective`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(buildGradingRequestPayload({
          question: q.question,
          correctAnswer,
          userAnswer,
          explanation: q.explanation || q.extracted_text || (showExam ? (examTopic?.explanation || examTopic?.extracted_text) : (selectedTopic?.explanation || selectedTopic?.extracted_text)) || q.answer || '',
          category: showExam ? examTopic?.category : selectedTopic?.category,
          temperature: isReevaluation ? 0.55 : 0.2,
          isReevaluation: !!isReevaluation,
          progressId
        }))
      });
      clearTimeout(timeoutId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      recordStickyGradingModel(data);
      newResult = {
        isCorrect: data.isCorrect,
        score: data.score,
        isError: Boolean(data.isError || data.score === null),
        reason: data.reason,
        suggestedModelAnswer: data.suggestedModelAnswer,
        modelUsed: data.modelUsed,
        modelRequested: data.modelRequested,
        failoverOccurred: Boolean(data.failoverOccurred)
      };
      stopProgressPolling('채점 완료!', 100, true, data);
    } catch (err) {
      console.error('Grading error:', err);
      const normalize = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, '');
      const isCorrect = normalize(userAnswer) === normalize(correctAnswer);
      newResult = {
        isCorrect,
        score: isCorrect ? 10 : null,
        isError: !isCorrect,
        reason: isCorrect ? '단순 일치(로컬 채점)' : 'AI 채점 일시 지연 (재채점 버튼을 눌러주세요)'
      };
      stopProgressPolling('채점 실패', 100, false);
    }

    if (newResult) {
      activeSetGradingResults(prev => {
        const nextResults = {
          ...prev,
          [`${qIdx}_INPUT`]: newResult
        };

        // DB 저장 (제출/채점 시 즉시 저장)
        if (!showExam && selectedTopic && selectedTopic.id && aiQuestions.length > 0 && !selectedTopic.isReadOnly) {
          lastSyncStateRef.current.tableGradingResults = nextResults;
          forceSaveActiveSessions(false, false, { tableGradingResults: nextResults });
        }

        // 완료된 복습 세션(isReadOnly)에서도 재평가 결과 DB 즉시 저장
        if (!showExam && selectedTopic && selectedTopic.isReadOnly && selectedTopic.schedule_id) {
          fetch(`${API_BASE}/api/session/completed-review/${selectedTopic.schedule_id}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              questions: aiQuestions,
              tableGradingResults: nextResults
            })
          }).catch(err => console.warn('Failed to save re-evaluated completed review:', err.message));
        }

        if (showExam && examQuestions.length > 0 && !loadingExam) {
          forceSaveActiveSessions(false, false, { examTableGradingResults: nextResults });
        }

        return nextResults;
      });
    }

    setGradingLoading(prev => ({ ...prev, [qIdx]: false }));
    return newResult;
  };

  const [isFallback, setIsFallback] = useState(false);
  const [aiError, setAiError] = useState('');
  const [openSections, setOpenSections] = useState({}); // { 'qIdx-sIdx': bool } for section accordion
  const [questionFeedback, setQuestionFeedback] = useState({}); // Stores upvotes/downvotes of questions { `${topic_id}_${questionText}`: 'upvote' | 'downvote' }


// Exam mode state
  const [examQuestions, setExamQuestions] = useState([]);
  const [showExam, setShowExam] = useState(() => localStorage.getItem('anti_show_exam') === 'true');
  const [loadingExam, setLoadingExam] = useState(() => localStorage.getItem('anti_show_exam') === 'true');
  const [examTopic, setExamTopic] = useState(null);
  const [examRevealed, setExamRevealed] = useState({});
  const [examAnswers, setExamAnswers] = useState({});
  const [detailedAnswers, setDetailedAnswers] = useState({});
  const [chatHistory, setChatHistory] = useState([]);

  // Formula AI Tutor states
  const [selectedFormulaIdx, setSelectedFormulaIdx] = useState(-1);
  const [formulaChatHistory, setFormulaChatHistory] = useState([]);
  const [isFormulaChatLoading, setIsFormulaChatLoading] = useState(false);
  const formulaChatBodyRef = useRef(null);
  const [formulaChatInput, setFormulaChatInput] = useState('');
  const [formulaAttachedImage, setFormulaAttachedImage] = useState(null); // { name, mimeType, data }
  const [tutorAttachedImages, setTutorAttachedImages] = useState({}); // { [key]: { name, mimeType, data } }
  const formulaTutorFileInputRef = useRef(null);
  const [previewModalImageUrl, setPreviewModalImageUrl] = useState(null);
  const handleOpenImagePreviewModal = (url) => {
    setPreviewModalImageUrl(url);
  };

  // Single Question Regeneration states
  const [regeneratingReview, setRegeneratingReview] = useState({});

  // Sidebar resizing state & handlers for Desktop
  const [rightSidebarWidth, setRightSidebarWidth] = useState(() => {
    const saved = localStorage.getItem('anti_right_sidebar_width');
    if (saved) {
      const parsed = parseInt(saved, 10);
      if (!isNaN(parsed) && parsed >= 200 && parsed <= window.innerWidth * 0.9) {
        return parsed;
      }
    }
    return Math.max(300, Math.min(800, Math.round(window.innerWidth * 0.24)));
  });
  const [isResizing, setIsResizing] = useState(false);
  const latestRightSidebarWidthRef = useRef(null);

  useEffect(() => {
    document.documentElement.style.setProperty('--right-sidebar-width', `${rightSidebarWidth}px`);
  }, [rightSidebarWidth]);

  const [windowWidth, setWindowWidth] = useState(window.innerWidth);

  useEffect(() => {
    let resizeTimer = null;
    const handleResize = () => {
      if (resizeTimer) cancelAnimationFrame(resizeTimer);
      resizeTimer = requestAnimationFrame(() => {
        const current = window.innerWidth;
        setWindowWidth(prev => {
          if (prev !== current) {
            setRightSidebarWidth(oldWidth => {
              const ratio = oldWidth / prev;
              const newWidth = Math.round(current * ratio);
              const minWidth = 250;
              const maxWidth = current * 0.7;
              return Math.max(minWidth, Math.min(maxWidth, newWidth));
            });
          }
          return current;
        });
      });
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      if (resizeTimer) cancelAnimationFrame(resizeTimer);
    };
  }, []);

  // Sync rightSidebarWidth to localStorage (debounced)
  useEffect(() => {
    const timer = setTimeout(() => {
      localStorage.setItem('anti_right_sidebar_width', rightSidebarWidth.toString());
    }, 300);
    return () => clearTimeout(timer);
  }, [rightSidebarWidth]);

  // Load rightSidebarWidth and realtime_chat_history from server database on mount
  useEffect(() => {
    fetch(`${API_BASE}/api/options/right_sidebar_width`)
      .then(res => res.json())
      .then(data => {
        if (data && data.value) {
          const parsed = parseInt(data.value, 10);
          if (!isNaN(parsed) && parsed >= 200 && parsed <= window.innerWidth * 0.9) {
            setRightSidebarWidth(parsed);
            localStorage.setItem('anti_right_sidebar_width', parsed.toString());
          }
        }
      })
      .catch(err => console.warn('Failed to load right_sidebar_width from database:', err));

    fetch(`${API_BASE}/api/options/realtime_chat_history`)
      .then(res => res.json())
      .then(data => {
        if (data && data.value) {
          try {
            const parsed = JSON.parse(data.value);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setRealTimeChatHistory(parsed);
              localStorage.setItem('anti_realtime_chat_history', data.value);
            }
          } catch (e) {} // anti-lens: ok storage access fallback
        }
      })
      .catch(err => console.warn('Failed to load realtime_chat_history from database:', err));
  }, []);

  // Load preferred AI model, stage models & grading fallback policy on mount (Server DB authoritative)
  useEffect(() => {
    fetch(`${API_BASE}/api/preferred-model`)
      .then(res => {
        if (res.ok) return res.json();
        throw new Error('Network response not ok');
      })
      .then(data => {
        if (data && data.stageModels && typeof data.stageModels === 'object') {
          const syncedStages = { ...DEFAULT_STAGE_MODELS };
          for (const k of ['ppt', 'question', 'grading', 'tutor']) {
            if (data.stageModels[k] !== undefined) {
              syncedStages[k] = sanitizeSelectableModel(data.stageModels[k], DEFAULT_STAGE_MODELS[k]);
            }
          }
          stageModelsRef.current = syncedStages;
          setStageModels(syncedStages);
          localStorage.setItem('anti_stage_models', JSON.stringify(syncedStages));
          stickyGradingModelRef.current = { model: null, baseModel: null, expiresAt: 0 };

          const syncedTutor = syncedStages.tutor || sanitizeSelectableModel(data.model, DEFAULT_STAGE_MODELS.tutor);
          if (syncedTutor) {
            preferredModelRef.current = syncedTutor;
            setPreferredModel(syncedTutor);
            localStorage.setItem('anti_preferred_model', syncedTutor);
          }
        } else if (data && data.model) {
          const syncedModel = sanitizeSelectableModel(data.model, 'gemini-3.5-flash-lite');
          preferredModelRef.current = syncedModel;
          setPreferredModel(syncedModel);
          localStorage.setItem('anti_preferred_model', syncedModel);
        }

        if (data && typeof data.allowGradingFallback === 'boolean') {
          allowGradingFallbackRef.current = data.allowGradingFallback;
          setAllowGradingFallback(data.allowGradingFallback);
          localStorage.setItem('anti_grading_allow_fallback', String(data.allowGradingFallback));
        }
      })
      .catch(err => {
        console.warn('Failed to load preferred model from server, using local fallback:', err);
      });
  }, []);

  // Load lockscreen_quiz_enabled from server database on mount
  useEffect(() => {
    fetch(`${API_BASE}/api/options/lockscreen_quiz_enabled`)
      .then(res => res.json())
      .then(data => {
        if (data && data.value !== null) {
          const serverVal = data.value === 'true' || data.value === true;
          setIsLockscreenQuizEnabled(serverVal);
          localStorage.setItem('anti_lockscreen_quiz_enabled', String(serverVal));
          
          if (serverVal) {
            fetchLockscreenQuestion();
          }
        }
      })
      .catch(err => console.warn('Failed to load lockscreen_quiz_enabled from database:', err));
  }, []);

  // --- Formula Adjust States & Context Registration ---

  const selectedTopicRefForFormula = useRef(null);
  selectedTopicRefForFormula.current = selectedTopic;

  const selectedTopicRef = useRef(null);
  selectedTopicRef.current = selectedTopic;

  const examTopicRefForFormula = useRef(null);
  examTopicRefForFormula.current = examTopic;

  useEffect(() => {
    if (showExam) {
      if (examQuestions && examQuestions.length > 0) {
        if (!focusedQuestion || !examQuestions.some(eq => eq.question === focusedQuestion.question)) {
          setFocusedQuestion(examQuestions[0]);
        }
      }
    } else {
      if (aiQuestions && aiQuestions.length > 0) {
        if (!focusedQuestion || !aiQuestions.some(aq => aq.question === focusedQuestion.question)) {
          setFocusedQuestion(aiQuestions[0]);
        }
      }
    }
  }, [aiQuestions, examQuestions, showExam, focusedQuestion]);


useEffect(() => {
    window.__handleFormulaConfirmRequest = (math, fullText, source) => {
      window.__isFormulaConfirmOpen = true; // Set synchronously to prevent race condition
      let contextText = fullText || "";
      const selTopic = selectedTopicRefForFormula.current;
      const exTopic = examTopicRefForFormula.current;
      
      if (selTopic && selTopic.title) {
        contextText = `[현재 학습 중인 토픽]: ${selTopic.title}\n\n${contextText}`;
      } else if (exTopic && exTopic.title) {
        contextText = `[현재 시험 중인 토픽]: ${exTopic.title}\n\n${contextText}`;
      }
      setFormulaConfirmTarget({ math, fullText: contextText, source: source || 'main' });
    };
    const extractCleanThTitle = (th) => {
      if (!th) return '';
      const clone = th.cloneNode(true);
      clone.querySelectorAll('.markdown-table-resize-handle').forEach(el => el.remove());
      const text = clone.textContent || clone.innerText || '';
      return text
        .replace(/<[^>]*>/g, '')
        .replace(/\$+/g, '')
        .replace(/\\(dfrac|frac|cdot|sqrt|left|right|text|mathrm)/g, '')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    };

    const tableWidthManager = createTableColumnWidthManager();

    window.__saveTableColumnWidths = tableWidthManager.saveTableColumnWidths;
    window.__restoreAllTableColumnWidths = tableWidthManager.scheduleRestore;

    // Auto trigger table column width restoration on initial load & refresh
    if (window.__restoreAllTableColumnWidths) {
      window.__restoreAllTableColumnWidths(document);
    }

    // Global double click handler for column 1 or column 2 headers
    window.__handleTableColumnDoubleClick = (e, handleOrTh, colIdx) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      const th = (handleOrTh && handleOrTh.closest) ? handleOrTh.closest('th') : handleOrTh;
      if (!th) return;
      const table = th.closest('table');
      if (!table) return;

      const allThs = Array.from(table.querySelectorAll('th'));
      const colCount = allThs.length;
      const MIN_WIDTH = 84;
      const colEls = Array.from(table.querySelectorAll('colgroup col'));
      const tableContainer = table.closest('.markdown-table-container') || table.parentElement;

      if (colIdx === 0) {
        // 1열(구분 열) 더블클릭 시: 1열의 현재 너비는 그대로 고정하고, 
        // 1열을 제외한 모든 나머지 열이 남은 화면 공간을 1:1로 완벽히 나누어 화면 너비(100%)를 가로 스크롤 없이 꽉 채움
        const containerWidth = tableContainer ? tableContainer.clientWidth : table.clientWidth;
        const col1Width = allThs[0].offsetWidth || MIN_WIDTH;
        
        allThs[0].style.setProperty('width', col1Width + 'px', 'important');
        allThs[0].style.setProperty('min-width', col1Width + 'px', 'important');
        allThs[0].style.setProperty('max-width', col1Width + 'px', 'important');

        const numRemainingCols = colCount - 1;
        if (numRemainingCols > 0) {
          const totalRemWidth = Math.max(MIN_WIDTH * numRemainingCols, containerWidth - col1Width - 4);
          const equalRemColWidth = Math.max(MIN_WIDTH, Math.floor(totalRemWidth / numRemainingCols));

          for (let i = 1; i < colCount; i++) {
            allThs[i].style.setProperty('width', equalRemColWidth + 'px', 'important');
            allThs[i].style.setProperty('min-width', MIN_WIDTH + 'px', 'important');
            allThs[i].style.setProperty('max-width', equalRemColWidth + 'px', 'important');
          }
        }

        table.style.setProperty('width', '100%', 'important');
        table.style.setProperty('min-width', '100%', 'important');
        table.style.setProperty('max-width', '100%', 'important');
        table.classList.remove('table-auto');
        table.classList.add('table-fixed');
        if (tableContainer) tableContainer.style.overflowX = 'hidden';
        
      } else {
        // 다른 열 더블클릭 시: 브라우저 고유의 table-auto 자동 맞춤으로 리셋!
        allThs.forEach((h, i) => {
          h.style.removeProperty('width');
          h.style.removeProperty('max-width');
          h.style.removeProperty('min-width');
          if (colEls[i]) {
            colEls[i].style.removeProperty('width');
            colEls[i].style.removeProperty('max-width');
          }
        });
        table.style.removeProperty('width');
        table.style.removeProperty('min-width');
        table.style.removeProperty('max-width');
        tableWidthManager.invalidateTableWidthMark(table);
        table.classList.remove('table-fixed');
        table.classList.add('table-auto');
        
        // 브라우저가 자동 배분한 후, 창 너비를 초과하는지 검사하여 너무 넓은 열을 비율에 맞춰 분배
        requestAnimationFrame(() => {
          if (!tableContainer) return;
          const containerWidth = tableContainer.clientWidth;
          
          let needsFixed = false;
          const naturalWidths = allThs.map(h => h.offsetWidth);
          const sumNatural = naturalWidths.reduce((a, b) => a + b, 0);

          // 1열 기준 5글자(약 90px), 나머지 열 10글자(약 170px) 기준 초과 여부 검사
          if (true) {
            needsFixed = true;
            
            // 1. 1열(구분 열) 처리: 최대 5글자(90px) 제한, 그 미만이면 타이트하게 유지
            const col0MaxPx = 90;
            const finalCol0Width = Math.min(naturalWidths[0], col0MaxPx);
            
            allThs[0].style.setProperty('width', finalCol0Width + 'px', 'important');
            allThs[0].style.setProperty('max-width', finalCol0Width + 'px', 'important');
            allThs[0].style.setProperty('min-width', finalCol0Width + 'px', 'important');

            // 2. 1열 이후 나머지 열들 비례 배분
            const numRemCols = colCount - 1;
            if (numRemCols > 0) {
              const maxRemBudgetPx = numRemCols * 170; // 열 개수 * 10글자 한도
              const availableRemWidth = containerWidth - finalCol0Width;
              
              // 모바일처럼 좁을 때는 한도(스크롤 허용)를 따르고, PC처럼 넓을 때는 화면을 꽉 채우도록 둘 중 큰 값을 예산으로 잡음
              const targetRemTotalPx = Math.max(maxRemBudgetPx, availableRemWidth);
              const sumRemNaturalWidths = naturalWidths.slice(1).reduce((sum, w) => sum + w, 0);
              
              for (let i = 1; i < colCount; i++) {
                let finalW = naturalWidths[i];
                if (sumRemNaturalWidths > targetRemTotalPx) {
                  // 한도(예: 40글자)를 초과할 경우에만 비율에 맞춰 예산 분배
                  finalW = (naturalWidths[i] / sumRemNaturalWidths) * targetRemTotalPx;
                }
                
                // 너무 작아지지 않도록 최소 너비 보장
                finalW = Math.max(MIN_WIDTH, finalW);

                allThs[i].style.setProperty('width', finalW + 'px', 'important');
                allThs[i].style.setProperty('max-width', finalW + 'px', 'important');
                allThs[i].style.setProperty('min-width', MIN_WIDTH + 'px', 'important');
              }
            }

            // 하나라도 초과한 열이 있어서 제한을 걸었다면 table-fixed로 고정하여 레이아웃을 엄격하게 적용
            table.classList.remove('table-auto');
            table.classList.add('table-fixed');
            table.style.setProperty('min-width', '100%', 'important');
            table.style.setProperty('max-width', 'none', 'important');
          }
        });

        if (tableContainer) tableContainer.style.overflowX = 'auto';
      }

      if (window.__saveTableColumnWidths) window.__saveTableColumnWidths(table);
    };

    // Global column resize handler for markdown tables with robust mobile touch support
    let lastHandleTouchTime = 0;
    let lastTouchColIdx = null;

    window.__startMarkdownTableResize = (e, handleEl, colIdx, isTouch) => {
      if (isTouch) {
        if (e.cancelable) e.preventDefault();
      } else {
        e.preventDefault();
      }
      e.stopPropagation();

      const now = Date.now();
      // Handle mobile double-tap detection for column 2 equalization (Rule 1)
      if (isTouch && lastTouchColIdx === colIdx && (now - lastHandleTouchTime < 350)) {
        lastHandleTouchTime = 0;
        lastTouchColIdx = null;
        if (window.__handleTableColumnDoubleClick) {
          window.__handleTableColumnDoubleClick(e, handleEl, colIdx);
        }
        return;
      }
      if (isTouch) {
        lastHandleTouchTime = now;
        lastTouchColIdx = colIdx;
      }
      
      const touch = isTouch ? (e.touches && (e.touches[0] || e.changedTouches[0])) : e;
      if (!touch) return;
      const startX = touch.clientX;
      
      const th = (handleEl && handleEl.closest) ? handleEl.closest('th') : handleEl;
      if (!th) return;
      const tr = th.closest('tr');
      if (!tr) return;
      const table = th.closest('table');
      if (!table) return;

      const ownerWin = (handleEl && handleEl.ownerDocument && handleEl.ownerDocument.defaultView) || window;
      const ownerDoc = ownerWin.document;

      const allThs = Array.from(tr.querySelectorAll('th'));
      const colCount = allThs.length;
      const MIN_WIDTH = 84; // 7글자 기준 최소 너비 (84px)

      const thStartWidths = allThs.map(h => h.offsetWidth);
      const th1StartWidth = thStartWidths[0] || allThs[0].offsetWidth;
      const targetStartWidth = (allThs[colIdx]) ? thStartWidths[colIdx] : th.offsetWidth;
      
      const tableContainer = table.closest('.markdown-table-container') || table.parentElement;
      const containerWidth = tableContainer ? tableContainer.clientWidth : table.clientWidth;

      if (isTouch && tableContainer) {
        tableContainer.style.overflowX = 'hidden';
        tableContainer.style.touchAction = 'none';
        ownerDoc.body.style.touchAction = 'none';
        ownerDoc.body.style.userSelect = 'none';
        ownerDoc.body.style.webkitUserSelect = 'none';
      }

      // 만약 표가 아직 브라우저 자동 맞춤(table-auto) 상태라면 현재 브라우저가 산출한 너비를 픽셀로 고정(table-fixed)하여 수동 드래그가 정상 작동하도록 함
      if (table.classList.contains('table-auto')) {
        const currentWidths = allThs.map(h => h.offsetWidth);
        allThs.forEach((h, i) => {
          const cw = currentWidths[i] || MIN_WIDTH;
          h.style.setProperty('width', cw + 'px', 'important');
          h.style.setProperty('min-width', Math.min(cw, MIN_WIDTH) + 'px', 'important');
          h.style.setProperty('max-width', 'none', 'important');
        });
        table.style.setProperty('width', table.offsetWidth + 'px', 'important');
        table.style.setProperty('min-width', table.offsetWidth + 'px', 'important');
        table.classList.remove('table-auto');
        table.classList.add('table-fixed');
      }

      const doResize = (ev) => {
        if (isTouch) {
          if (ev.cancelable) ev.preventDefault();
          ev.stopPropagation();
        }
        const t = isTouch ? (ev.touches && (ev.touches[0] || ev.changedTouches[0])) : ev;
        if (!t) return;
        const deltaX = t.clientX - startX;
        
        // 모든 열이 독립적으로 자유롭게 이동하며, 너비 조절 시 표 전체 너비가 가로 스크롤과 함께 자유롭게 확장됩니다.
        const targetStartWidth = thStartWidths[colIdx] || (allThs[colIdx] ? allThs[colIdx].offsetWidth : MIN_WIDTH);
        const newWidth = Math.max(MIN_WIDTH, targetStartWidth + deltaX);
        let totalTableWidth = 0;

        allThs.forEach((h, i) => {
          const w = (i === colIdx) ? newWidth : (thStartWidths[i] || MIN_WIDTH);
          h.style.setProperty('width', w + 'px', 'important');
          h.style.setProperty('min-width', w + 'px', 'important');
          h.style.setProperty('max-width', w + 'px', 'important');
          totalTableWidth += w;
        });

        table.style.setProperty('width', totalTableWidth + 'px', 'important');
        table.style.setProperty('min-width', totalTableWidth + 'px', 'important');
        table.style.setProperty('max-width', 'none', 'important');
        if (tableContainer) tableContainer.style.overflowX = 'auto';
      };
      
      const stopResize = (ev) => {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        
        if (isTouch && tableContainer) {
          tableContainer.style.overflowX = '';
          tableContainer.style.touchAction = '';
          ownerDoc.body.style.touchAction = '';
          ownerDoc.body.style.userSelect = '';
          ownerDoc.body.style.webkitUserSelect = '';
        }
        if (isTouch) {
          ownerWin.removeEventListener('touchmove', doResize);
          ownerWin.removeEventListener('touchend', stopResize);
          ownerWin.removeEventListener('touchcancel', stopResize);
        } else {
          ownerWin.removeEventListener('mousemove', doResize);
          ownerWin.removeEventListener('mouseup', stopResize);
        }

        if (window.__saveTableColumnWidths) window.__saveTableColumnWidths(table);
      };
      
      if (isTouch) {
        ownerWin.addEventListener('touchmove', doResize, { passive: false });
        ownerWin.addEventListener('touchend', stopResize);
        ownerWin.addEventListener('touchcancel', stopResize);
      } else {
        ownerWin.addEventListener('mousemove', doResize);
        ownerWin.addEventListener('mouseup', stopResize);
      }
    };

    return () => {
      tableWidthManager.dispose();
      delete window.__handleFormulaConfirmRequest;
      delete window.__hideSelectionPopup;
      delete window.__handleTableColumnDoubleClick;
      delete window.__startMarkdownTableResize;
    };
  }, []);

  // Save sidebar width to server database when resizing stops
  const prevIsResizing = useRef(false);
  useEffect(() => {
    if (prevIsResizing.current && !isResizing) {
      fetch(`${API_BASE}/api/options/right_sidebar_width`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: rightSidebarWidth.toString() })
      }).catch(err => console.warn('Failed to save right_sidebar_width to database:', err));
    }
    prevIsResizing.current = isResizing;
  }, [isResizing, rightSidebarWidth]);

  const startResize = useCallback((e) => {
    // If it's a mouse event and click targets a button, do not resize.
    // But for touch events, allow dragging even if it started on a button (like the capsule scroll buttons)
    // because touch targets are imprecise and fingers may overlap buttons.
    const isTouchEvent = e.type.startsWith('touch');
    if (!isTouchEvent && e.target.closest('button')) return;
    
    if (isTouchEvent) {
      // Don't call preventDefault immediately on touchstart for buttons
      // so their standard tap behavior (click) remains functional.
      if (!e.target.closest('button') && e.cancelable) {
        e.preventDefault();
      }
    } else {
      e.preventDefault();
    }
    setIsResizing(true);
  }, []);

  useEffect(() => {
    if (!isResizing) {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      return;
    }

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    let rafId = null;

    const handleMouseMove = (e) => {
      // Prevent browser default panning/scrolling while dragging to resize
      if (e.cancelable) {
        e.preventDefault();
      }
      const clientX = e.clientX !== undefined ? e.clientX : (e.touches && e.touches[0] ? e.touches[0].clientX : null);
      if (clientX === null) return;
      const newWidth = window.innerWidth - clientX - 25;
      const minWidth = 250;
      const maxWidth = window.innerWidth * 0.7;
      const clampedWidth = Math.max(minWidth, Math.min(maxWidth, newWidth));
      
      latestRightSidebarWidthRef.current = clampedWidth;

      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        document.documentElement.style.setProperty('--right-sidebar-width', `${clampedWidth}px`);
      });
    };

    const handleMouseUp = () => {
      if (rafId) cancelAnimationFrame(rafId);
      setIsResizing(false);
      if (latestRightSidebarWidthRef.current !== null) {
        setRightSidebarWidth(latestRightSidebarWidthRef.current);
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('touchmove', handleMouseMove, { passive: false });
    window.addEventListener('touchend', handleMouseUp);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('touchmove', handleMouseMove);
      window.removeEventListener('touchend', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isResizing]);
  const [regeneratingExam, setRegeneratingExam] = useState({});
  // Question adjustment (AI 피드백) states
  const [adjustingInputKey, setAdjustingInputKey] = useState(null);
  const [adjustingText, setAdjustingText] = useState({});
  const [adjustingLoading, setAdjustingLoading] = useState({});
  const [activeTutorInputKey, setActiveTutorInputKey] = useState(null);
  const [tutorInputText, setTutorInputText] = useState({});
  const [tutorAnswers, setTutorAnswers] = useState({});
  const [tutorCollapsed, setTutorCollapsed] = useState({});

  // ── State-tracking Refs to prevent React stale closures in debounced syncs ──
  const selectedAnswersRef = useRef({});
  selectedAnswersRef.current = selectedAnswers;

  const revealedQuestionsRef = useRef({});
  revealedQuestionsRef.current = revealedQuestions;

  tableGradingResultsRef.current = tableGradingResults;

  const chatHistoryRef = useRef([]);
  chatHistoryRef.current = chatHistory;

  const tutorAnswersRef = useRef({});
  tutorAnswersRef.current = tutorAnswers;

  const tutorInputTextRef = useRef({});
  tutorInputTextRef.current = tutorInputText;

  const examQuestionsRef = useRef([]);
  examQuestionsRef.current = examQuestions;

  const examRevealedRef = useRef({});
  examRevealedRef.current = examRevealed;

  const examAnswersRef = useRef({});
  examAnswersRef.current = examAnswers;

  examTableGradingResultsRef.current = examTableGradingResults;

  // Formula mode states
  const [showFormulaExam, setShowFormulaExam] = useState(() => localStorage.getItem('anti_show_formula_exam') === 'true');
  // Synchronously update mixed review active flag for LatexRenderer outer scope
  window.__isMixedReviewActive = !!(selectedTopic?.id && typeof selectedTopic.id === 'string' && selectedTopic.id.startsWith('mixed_') && !showFormulaExam);
  
  const showTheoryExam = false;
  const setShowTheoryExam = () => {};
  const [formulaMobileTab, setFormulaMobileTab] = useState('list');
  const [formulaQuizQuestions, setFormulaQuizQuestions] = useState([]);
  const formulaSplitContainerRef = useRef(null);
  const [reviewMobileTab, setReviewMobileTab] = useState('list');
  const [examMobileTab, setExamMobileTab] = useState('list');
  const reviewSplitContainerRef = useRef(null);
  const examSplitContainerRef = useRef(null);
  const [formulaQuestions, setFormulaQuestions] = useState([]);
  const [editingTipIdx, setEditingTipIdx] = useState(null);
  const [editingTipText, setEditingTipText] = useState('');
  const [loadingFormula, setLoadingFormula] = useState(false);
  const [formulaSubTab, setFormulaSubTab] = useState(() => localStorage.getItem('anti_formula_subtab') || 'formula');
  const [formulaTables, setFormulaTables] = useState([]);
  const [loadingFormulaTables, setLoadingFormulaTables] = useState(false);
  const [tableConfirmTarget, setTableConfirmTarget] = useState(null);
  const [acronymConfirmTarget, setAcronymConfirmTarget] = useState(null);
  const [exportAddedTarget, setExportAddedTarget] = useState(null);
  const [showAcronymPromptModal, setShowAcronymPromptModal] = useState(false);
  const [acronymPromptTopic, setAcronymPromptTopic] = useState('');
  const [acronymPromptImage, setAcronymPromptImage] = useState(null);
  const [acronymPromptCount, setAcronymPromptCount] = useState('4');
  const [acronymRecommendations, setAcronymRecommendations] = useState([]);
  const [isAcronymRecommending, setIsAcronymRecommending] = useState(false);
  const [showOverviewPromptModal, setShowOverviewPromptModal] = useState(false);
  const [overviewPromptTopic, setOverviewPromptTopic] = useState('');
  const [overviewRecommendations, setOverviewRecommendations] = useState([]);
  const [isOverviewRecommending, setIsOverviewRecommending] = useState(false);
  const [formulaOverviews, setFormulaOverviews] = useState([]);
  const [loadingFormulaOverviews, setLoadingFormulaOverviews] = useState(false);
  const [formulaImages, setFormulaImages] = useState([]);
  const [loadingFormulaImages, setLoadingFormulaImages] = useState(false);
  const [editingOverviewId, setEditingOverviewId] = useState(null);
  const [editingOverviewText, setEditingOverviewText] = useState('');
  const [expandedOverviewIds, setExpandedOverviewIds] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_expanded_overview_ids');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });
  const [editingTableIdx, setEditingTableIdx] = useState(null);
  const [editingTableText, setEditingTableText] = useState('');
  const [expandedTableIds, setExpandedTableIds] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_expanded_table_ids');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });
  const [lockedTableIds, setLockedTableIds] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_locked_table_ids');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });
  const [lockedAcronymIds, setLockedAcronymIds] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_locked_acronym_ids');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });
  const [lockedOverviewIds, setLockedOverviewIds] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_locked_overview_ids');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });
  const [activeEditCell, setActiveEditCell] = useState(null); // { tableId, type: 'header'|'cell', colIdx, rIdx }
  const [tableRegeneratingIds, setTableRegeneratingIds] = useState({}); // { [tableId]: boolean }
  const [activeEditAcronymCell, setActiveEditAcronymCell] = useState(null); // { acronymId, rIdx, type: 'acronym'|'combined' }
  const [editingAcronymValue, setEditingAcronymValue] = useState('');
  const [editingCellValue, setEditingCellValue] = useState('');
  const [formulaAcronyms, setFormulaAcronyms] = useState([]);
  const [loadingFormulaAcronyms, setLoadingFormulaAcronyms] = useState(false);
  const [acronymModeActive, setAcronymModeActive] = useState(false);
  const [editingAcronymId, setEditingAcronymId] = useState(null);
  const [editingAcronymText, setEditingAcronymText] = useState('');
  const [acronymKeywordInputs, setAcronymKeywordInputs] = useState({});
  const [acronymKeywordIndices, setAcronymKeywordIndices] = useState({});
  const [expandedAcronymIds, setExpandedAcronymIds] = useState({});

const syncQuestionsWithAcronyms = (questions, formulaAcronyms) => {
  if (!questions || questions.length === 0) return { updated: questions, changed: false };
  
  let changed = false;
  const cleanTitle = (ac) => (ac.title || '').trim().toLowerCase().replace(/\s+/g, '');
  const getKeywords = (str) => {
    return (str || '').toLowerCase()
      .replace(/[^a-z0-9가-힣\s]/g, '')
      .split(/\s+/)
      .filter(w => w.length > 1);
  };

  const updated = questions.map((q) => {
    if (q.type === '주관식 (앞글자)' || q.mixedType === 'acronym') {
      let matchedCard = null;
      
      // 1. Try exact ID matching first
      matchedCard = formulaAcronyms.find(ac => 
        (q.originalId && String(ac.id) === String(q.originalId)) || 
        (q.topic_id && String(ac.id) === String(q.topic_id))
      );
      
      // 2. If not found, try text/title matching
      if (!matchedCard) {
        const cleanQ = (q.question || '').trim().toLowerCase().replace(/\s+/g, '');
        
        // Try exact title matching
        matchedCard = formulaAcronyms.find(ac => cleanTitle(ac) === cleanQ);
        
        // Try substring containment matching
        if (!matchedCard && cleanQ) {
          matchedCard = formulaAcronyms.find(ac => {
            const ct = cleanTitle(ac);
            return ct && (ct.includes(cleanQ) || cleanQ.includes(ct));
          });
        }
        
        // Try keyword overlap matching
        if (!matchedCard) {
          let bestScore = -1;
          let bestCard = null;
          const qKws = getKeywords(q.question);
          
          if (qKws.length > 0) {
            formulaAcronyms.forEach(ac => {
              const acKws = getKeywords(ac.title);
              if (acKws.length === 0) return;
              
              let matches = 0;
              qKws.forEach(qw => {
                if (acKws.some(aw => aw.includes(qw) || qw.includes(aw))) {
                  matches++;
                }
              });
              const score = matches / Math.min(qKws.length, acKws.length);
              if (score > bestScore) {
                bestScore = score;
                bestCard = ac;
              }
            });
            
            if (bestCard && bestScore >= 0.3) {
              matchedCard = bestCard;
            }
          }
        }
      }

      if (matchedCard) {
        const parsed = parseAcronymContent(matchedCard.content);
        const acronymChanged = q.acronym !== parsed.acronym;
        const sentenceChanged = q.sentence !== parsed.sentence;
        const rowsChanged = JSON.stringify(q.correctRows) !== JSON.stringify(parsed.rows);

        if (acronymChanged || sentenceChanged || rowsChanged) {
          changed = true;
          const blankRows = parsed.rows.map(() => ['', '']);
          return {
            ...q,
            acronym: parsed.acronym,
            sentence: parsed.sentence,
            correctRows: parsed.rows,
            tableData: {
              headers: ['두', '내용 (암기단어 : 설명)'],
              rows: blankRows
            },
            explanation: matchedCard.content
          };
        }
      }
    }
    return q;
  });

  return { updated, changed };
};

  useEffect(() => {
    if (!formulaAcronyms || formulaAcronyms.length === 0) return;

    const { updated: updatedAi, changed: aiChanged } = syncQuestionsWithAcronyms(aiQuestions, formulaAcronyms);
    if (aiChanged) {
      _setAiQuestions(updatedAi);
    }

    const { updated: updatedExam, changed: examChanged } = syncQuestionsWithAcronyms(examQuestions, formulaAcronyms);
    if (examChanged) {
      setExamQuestions(updatedExam);
    }
  }, [formulaAcronyms, aiQuestions, examQuestions]);
  const [formulaRevealed, setFormulaRevealed] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_formula_revealed');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });
  const [formulaSearchQuery, setFormulaSearchQuery] = useState('');
  const formulaBodyRef = useRef(null);
  const savedFormulaScroll = useRef(0);
  
  // Option Explanations State for Multiple Choice Option Analysis (Separated for Review and Exam)
  const [reviewOptionExplanations, setReviewOptionExplanations] = useState({});
  const [examOptionExplanations, setExamOptionExplanations] = useState({});

  // Hidden Weak-Point Bonus topic IDs (Client hide-on-complete state)
  const [hiddenBonusTopicIds, setHiddenBonusTopicIds] = useState([]);
  const [loadingWeakPoints, setLoadingWeakPoints] = useState(false);

  // Answersheet study modal states
  const [showAnswerSheet, setShowAnswerSheet] = useState(() => localStorage.getItem('anti_show_answersheet') === 'true');
  const [answersheetQuestions, setAnswersheetQuestions] = useState([]);
  const [loadingAnswersheet, setLoadingAnswersheet] = useState(false);
  const [answersheetRevealed, setAnswersheetRevealed] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_answersheet_revealed');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });
  const [answersheetSearchQuery, setAnswersheetSearchQuery] = useState('');
  const [uploadingAnswersheetPdf, setUploadingAnswersheetPdf] = useState(false);
  const [editingAnswersheetIdx, setEditingAnswersheetIdx] = useState(null);
  const [editAnswersheetTitle, setEditAnswersheetTitle] = useState('');
  const [answersheetInputRevealed, setAnswersheetInputRevealed] = useState({});
  const [answersheetMobileTab, setAnswersheetMobileTab] = useState('list');
  const [answersheetDragActive, setAnswersheetDragActive] = useState(false);
  const [answersheetFile, setAnswersheetFile] = useState(null);
  const answersheetTextareaRef = useRef(null);
  const answersheetFileInputRef = useRef(null);

  // Answersheet refs
  const latestAnswersheetQuestionsRef = useRef([]);
  const answersheetSplitContainerRef = useRef(null);
  const answersheetBodyRef = useRef(null);
  const savedAnswersheetScroll = useRef(0);

  // Close floating calculator auto-toggle is now handled via visibility hiding rather than unmounting

  useEffect(() => {
    window.currentStudyData = {
      overviews: formulaOverviews,
      tables: formulaTables,
      acronyms: formulaAcronyms,
      questions: formulaQuestions
    };
  }, [formulaOverviews, formulaTables, formulaAcronyms, formulaQuestions]);

  const restoreQuestionImages = (questionsList) => {
    if (!Array.isArray(questionsList)) return [];
    const currentFormulaImages = formulaImages || [];
    
    return questionsList.map(q => {
      if (q && q.originalId && (q.subtype === '그림' || q.type === '주관식 (그림)' || q.mixedType === 'image')) {
        const cleanId = String(q.originalId).replace(/\$/g, '').trim();
        const origImg = currentFormulaImages.find(img => img.id === cleanId);
        if (origImg) {
          const imgs = origImg.base64Images || (origImg.base64Image ? [origImg.base64Image] : []);
          if (imgs.length > 0) {
            return {
              ...q,
              originalId: cleanId,
              imageSrc: imgs[0],
              imageSrcs: imgs
            };
          }
        }
      }
      return q;
    });
  };

  const setAiQuestions = (val) => {
    const patchFlowchartQuestions = (questionsList) => {
      if (!Array.isArray(questionsList)) return questionsList;
      return questionsList.map(q => {
        if (!q || !q.question) return q;
        let qText = q.question;
        
        // [🚨 아스키 흐름도 백틱 코드블록 동적 감싸기 보정 🚨]
        const isFlowchartRaw = qText.includes('┌') && (qText.includes('│') || qText.includes('┃')) && !qText.includes('```');
        if (isFlowchartRaw) {
          const flowIndex = qText.indexOf('┌');
          if (flowIndex !== -1) {
            const before = qText.substring(0, flowIndex);
            const flowBody = qText.substring(flowIndex);
            qText = `${before}\n\`\`\`\n${flowBody}\n\`\`\``;
            q = { ...q, question: qText };
          }
        }

        const isFlowchart = qText.includes('┌──') || qText.includes('▼') || qText.includes('플로우차트') || qText.includes('흐름도');
        
        if (isFlowchart) {
          let patchedQ = q;
          
          if (qText.includes('다음 흐름도')) {
            let title = '';
            const bracketMatch = qText.match(/\[([^\]]+)\]/);
            if (bracketMatch) {
              title = bracketMatch[1].trim();
            }
            if (!title && q.concept) {
              title = q.concept;
            }
            if (title) {
              const patchedText = qText.replace('다음 흐름도', `다음 [${title}] 흐름도`);
              patchedQ = { ...patchedQ, question: patchedText };
            }
          }
          
          const boxCount = (patchedQ.question.match(/┌/g) || []).length;
          if (boxCount === 3) {
            const ansE = patchedQ.answers?.INPUT_5 || '';
            const ansF = patchedQ.answers?.INPUT_6 || '';
            
            if (ansE || ansF) {
              let restoredQuestion = patchedQ.question;
              restoredQuestion = restoredQuestion
                .replace(/\[\s*\(E\)\s*\]/g, `[ ${ansE} ]`)
                .replace(/\[\s*\(E\) 입력\s*\]/g, `[ ${ansE} ]`)
                .replace(/\(\s*E\s*\)/g, ansE)
                .replace(/-\s*\(F\)/g, `- ${ansF}`)
                .replace(/-\s*\(F\) 입력/g, `- ${ansF}`)
                .replace(/\(\s*F\s*\)/g, ansF);
                
              const newAnswers = { ...patchedQ.answers };
              delete newAnswers.INPUT_5;
              delete newAnswers.INPUT_6;
              
              const newRows = patchedQ.tableData?.rows 
                ? patchedQ.tableData.rows.filter(row => row[0] !== '(E)' && row[0] !== '(F)') 
                : [];
                
              const newTableData = {
                ...patchedQ.tableData,
                rows: newRows
              };
              
              patchedQ = {
                ...patchedQ,
                question: restoredQuestion,
                answers: newAnswers,
                tableData: newTableData
              };
            }
          }
          
          return patchedQ;
        }
        return q;
      });
    };

    const swapFlowchartToSeventh = (questions) => {
      if (!Array.isArray(questions) || questions.length < 7) {
        return questions;
      }
      
      const isMixed = questions.some(q => q.id && String(q.id).startsWith('mixed_q_'));
      if (isMixed) {
        return questions;
      }
      
      const flowchartIdx = questions.findIndex(q => {
        const qText = q.question || '';
        return qText.includes('┌──') || qText.includes('▼') || qText.includes('플로우차트') || qText.includes('흐름도');
      });

      if (flowchartIdx !== -1 && flowchartIdx !== 6) {
        console.log(`[SwapFlowchart] Swapping flowchart question from index ${flowchartIdx} to index 6 (7th question)`);
        const copy = [...questions];
        const temp = copy[6];
        copy[6] = copy[flowchartIdx];
        copy[flowchartIdx] = temp;
        return copy;
      }
      return questions;
    };

    if (typeof val === 'function') {
      _setAiQuestions(prev => {
        const computed = val(prev);
        const patched = patchFlowchartQuestions(computed);
        const restored = restoreQuestionImages(patched);
        return swapFlowchartToSeventh(restored);
      });
    } else {
      const patched = patchFlowchartQuestions(val);
      const restored = restoreQuestionImages(patched);
      _setAiQuestions(swapFlowchartToSeventh(restored));
    }
  };

  // 1) Load Selected Formula Index and Mobile Tab when selectedTopic changes
  useEffect(() => {
    const topicKey = selectedTopic?.id || 'default';
    
    // Load Selected Formula Index
    const idxKey = `anti_selected_formula_idx_${topicKey}`;
    const savedIdx = localStorage.getItem(idxKey);
    if (savedIdx !== null) {
      const parsedIdx = parseInt(savedIdx, 10);
      if (!isNaN(parsedIdx)) {
        setSelectedFormulaIdx(parsedIdx);
      } else {
        setSelectedFormulaIdx(-1);
      }
    } else {
      setSelectedFormulaIdx(-1);
    }

    // Load Mobile Tab
    const tabKey = `anti_formula_mobile_tab_${topicKey}`;
    const savedTab = localStorage.getItem(tabKey);
    if (savedTab) {
      setFormulaMobileTab(savedTab);
    } else {
      setFormulaMobileTab('list');
    }
  }, [selectedTopic?.id]);

  // 2) Load Chat History when selectedTopic or selectedFormulaIdx changes
  useEffect(() => {
    const topicKey = selectedTopic?.id || 'default';
    const suffix = selectedFormulaIdx === -1 ? 'general' : selectedFormulaIdx;
    const chatKey = `anti_formula_chat_history_${topicKey}_${suffix}`;
    const savedChat = localStorage.getItem(chatKey);
    if (savedChat) {
      try {
        const parsed = JSON.parse(savedChat);
        if (Array.isArray(parsed)) {
          setFormulaChatHistory(parsed);
        } else {
          setFormulaChatHistory([]);
        }
      } catch (e) {
        setFormulaChatHistory([]);
      }
    } else {
      setFormulaChatHistory([]);
    }
  }, [selectedTopic?.id, selectedFormulaIdx]);

  const saveFormulaChatHistory = (historyOrFn) => {
    setFormulaChatHistory(prev => {
      const next = typeof historyOrFn === 'function' ? historyOrFn(prev) : historyOrFn;
      const nextArray = Array.isArray(next) ? next : [];
      const suffix = selectedFormulaIdx === -1 ? 'general' : selectedFormulaIdx;
      const key = `anti_formula_chat_history_${selectedTopic?.id || 'default'}_${suffix}`;
      localStorage.setItem(key, JSON.stringify(nextArray));
      return nextArray;
    });
  };

  // Save selectedFormulaIdx when it changes
  useEffect(() => {
    const key = `anti_selected_formula_idx_${selectedTopic?.id || 'default'}`;
    localStorage.setItem(key, String(selectedFormulaIdx));
  }, [selectedFormulaIdx, selectedTopic?.id]);

  const isDragPopupAllowed = !!(selectedTopic || showExam || showFormulaExam || showTheoryExam || showAnswerSheet || isRealTimeTutorOpen);
  const isDragPopupAllowedRef = useRef(isDragPopupAllowed);
  useEffect(() => {
    isDragPopupAllowedRef.current = isDragPopupAllowed;
  }, [isDragPopupAllowed]);

  // Save formulaMobileTab when it changes
  useEffect(() => {
    const key = `anti_formula_mobile_tab_${selectedTopic?.id || 'default'}`;
    localStorage.setItem(key, formulaMobileTab);
  }, [formulaMobileTab, selectedTopic?.id]);

  // Screen classification state
  const [isLandscape, setIsLandscape] = useState(() => window.innerWidth > window.innerHeight);
  const [isMobileLandscape, setIsMobileLandscape] = useState(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    return w > h && h <= 550;
  });
  // Desktop view state (width >= 768px with height > 550px)
  const [isDesktop, setIsDesktop] = useState(() => window.innerWidth >= 768 && window.innerHeight > 550);
  const [isCover, setIsCover] = useState(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    return h > 0 && w > 0 && (h / w < 1.5);
  });

  // Tablet auto-hide left nav panel
  // On tablets (768px ~ 1366px, portrait/landscape with height > 600px), the nav auto-hides.
  // Swiping right from the left edge (x < 40px) reveals it for 2 seconds then hides again.
  const isTablet = window.innerWidth >= 768 && window.innerWidth <= 1400 && window.innerHeight > 600;
  const [tabletNavHidden, setTabletNavHidden] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_desktop_nav_open');
      if (saved !== null) return saved !== 'true';
    } catch (e) {} // anti-lens: ok storage access fallback
    return isTablet;
  });
  const tabletNavTimerRef = useRef(null);
  const tabletSwipeStartRef = useRef({ x: 0, y: 0, active: false });

  // PC / Desktop Nav panel collapse & expand state
  // Defaults to expanded (true) so clicking buttons (공식, 표, 앞글자, 개요 등) never causes the sidebar to automatically hide.
  // The user can freely collapse or expand the sidebar at any time via the toggle buttons.
  // Persisted in localStorage so closing and reopening the window strictly preserves the user's hidden/open preference.
  const [desktopNavOpen, setDesktopNavOpen] = useState(() => {
    try {
      const saved = localStorage.getItem('anti_desktop_nav_open');
      if (saved !== null) return saved === 'true';
    } catch (e) {} // anti-lens: ok storage access fallback
    return !isTablet;
  });

  // Check if current screen qualifies as tablet (recalculated when window resizes)
  const isTabletScreen = isDesktop && window.innerWidth <= 1400;

  // Show nav for 2.5s on swipe from left edge
  const showTabletNavBriefly = useCallback(() => {
    if (tabletNavTimerRef.current) clearTimeout(tabletNavTimerRef.current);
    setTabletNavHidden(false);
    tabletNavTimerRef.current = setTimeout(() => {
      setTabletNavHidden(true);
    }, 2500);
  }, []);

  // Global touch handler for tablet left-edge swipe detection
  useEffect(() => {
    const handleTouchStart = (e) => {
      if (!isTabletScreen) return;
      const touch = e.touches[0];
      if (touch.clientX <= 40) {
        tabletSwipeStartRef.current = { x: touch.clientX, y: touch.clientY, active: true };
      } else {
        tabletSwipeStartRef.current = { x: 0, y: 0, active: false };
      }
    };
    const handleTouchEnd = (e) => {
      if (!isTabletScreen || !tabletSwipeStartRef.current.active) return;
      const touch = e.changedTouches[0];
      const diffX = touch.clientX - tabletSwipeStartRef.current.x;
      const diffY = touch.clientY - tabletSwipeStartRef.current.y;
      // Right swipe: at least 50px horizontal, dominant over vertical
      if (diffX >= 50 && Math.abs(diffX) > Math.abs(diffY) * 1.2) {
        showTabletNavBriefly();
      }
      tabletSwipeStartRef.current.active = false;
    };
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [isTabletScreen, showTabletNavBriefly]);

  // 태블릿 화면에서만 모달 진입 시 네비게이션 자동 숨김 (모달 종료 시 사용자의 저장된 설정 복원)
  useEffect(() => {
    const hasModal = !!(selectedTopic || showExam || showFormulaExam || showTheoryExam || showAnswerSheet);
    if (hasModal && isTabletScreen) {
      setTabletNavHidden(true);
      if (tabletNavTimerRef.current) clearTimeout(tabletNavTimerRef.current);
    } else if (!hasModal && isTabletScreen) {
      try {
        const saved = localStorage.getItem('anti_desktop_nav_open');
        if (saved !== null) {
          setTabletNavHidden(saved !== 'true');
        }
      } catch (e) {} // anti-lens: ok storage access fallback
    }
  }, [selectedTopic, showExam, showFormulaExam, showTheoryExam, showAnswerSheet, isTabletScreen]);

  // 탭 변경, 문제 종료, 페이지 이동 시 플로팅된 표 닫기
  useEffect(() => {
    setFloatedTableId(null);
  }, [
    selectedTopic?.id,
    showExam,
    showFormulaExam,
    showTheoryExam,
    viewMode,
    reviewMobileTab,
    examMobileTab
  ]);

  // Sync tabletNavHidden when screen size changes
  useEffect(() => {
    const updateTabletState = () => {
      const tablet = window.innerWidth >= 768 && window.innerWidth <= 1400 && window.innerHeight > 600;
      if (!tablet) {
        if (tabletNavTimerRef.current) clearTimeout(tabletNavTimerRef.current);
        try {
          const saved = localStorage.getItem('anti_desktop_nav_open');
          if (saved !== null) {
            setTabletNavHidden(saved !== 'true');
            setDesktopNavOpen(saved === 'true');
            return;
          }
        } catch (e) {} // anti-lens: ok storage access fallback
        setTabletNavHidden(false);
        setDesktopNavOpen(true);
      }
    };
    window.addEventListener('resize', updateTabletState);
    return () => window.removeEventListener('resize', updateTabletState);
  }, []);


  // Touch swipe gesture handling for Galaxy Z Flip 6 cover screen and mobile portrait views

  const handleSwipeTouchStart = (e) => {
    // Disabled to prevent horizontal dragging/swiping on mobile
  };

  const handleSwipeTouchEnd = (e, currentTab, setTab) => {
    // Disabled to prevent horizontal dragging/swiping on mobile
  };

  // States and refs for modal pull-to-refresh
  const [formulaPull, setFormulaPull] = useState(0);
  const [formulaRefreshing, setFormulaRefreshing] = useState(false);
  const formulaTouchStartY = useRef(0);


  const [answersheetPull, setAnswersheetPull] = useState(0);
  const [answersheetRefreshing, setAnswersheetRefreshing] = useState(false);
  const answersheetTouchStartY = useRef(0);

  const [reviewPull, setReviewPull] = useState(0);
  const [reviewRefreshing, setReviewRefreshing] = useState(false);
  const reviewTouchStartY = useRef(0);

  const [examPull, setExamPull] = useState(0);
  const [examRefreshing, setExamRefreshing] = useState(false);
  const examTouchStartY = useRef(0);
// iOS 수평 드래그 차단용

  useEffect(() => {
    const handleResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const landscape = w > h;
      const mobileLandscape = landscape && h <= 550;
      const desktop = w >= 768 && h > 550;
      setIsLandscape(landscape);
      setIsMobileLandscape(mobileLandscape);
      setIsDesktop(desktop);
      setIsCover(h > 0 && w > 0 && (h / w < 1.5));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Mobile portrait fullscreen auto-request on user interaction (DISABLED to keep native status bar visible)
  useEffect(() => {
    // Fullscreen request is disabled so that the mobile device's native system status bar is not hidden.
  }, []);


// Mobile Back Button Interception logic to prevent accidental exit and close modals instead
  const activeModalRef = useRef(null);
  const wasModalOpenRef = useRef(false);
  const ignoreNextPopState = useRef(false);

  useEffect(() => {
    const isMobileDevice = window.innerWidth < 768;

    if (selectedTopic) {
      activeModalRef.current = 'review';
    } else if (showExam) {
      activeModalRef.current = 'exam';
    } else if (showFormulaExam) {
      activeModalRef.current = 'formula';
    } else if (showTheoryExam) {
      activeModalRef.current = 'theory';
    } else if (showAnswerSheet) {
      activeModalRef.current = 'answersheet';
    } else {
      activeModalRef.current = null;
    }

    const isCurrentlyOpen = activeModalRef.current !== null;

    if (isMobileDevice) {
      if (isCurrentlyOpen && !wasModalOpenRef.current) {
        // 모달이 닫혀있다가 처음 열리는 시점 -> history push
        window.history.pushState({ home: true, modalOpen: true }, "");
        console.log("[History] Push state for modal open");
      } else if (!isCurrentlyOpen && wasModalOpenRef.current) {
        // 모달이 열려있다가 UI 닫기 버튼 등으로 닫히는 시점 -> 히스토리 백을 해줘서 push된 모달 히스토리를 꺼냄
        const state = window.history.state;
        if (state && state.modalOpen) {
          ignoreNextPopState.current = true;
          window.history.back();
          console.log("[History] Back triggered for modal close via UI button");
        }
      }
    }
    
    wasModalOpenRef.current = isCurrentlyOpen;
  }, [selectedTopic, showExam, showFormulaExam, showTheoryExam, showAnswerSheet]);

  useEffect(() => {
    const handlePopState = (event) => {
      const isMobileDevice = window.innerWidth < 768;
      if (!isMobileDevice) return;

      if (ignoreNextPopState.current) {
        ignoreNextPopState.current = false;
        console.log("[History] Ignored popstate event because it was triggered by UI close");
        return;
      }

      if (activeModalRef.current) {
        // 뒤로가기를 눌러서 모달이 닫히는 경우
        if (activeModalRef.current === 'review') {
          forceSaveActiveSessions();
          setSelectedTopic(null);
        } else if (activeModalRef.current === 'exam') {
          forceSaveActiveSessions();
          setShowExam(false);
          localStorage.setItem('anti_show_exam', 'false');
        } else if (activeModalRef.current === 'formula') {
          setShowFormulaExam(false);
          localStorage.setItem('anti_show_formula_exam', 'false');
        } else if (activeModalRef.current === 'theory') {
          setShowTheoryExam(false);
          localStorage.setItem('anti_show_theory_exam', 'false');
        } else if (activeModalRef.current === 'answersheet') {
          setShowAnswerSheet(false);
          localStorage.setItem('anti_show_answersheet', 'false');
        }
        console.log("[History] Back button pressed, closed modal: " + activeModalRef.current);
      } else {
        // 메인 화면에서 뒤로가기 누른 경우 앱 종료 여부 팝업 출력
        if (window.confirm("앱을 끄시겠습니까?")) {
          window.close();
          window.location.href = "about:blank";
        } else {
          // 취소 시 다시 home 방어막 형성
          window.history.pushState({ home: true }, "");
        }
      }
    };

    // Push initial dummy state to block the first back exit
    window.history.pushState({ home: true }, "");
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  // Disable body scroll when any full-screen modal is open to eliminate the redundant far-right browser scrollbar on PC
  useEffect(() => {
    const isModalOpen = !!(selectedTopic || showExam || showFormulaExam || showTheoryExam || showAnswerSheet);
    if (isModalOpen) {
      document.body.style.overflow = 'hidden';
      document.documentElement.classList.add('modal-open');
    } else {
      document.body.style.overflow = '';
      document.documentElement.classList.remove('modal-open');
    }
    return () => {
      document.body.style.overflow = '';
      document.documentElement.classList.remove('modal-open');
    };
  }, [selectedTopic, showExam, showFormulaExam, showTheoryExam, showAnswerSheet]);
  
  // Drag Resizable Splitter State and Event Handlers


// Theory questions states (independent of formulas)
  const theoryRevealed = {};

  // Theory inline editing states
  const [formulaInputRevealed, setFormulaInputRevealed] = useState({});
  const chatInputRef = useRef('');
  const [isChatLoading, setIsChatLoading] = useState(false);
  
  // Just-In-Time Answer Evaluation States
  const [evaluatingJitKeys, setEvaluatingJitKeys] = useState({});

  const handleEvaluateJitAnswer = async (rKey, questionObj, selectedOpt) => {
    if (!questionObj || !selectedOpt) return null;
    setEvaluatingJitKeys(prev => ({ ...prev, [rKey]: true }));
    try {
      const evaluatePayload = JSON.stringify({
        questionText: questionObj.question,
        options: questionObj.options,
        userSelectedOption: selectedOpt,
        category: questionObj.category || '',
        topicTitle: questionObj.topicTitle || '',
        preferredModel: getStageModel('grading'),
        stageModels: stageModelsRef.current,
        allowGradingFallback: Boolean(allowGradingFallbackRef.current)
      });
      let res = await fetch(`${API_BASE}/api/evaluate-answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: evaluatePayload
      });
      if (!res.ok) {
        res = await fetch(`${API_BASE}/api/grading/evaluate-answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: evaluatePayload
        });
      }
      const data = await res.json();
      if (data && data.correctAnswer) {
        return data;
      }
    } catch (err) {
      console.warn('[JIT Answer Eval Error]:', err);
    } finally {
      setEvaluatingJitKeys(prev => ({ ...prev, [rKey]: false }));
    }
    return null;
  };
  
  
  // PIN Code entry restriction states
  const [isPinVerified, setIsPinVerified] = useState(() => sessionStorage.getItem('pin_verified') === 'true');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [isPinVerifying, setIsPinVerifying] = useState(false);
  const [isPinInputShaking, setIsPinInputShaking] = useState(false);


// Proactive trigger of lockscreen quiz on app startup, mount, and refresh when enabled
  useEffect(() => {
    if (isPinVerified && isLockscreenQuizEnabled) {
      triggerLockscreenQuiz(false);
    }
  }, [isPinVerified, isLockscreenQuizEnabled]);

  // [모바일 세로 수평 드래그 차단 및 가로 스크롤 구역 예외 적용]
  // 표/수식 영역 안의 가로 터치 스크롤은 부드럽게 허용하고, 그 외 영역의 좌우 드래그 및 화면 쏠림만 완벽하게 차단한다.
  useEffect(() => {
    let _startX = 0;
    let _startY = 0;

    const _onTouchStart = (e) => {
      if (e.touches && e.touches.length > 0) {
        _startX = e.touches[0].clientX;
        _startY = e.touches[0].clientY;
      }
    };

    const _onTouchMove = (e) => {
      // 세로 모드 좁은 화면에서만 동작
      if (window.innerWidth > 767) return;

      const deltaX = Math.abs(e.touches[0].clientX - _startX);
      const deltaY = Math.abs(e.touches[0].clientY - _startY);

      // 수평 스와이프가 수직보다 강할 때
      if (deltaX > deltaY && deltaX > 5) {
        // 터치 대상이 가로 스크롤 가능한 컨테이너 안인지 확인
        let el = e.target;
        let insideHScroll = false;
        while (el && el !== document.body) {
          if (el.classList && (
            el.classList.contains('markdown-table-container') ||
            el.classList.contains('overflow-x-auto') ||
            el.classList.contains('overflow-auto') ||
            el.classList.contains('table-quiz-container') ||
            el.classList.contains('') ||
            el.classList.contains('formula-scroll-container')
          )) {
            insideHScroll = true;
            break;
          }
          el = el.parentElement;
        }

        // 가로 스크롤 구역이 아니면 페이지의 수평 드래그 이동을 막는다.
        if (!insideHScroll) {
          if (e.cancelable) {
            e.preventDefault();
          }
        }
      }
    };

    const mobileQuery = window.matchMedia('(max-width: 767px)');
    let isTouchListenersBound = false;

    const attachTouchListeners = () => {
      if (isTouchListenersBound) return;
      document.addEventListener('touchstart', _onTouchStart, { passive: true });
      document.addEventListener('touchmove', _onTouchMove, { passive: false }); // ← passive: false 필수
      isTouchListenersBound = true;
    };

    const detachTouchListeners = () => {
      if (!isTouchListenersBound) return;
      document.removeEventListener('touchstart', _onTouchStart);
      document.removeEventListener('touchmove', _onTouchMove);
      isTouchListenersBound = false;
    };

    const syncTouchListeners = () => {
      if (mobileQuery.matches) {
        attachTouchListeners();
      } else {
        detachTouchListeners();
      }
    };

    syncTouchListeners();
    if (mobileQuery.addEventListener) {
      mobileQuery.addEventListener('change', syncTouchListeners);
    } else if (mobileQuery.addListener) {
      mobileQuery.addListener(syncTouchListeners);
    }

    return () => {
      detachTouchListeners();
      if (mobileQuery.removeEventListener) {
        mobileQuery.removeEventListener('change', syncTouchListeners);
      } else if (mobileQuery.removeListener) {
        mobileQuery.removeListener(syncTouchListeners);
      }
    };
  }, []); // 모바일 뷰포트일 때만 non-passive touchmove 바인딩

  const reviewActionsRef = useRef({});
  const stableGradeSingleTableCell = useCallback((...args) => reviewActionsRef.current.gradeSingleTableCell(...args), []);
  const stableGradeSingleAcronymCell = useCallback((...args) => reviewActionsRef.current.gradeSingleAcronymCell(...args), []);
  const handleComposerSubmit = useCallback(() => reviewActionsRef.current.handleSendChat(), []);
  const handleComposerImageAttach = useCallback((e) => reviewActionsRef.current.handleImageAttachment(e), []);
  const handleComposerPasteImage = useCallback((e) => reviewActionsRef.current.handlePasteImage(e), []);
  const handleCloseFloatingCalculator = useCallback(() => setShowFloatingCalculator(false), []);
  const handleCloseFloatingMemorization = useCallback(() => setShowFloatingMemorization(false), []);
  const hasOpenedCalcRef = useRef(false);
  const hasOpenedMemorizationRef = useRef(false);
  const pendingMemoSelectIdRef = useRef(null);
  const memoMountedRef = useRef(false);

  const quizScrollSaverRef = useRef(null);
  if (!quizScrollSaverRef.current) {
    quizScrollSaverRef.current = createDebouncedScrollSaver({ delayMs: 350 });
  }
  const flushQuizScrollSave = useCallback(() => {
    quizScrollSaverRef.current?.flush();
  }, []);

  useEffect(() => {
    return () => {
      quizScrollSaverRef.current?.flush();
    };
  }, [selectedTopic?.id, selectedTopic?.schedule_id]);

  const reviewQuizHandlers = React.useMemo(() => (
    (aiQuestions || []).map((q, idx) => ({
      onSubmitAcronym: async () => {
        if (reviewActionsRef.current.gradingLoading?.[idx]) return;
        await reviewActionsRef.current.gradeAcronymQuestion(idx, q);
        setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
      },
      onSubmitTable: async () => {
        if (reviewActionsRef.current.gradingLoading?.[idx]) return;
        await reviewActionsRef.current.gradeTableQuestion(idx, q);
        setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
      },
      onGradeOverviewStep: async (step, targetInputs) => {
        if (reviewActionsRef.current.gradingLoading?.[idx]) return;
        await reviewActionsRef.current.gradeTableQuestion(idx, q, targetInputs);
        if (step === 2) {
          setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
        }
      },
    }))
  ), [aiQuestions]);

  const examQuizHandlers = React.useMemo(() => (
    (examQuestions || []).map((q, idx) => ({
      onSubmitTable: async () => {
        if (reviewActionsRef.current.gradingLoading?.[idx]) return;
        await reviewActionsRef.current.gradeTableQuestion(idx, q);
        setExamRevealed(prev => ({ ...prev, [idx]: true }));
      },
      onGradeOverviewStep: async (step, targetInputs) => {
        if (reviewActionsRef.current.gradingLoading?.[idx]) return;
        await reviewActionsRef.current.gradeTableQuestion(idx, q, targetInputs);
        if (step === 2) {
          setExamRevealed(prev => ({ ...prev, [idx]: true }));
        }
      },
    }))
  ), [examQuestions]);

  const chatBodyRef = useRef(null);
  const tutorFileInputRef = useRef(null);
  const mobileTutorFileInputRef = useRef(null);
  const [attachedImages, setAttachedImages] = useState([]); // Array of { id, name, mimeType, data }
  const setAttachedImage = (val) => {
    if (!val) setAttachedImages([]);
    else if (Array.isArray(val)) setAttachedImages(val);
    else setAttachedImages([val]);
  };
  const [hintText, setHintText] = useState(null);
  const [isHintLoading, setIsHintLoading] = useState(false);
  const [showHintModal, setShowHintModal] = useState(false);
  const [hintModalPos, setHintModalPos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!showHintModal) {
      setHintModalPos({ x: 0, y: 0 });
    }
  }, [showHintModal]);

  const handleHintHeaderMouseDown = (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    const startX = e.clientX - hintModalPos.x;
    const startY = e.clientY - hintModalPos.y;

    const handleMouseMove = (moveEvent) => {
      setHintModalPos({
        x: moveEvent.clientX - startX,
        y: moveEvent.clientY - startY
      });
    };

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const handleHintHeaderTouchStart = (e) => {
    if (e.target.closest('button')) return;
    const touch = e.touches[0];
    const startX = touch.clientX - hintModalPos.x;
    const startY = touch.clientY - hintModalPos.y;

    const handleTouchMove = (moveEvent) => {
      const moveTouch = moveEvent.touches[0];
      setHintModalPos({
        x: moveTouch.clientX - startX,
        y: moveTouch.clientY - startY
      });
    };

    const handleTouchEnd = () => {
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEnd);
    };

    document.addEventListener('touchmove', handleTouchMove);
    document.addEventListener('touchend', handleTouchEnd);
  };

  const [resetConfirmTarget, setResetConfirmTarget] = useState(null); // { scheduleId, topicTitle, round }
  const [showFullReport, setShowFullReport] = useState(false);
  const [reportText, setReportText] = useState('');
  const [reportViewType, setReportViewType] = useState('pdf'); // 'pdf' or 'image'
  const [pdfjsLoaded, setPdfjsLoaded] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const firstMatchRef = useRef(null);
  const lastQuizTopicId = useRef(null); // 마지막으로 로드한 퀴즈 토픽 ID (닫기 후 재열 감지용)
  const lastQuizScheduleId = useRef(null); // 마지막으로 로드한 퀴즈 스케줄 ID (닫기 후 재열 감지용)
  const quizBodyRef = useRef(null);     // 퀴즈 패널 스크롤 컨테이너
  const savedQuizScroll = useRef(0);    // 퀴즈 패널 저장된 스크롤 위치
  const examBodyRef = useRef(null);     // 종합평가 패널 스크롤 컨테이너
  const savedExamScroll = useRef(0);    // 종합평가 패널 저장된 스크롤 위치
  const lastQuizScrollbarClickTime = useRef(0);
  const lastExamScrollbarClickTime = useRef(0);

  // Latest values refs to prevent stale closure bugs in modal headers

  const latestFormulaQuestionsRef = useRef(formulaQuestions);
  useEffect(() => {
    latestFormulaQuestionsRef.current = formulaQuestions;
  }, [formulaQuestions]);

  // Success Notification banner
  const [notification, setNotification] = useState(null);

  const notificationTimerRef = useRef(null);
  const showNotification = (message, type = 'success') => {
    if (notificationTimerRef.current) clearTimeout(notificationTimerRef.current);
    setNotification({ message, type });
    notificationTimerRef.current = setTimeout(() => setNotification(null), 4000);
  };

    // Fetch reviews based on selected reference date
  const fetchTodayReviews = async (dateStr) => {
    setLoadingReviews(true);
    try {
      let tables = formulaTables;
      let acronyms = formulaAcronyms;
      let overviews = formulaOverviews;
      
      if (tables.length === 0 || acronyms.length === 0 || overviews.length === 0) {
        tables = await loadFormulaTables();
        acronyms = await loadFormulaAcronyms();
        overviews = await loadFormulaOverviews();
      }

      const [res, mixedRes] = await Promise.all([
        fetch(`${API_BASE}/api/dashboard?date=${dateStr}`),
        fetch(`${API_BASE}/api/session/mixed-completed?t=${Date.now()}`).catch(e => null)
      ]);
      const data = await res.json();

      let serverCompletedDates = [];
      if (mixedRes && mixedRes.ok) {
        try {
          const mixedBody = await mixedRes.json();
          if (mixedBody && mixedBody.data && Array.isArray(mixedBody.data.completedDates)) {
            serverCompletedDates = mixedBody.data.completedDates;
            if (serverCompletedDates.includes(dateStr)) {
              localStorage.setItem(`anti_mixed_completed_${dateStr}`, 'true');
            } else {
              localStorage.removeItem(`anti_mixed_completed_${dateStr}`);
            }
          }
        } catch (e) {
          console.warn('Failed to parse mixed completed dates from server:', e);
        }
      }

      if (res.ok && data && Array.isArray(data.reviews)) {
        // 동일 토픽 중복 일정 방어 (중복 시 가장 낮은 review_round 일정 하나만 프론트에서도 유지)
        const uniqueMap = new Map();
        for (const r of data.reviews) {
          const existing = uniqueMap.get(r.topic_id);
          if (!existing || r.review_round < existing.review_round) {
            uniqueMap.set(r.topic_id, r);
          }
        }
        const uniqueList = Array.from(uniqueMap.values());
        
        const hasItems = tables.length > 0 || acronyms.length > 0 || overviews.length > 0;
        const isMixedCompleted = localStorage.getItem(`anti_mixed_completed_${dateStr}`) === 'true';
        
        if (hasItems && !isMixedCompleted) {
          const mixedItem = {
            schedule_id: `mixed_schedule_${dateStr}`,
            topic_id: `mixed_${dateStr}`,
            title: '오늘의 필수 믹스복습 (11제 1세트)',
            planned_date: '1970-01-01',
            review_round: 'MIX',
            category: '믹스',
            pdf_name: 'mixed.html',
            isBonus: false
          };
          uniqueList.push(mixedItem);
        }

        uniqueList.sort((a, b) => {
          const isAMixed = typeof a.topic_id === 'string' && a.topic_id.startsWith('mixed_');
          const isBMixed = typeof b.topic_id === 'string' && b.topic_id.startsWith('mixed_');
          if (isAMixed && !isBMixed) return -1;
          if (!isAMixed && isBMixed) return 1;
          
          const dateA = a.planned_date || '';
          const dateB = b.planned_date || '';
          if (dateA !== dateB) return dateA.localeCompare(dateB);
          
          const isAWeakness = a.review_round === 99 || a.isBonus;
          const isBWeakness = b.review_round === 99 || b.isBonus;
          if (isAWeakness && !isBWeakness) return -1;
          if (!isAWeakness && isBWeakness) return 1;
          
          if ((a.review_round || 0) !== (b.review_round || 0)) {
            return (a.review_round || 0) - (b.review_round || 0);
          }
          return (a.topic_id || 0) - (b.topic_id || 0);
        });
        setTodayReviews(uniqueList);
        if (data && Array.isArray(data.completedTopicIds)) {
          setCompletedTopicIds(data.completedTopicIds);
        } else {
          setCompletedTopicIds([]);
        }
      } else {
        setTodayReviews([]);
        setCompletedTopicIds([]);
        console.error('Failed to load dashboard or invalid data format:', data);
      }
    } catch (err) {
      setTodayReviews([]);
      setCompletedTopicIds([]);
      console.error('Error fetching dashboard:', err);
    } finally {
      setLoadingReviews(false);
    }
  };

  // Fetch all question feedbacks
  const fetchAllFeedback = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/question-feedback/all`);
      const data = await res.json();
      if (res.ok && data.success) {
        const feedbackMap = {};
        data.feedback.forEach(f => {
          feedbackMap[`${f.topic_id}_${f.question_text.trim()}`] = f.feedback_type;
        });
        setQuestionFeedback(feedbackMap);
      }
    } catch (err) {
      console.warn('피드백 데이터를 로드하는 중 오류가 발생했습니다:', err);
    }
  };

  // Toggle upvote/downvote for a question
  const handleToggleFeedback = async (topicId, questionText, type) => {
    if (!topicId) {
      showNotification('토픽 정보를 식별할 수 없어 피드백을 반영하지 못했습니다.', 'warning');
      return;
    }
    const trimmedQ = questionText.trim();
    const key = `${topicId}_${trimmedQ}`;
    const current = questionFeedback[key];
    const newFeedbackType = current === type ? 'none' : type;

    // Optimistically update UI
    setQuestionFeedback(prev => {
      const updated = { ...prev };
      if (newFeedbackType === 'none') {
        delete updated[key];
      } else {
        updated[key] = newFeedbackType;
      }
      return updated;
    });

    try {
      const res = await fetch(`${API_BASE}/api/topics/${topicId}/question-feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question_text: trimmedQ, feedback_type: newFeedbackType })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        // Rollback on failure
        setQuestionFeedback(prev => {
          const rolledBack = { ...prev };
          if (current) {
            rolledBack[key] = current;
          } else {
            delete rolledBack[key];
          }
          return rolledBack;
        });
        showNotification('피드백 저장에 실패했습니다.', 'error');
      } else {
        if (newFeedbackType === 'upvote') {
          showNotification('해당 문제의 출제 추천 피드백을 반영했습니다. (출제 빈도 증가)', 'success');
        } else if (newFeedbackType === 'downvote') {
          showNotification('해당 문제의 출제 비추천 피드백을 반영했습니다. (출제 빈도 감소)', 'info');
        } else {
          showNotification('피드백을 해제했습니다.', 'info');
        }
      }
    } catch (err) {
      console.error('피드백 연동 중 오류 발생:', err);
      // Rollback
      setQuestionFeedback(prev => {
        const rolledBack = { ...prev };
        if (current) {
          rolledBack[key] = current;
        } else {
          delete rolledBack[key];
        }
        return rolledBack;
      });
      showNotification('서버 통신 오류로 피드백을 반영하지 못했습니다.', 'error');
    }
  };

  // Fetch all registered topics
  const fetchAllTopics = async () => {
    setLoadingTopics(true);
    try {
      const res = await fetch(`${API_BASE}/api/topics`);
      const data = await res.json();
      if (res.ok && Array.isArray(data)) {
        setAllTopics(data);
      } else {
        setAllTopics([]);
        console.error('Failed to load topics or invalid format:', data);
      }
    } catch (err) {
      setAllTopics([]);
      console.error('Error fetching topics:', err);
    } finally {
      setLoadingTopics(false);
    }
  };

  // Load initial data
  useEffect(() => {
    fetchTodayReviews(referenceDate);
    fetchAllTopics();
    fetchAllFeedback();
  }, [referenceDate]);

  // ── Restore state from localStorage on mount (껐다 켜도 이어서 보기)
  useEffect(() => {
    // 1) localStorage → 탭/뷰 모드 등 비-종합평가 상태 복원
    try {
      const saved = localStorage.getItem('anti_app_state');
      if (saved) {
        const s = JSON.parse(saved);

        if (s.viewMode) {
          setViewMode(s.viewMode);
        }
        // [🚨 동기 로컬 복원 잠금 🚨]
        // selectedTopic 및 세션 데이터들의 즉각 복원은 아래의 비동기 restoreActiveSession에서 서버 데이터 조회를 우선으로 수행합니다.
        // 마운트 시 동기적으로 진행상태를 밀어넣으면, 레프 동기화 전에 자동저장 useEffect가 실행되어 DB의 새 데이터를 날려버리게 됩니다.
        if (s.openSections) setOpenSections(s.openSections);
        if (s.isFallback !== undefined) setIsFallback(s.isFallback);
        
        // 종합평가 상태는 서버에서 덮어씀 (아래)
        if (s.examTopic) setExamTopic(s.examTopic);
        if (s.examQuestions?.length) setExamQuestions(s.examQuestions.map(q => healQuizQuestionObject(q)));
        if (s.examRevealed) setExamRevealed(s.examRevealed);
        if (s.examAnswers) setExamAnswers(s.examAnswers);
      }
    } catch (e) {
      console.warn('localStorage 복원 실패:', e);
    }

    // 2) 서버 → 종합평가 세션 복원 (기기 간 공유 우선)
    fetch(`${API_BASE}/api/session/exam?t=${Date.now()}`)
      .then(r => r.json())
      .then(({ data }) => {
        if (data?.examQuestions?.length) {
          setExamQuestions(data.examQuestions.map(q => healQuizQuestionObject(q)));
          if (data.examRevealed) setExamRevealed(data.examRevealed);
          if (data.examAnswers) setExamAnswers(data.examAnswers);
          if (data.examTopic) setExamTopic(data.examTopic);
          if (data.tableAnswers) setExamTableAnswers(data.tableAnswers);
          if (data.tableGradingResults) setExamTableGradingResults(data.tableGradingResults);
          // Only restore exam tutor states if exam view was active before refresh
          const savedApp = localStorage.getItem('anti_app_state');
          let isExamActive = false;
          try {
            if (savedApp) {
              const parsed = JSON.parse(savedApp);
              isExamActive = !!parsed.showExam;
            }
          } catch (e) {} // anti-lens: ok storage access fallback

          if (isExamActive) {
            if (data.chatHistory) setChatHistory(data.chatHistory);
            if (data.tutorAnswers) {
              setTutorAnswers(prev => {
                const copy = { ...prev };
                Object.keys(copy).forEach(k => {
                  if (k.startsWith('e_')) delete copy[k];
                });
                return { ...copy, ...data.tutorAnswers };
              });
            }
            if (data.tutorInputText) {
              setTutorInputText(prev => {
                const copy = { ...prev };
                Object.keys(copy).forEach(k => {
                  if (k.startsWith('e_')) delete copy[k];
                });
                return { ...copy, ...data.tutorInputText };
              });
            }
          }
          
          const targetScroll = data.savedExamScroll || 0;
          if (targetScroll) {
            savedExamScroll.current = targetScroll;
            requestAnimationFrame(() => {
              if (examBodyRef.current) examBodyRef.current.scrollTop = targetScroll;
            });
          }
        } else {
          // 서버 세션에 데이터가 없더라도, 로컬스토리지 복원을 통해 이미 메모리에 로드된 종합평가 문제가 있다면 유지
          setExamQuestions(prev => {
            if (prev && prev.length > 0) return prev;
            setShowExam(false);
            return prev;
          });
        }
      })
      .catch(e => {
        console.warn('서버 세션 복원 실패:', e);
        // 서버 요청 오류 시에도 로컬스토리지 복원된 종합평가가 있다면 유지
        setExamQuestions(prev => {
          if (prev && prev.length > 0) return prev;
          setShowExam(false);
          return prev;
        });
      })
      .finally(() => {
        setLoadingExam(false);
      });
  }, []); // mount 시 1회만

  // ── Restore scroll position on topic/question load or refresh (PC/모바일 공통 스크롤 유지)
  useEffect(() => {
    if (selectedTopic) {
      const key = selectedTopic.schedule_id 
        ? `anti_review_progress_sched_${selectedTopic.schedule_id}`
        : `anti_review_progress_${selectedTopic.id}`;
      const localProgress = localStorage.getItem(key);
      let targetScroll = undefined;

      if (localProgress) {
        try {
          const parsed = JSON.parse(localProgress);
          if (parsed.savedQuizScroll !== undefined && parsed.savedQuizScroll > 0) {
            targetScroll = parsed.savedQuizScroll;
          }
        } catch (e) {} // anti-lens: ok speculative JSON parse fallback
      }

      if (targetScroll === undefined || targetScroll === 0) {
        targetScroll = savedQuizScroll.current;
      }

      if (targetScroll !== undefined && targetScroll > 0) {
        savedQuizScroll.current = targetScroll;
        requestAnimationFrame(() => {
          if (quizBodyRef.current && Math.abs(quizBodyRef.current.scrollTop - targetScroll) > 10) {
            quizBodyRef.current.scrollTop = targetScroll;
          }
        });
        setTimeout(() => {
          if (quizBodyRef.current && Math.abs(quizBodyRef.current.scrollTop - targetScroll) > 10) {
            quizBodyRef.current.scrollTop = targetScroll;
          }
        }, 100);
      }
    }
  }, [selectedTopic?.id, selectedTopic?.schedule_id]);

  useEffect(() => {
    let selectionTimeout = null;
    let lastValidRange = null;
    let isMouseDown = false;
    let startSelectionPos = null;
    let lastPointerPos = null;

    const handleDocumentMouseDown = (e) => {
      isMouseDown = true;
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      startSelectionPos = { x: clientX, y: clientY };
      lastPointerPos = { x: clientX, y: clientY };

      const elWithId = e.target.closest('[id]');
      if (elWithId && elWithId.id) {
        window.dispatchEvent(new CustomEvent('anti-memorization-select-id', { detail: { id: elWithId.id } }));
      }
    };
    const handleDocumentMouseUp = () => {
      isMouseDown = false;
      const popupState = selectionPopupRef.current;
      if (popupState.show) {
        const el = document.getElementById('drag-ai-popup');
        if (el) {
          el.style.left = `${popupState.x}px`;
          el.style.top = `${popupState.y}px`;
        }
      }
    };

    const handlePointerMove = (e) => {
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      lastPointerPos = { x: clientX, y: clientY };

      const popupState = selectionPopupRef.current;
      if (!popupState.show || !isMouseDown || isDraggingPopupRef.current) {
        return;
      }

      // If typing or focusing input inside popup, do not dodge
      if (document.activeElement && document.activeElement.closest('#drag-ai-popup')) {
        return;
      }

      const el = document.getElementById('drag-ai-popup');
      if (!el) return;

      // If cursor is inside the popup container, do not dodge
      const rect = el.getBoundingClientRect();
      if (
        clientX >= rect.left - 10 &&
        clientX <= rect.right + 10 &&
        clientY >= rect.top - 10 &&
        clientY <= rect.bottom + 10
      ) {
        return;
      }

      // Base coordinates (where selectionPopup was created)
      const bx = popupState.x;
      const by = popupState.y;

      // Center of base position
      const px = bx + 160; // Center X
      const py = by + 70;  // Center Y

      const dx = px - clientX;
      const dy = py - clientY;
      const dist = Math.hypot(dx, dy);

      const threshold = 120; // 120px threshold to trigger dodging
      let targetX = bx;
      let targetY = by;

      if (dist < threshold && dist > 0) {
        const force = (threshold - dist) * 0.75; // Strength of push
        
        targetX = bx + (dx / dist) * force;
        targetY = by + (dy / dist) * force;

        // Clamp to viewport
        targetX = Math.max(16, Math.min(window.innerWidth - 340, targetX));
        targetY = Math.max(16, Math.min(window.innerHeight - 200, targetY));
      }

      el.style.left = `${targetX}px`;
      el.style.top = `${targetY}px`;
    };

    const handleSelectionChange = () => {
      if (selectionTimeout) {
        clearTimeout(selectionTimeout);
      }

      selectionTimeout = setTimeout(() => {
        if (!isDragPopupAllowedRef.current) {
          setSelectionPopup(prev => prev.show ? { ...prev, show: false } : prev);
          return;
        }

        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) return;

        // Drag-selection formula interceptor removed to ensure dragging always selects text / opens AI tutor input popup

        // If formula confirm target is open or long pressing/touching, ignore drag popup
        if (window.__isFormulaConfirmOpen || window.__isFormulaLongPressing || window.__isFormulaTouchActive) {
          return;
        }

        // Check if anchorNode or focusNode is inside the popup
        let anchorNode = selection.anchorNode;
        let focusNode = selection.focusNode;

        let isAnchorInsidePopup = false;
        let node = anchorNode;
        while (node) {
          if (node.id === 'drag-ai-popup') {
            isAnchorInsidePopup = true;
            break;
          }
          node = node.parentNode;
        }

        let isFocusInsidePopup = false;
        let fnode = focusNode;
        while (fnode) {
          if (fnode.id === 'drag-ai-popup') {
            isFocusInsidePopup = true;
            break;
          }
          fnode = fnode.parentNode;
        }

        const activeEl = document.activeElement;
        const isInputFocused = activeEl && activeEl.closest('#drag-ai-popup') && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');

        // If the selection started inside the popup, or an input element in the popup is focused,
        // allow selection changes naturally so typing and cursor navigation work.
        if (isAnchorInsidePopup || isInputFocused) {
          return;
        }

        // Only lock selection if they started selecting from OUTSIDE and dragged INTO the popup
        if (isFocusInsidePopup) {
          if (lastValidRange) {
            try {
              selection.removeAllRanges();
              selection.addRange(lastValidRange);
            } catch (err) {} // anti-lens: ok benign DOM selection guard
          }
          return;
        }

        // If the active element is an iframe, let the iframe's selection handler handle it
        if (activeEl && activeEl.tagName === 'IFRAME') {
          return;
        }

        const text = getSelectionTextWithLatex(selection);

        if (!text) {
          setSelectionPopup(prev => prev.show ? { ...prev, show: false } : prev);
          lastValidRange = null;
          return;
        }

        // On mobile/touch devices, require at least 5 characters to show the popup
        const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
        if (isTouch) {
          const cleanText = text.trim();
          if (cleanText.length < 5) {
            setSelectionPopup(prev => prev.show ? { ...prev, show: false } : prev);
            lastValidRange = null;
            return;
          }
        }

        // Check drag distance to ensure it's a deliberate drag (PC environment only)
        if (startSelectionPos && lastPointerPos) {
          if (!isTouch) {
            const dx = lastPointerPos.x - startSelectionPos.x;
            const dy = lastPointerPos.y - startSelectionPos.y;
            const dragDistance = Math.hypot(dx, dy);
            const minDragDist = 15;
            
            if (dragDistance < minDragDist) {
              return;
            }
          }
        }

        // Save current selection range as last valid range
        try {
          lastValidRange = selection.getRangeAt(0).cloneRange();
        } catch (err) {} // anti-lens: ok benign DOM selection guard

        // Ignore selections in input fields, textareas, etc.
        if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
          return;
        }

        try {
          const range = selection.getRangeAt(0);
          if (range.collapsed) return;

          let rect = range.getBoundingClientRect();
          let useFallbackPos = false;

          if (rect.width === 0 || rect.height === 0) {
            const rects = range.getClientRects();
            if (rects.length > 0) {
              rect = rects[0];
            } else {
              let parent = range.commonAncestorContainer;
              if (parent && parent.nodeType === Node.TEXT_NODE) {
                parent = parent.parentElement;
              }
              if (parent) {
                rect = parent.getBoundingClientRect();
              }
            }
          }

          if ((rect.width === 0 || rect.height === 0) && !lastPointerPos && !startSelectionPos) {
            return;
          }
          if (rect.width === 0 || rect.height === 0) {
            useFallbackPos = true;
          }

          // Find closest data-qkey on parent elements of selection
          let anchorEl = selection.anchorNode;
          if (anchorEl && anchorEl.nodeType === Node.TEXT_NODE) {
            anchorEl = anchorEl.parentElement;
          }
          const elWithId = anchorEl?.closest('[id]');
          if (elWithId && elWithId.id) {
            window.dispatchEvent(new CustomEvent('anti-memorization-select-id', { detail: { id: elWithId.id } }));
          }
          const cardEl = anchorEl?.closest('[data-qkey]');
          const foundQKey = cardEl?.getAttribute('data-qkey') || '';

          // Check if selection is inside the real-time AI tutor popup
          const isInsideRealTimeTutor = !!anchorEl?.closest('#realtime-ai-tutor');

          let popupX = 0;
          let popupY = 0;

          // If the selection height is suspiciously large (multi-line or browser bug with KaTeX),
          // fallback to the pointer's Y position so the popup appears near the user's cursor.
          const isTall = rect.height > 50;

          if (isTouch) {
            // On mobile, horizontally span with 16px margins
            popupX = 16;
            
            // For Y position, try to use selection bottom, fallback to pointer position if rect is invalid or too tall
            const selectionBottom = (useFallbackPos || isTall) 
              ? ((lastPointerPos?.y || startSelectionPos?.y || 100) + 15) 
              : rect.bottom;
            popupY = Math.max(16, Math.min(window.innerHeight - 220, selectionBottom + 8));
          } else {
            // On desktop, center relative to the selection rect
            const selectionLeft = useFallbackPos ? (lastPointerPos?.x || startSelectionPos?.x || 160) : rect.left;
            const selectionWidth = useFallbackPos ? 0 : rect.width;
            
            const selectionBottom = (useFallbackPos || isTall) 
              ? ((lastPointerPos?.y || startSelectionPos?.y || 100) + 15) 
              : rect.bottom;

            popupX = Math.max(16, Math.min(window.innerWidth - 340, selectionLeft + selectionWidth / 2 - 160));
            popupY = Math.max(16, Math.min(window.innerHeight - 220, selectionBottom + 8));
          }

          // Extract table cell context (Column Header & Row Header & Table Title) if inside a table
          let tableCtx = null;
          const tdEl = anchorEl?.closest('td, th');
          if (tdEl) {
            const trEl = tdEl.closest('tr');
            const tableEl = trEl?.closest('table');
            if (trEl && tableEl) {
              const colIdx = Array.from(trEl.children).indexOf(tdEl);
              const theadTr = tableEl.querySelector('thead tr') || tableEl.querySelector('tr');
              let colHeader = '';
              if (theadTr && theadTr.children[colIdx]) {
                const colTh = theadTr.children[colIdx];
                colHeader = colTh.getAttribute('data-header-clean') || colTh.textContent.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
              }
              let rowHeader = '';
              if (colIdx > 0 && trEl.children[0]) {
                rowHeader = trEl.children[0].textContent.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
              }
              let tableTitle = '';
              const wrapperEl = tableEl.closest('.table-export-wrapper, .markdown-table-container, .table-quiz-container, .floating-table-container');
              if (wrapperEl) {
                const titleEl = wrapperEl.querySelector('[data-title], .table-title, span.flex-1, h3, h4');
                if (titleEl) {
                  tableTitle = titleEl.getAttribute('data-title') || titleEl.textContent.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
                }
              }
              if (colHeader || rowHeader || tableTitle) {
                tableCtx = {
                  tableTitle: tableTitle || '',
                  colHeader: colHeader || '',
                  rowHeader: rowHeader || ''
                };
              }
            }
          }

          setSelectionPopup(prev => ({
            show: true,
            text: text,
            x: popupX,
            y: popupY,
            question: '',
            questionKey: foundQKey,
            tutorType: isInsideRealTimeTutor ? 'realtime' : (foundQKey ? prev.tutorType : 'sidebar'),
            tableContext: tableCtx
          }));
        } catch (err) {} // anti-lens: ok non-fatal fallback guard
      }, 200); // 200ms debounce
    };

    const handleIframeSelectionChange = (e) => {
      if (!isDragPopupAllowedRef.current) return;
      const { text, x, y, questionKey, isRealTimeTutor } = e.detail;
      setSelectionPopup(prev => ({
        show: true,
        text: text,
        x: Math.max(16, Math.min(window.innerWidth - 340, x - 160)),
        y: Math.max(16, Math.min(window.innerHeight - 200, y)),
        question: '',
        questionKey: questionKey || '',
        tutorType: isRealTimeTutor ? 'realtime' : (questionKey ? prev.tutorType : 'sidebar')
      }));
    };

    const handleIframeSelectionClose = () => {
      const selection = window.getSelection();
      if (selection) {
        let anchorNode = selection.anchorNode;
        let isInsidePopup = false;
        let node = anchorNode;
        while (node) {
          if (node.id === 'drag-ai-popup') {
            isInsidePopup = true;
            break;
          }
          node = node.parentNode;
        }
        if (isInsidePopup) {
          return;
        }
      }
      setSelectionPopup(prev => prev.show ? { ...prev, show: false } : prev);
    };

    const handleContextMenu = (e) => {
      const isTouch = !!(window.ontouchstart !== undefined && ('ontouchstart' in window || navigator.maxTouchPoints > 0));
      if (isTouch) {
        if (!e.target.closest('input, textarea, [contenteditable="true"]')) {
          e.preventDefault();
        }
      }
    };

    const handleMessageEvent = (e) => {
      if (e.data && e.data.type === 'anti-select-id') {
        const { id } = e.data;
        if (id) {
          console.log('[Parent] Received anti-select-id message:', id);
          window.dispatchEvent(new CustomEvent('anti-memorization-select-id', { detail: { id } }));
        }
      }
    };
    window.addEventListener('message', handleMessageEvent);

    window.addEventListener('mousedown', handleDocumentMouseDown);
    window.addEventListener('mouseup', handleDocumentMouseUp);
    window.addEventListener('touchstart', handleDocumentMouseDown);
    window.addEventListener('touchend', handleDocumentMouseUp);

    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('touchmove', handlePointerMove, { passive: true });

    document.addEventListener('selectionchange', handleSelectionChange);
    document.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('anti-selection-change', handleIframeSelectionChange);
    window.addEventListener('anti-selection-close', handleIframeSelectionClose);

    return () => {
      if (selectionTimeout) clearTimeout(selectionTimeout);
      window.removeEventListener('message', handleMessageEvent);
      window.removeEventListener('mousedown', handleDocumentMouseDown);
      window.removeEventListener('mouseup', handleDocumentMouseUp);
      window.removeEventListener('touchstart', handleDocumentMouseDown);
      window.removeEventListener('touchend', handleDocumentMouseUp);

      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('touchmove', handlePointerMove);

      document.removeEventListener('selectionchange', handleSelectionChange);
      document.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('anti-selection-change', handleIframeSelectionChange);
      window.removeEventListener('anti-selection-close', handleIframeSelectionClose);
    };
  }, []);

  // Synchronize CSS Custom Highlight to keep selection visible even when input is focused
  useEffect(() => {
    if (typeof CSS === 'undefined' || !CSS.highlights) return;

    if (selectionPopup.show) {
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);
        if (range && !range.collapsed) {
          try {
            const highlight = new Highlight(range);
            CSS.highlights.set('anti-selected-text', highlight);
          } catch (e) {
            // ignore
          }
        }
      }
    } else {
      CSS.highlights.delete('anti-selected-text');
    }
  }, [selectionPopup.show, selectionPopup.text]);

  // Automatically close selection popup on any view/tab screen transition
  useEffect(() => {
    setSelectionPopup(prev => prev.show ? { ...prev, show: false } : prev);
  }, [
    viewMode,
    selectedTopic?.id,
    showExam,
    showFormulaExam,
    showTheoryExam,
    showAnswerSheet,
    reviewMobileTab,
    examMobileTab,
    formulaMobileTab,
    answersheetMobileTab
  ]);

      const handlePopupDragStart = (e) => {
    if (e.target.closest('button, input, textarea')) return;
    
    const popupEl = e.currentTarget.closest('#drag-ai-popup') || document.getElementById('drag-ai-popup');
    let startPopupX = latestDragPopupCoordsRef.current.x;
    let startPopupY = latestDragPopupCoordsRef.current.y;
    
    if (popupEl) {
      const rect = popupEl.getBoundingClientRect();
      startPopupX = rect.left;
      startPopupY = rect.top;
      latestDragPopupCoordsRef.current = { x: startPopupX, y: startPopupY };
    }

    isDraggingPopupRef.current = true;
    
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    
    const startX = clientX;
    const startY = clientY;

    // Standard drag state lock
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';

    // Prevent text selection and native ghost drag outline behavior
    const preventDefaultAction = (event) => {
      event.preventDefault();
    };
    window.addEventListener('selectstart', preventDefaultAction);
    window.addEventListener('dragstart', preventDefaultAction);

    // Temporarily disable pointer-events on all iframes to prevent event interception
    const iframes = document.querySelectorAll('iframe');
    iframes.forEach(iframe => {
      iframe.style.pointerEvents = 'none';
    });

    let dragPopupRafId = null;

    const handleDragMove = (moveEvent) => {
      if (moveEvent.cancelable) moveEvent.preventDefault();
      const currentX = (moveEvent.touches && moveEvent.touches.length > 0) ? moveEvent.touches[0].clientX : moveEvent.clientX;
      const currentY = (moveEvent.touches && moveEvent.touches.length > 0) ? moveEvent.touches[0].clientY : moveEvent.clientY;

      const dx = currentX - startX;
      const dy = currentY - startY;

      const newX = Math.max(16, Math.min(window.innerWidth - 340, startPopupX + dx));
      const newY = Math.max(16, Math.min(window.innerHeight - 200, startPopupY + dy));

      latestDragPopupCoordsRef.current = { x: newX, y: newY };

      if (dragPopupRafId) cancelAnimationFrame(dragPopupRafId);
      dragPopupRafId = requestAnimationFrame(() => {
        if (popupEl) {
          popupEl.style.left = `${newX}px`;
          popupEl.style.top = `${newY}px`;
        }
      });
    };

    const handleDragEnd = () => {
      if (dragPopupRafId) cancelAnimationFrame(dragPopupRafId);

      // Restore iframe pointer-events, text selection and drag block listeners
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('selectstart', preventDefaultAction);
      window.removeEventListener('dragstart', preventDefaultAction);
      
      const iframes = document.querySelectorAll('iframe');
      iframes.forEach(iframe => {
        iframe.style.pointerEvents = 'auto';
      });

      isDraggingPopupRef.current = false;
      setSelectionPopup(prev => ({
        ...prev,
        x: latestDragPopupCoordsRef.current.x,
        y: latestDragPopupCoordsRef.current.y
      }));
      window.removeEventListener('mousemove', handleDragMove);
      window.removeEventListener('mouseup', handleDragEnd);
      window.removeEventListener('touchmove', handleDragMove);
      window.removeEventListener('touchend', handleDragEnd);
    };

    window.addEventListener('mousemove', handleDragMove);
    window.addEventListener('mouseup', handleDragEnd);
    window.addEventListener('touchmove', handleDragMove, { passive: false });
    window.addEventListener('touchend', handleDragEnd);
  };


useEffect(() => {
    if (examTopic && examQuestions.length > 0) {
      const localProgress = localStorage.getItem('anti_exam_progress');
      if (localProgress) {
        try {
          const parsed = JSON.parse(localProgress);
          if (parsed.savedExamScroll !== undefined) {
            savedExamScroll.current = parsed.savedExamScroll;
            requestAnimationFrame(() => {
              if (examBodyRef.current) examBodyRef.current.scrollTop = parsed.savedExamScroll;
            });
            setTimeout(() => {
              if (examBodyRef.current) examBodyRef.current.scrollTop = parsed.savedExamScroll;
            }, 100);
          }
        } catch (e) {} // anti-lens: ok benign DOM focus/scroll guard
      }
    }
  }, [examTopic, examQuestions]);

  // ── Save state to localStorage whenever key state changes (debounced for performance)
  useEffect(() => {
    if (!selectedTopic) {
      return;
    }

    const debounceTimer = setTimeout(() => {
      try {
        localStorage.setItem('anti_app_state', JSON.stringify({
          viewMode,
          selectedTopic,
          openSections,
          isFallback,
          showExam,
        }));
      } catch (e) {
        console.warn('localStorage 저장 실패:', e);
      }
    }, 500);
    return () => clearTimeout(debounceTimer);
  }, [viewMode, selectedTopic, openSections, isFallback, showExam]);


// ── Auto-sync Review state to server on changes (for multi-device real-time link and auto-save)
  const lastSyncStateRef = React.useRef({
    selectedAnswers: null,
    revealedQuestions: null,
    tableAnswers: null,
    tableGradingResults: null,
    chatHistory: null
  });

  const syncedQuestionsRef = React.useRef('');
  const syncedChatHistoryRef = React.useRef('');

  useEffect(() => {
    if (selectedTopic && selectedTopic.id && (aiQuestions.length > 0 || chatHistory.length > 0) && !restoringReviewSession) {
      const hasImmediateChange = 
        JSON.stringify(selectedAnswers) !== JSON.stringify(lastSyncStateRef.current.selectedAnswers) ||
        JSON.stringify(revealedQuestions) !== JSON.stringify(lastSyncStateRef.current.revealedQuestions) ||
        JSON.stringify(chatHistory) !== JSON.stringify(lastSyncStateRef.current.chatHistory) ||
        JSON.stringify(tableAnswers) !== JSON.stringify(lastSyncStateRef.current.tableAnswers);

      console.log(`[Auto-Sync] Triggered. hasImmediateChange=${hasImmediateChange}, topicId=${selectedTopic.id}, scheduleId=${selectedTopic.schedule_id}, chatHistoryLength=${chatHistory.length}`);

      lastSyncStateRef.current = {
        selectedAnswers,
        revealedQuestions,
        tableAnswers,
        tableGradingResults,
        tutorAnswers,
        tutorInputText,
        chatHistory
      };

      const delay = 5000;

      const delayDebounceFn = setTimeout(() => {
        console.log(`[Auto-Sync] Sending POST request to server... key fields: topicId=${selectedTopic.id}, scheduleId=${selectedTopic.schedule_id}`);
        fetch(`${API_BASE}/api/session/review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topicId: selectedTopic.id,
            scheduleId: selectedTopic.schedule_id,
            sessionId: reviewSessionId,
            questions: aiQuestions,
            selectedAnswers,
            revealedQuestions,
            tableAnswers: tableAnswersRef.current,
            tableGradingResults,
            tutorAnswers,
            tutorInputText,
            chatHistory,
            savedQuizScroll: quizBodyRef.current ? quizBodyRef.current.scrollTop : (savedQuizScroll.current || 0)
          })
        })
          .then(res => res.json())
          .then(data => {
            console.log('[Auto-Sync] Server response:', data);
            if (data.success || data.ok) {
              updateSyncTime(new Date());
              updateNeonSyncTime(new Date());
            }
          })
          .catch(e => console.warn('[Auto-Sync] Failed to sync session:', e));
      }, delay);

      return () => clearTimeout(delayDebounceFn);
    } else {
      console.log(`[Auto-Sync] Ignored. selectedTopic=${!!selectedTopic}, aiQuestions=${aiQuestions?.length}, chatHistory=${chatHistory?.length}, restoring=${restoringReviewSession}`);
    }
  }, [selectedTopic, aiQuestions, selectedAnswers, revealedQuestions, tableAnswers, tableGradingResults, tutorAnswers, chatHistory, restoringReviewSession, reviewSessionId]);

  // ── Save active session progress to localStorage on any state change (fast local write)
        // Absolute Rule: All progress is stored in the database. Local progress backup is not used.

  // ── Auto-sync Comprehensive Exam state to server on changes (for multi-device real-time link)
  useEffect(() => {
    if (examQuestions.length > 0 && !loadingExam) {
      const delayDebounceFn = setTimeout(() => {
        fetch(`${API_BASE}/api/session/exam`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            examQuestions,
            examRevealed,
            examAnswers,
            examTopic,
            tableAnswers: examTableAnswersRef.current,
            tableGradingResults: examTableGradingResults,
            tutorAnswers,
            tutorInputText,
            chatHistory,
            savedExamScroll: examBodyRef.current ? examBodyRef.current.scrollTop : (savedExamScroll.current || 0)
          })
        }).catch(e => console.warn('종합평가 세션 자동 동기화 실패:', e));
      }, 5000); // 5-second debounce to prevent spamming server on rapid clicks

      return () => clearTimeout(delayDebounceFn);
    }
  }, [examQuestions, examRevealed, examAnswers, examTopic, examTableAnswers, examTableGradingResults, tutorAnswers, chatHistory, loadingExam]);

  // 백그라운드 실시간 덮어쓰기 폴링은 제거하고 진입/새로고침 시에만 동기화하도록 간소화

  const forceSaveActiveSessions = async (isUnloading = false, isResetAction = false, overrideData = null) => {
    const promises = [];

    const finalQuestions = (overrideData && overrideData.questions !== undefined) ? overrideData.questions : aiQuestions;
    const currentTopic = selectedTopicRef.current;

    // 1) Save active review session immediately to localStorage (synchronously)
    if (currentTopic && currentTopic.id && finalQuestions.length > 0) {
      console.log('[forceSaveActiveSessions] Immediately saving active review session, sessionId:', reviewSessionId);
      const activeSid = (overrideData && overrideData._sessionIdOverride) || reviewSessionId || getOrCreateSessionId(currentTopic.id, currentTopic.schedule_id, currentTopic.review_round);
      const key = currentTopic.schedule_id 
        ? `anti_review_progress_sched_${currentTopic.schedule_id}_${activeSid}`
        : `anti_review_progress_${currentTopic.id}_${activeSid}`;

      // [🚨 닫기 시 즉시 동기화 가드] DOM에서 최신 input/textarea 데이터 직접 수집하여 React state 지연 극복
      const latestTableAnswers = { ...tableAnswers };
      try {
        document.querySelectorAll('.table-quiz-input, .subjective-quiz-textarea').forEach(el => {
          const answerKey = el.getAttribute('data-answer-key');
          if (answerKey) {
            latestTableAnswers[answerKey] = el.value;
          }
        });
      } catch (err) {
        console.warn('[forceSaveActiveSessions] DOM scrape failed:', err);
      }

      const finalSelectedAnswers = (overrideData && overrideData.selectedAnswers !== undefined) ? overrideData.selectedAnswers : selectedAnswersRef.current;
      const finalRevealedQuestions = (overrideData && overrideData.revealedQuestions !== undefined) ? overrideData.revealedQuestions : revealedQuestionsRef.current;
      const finalTableAnswers = (overrideData && overrideData.tableAnswers !== undefined) ? overrideData.tableAnswers : latestTableAnswers;
      const finalTableGradingResults = (overrideData && overrideData.tableGradingResults !== undefined) ? overrideData.tableGradingResults : tableGradingResultsRef.current;
      const finalChatHistory = (overrideData && overrideData.chatHistory !== undefined) ? overrideData.chatHistory : chatHistoryRef.current;
      const finalTutorAnswers = (overrideData && overrideData.tutorAnswers !== undefined) ? overrideData.tutorAnswers : tutorAnswersRef.current;
      const finalTutorInputText = (overrideData && overrideData.tutorInputText !== undefined) ? overrideData.tutorInputText : tutorInputTextRef.current;

      // Local storage saving disabled per user instructions

      const questionsStr = JSON.stringify(finalQuestions);
      const chatHistoryStr = JSON.stringify(finalChatHistory);

      const requestPayload = {
        topicId: currentTopic.id,
        scheduleId: currentTopic.schedule_id,
        sessionId: activeSid,
        selectedAnswers: finalSelectedAnswers,
        revealedQuestions: finalRevealedQuestions,
        tableAnswers: finalTableAnswers,
        tableGradingResults: finalTableGradingResults,
        tutorAnswers: finalTutorAnswers,
        tutorInputText: finalTutorInputText,
        isResetAction,
        savedQuizScroll: quizBodyRef.current ? quizBodyRef.current.scrollTop : (savedQuizScroll.current || 0)
      };

      if (isResetAction || questionsStr !== syncedQuestionsRef.current || (overrideData && overrideData.questions !== undefined)) {
        requestPayload.questions = finalQuestions;
        syncedQuestionsRef.current = questionsStr;
      }
      if (chatHistoryStr !== syncedChatHistoryRef.current) {
        requestPayload.chatHistory = finalChatHistory;
        syncedChatHistoryRef.current = chatHistoryStr;
      }

      const fetchOpts = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload)
      };
      if (isUnloading) {
        fetchOpts.keepalive = true;
      }
      promises.push(
        fetch(`${API_BASE}/api/session/review`, fetchOpts)
          .catch(e => console.warn('복습 세션 긴급 동기화 실패:', e))
      );
    }

    // 2) Save active exam session immediately to localStorage (synchronously)
    if (examQuestions.length > 0 && !loadingExam) {
      console.log('[forceSaveActiveSessions] Immediately saving active exam session');
      // Exam local storage saving disabled per user instructions

      const finalExamQuestions = (overrideData && overrideData.examQuestions !== undefined) ? overrideData.examQuestions : examQuestionsRef.current;
      const finalExamRevealed = (overrideData && overrideData.examRevealed !== undefined) ? overrideData.examRevealed : examRevealedRef.current;
      const finalExamAnswers = (overrideData && overrideData.examAnswers !== undefined) ? overrideData.examAnswers : examAnswersRef.current;
      const finalExamTableGradingResults = (overrideData && overrideData.examTableGradingResults !== undefined) ? overrideData.examTableGradingResults : examTableGradingResultsRef.current;
      const finalExamTutorAnswers = (overrideData && overrideData.tutorAnswers !== undefined) ? overrideData.tutorAnswers : tutorAnswersRef.current;
      const finalExamTutorInputText = (overrideData && overrideData.tutorInputText !== undefined) ? overrideData.tutorInputText : tutorInputTextRef.current;
      const finalExamChatHistory = (overrideData && overrideData.chatHistory !== undefined) ? overrideData.chatHistory : chatHistoryRef.current;

      const fetchOpts = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examQuestions: finalExamQuestions,
          examRevealed: finalExamRevealed,
          examAnswers: finalExamAnswers,
          examTopic,
          tableAnswers: examTableAnswersRef.current,
          tableGradingResults: finalExamTableGradingResults,
          tutorAnswers: finalExamTutorAnswers,
          tutorInputText: finalExamTutorInputText,
          chatHistory: finalExamChatHistory,
          savedExamScroll: examBodyRef.current ? examBodyRef.current.scrollTop : (savedExamScroll.current || 0)
        })
      };
      if (isUnloading) {
        fetchOpts.keepalive = true;
      }
      promises.push(
        fetch(`${API_BASE}/api/session/exam`, fetchOpts)
          .catch(e => console.warn('종합평가 세션 긴급 동기화 실패:', e))
      );
    }

    if (promises.length > 0) {
      await Promise.all(promises);
    }

    // 3) Save general app state immediately to localStorage (synchronously)
    try {
      localStorage.setItem('anti_app_state', JSON.stringify({
        viewMode,
        selectedTopic,
        openSections,
        isFallback,
        showExam,
      }));
    } catch (e) {
      console.warn('Unload anti_app_state localStorage save failed:', e);
    }
  };

  // ── Auto-save active sessions when leaving/reloading the page (using ref to avoid re-registering listeners)
  const forceSaveRef = useRef(forceSaveActiveSessions);
  forceSaveRef.current = forceSaveActiveSessions;
  useEffect(() => {
    const handleBeforeUnload = () => {
      forceSaveRef.current(true);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
    };
  }, []);

  // ── Debounced Auto-Save to Server (Idea 1) & Visibility Sync (Idea 2) ──


  const syncReviewSessionImmediately = (questionsOverride = null, extraOverrideData = null, sessionIdOverride = null) => {
    const overrideObj = extraOverrideData ? { ...extraOverrideData } : {};
    if (questionsOverride) {
      overrideObj.questions = questionsOverride;
    }
    if (sessionIdOverride) {
      overrideObj._sessionIdOverride = sessionIdOverride;
    }
    return forceSaveActiveSessions(false, false, overrideObj);
  };

  const refreshActiveReviewSession = async (forceRefresh = false) => {
    if (!selectedTopic || !selectedTopic.id) return;
    console.log('[Auto-Sync] Pulling latest session from server...');
    const topicId = selectedTopic.id;
    const finalScheduleId = selectedTopic.schedule_id;
    const isMixed = topicId && typeof topicId === 'string' && topicId.startsWith('mixed_');
    const activeSid = isMixed ? (reviewSessionId || `sess_${topicId}`) : (reviewSessionId || getOrCreateSessionId(selectedTopic.id, selectedTopic.schedule_id, selectedTopic.review_round));
    try {
      const res = await fetch(`${API_BASE}/api/session/review?topicId=${topicId}&scheduleId=${finalScheduleId || ''}&sessionId=${activeSid}&t=${Date.now()}`);
      if (res.ok) {
        const resData = await res.json();
        if (resData.success && resData.data) {
          const server = resData.data;
          
          const isSame = !forceRefresh &&
                         aiQuestions.length > 0 &&
                         JSON.stringify(server.selectedAnswers || {}) === JSON.stringify(selectedAnswers) &&
                         JSON.stringify(server.revealedQuestions || {}) === JSON.stringify(revealedQuestions) &&
                         JSON.stringify(server.tableAnswers || {}) === JSON.stringify(tableAnswers) &&
                         JSON.stringify(server.tableGradingResults || {}) === JSON.stringify(tableGradingResults) &&
                         JSON.stringify(server.tutorAnswers || {}) === JSON.stringify(tutorAnswers) &&
                         JSON.stringify(server.tutorInputText || {}) === JSON.stringify(tutorInputText) &&
                         JSON.stringify(server.chatHistory || []) === JSON.stringify(chatHistory);

          if (!isSame) {
            console.log('[Auto-Sync] Differences found, updating local state...');
            if (server.questions && Array.isArray(server.questions)) {
              setAiQuestions(server.questions.map(q => healQuizQuestionObject({ ...q, category: selectedTopic.category })));
            }
            setSelectedAnswers(server.selectedAnswers || {});
            setRevealedQuestions(server.revealedQuestions || {});
            setTableAnswers(server.tableAnswers || {});
            setTableGradingResults(server.tableGradingResults || {});
            setTutorAnswers(server.tutorAnswers || {});
            setTutorInputText(server.tutorInputText || {});
            setChatHistory(server.chatHistory || []);
            setReviewSessionId(activeSid);
          } else {
            console.log('[Auto-Sync] No differences found.');
          }
        }
      }
    } catch (e) {
      console.warn('[Auto-Sync] Failed to refresh active review session:', e);
    }
  };


  // Effect 1: Debounced Auto-Save (Idea 1) - Disabled per user instructions
  /*
  useEffect(() => {
    const hasActiveReview = !!(selectedTopic && selectedTopic.id && aiQuestions.length > 0);
    const hasActiveExam = !!(examQuestions.length > 0 && !loadingExam);
    if (!hasActiveReview && !hasActiveExam) return;

    if (autoSaveTimeoutRef.current) {
      clearTimeout(autoSaveTimeoutRef.current);
    }

    autoSaveTimeoutRef.current = setTimeout(() => {
      console.log('[Auto-Save] Triggering debounced auto-save...');
      forceSaveActiveSessions().catch(err => console.warn('Auto-save failed:', err));
    }, 1500);

    return () => {
      if (autoSaveTimeoutRef.current) {
        clearTimeout(autoSaveTimeoutRef.current);
      }
    };
  }, [
    selectedTopic?.id,
    aiQuestions,
    selectedAnswers,
    revealedQuestions,
    tableAnswers,
    tableGradingResults,
    tutorAnswers,
    tutorInputText,
    chatHistory,
    examQuestions,
    examRevealed,
    examAnswers,
    examTableAnswers,
    examTableGradingResults
  ]);
  */


const handlePullToRefreshReload = async (mode) => {
    if (mode === 'review' && selectedTopic) {
      const topicId = selectedTopic.id;
      const scheduleId = selectedTopic.schedule_id || '';
      try {
        const res = await fetch(`${API_BASE}/api/session/review?topicId=${topicId}&scheduleId=${scheduleId}`);
        const resData = await res.json();
        if (resData.success && resData.data) {
          const server = resData.data;
          if (server.questions && Array.isArray(server.questions)) {
            setAiQuestions(server.questions.map(q => healQuizQuestionObject({ ...q, category: selectedTopic.category })));
          }
          setSelectedAnswers(server.selectedAnswers || {});
          setRevealedQuestions(server.revealedQuestions || {});
          setTableAnswers(server.tableAnswers || {});
          setTableGradingResults(server.tableGradingResults || {});
          setTutorAnswers(server.tutorAnswers || {});
          setTutorInputText(server.tutorInputText || {});
          setChatHistory(server.chatHistory || []);
          showNotification('복습 데이터를 최신 상태로 동기화했습니다!', 'success');
        } else {
          showNotification('동기화할 세션 데이터가 없습니다.', 'info');
        }
      } catch (err) {
        console.warn('Pull-to-refresh review sync error:', err);
        showNotification('서버 동기화 실패', 'error');
      } finally {
        setReviewRefreshing(false);
        setReviewPull(0);
      }
    } else if (mode === 'exam') {
      try {
        const res = await fetch(`${API_BASE}/api/session/exam?t=${Date.now()}`);
        const resData = await res.json();
        if (resData && resData.data) {
          const server = resData.data;
          if (server.examQuestions && Array.isArray(server.examQuestions)) {
            setExamQuestions(server.examQuestions.map(q => healQuizQuestionObject(q)));
          }
          setExamAnswers(server.examAnswers || {});
          setExamRevealed(server.examRevealed || {});
          setExamTableAnswers(server.examTableAnswers || {});
          setExamTableGradingResults(server.examTableGradingResults || {});
          if (server.examTopic) setExamTopic(server.examTopic);
          setChatHistory(server.chatHistory || []);
          showNotification('종합평가 데이터를 최신 상태로 동기화했습니다!', 'success');
        } else {
          showNotification('동기화할 종합평가 데이터가 없습니다.', 'info');
        }
      } catch (err) {
        console.warn('Pull-to-refresh exam sync error:', err);
        showNotification('서버 동기화 실패', 'error');
      } finally {
        setExamRefreshing(false);
        setExamPull(0);
      }
    }
  };

  const getCurrentTabIndex = () => {
    if (showAnswerSheet) return 3;
    if (showTheoryExam) return 2;
    if (showFormulaExam) return 1;
    return 0; // dashboard
  };

  const navigateToTabByIndex = (index) => {
    forceSaveActiveSessions();
    if (index === 0) {
      setShowFormulaExam(false);
      setShowTheoryExam(false);
      setShowAnswerSheet(false);
      setViewMode('dashboard');
    } else if (index === 1) {
      setShowFormulaExam(true);
      setShowTheoryExam(false);
      setShowAnswerSheet(false);
    } else if (index === 2) {
      setShowFormulaExam(false);
      setShowTheoryExam(true);
      setShowAnswerSheet(false);
    } else if (index === 3) {
      setShowFormulaExam(false);
      setShowTheoryExam(false);
      setShowAnswerSheet(true);
    }
  };

  // Handle swipe gestures for mobile portrait view navigation
  const globalTouchStartX = useRef(0);
  const globalTouchStartY = useRef(0);

  useEffect(() => {
    const handleTouchStart = (e) => {
      // Only track in mobile portrait and when no quiz/exam modals are open, and not in 'all_topics' view
      if (!isDesktop && !selectedTopic && !showExam && !showFormulaExam && !showTheoryExam && !showAnswerSheet && viewMode !== 'all_topics') {
        globalTouchStartX.current = e.touches[0].clientX;
        globalTouchStartY.current = e.touches[0].clientY;
      }
    };

    const handleTouchEnd = (e) => {
      if (!isDesktop && !selectedTopic && !showExam && !showFormulaExam && !showTheoryExam && !showAnswerSheet && viewMode !== 'all_topics') {
        // Exclude inputs, textareas, etc.
        const target = e.target;
        if (target && target.closest('input, textarea, [contenteditable="true"], button, a, select')) {
          return;
        }

        const deltaX = e.changedTouches[0].clientX - globalTouchStartX.current;
        const deltaY = e.changedTouches[0].clientY - globalTouchStartY.current;

        // If swipe horizontal delta is high and vertical is low
        if (Math.abs(deltaX) > 80 && Math.abs(deltaY) < 40) {
          const currentIndex = getCurrentTabIndex();
          
          // Swipe on today's dashboard tab with active review session -> Open the active review
          if (viewMode === 'dashboard' && !showFormulaExam && !showTheoryExam && !showAnswerSheet && lastActiveReview) {
            handleOpenLastActiveReview();
            return;
          }

          if (deltaX < 0) {
            // Swipe Left -> Go Next Tab (Index increases, loops to 0 at 3)
            const nextIndex = (currentIndex + 1) % 4;
            navigateToTabByIndex(nextIndex);
          } else {
            // Swipe Right -> Go Prev Tab (Index decreases, loops to 3 at 0)
            const prevIndex = (currentIndex - 1 + 4) % 4;
            navigateToTabByIndex(prevIndex);
          }
        }
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [viewMode, showFormulaExam, showTheoryExam, showAnswerSheet, selectedTopic, showExam, isDesktop, lastActiveReview]);


  // Load PDF.js dynamically when switching to image view for reports
  useEffect(() => {
    if (showFullReport && reportViewType === 'image' && !pdfjsLoaded) {
      if (window.pdfjsLib) {
        setPdfjsLoaded(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.4.120/pdf.min.js';
      script.onload = () => {
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.4.120/pdf.worker.min.js';
          setPdfjsLoaded(true);
        } else {
          console.warn('PDF.js script loaded but window.pdfjsLib is not defined.');
        }
      };
      script.onerror = (err) => {
        console.error('Failed to load PDF.js script:', err);
      };
      document.head.appendChild(script);
    }
  }, [showFullReport, reportViewType, pdfjsLoaded]);

  // Auto-scroll and focus on the first search match in grid tracker
  useEffect(() => {
    if (searchQuery && firstMatchRef.current) {
      firstMatchRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      firstMatchRef.current.focus();
    }
  }, [searchQuery]);

  const handleSuggestTitleFromImage = async (base64Data, type) => {
    if (!base64Data) return;
    if (!title.trim() || title === autoExtractedTitleRef.current) {
      setSuggestTitleLoading(true);
      try {
        const mimeType = type || 'image/png';
        const rawBase64 = base64Data.split(',')[1] || base64Data;
        const res = await fetch(`${API_BASE}/api/topics/suggest-title`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: rawBase64, mimeType })
        });
        const data = await res.json();
        if (data.title) {
          setTitle(data.title);
          autoExtractedTitleRef.current = data.title;
          showNotification(`[추천 제목] "${data.title}"이 자동으로 입력되었습니다.`, 'success');
        }
      } catch (err) {
        console.warn('Failed to suggest title from image:', err);
      } finally {
        setSuggestTitleLoading(false);
      }
    }
  };

  const handleSuggestTitleFromHtml = async (htmlText) => {
    if (!htmlText || !htmlText.trim()) return;
    if (!title.trim() || title === autoExtractedTitleRef.current) {
      setSuggestTitleLoading(true);
      try {
        const res = await fetch(`${API_BASE}/api/topics/suggest-title`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ htmlText })
        });
        const data = await res.json();
        if (data.title) {
          setTitle(data.title);
          autoExtractedTitleRef.current = data.title;
          showNotification(`[추천 제목] "${data.title}"이 자동으로 입력되었습니다.`, 'success');
        }
      } catch (err) {
        console.warn('Failed to suggest title from html:', err);
      } finally {
        setSuggestTitleLoading(false);
      }
    }
  };

  // Form Submit (Uses the UI referenceDate as baseDate to maintain perfect study session alignment)
  const handleRegisterTopic = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      showNotification('토픽 제목을 입력해 주세요.', 'error');
      return;
    }

    setSubmitLoading(true);
    const formData = new FormData();
    formData.append('title', title);
    formData.append('keywords', keywords);
    formData.append('baseDate', referenceDate); // Fixes midnight timezone shifts
    formData.append('category', category);
    
    let fileToUpload = pdfFile;
    const htmlVal = htmlTextareaRef.current ? htmlTextareaRef.current.value : '';

    const readAsDataURL = (file) => {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (event) => resolve(event.target.result);
        reader.onerror = (err) => reject(err);
        reader.readAsDataURL(file);
      });
    };

    if (category === '계산' && calculationImageFiles.length > 0 && htmlVal.trim()) {
      try {
        let embeddedImagesHtml = '';
        for (const file of calculationImageFiles) {
          const base64DataUrl = await readAsDataURL(file);
          embeddedImagesHtml += `<div style="text-align: center; margin-bottom: 20px;"><img src="${base64DataUrl}" style="max-width: 100%; height: auto; border-radius: 8px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -1px rgba(0,0,0,0.06);"/></div>\n`;
        }
        const combinedHtml = `${embeddedImagesHtml}<!-- ANTIGRAVITY_SCREENSHOT_END -->\n${htmlVal}`;
        const blob = new Blob([combinedHtml], { type: 'text/html' });
        fileToUpload = new window.File([blob], `${title.trim()}.html`, { type: 'text/html' });
      } catch (err) {
        console.error('Failed to read calculation images for HTML combining:', err);
        const blob = new Blob([htmlVal], { type: 'text/html' });
        fileToUpload = new window.File([blob], `${title.trim()}.html`, { type: 'text/html' });
      }
    } else if (htmlVal.trim()) {
      const blob = new Blob([htmlVal], { type: 'text/html' });
      fileToUpload = new window.File([blob], `${title.trim()}.html`, { type: 'text/html' });
    } else if (calculationImageFiles.length > 0) {
      try {
        let embeddedImagesHtml = '';
        for (const file of calculationImageFiles) {
          const base64DataUrl = await readAsDataURL(file);
          embeddedImagesHtml += `<div style="text-align: center; margin-bottom: 20px;"><img src="${base64DataUrl}" style="max-width: 100%; height: auto; border-radius: 8px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -1px rgba(0,0,0,0.06);"/></div>\n`;
        }
        const combinedHtml = `${embeddedImagesHtml}<!-- ANTIGRAVITY_SCREENSHOT_END -->`;
        const blob = new Blob([combinedHtml], { type: 'text/html' });
        fileToUpload = new window.File([blob], `${title.trim()}.html`, { type: 'text/html' });
      } catch (err) {
        console.error('Failed to read calculation images for combining:', err);
        if (calculationImageFiles.length === 1) {
          fileToUpload = calculationImageFiles[0];
        }
      }
    }

    if (fileToUpload) {
      formData.append('pdf', fileToUpload);
      formData.append('fileNameUtf8', fileToUpload.name);
    }

    try {
      const res = await fetch(`${API_BASE}/api/topics`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();

      if (res.ok) {
        showNotification('새로운 토픽 등록 및 1회차 복습 스케줄 생성이 완료되었습니다!');
        
        // 공부 토픽 등록 성공 시 업로드한 파일이 있으면 답안지에도 자동 업로드/AI 분석 수행
        if (fileToUpload) {
          handleUploadAnswersheetPdf(fileToUpload);
        }

        setTitle('');
        setKeywords('');
        setPdfFile(null);
        setCalculationImageFiles([]);
        setCalculationImagePreviews([]);
        setCategory('일반');
        autoExtractedTitleRef.current = '';
        if (htmlTextareaRef.current) htmlTextareaRef.current.value = '';
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (imageInputRef.current) imageInputRef.current.value = '';
        
        // Refresh
        fetchTodayReviews(referenceDate);
        fetchAllTopics();
      } else {
        showNotification(data.error || '토픽 등록에 실패했습니다.', 'error');
      }
    } catch (err) {
      console.error('Registration error:', err);
      showNotification('서버 통신 오류로 등록에 실패했습니다.', 'error');
    } finally {
      setSubmitLoading(false);
    }
  };

  // Mark specific schedule round as complete
  const handleCompleteReview = async (scheduleId, topicTitle, round, isBonus = false, topicId = null) => {
    if (typeof topicId === 'string' && topicId.startsWith('mixed_')) {
      const datePart = topicId.replace('mixed_', '');
      localStorage.setItem(`anti_mixed_completed_${datePart}`, 'true');
      showNotification('오늘의 필수 믹스복습 완료!');
      
      try {
        const getRes = await fetch(`${API_BASE}/api/session/mixed-completed?t=${Date.now()}`);
        if (getRes.ok) {
          const getBody = await getRes.json();
          const currentDates = (getBody && getBody.data && getBody.data.completedDates) || [];
          if (!currentDates.includes(datePart)) {
            currentDates.push(datePart);
            await fetch(`${API_BASE}/api/session/mixed-completed`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ completedDates: currentDates })
            });
          }
        }
      } catch (e) { 
        console.warn('Failed to sync mixed completion date to server:', e);
      }

      fetchTodayReviews(datePart);
      return;
    }

    if (isBonus && topicId) {
      try {
        const res = await fetch(`${API_BASE}/api/schedules/bonus/complete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ topicId, scheduleId })
        });
        if (res.ok) {
          setHiddenBonusTopicIds(prev => [...prev, topicId]);
          showNotification(`[${topicTitle}] 약점극복 복습 완료 처리가 완료되었습니다!`);
          fetchTodayReviews(referenceDate);
          fetchAllTopics();
        } else {
          showNotification('약점극복 복습 완료 처리에 실패했습니다.', 'error');
        }
      } catch (e) {
        console.warn('보너스 완료 이력 기록 실패:', e);
        showNotification('서버 오류로 약점극복 복습 완료 처리에 실패했습니다.', 'error');
      }
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/schedules/${scheduleId}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ referenceDate, topic_id: topicId, review_round: round })
      });
      const data = await res.json();

      if (res.ok) {
        showNotification(`[${topicTitle}] ${round}회차 복습 완료 처리가 완료되었습니다!`);
        fetchTodayReviews(referenceDate);
        fetchAllTopics();
      } else {
        showNotification(data.error || '복습 완료 처리에 실패했습니다.', 'error');
      }
    } catch (err) {
      console.error('Review completion error:', err);
      showNotification('서버 오류로 완료 처리에 실패했습니다.', 'error');
    }
  };

  // 읽기 전용 복습 닫기 처리
  const handleCloseReadOnlyQuiz = () => {
    setSelectedTopic(null);
    setAiQuestions([]);
    setRevealedQuestions({});
    setSelectedAnswers({});
    setOpenSections({});
    setReviewOptionExplanations({});
    lastQuizTopicId.current = null;
    lastQuizScheduleId.current = null;
  };

  const handleReadOnlyScoreUpdate = async () => {
    if (!selectedTopic || !selectedTopic.isReadOnly) return;
    const scheduleId = lastQuizScheduleId.current || selectedTopic.schedule_id;
    if (!scheduleId || scheduleId === 9999 || scheduleId === '9999') {
      showNotification('유효한 복습 일정을 찾을 수 없어 점수를 업데이트하지 못했습니다.', 'error');
      return;
    }

    const updatedScore = Math.min(100, Math.max(0, Math.round(getReviewTotalScore() * 10) / 10));

    setLoadingAI(true);
    try {
      const saveSessionRes = await fetch(`${API_BASE}/api/session/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicId: selectedTopic.id,
          scheduleId: scheduleId,
          questions: aiQuestions,
          selectedAnswers: selectedAnswers,
          revealedQuestions: revealedQuestions,
          tableAnswers: tableAnswersRef.current,
          tableGradingResults: tableGradingResults,
          tutorAnswers: tutorAnswers,
          tutorInputText: tutorInputText,
          chatHistory: chatHistory
        })
      });

      const scoreRes = await fetch(`${API_BASE}/api/schedules/${scheduleId}/score`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score: updatedScore, topic_id: selectedTopic.id, review_round: selectedTopic.review_round })
      });

      if (saveSessionRes.ok && scoreRes.ok) {
        showNotification(`성적이 ${updatedScore}점으로 정상 업데이트되었습니다!`, 'success');
        fetchAllTopics();
        handleCloseReadOnlyQuiz();
      } else {
        const errData = await scoreRes.json().catch(() => ({}));
        showNotification(errData.error || '점수 업데이트에 실패했습니다.', 'error');
      }
    } catch (err) {
      console.error('Error updating score manually:', err);
      showNotification('서버 통신 중 오류가 발생했습니다.', 'error');
    } finally {
      setLoadingAI(false);
    }
  };

  // AI 복습 완료 버튼 클릭 시 처리
  const handleQuizCompleteClick = async () => {
    if (!selectedTopic) return;
    if (selectedTopic.isReadOnly) {
      handleCloseReadOnlyQuiz();
      return;
    }

    if (selectedTopic.id && typeof selectedTopic.id === 'string' && selectedTopic.id.startsWith('mixed_')) {
      const gradingPromises = [];
      const localGradingResults = { ...tableGradingResults };

      aiQuestions.forEach((q, idx) => {
        if (q.type === '주관식 (앞글자)') {
          const rowCount = q.tableData?.rows?.length || 0;
          let hasVal = false;
          for (let rIdx = 0; rIdx < rowCount; rIdx++) {
            if (tableAnswers[`${idx}_ROW_${rIdx}_ACRONYM`] || tableAnswers[`${idx}_ROW_${rIdx}_COMB`]) {
              hasVal = true;
              break;
            }
          }
          const hasGraded = tableGradingResults[`${idx}_ACRONYM_COMB`] !== undefined;
          if (hasVal && !hasGraded) {
            const p = gradeAcronymQuestion(idx, q).then(res => {
              if (res) Object.assign(localGradingResults, res);
              setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
            });
            gradingPromises.push(p);
          }
        } else if (q.tableData || q.comparisonTableData) {
          const inputIds = Object.keys(q.answers || {});
          let needsGrading = false;
          inputIds.forEach(inputId => {
            const normalizedId = /^[A-F]$/i.test(inputId) ? `INPUT_${inputId.toUpperCase().charCodeAt(0) - 65 + 1}` : inputId;
            const val = tableAnswers[`${idx}_${normalizedId}`];
            const hasVal = val !== undefined && val !== null && String(val).trim() !== '';
            const hasGraded = tableGradingResults[`${idx}_${normalizedId}`] !== undefined;
            if (hasVal && !hasGraded) {
              needsGrading = true;
            }
          });
          if (needsGrading) {
            const p = gradeTableQuestion(idx, q).then(res => {
              if (res) Object.assign(localGradingResults, res);
              setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
            });
            gradingPromises.push(p);
          }
        }
      });

      if (gradingPromises.length > 0) {
        setIsQuizCompleting(true);
        try {
          await Promise.all(gradingPromises);
        } catch (e) {} // anti-lens: ok non-fatal fallback guard
        setIsQuizCompleting(false);
      }

      const unsolvedNums = [];
      aiQuestions.forEach((q, idx) => {
        if (revealedQuestions[idx]) return;
        const isMC = q.options && q.options.length > 0;
        if (isMC) {
          if (selectedAnswers[idx] === undefined || selectedAnswers[idx] === '') {
            unsolvedNums.push(idx + 1);
          }
        } else if (q.type === '주관식 (앞글자)') {
          const rowCount = q.tableData?.rows?.length || 0;
          const val = Array.from({ length: rowCount })
            .map((_, rIdx) => (tableAnswers[`${idx}_ROW_${rIdx}_ACRONYM`] || '').trim())
            .join('');
          const hasAcronym = val.length > 0;
          let hasEmptyRow = false;
          for (let rIdx = 0; rIdx < rowCount; rIdx++) {
            const rowVal = tableAnswers[`${idx}_ROW_${rIdx}_ACRONYM`];
            const combVal = tableAnswers[`${idx}_ROW_${rIdx}_COMB`];
            if (!rowVal || !combVal || String(rowVal).trim() === '' || String(combVal).trim() === '') {
              hasEmptyRow = true;
            }
          }
          if (!hasAcronym || hasEmptyRow) {
            unsolvedNums.push(idx + 1);
          }
        } else if (q.tableData || q.comparisonTableData || (q.answers && Object.keys(q.answers).some(k => k.startsWith('INPUT_'))) || isFlowchartQuestion(idx, q, false)) {
          let inputIds = Object.keys(q.answers || {});
          if (inputIds.length === 0 && q.question) {
            const matches = q.question.match(/\(([A-F])\)/g);
            if (matches) {
              const uniqueLetters = [...new Set(matches.map(m => m.replace(/[()]/g, '')))];
              inputIds = uniqueLetters.map(letter => {
                const letterIdx = letter.charCodeAt(0) - 65;
                return `INPUT_${letterIdx + 1}`;
              });
            }
          }
          let hasEmpty = false;
          inputIds.forEach(inputId => {
            const normalizedId = /^[A-F]$/i.test(inputId) ? `INPUT_${inputId.toUpperCase().charCodeAt(0) - 65 + 1}` : inputId;
            const val = tableAnswers[`${idx}_${normalizedId}`];
            if (val === undefined || val === null || String(val).trim() === '') {
              hasEmpty = true;
            }
          });
          if (hasEmpty) {
            unsolvedNums.push(idx + 1);
          }
        } else {
          const isEssay = q.type === '주관식 (서술)' || q.subtype === '서술';
          if (isEssay) {
            if (!revealedQuestions[idx]) {
              unsolvedNums.push(idx + 1);
            }
          } else {
            // Regular subjective
            const val = tableAnswers[`${idx}_INPUT`];
            if (val === undefined || val === null || String(val).trim() === '') {
              unsolvedNums.push(idx + 1);
            }
          }
        }
      });

      if (unsolvedNums.length > 0) {
        await new Promise(resolve => setTimeout(resolve, 50));
        const confirmComplete = window.confirm(`풀지 않은 문제가 있습니다 (${unsolvedNums.join(', ')}번 문제). 완료할까요?`);
        if (!confirmComplete) return;
      }

      let totalScoreObtained = 0;
      const scoredIndices = aiQuestions.map((_, i) => i);
      const M = scoredIndices.length;
      const baseWeight = M > 0 ? Math.floor(100 / M) : 10;
      const remainder = M > 0 ? (100 - (baseWeight * M)) : 0;

      aiQuestions.forEach((q, idx) => {
        const sIdx = scoredIndices.indexOf(idx);
        const W = sIdx !== -1 ? (sIdx < remainder ? (baseWeight + 1) : baseWeight) : 0;
        let sumVal = 0;
        let countVal = 0;

        if (q.type === '주관식 (앞글자)') {
          const combGrading = localGradingResults[`${idx}_ACRONYM_COMB`];
          if (combGrading && combGrading.score !== undefined) {
            sumVal += combGrading.score;
          }
          countVal++;

          const rowCount = q.tableData?.rows?.length || 0;
          for (let rIdx = 0; rIdx < rowCount; rIdx++) {
            const rowGrading = localGradingResults[`${idx}_ROW_${rIdx}_COMB`];
            if (rowGrading && rowGrading.score !== undefined) {
              sumVal += rowGrading.score;
            }
            countVal++;
          }
          if (countVal > 0) {
            totalScoreObtained += (sumVal / (countVal * 10)) * W;
          }
        } else if (q.tableData || q.comparisonTableData) {
          const inputIds = Object.keys(q.answers || {});
          inputIds.forEach(inputId => {
            const grading = localGradingResults[`${idx}_${inputId}`];
            if (grading && grading.score !== undefined) {
              sumVal += grading.score;
            }
          });
          if (inputIds.length > 0) {
            totalScoreObtained += (sumVal / (inputIds.length * 10)) * W;
          }
        }
      });

      const scoreMC = Math.round(totalScoreObtained * 10) / 10;

      await fetch(`${API_BASE}/api/session/review/topic/${selectedTopic.id}`, { method: 'DELETE' })
        .catch(e => console.warn('Sync delete mixed session failed:', e));

      const datePart = selectedTopic.id.replace('mixed_', '');
      localStorage.setItem(`anti_mixed_completed_${datePart}`, 'true');

      try {
        const getRes = await fetch(`${API_BASE}/api/session/mixed-completed?t=${Date.now()}`);
        if (getRes.ok) {
          const getBody = await getRes.json();
          const currentDates = (getBody && getBody.data && getBody.data.completedDates) || [];
          if (!currentDates.includes(datePart)) {
            currentDates.push(datePart);
            await fetch(`${API_BASE}/api/session/mixed-completed`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ completedDates: currentDates })
            });
          }
        }
      } catch (e) {
        console.warn('Failed to sync mixed completion date to server:', e);
      }

      showNotification(`오늘의 필수 믹스복습 완료! (성적: ${scoreMC}점)`, 'success');

      setSelectedTopic(null);
      setAiQuestions([]);
      setRevealedQuestions({});
      setSelectedAnswers({});
      setOpenSections({});
      setReviewOptionExplanations({});
      setTableAnswers({});
      setTableGradingResults({});
      setTutorAnswers({});
      setTutorInputText({});
      setChatHistory([]);

      fetchTodayReviews(referenceDate);
      return;
    }

    // ── [자동 채점] 입력은 하였으나 채점하지 않은 주관식/표채우기 문제 자동 일괄 채점 진행
    const gradingPromises = [];
    const localGradingResults = { ...tableGradingResults };

    aiQuestions.forEach((q, idx) => {
      const isMC = q.options && q.options.length > 0;
      if (q.type === '주관식 (앞글자)') {
        const rowCount = q.tableData?.rows?.length || 0;
        let hasVal = false;
        for (let rIdx = 0; rIdx < rowCount; rIdx++) {
          if (tableAnswers[`${idx}_ROW_${rIdx}_ACRONYM`] || tableAnswers[`${idx}_ROW_${rIdx}_COMB`]) {
            hasVal = true;
            break;
          }
        }
        const hasGraded = tableGradingResults[`${idx}_ACRONYM_COMB`] !== undefined;
        if (hasVal && !hasGraded) {
          console.log(`[Auto-Grading] Grading acronym question index=${idx} before completion...`);
          const p = gradeAcronymQuestion(idx, q).then(res => {
            if (res) {
              Object.assign(localGradingResults, res);
            }
            setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
          });
          gradingPromises.push(p);
        }
      } else if (!isMC && !q.tableData && !q.comparisonTableData) {
        const isEssay = q.type === '주관식 (서술)' || q.subtype === '서술';
        if (!isEssay) {
          const val = tableAnswers[`${idx}_INPUT`];
          const hasVal = val !== undefined && val !== null && String(val).trim() !== '';
          const hasGraded = tableGradingResults[`${idx}_INPUT`] !== undefined;
          if (hasVal && !hasGraded) {
            console.log(`[Auto-Grading] Grading subjective question index=${idx} before completion...`);
            const p = gradeSubjectiveQuestion(idx, q).then(res => {
              if (res) {
                localGradingResults[`${idx}_INPUT`] = res;
              }
              setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
            });
            gradingPromises.push(p);
          }
        }
      } else if (!isMC && (q.tableData || q.comparisonTableData)) {
        let needsGrading = false;
        let targetAutoInputs = null;
        if (isOverviewReview(q)) {
          const firstTableInputs = [];
          const secondTableInputs = [];
          if (q.tableData && q.tableData.rows) {
            q.tableData.rows.forEach(row => {
              row.forEach(cell => {
                if (typeof cell === 'string' && cell.includes('[INPUT_')) {
                  firstTableInputs.push(cell.replace('[', '').replace(']', '').trim());
                }
              });
            });
          }
          if (q.comparisonTableData && q.comparisonTableData.rows) {
            q.comparisonTableData.rows.forEach(row => {
              row.forEach(cell => {
                if (typeof cell === 'string' && cell.includes('[INPUT_')) {
                  secondTableInputs.push(cell.replace('[', '').replace(']', '').trim());
                }
              });
            });
          }
          const isFirstGraded = (firstTableInputs.length > 0 && firstTableInputs.every(
            id => tableGradingResults[`${idx}_${id}`] !== undefined
          ));
          if (!isFirstGraded) {
            const has1stVal = firstTableInputs.some(id => {
              const val = tableAnswers[`${idx}_${id}`];
              return val !== undefined && val !== null && String(val).trim() !== '';
            });
            if (has1stVal) {
              needsGrading = true;
              targetAutoInputs = firstTableInputs;
            }
          } else {
            const has2ndVal = secondTableInputs.some(id => {
              const val = tableAnswers[`${idx}_${id}`];
              return val !== undefined && val !== null && String(val).trim() !== '';
            });
            if (has2ndVal) {
              needsGrading = true;
              targetAutoInputs = secondTableInputs;
            }
          }
        } else {
          const inputIds = Object.keys(q.answers || {});
          inputIds.forEach(inputId => {
            const normalizedId = /^[A-F]$/i.test(inputId) ? `INPUT_${inputId.toUpperCase().charCodeAt(0) - 65 + 1}` : inputId;
            const val = tableAnswers[`${idx}_${normalizedId}`];
            const hasVal = val !== undefined && val !== null && String(val).trim() !== '';
            const hasGraded = tableGradingResults[`${idx}_${normalizedId}`] !== undefined;
            if (hasVal && !hasGraded) {
              needsGrading = true;
            }
          });
        }
        if (needsGrading) {
          console.log(`[Auto-Grading] Grading table question index=${idx} before completion...`);
          const p = gradeTableQuestion(idx, q, targetAutoInputs).then(res => {
            if (res) {
              Object.assign(localGradingResults, res);
            }
            setRevealedQuestions(prev => ({ ...prev, [idx]: true }));
          });
          gradingPromises.push(p);
        }
      }
    });

    if (gradingPromises.length > 0) {
      setIsQuizCompleting(true);
      try {
        await Promise.all(gradingPromises);
        console.log('[Auto-Grading] All pending subjective questions graded.');
      } catch (err) {
        console.warn('[Auto-Grading] Error during automatic grading:', err);
      } finally {
        setIsQuizCompleting(false);
      }
    }

    // Check for unsolved questions
    const unsolvedNums = [];
    aiQuestions.forEach((q, idx) => {
      if (revealedQuestions[idx]) return;
      const isMC = q.options && q.options.length > 0;
      if (isMC) {
        if (selectedAnswers[idx] === undefined || selectedAnswers[idx] === '') {
          unsolvedNums.push(idx + 1);
        }
      } else if (q.type === '주관식 (앞글자)') {
        const rowCount = q.tableData?.rows?.length || 0;
        const val = Array.from({ length: rowCount })
          .map((_, rIdx) => (tableAnswers[`${idx}_ROW_${rIdx}_ACRONYM`] || '').trim())
          .join('');
        const hasAcronym = val.length > 0;
        let hasEmptyRow = false;
        for (let rIdx = 0; rIdx < rowCount; rIdx++) {
          const rowVal = tableAnswers[`${idx}_ROW_${rIdx}_ACRONYM`];
          const combVal = tableAnswers[`${idx}_ROW_${rIdx}_COMB`];
          if (!rowVal || !combVal || String(rowVal).trim() === '' || String(combVal).trim() === '') {
            hasEmptyRow = true;
          }
        }
        if (!hasAcronym || hasEmptyRow) {
          unsolvedNums.push(idx + 1);
        }
      } else if (q.tableData || q.comparisonTableData || (q.answers && Object.keys(q.answers).some(k => k.startsWith('INPUT_'))) || isFlowchartQuestion(idx, q, false)) {
        let inputIds = Object.keys(q.answers || {});
        if (inputIds.length === 0 && q.question) {
          const matches = q.question.match(/\(([A-F])\)/g);
          if (matches) {
            const uniqueLetters = [...new Set(matches.map(m => m.replace(/[()]/g, '')))];
            inputIds = uniqueLetters.map(letter => {
              const letterIdx = letter.charCodeAt(0) - 65;
              return `INPUT_${letterIdx + 1}`;
            });
          }
        }
        let hasEmpty = false;
        inputIds.forEach(inputId => {
          const normalizedId = /^[A-F]$/i.test(inputId) ? `INPUT_${inputId.toUpperCase().charCodeAt(0) - 65 + 1}` : inputId;
          const val = tableAnswers[`${idx}_${normalizedId}`];
          if (val === undefined || val === null || String(val).trim() === '') {
            hasEmpty = true;
          }
        });
        if (hasEmpty) {
          unsolvedNums.push(idx + 1);
        }
      } else {
        const isEssay = q.type === '주관식 (서술)' || q.subtype === '서술';
        if (isEssay) {
          if (!revealedQuestions[idx]) {
            unsolvedNums.push(idx + 1);
          }
        } else {
          // Regular subjective
          const val = tableAnswers[`${idx}_INPUT`];
          if (val === undefined || val === null || String(val).trim() === '') {
            unsolvedNums.push(idx + 1);
          }
        }
      }
    });

    if (unsolvedNums.length > 0) {
      await new Promise(resolve => setTimeout(resolve, 50));
      const confirmComplete = window.confirm(`풀지 않은 문제가 있습니다 (${unsolvedNums.join(', ')}번 문제). 완료할까요?`);
      if (!confirmComplete) {
        return;
      }
    }
    
    let sId = selectedTopic.schedule_id;
    let sRound = selectedTopic.review_round;

    // 만약 schedule_id가 없을 경우, 오늘 대기 중인 복습 일정 중에 매칭되는 것이 있는지 탐색
    if (!sId && todayReviews.length > 0) {
      const matchingReview = todayReviews.find(
        (r) => r.topic_id === selectedTopic.id && r.status !== 'completed'
      );
      if (matchingReview) {
        sId = matchingReview.schedule_id;
        sRound = matchingReview.review_round;
      }
    }

    // 종합 점수(배점) 계산
    let totalScoreObtained = 0;
    let correctCount = 0;

    const scoredIndices = [];
    aiQuestions.forEach((_, i) => {
      scoredIndices.push(i);
    });
    const M = scoredIndices.length;
    const baseWeight = M > 0 ? Math.floor(100 / M) : 10;
    const remainder = M > 0 ? (100 - (baseWeight * M)) : 0;

    aiQuestions.forEach((q, idx) => {
      
      const sIdx = scoredIndices.indexOf(idx);
      const W = sIdx !== -1 ? (sIdx < remainder ? (baseWeight + 1) : baseWeight) : 0;

      const isMC = q.options && q.options.length > 0;
      if (isMC) {
        const userAnswer = selectedAnswers[idx];
        const targetAns = getSanitizedMcAnswer(q);
        const isCorrect = userAnswer !== undefined && (userAnswer === targetAns || userAnswer === q.answer);
        if (isCorrect) {
          totalScoreObtained += W;
          correctCount++;
        }
      } else if (q.tableData || q.comparisonTableData) {
        const inputIds = Object.keys(q.answers || {});
        let sumVal = 0;
        let countVal = inputIds.length;
        inputIds.forEach(inputId => {
          const grading = localGradingResults[`${idx}_${inputId}`];
          if (grading && grading.score !== undefined) {
            sumVal += grading.score;
          }
        });
        if (countVal > 0) {
          const questionScore = (sumVal / (countVal * 10)) * W;
          totalScoreObtained += questionScore;
          if (questionScore >= (W / 2)) {
            correctCount++;
          }
        }
      } else {
        const grading = localGradingResults[`${idx}_INPUT`];
        if (grading && grading.score !== undefined) {
          const questionScore = (grading.score / 10) * W;
          totalScoreObtained += questionScore;
          if (questionScore >= (W / 2)) {
            correctCount++;
          }
        }
      }
    });

    const totalMC = M;
    const correctMC = correctCount;
    const scoreMC = totalMC > 0 ? Math.min(100, Math.max(0, Math.round(totalScoreObtained * 10) / 10)) : 100;

    try {
      // 퀴즈 결과 및 채점된 점수를 서버로 전송 (영구 보존 및 약점 극복 조건 탈출)
      const res = await fetch(`${API_BASE}/api/quiz/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schedule_id: sId || 9999,
          topic_id: selectedTopic.id,
          review_round: selectedTopic.review_round || sRound,
          total: totalMC,
          correctCount: correctMC,
          score: scoreMC,
          isPassed: true,
          isBonus: !!selectedTopic.isBonus,
          questions: aiQuestions,
          selectedAnswers: selectedAnswers,
          revealedQuestions: revealedQuestions,
          tableAnswers: tableAnswers,
          tableGradingResults: localGradingResults,
          referenceDate: referenceDate,
          tutorAnswers: tutorAnswers,
          tutorInputText: tutorInputText,
          chatHistory: chatHistory
        })
      });
      const data = await res.json();

      if (res.ok) {
        if (selectedTopic.isPractice) {
          showNotification(`[${selectedTopic.title}] 연습 복습이 완료되어 성적이 ${scoreMC}점으로 업데이트되었습니다!`, 'success');
        } else if (selectedTopic.isBonus) {
          // 약점 보완 추천은 즉시 클라이언트 숨김 처리
          setHiddenBonusTopicIds(prev => [...prev, selectedTopic.id]);
          showNotification(`[${selectedTopic.title}] 약점극복 복습이 완료되어 성적이 ${scoreMC}점으로 업데이트되었습니다!`, 'success');
        } else {
          showNotification(`[${selectedTopic.title}] ${sRound}회차 복습 완료 및 성적이 ${scoreMC}점으로 업데이트되었습니다!`, 'success');
        }
        
        // 복습 완료 시 로컬 진행률 초기화
        const progressKey = selectedTopic.schedule_id 
          ? `anti_review_progress_sched_${selectedTopic.schedule_id}`
          : `anti_review_progress_${selectedTopic.id}`;
        localStorage.removeItem(progressKey);

        // 목록 갱신
        fetchTodayReviews(referenceDate);
        fetchAllTopics();

        const updatedActiveInfo = {
          topicId: selectedTopic.id,
          title: selectedTopic.title,
          keywords: selectedTopic.keywords || '',
          pdfName: selectedTopic.pdf_name || '',
          mode: 'completed',
          scheduleId: sId || 9999,
          reviewRound: sRound,
          isReadOnly: true,
          category: selectedTopic.category
        };
        localStorage.setItem('anti_last_active_review', JSON.stringify(updatedActiveInfo));
        setLastActiveReview(updatedActiveInfo);
      } else {
        // 백엔드 점수 업데이트 실패 시에도 약점보완 강제완료 처리 지원 (UX 복원용)
        if (selectedTopic.isPractice) {
          showNotification(`[${selectedTopic.title}] 연습 복습 완료 처리가 완료되었습니다!`);
        } else if (selectedTopic.isBonus) {
          setHiddenBonusTopicIds(prev => [...prev, selectedTopic.id]);
          showNotification(`[${selectedTopic.title}] 약점극복 복습 완료 처리가 완료되었습니다!`);
        } else {
          showNotification(data.error || '복습 완료 성적 갱신에 실패했습니다.', 'error');
        }
      }
    } catch (err) {
      console.error('Quiz submit error:', err);
      if (selectedTopic.isPractice) {
        showNotification(`[${selectedTopic.title}] 연습 복습 완료 처리가 완료되었습니다!`);
      } else if (selectedTopic.isBonus) {
        setHiddenBonusTopicIds(prev => [...prev, selectedTopic.id]);
        showNotification(`[${selectedTopic.title}] 약점극복 복습 완료 처리가 완료되었습니다!`);
      } else {
        showNotification('서버 오류로 퀴즈 완료 성적 처리에 실패했습니다.', 'error');
      }
    } finally {
      // 모달 닫기 및 상태 전면 리셋
      setSelectedTopic(null);
      setAiQuestions([]);
      setRevealedQuestions({});
      setSelectedAnswers({});
      setOpenSections({});
      setReviewOptionExplanations({});
      lastQuizTopicId.current = null;
      lastQuizScheduleId.current = null;
    }
  };

  // 표글 믹스 복습 수동 요청 핸들러
  const handleRequestMixedReview = async () => {
    const mixedTopicId = `mixed_${referenceDate}`;
    const mixedScheduleId = `mixed_schedule_${referenceDate}`;
    const alreadyExists = todayReviews.some(r => r.topic_id === mixedTopicId);
    if (alreadyExists) {
      showNotification('이미 오늘의 필수 믹스복습이 복습 목록에 존재합니다.', 'info');
      return;
    }
    localStorage.removeItem(`anti_mixed_completed_${referenceDate}`);
    try {
      const getRes = await fetch(`${API_BASE}/api/session/mixed-completed?t=${Date.now()}`);
      if (getRes.ok) {
        const getBody = await getRes.json();
        const currentDates = (getBody && getBody.data && getBody.data.completedDates) || [];
        const updatedDates = currentDates.filter(d => d !== referenceDate);
        await fetch(`${API_BASE}/api/session/mixed-completed`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ completedDates: updatedDates })
        });
      }
    } catch (e) {
      console.warn('Failed to sync mixed completion date removal to server:', e);
    }
    try {
      await fetch(`${API_BASE}/api/session/review/topic/${mixedTopicId}`, { method: 'DELETE' });
    } catch (e) {
      console.warn('Failed to clear mixed review session on server:', e);
    }
    await fetchTodayReviews(referenceDate);
    showNotification('오늘의 필수 믹스복습이 복습 목록에 추가되었습니다.', 'success');
  };

  // 약점 보완 추천 토픽 수동 추가 요청 핸들러
  const handleRequestWeakPoints = async () => {
    setLoadingWeakPoints(true);
    try {
      const res = await fetch(`${API_BASE}/api/dashboard/weak-points?date=${referenceDate}`);
      const data = await res.json();
      if (data.weakPoints && data.weakPoints.length > 0) {
        // 이미 todayReviews에 존재하는 topic_id가 있는지 걸러내고 병합
        setTodayReviews(prev => {
          const existingIds = new Set(prev.map(r => r.topic_id));
          const newPoints = data.weakPoints.filter(w => !existingIds.has(w.topic_id));
          if (newPoints.length === 0) {
            showNotification('이미 모든 약점 보완 토픽이 복습 목록에 추가되어 있습니다.', 'info');
            return prev;
          }
          
          // 새로 추가되는 약점 추천 토픽은 숨김(hiddenBonusTopicIds) 목록에서 제외시켜 화면에 즉시 렌더링되도록 함
          const newTopicIds = newPoints.map(w => w.topic_id);
          setHiddenBonusTopicIds(prevHidden => prevHidden.filter(id => !newTopicIds.includes(id)));

          showNotification(`약점 보완 추천 토픽 ${newPoints.length}개가 오늘의 복습 목록에 성공적으로 추가되었습니다!`, 'success');
          const merged = [...newPoints, ...prev];
          merged.sort((a, b) => {
            const dateA = a.planned_date || '';
            const dateB = b.planned_date || '';
            if (dateA !== dateB) return dateA.localeCompare(dateB);
            
            const isAWeakness = a.review_round === 99 || a.isBonus;
            const isBWeakness = b.review_round === 99 || b.isBonus;
            if (isAWeakness && !isBWeakness) return -1;
            if (!isAWeakness && isBWeakness) return 1;
            
            return (a.review_round || 0) - (b.review_round || 0);
          });
          return merged;
        });
      } else {
        showNotification(data.message || '추천 가능한 새로운 약점 토픽이 없습니다.', 'info');
      }
    } catch (err) {
      console.error('Weak points fetch error:', err);
      showNotification('서버 통신 오류로 약점 토픽을 가져오지 못했습니다.', 'error');
    } finally {
      setLoadingWeakPoints(false);
    }
  };

  // Reset completed schedule back to pending
  const handleResetReview = async (scheduleId, topicTitle, round, topicId = null) => {
    try {
      const res = await fetch(`${API_BASE}/api/schedules/${scheduleId}/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic_id: topicId, review_round: round })
      });
      const data = await res.json();

      if (res.ok) {
        showNotification(`[${topicTitle}] ${round}회차 복습이 대기 상태로 변경되었으며 오늘의 복습 목록에 다시 추가되었습니다.`);
        fetchTodayReviews(referenceDate);
        fetchAllTopics();
      } else {
        showNotification(data.error || '복습 상태 초기화에 실패했습니다.', 'error');
      }
    } catch (err) {
      console.error('Review reset error:', err);
      showNotification('서버 오류로 초기화 처리에 실패했습니다.', 'error');
    } finally {
      setResetConfirmTarget(null);
    }
  };

  // 특정 완료 복습 회차 클릭 시, 이전 풀이 기록(풀었던 문제, 마크한 정답, 유도과정 열람)을 기기 간 복구하여 조회 전용으로 시각화
  const handleOpenCompletedReview = async (scheduleId, topicId, topicTitle, round, keywords = '', pdfName = '') => {
    forceSaveActiveSessions();
    const topicObj = allTopics.find(t => String(t.id) === String(topicId));
    const topicCategory = topicObj ? topicObj.category : '일반';

    const activeInfo = {
      topicId,
      title: topicTitle,
      keywords,
      pdfName,
      mode: 'completed',
      scheduleId,
      reviewRound: round,
      isReadOnly: true,
      category: topicCategory
    };
    localStorage.setItem('anti_last_active_review', JSON.stringify(activeInfo));
    setLastActiveReview(activeInfo);

    setShowAnswerSheet(false);
    setReviewMobileTab('list');
    requestAnimationFrame(() => {
      if (reviewSplitContainerRef.current) reviewSplitContainerRef.current.scrollLeft = 0;
    });

    setLoadingAI(true);
    setGeneratingTopicId(topicId);
    const targetTopic = { 
      id: topicId, 
      title: topicTitle, 
      keywords,
      pdf_name: pdfName,
      schedule_id: scheduleId, 
      review_round: round, 
      isReadOnly: true,
      category: topicCategory
    };
    setSelectedTopic(targetTopic);
    selectedTopicRef.current = targetTopic;
    savedQuizScroll.current = 0;
    if (quizBodyRef.current) {
      quizBodyRef.current.scrollTop = 0;
    }
    setAiQuestions([]);
    setRevealedQuestions({});
    setSelectedAnswers({});
    setReviewOptionExplanations({});
    setTableAnswers({});
    setTableGradingResults({});
    setShowAnswersState({});
    setExamShowAnswersState({});
    setIsFallback(false);
    setAiError('');
    setShowFullReport(false);
    setReportText('');
    setChatHistory([]);

    try {
      const res = await fetch(`${API_BASE}/api/session/completed-review/${scheduleId}`);
      const data = await res.json();
      const currentTopicId = selectedTopicRef.current ? String(selectedTopicRef.current.id) : '';
      const currentSchedId = selectedTopicRef.current ? String(selectedTopicRef.current.schedule_id) : '';
      if (currentTopicId !== String(topicId) || currentSchedId !== String(scheduleId)) {
        console.log(`[handleOpenCompletedReview] Topic changed. Ignoring loaded data for topicId=${topicId}`);
        return;
      }
      if (res.ok && data.success) {
        setAiQuestions(data.data.questions || []);
        setSelectedAnswers(data.data.selectedAnswers || {});
        setRevealedQuestions(data.data.revealedQuestions || {});
        setTableAnswers(data.data.tableAnswers || {});
        setTableGradingResults(data.data.tableGradingResults || {});
        if (data.data.tutorAnswers) setTutorAnswers(data.data.tutorAnswers);
        if (data.data.tutorInputText) setTutorInputText(data.data.tutorInputText);
        if (data.data.chatHistory) setChatHistory(data.data.chatHistory);
      } else {
        // 백엔드에서 내려주는 실제 에러 메시지를 표시하여 사용자의 혼란을 방지합니다.
        const errorMsg = data.error || '해당 복습의 상세 풀이 기록을 불러올 수 없습니다.';
        showNotification(errorMsg, 'info');
        setAiQuestions([]);
      }
    } catch (err) {
      const currentTopicId = selectedTopicRef.current ? String(selectedTopicRef.current.id) : '';
      const currentSchedId = selectedTopicRef.current ? String(selectedTopicRef.current.schedule_id) : '';
      if (currentTopicId !== String(topicId) || currentSchedId !== String(scheduleId)) {
        return;
      }
      console.error('Load completed review error:', err);
      showNotification('통신 오류로 복습 풀이 기록을 가져오지 못했습니다.', 'error');
    } finally {
      const currentTopicId = selectedTopicRef.current ? String(selectedTopicRef.current.id) : '';
      const currentSchedId = selectedTopicRef.current ? String(selectedTopicRef.current.schedule_id) : '';
      if (currentTopicId === String(topicId) && currentSchedId === String(scheduleId)) {
        setGeneratingTopicId(null);
        setLoadingAI(false);
      }
    }
  };

  // Long press or normal click helper for round badges in grid
  const createRoundBadgeHandlers = (schedId, topicId, topicTitle, round, keywords, pdfName) => {
    let pressTimer = null;
    let isLong = false;

    const start = (e) => {
      isLong = false;
      pressTimer = setTimeout(() => {
        isLong = true;
        if (window.confirm(`[${topicTitle}] ${round}회차 복습을 취소하고 대기 상태로 되돌리시겠습니까?`)) {
          handleResetReview(schedId, topicTitle, round, topicId);
        }
      }, 700);
    };

    const cancel = (e) => {
      if (pressTimer) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
    };

    const click = (e) => {
      if (!isLong) {
        handleOpenCompletedReview(schedId, topicId, topicTitle, round, keywords, pdfName);
      }
    };

    return {
      onMouseDown: start,
      onTouchStart: start,
      onMouseUp: cancel,
      onTouchEnd: cancel,
      onMouseLeave: cancel,
      onClick: click
    };
  };

  // HTML Raw Edit Modal Handlers
  const handleOpenHtmlEditModal = async (topic) => {
    setEditingHtmlTopicId(topic.id);
    setEditingHtmlTopicTitle(topic.title);
    setEditingHtmlTopicCategory(topic.category || '일반');
    setEditImages([]);
    setShowHtmlEditModal(true);
    setLoadingHtmlCode(true);
    setEditingHtmlCode('');
    try {
      const res = await fetch(`${API_BASE}/api/topics/${topic.id}/html-raw`);
      const data = await res.json();
      if (data.success) {
        let html = data.html || '';
        
        let cleanedHtml = html;
        const extractedImages = [];
        
        // 1. Match and extract images wrapped in a div wrapper
        const imageDivRegex = /<div[^>]*>\s*<img[^>]*src=["'](data:image\/[^"']+)["'][^>]*>\s*<\/div>\s*/gi;
        let match;
        while ((match = imageDivRegex.exec(cleanedHtml)) !== null) {
          extractedImages.push({
            id: 'existing_' + Math.random().toString(36).substring(2, 9),
            type: 'existing',
            src: match[1]
          });
        }
        cleanedHtml = cleanedHtml.replace(imageDivRegex, '');
        
        // 2. Match and extract any remaining bare base64 images
        const bareImgRegex = /<img[^>]*src=["'](data:image\/[^"']+)["'][^>]*>\s*/gi;
        while ((match = bareImgRegex.exec(cleanedHtml)) !== null) {
          extractedImages.push({
            id: 'existing_' + Math.random().toString(36).substring(2, 9),
            type: 'existing',
            src: match[1]
          });
        }
        cleanedHtml = cleanedHtml.replace(bareImgRegex, '');
        
        // 3. Clean up the end marker comment
        cleanedHtml = cleanedHtml.replace(/<!--\s*ANTIGRAVITY_SCREENSHOT_END\s*-->\s*/gi, '');
        
        setEditingHtmlCode(cleanedHtml.trim());
        setEditImages(extractedImages);
      } else {
        alert(data.error || 'HTML 코드를 가져오는 데 실패했습니다.');
        setShowHtmlEditModal(false);
      }
    } catch (err) {
      console.error(err);
      alert('오류가 발생했습니다.');
      setShowHtmlEditModal(false);
    } finally {
      setLoadingHtmlCode(false);
    }
  };

  const handleSaveHtmlEdit = async () => {
    if (!editingHtmlTopicId) return;
    setSavingHtmlCode(true);
    try {
      let finalHtml = editingHtmlCode;
      if (editingHtmlTopicCategory === '계산') {
        let embeddedImagesHtml = '';
        for (const img of editImages) {
          embeddedImagesHtml += `<div style="text-align: center; margin-bottom: 20px;"><img src="${img.src}" style="max-width: 100%; height: auto; border-radius: 8px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -1px rgba(0,0,0,0.06);"/></div>\n`;
        }
        finalHtml = `${embeddedImagesHtml}<!-- ANTIGRAVITY_SCREENSHOT_END -->\n${editingHtmlCode}`;
      }

      const res = await fetch(`${API_BASE}/api/topics/${editingHtmlTopicId}/html-raw`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ html: finalHtml })
      });
      const data = await res.json();
      if (data.success) {
        alert('성공적으로 저장되었습니다.');
        setShowHtmlEditModal(false);
        fetchAllTopics();
      } else {
        alert(data.error || '저장하는 데 실패했습니다.');
      }
    } catch (err) {
      console.error(err);
      alert('오류가 발생했습니다.');
    } finally {
      setSavingHtmlCode(false);
    }
  };

  const handleEditImageUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    const newImages = [];
    const readDataUrlHelper = (file) => {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (event) => resolve(event.target.result);
        reader.onerror = (err) => reject(err);
        reader.readAsDataURL(file);
      });
    };
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        const src = await readDataUrlHelper(file);
        newImages.push({
          id: 'new_' + Math.random().toString(36).substring(2, 9),
          type: 'new',
          file,
          src
        });
      } catch (err) {
        console.error(err);
      }
    }
    setEditImages(prev => [...prev, ...newImages]);
  };

  const removeEditImage = (id) => {
    setEditImages(prev => prev.filter(img => img.id !== id));
  };


  // Delete specific Topic (includes prompt safety confirm)
  const handleDeleteTopic = async (topicId, topicTitle) => {
    if (!window.confirm(`[${topicTitle}] 토픽과 관련된 모든 4회차 복습 스케줄이 영구 삭제됩니다.\n정말 삭제하시겠습니까?`)) {
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/topics/${topicId}`, {
        method: 'DELETE',
      });
      const data = await res.json();

      if (res.ok) {
        showNotification(`토픽 [${topicTitle}]이 성공적으로 삭제되었습니다.`);
        // Refresh
        fetchTodayReviews(referenceDate);
        fetchAllTopics();
      } else {
        showNotification(data.error || '토픽 삭제에 실패했습니다.', 'error');
      }
    } catch (err) {
      console.error('Delete topic error:', err);
      showNotification('서버 오류로 토픽 삭제에 실패했습니다.', 'error');
    }
  };

  const handleSaveTopicTitle = async (topicId) => {
    if (!editingTitleText || !editingTitleText.trim()) {
      showNotification('제목은 비워둘 수 없습니다.', 'error');
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/topics/${topicId}/title`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: editingTitleText.trim() })
      });
      const data = await res.json();
      if (res.ok) {
        showNotification('토픽 제목이 수정되었습니다.', 'success');
        setEditingTopicId(null);
        // Refresh
        fetchTodayReviews(referenceDate);
        fetchAllTopics();
      } else {
        showNotification(data.error || '제목 수정에 실패했습니다.', 'error');
      }
    } catch (err) {
      console.error('Update topic title error:', err);
      showNotification('서버 통신 오류로 제목 수정에 실패했습니다.', 'error');
    }
  };

  const handleCopyReportToAnswersheet = async (topicId, topicTitle) => {
    if (!window.confirm(`[${topicTitle}] 토픽의 원보고서 보기를 답안지 탭에 추가하시겠습니까?`)) {
      return;
    }

    showNotification(`[${topicTitle}] 보고서를 답안지 탭에 연동 중...`, 'info');
    try {
      const res = await fetch(`${API_BASE}/api/session/answersheet/add-from-topic`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topicId })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || '답안지 탭 추가 실패');
      }

      const data = await res.json();
      const theories = data.theories || [];
      if (theories.length === 0) {
        throw new Error('답안지 문항을 생성하지 못했습니다.');
      }

      const currentQs = await loadAnswersheetQuestions();
      const newItems = theories.map(t => ({
        title: t.title,
        concept: t.concept || '연동된 원보고서입니다.',
        assumptions: t.assumptions || '',
        formula: t.formula || t.answer || '',
        answersheet_report_id: t.answersheet_report_id,
        pdf_name: t.pdf_name,
        category: t.category || '일반'
      }));
      const updated = [...newItems, ...currentQs];
      latestAnswersheetQuestionsRef.current = updated;
      setAnswersheetQuestions(updated);
      handleSaveAnswersheetQuestions(updated, false);

      showNotification(`[${topicTitle}] 원보고서가 성공적으로 연동되어 답안지 탭에 추가되었습니다!`, 'success');
    } catch (err) {
      console.error('Copy report to answersheet failed:', err);
      showNotification(err.message || '보고서 연동 중 오류가 발생했습니다.', 'error');
    }
  };

  const handleStartPracticeReview = (topic) => {
    handleOpenAIQuestions(
      topic.id,
      topic.title,
      topic.keywords || '',
      topic.pdf_name || '',
      'ai',
      null,
      99,
      true, // isBonus = true (registers under round 99 without advancing normal rounds)
      true  // isPractice = true (practice mode, does not hide)
    );
  };

  const handleOpenAIQuestions = async (topicId, title, keywords, pdfName, mode = 'ai', scheduleId = null, reviewRound = null, isBonus = false, isPractice = false, passedCategory = null, isRestore = false) => {
    // Sanitize mixed review IDs to prevent repeating sess suffix accumulation
    let cleanTopicId = topicId;
    if (typeof cleanTopicId === "string" && cleanTopicId.startsWith("mixed_")) {
      if (cleanTopicId.includes("_sess_")) {
        cleanTopicId = cleanTopicId.split("_sess_")[0];
      }
    }
    let cleanScheduleId = scheduleId;
    if (typeof cleanScheduleId === "string" && cleanScheduleId.startsWith("mixed_")) {
      if (cleanScheduleId.includes("_sess_")) {
        cleanScheduleId = cleanScheduleId.split("_sess_")[0];
      }
    }
    topicId = cleanTopicId;
    scheduleId = cleanScheduleId;

    if (scheduleId) {
      const topicObj = allTopics.find(t => String(t.id) === String(topicId));
      if (topicObj && topicObj.schedules) {
        const targetSched = topicObj.schedules.find(s => String(s.id) === String(scheduleId));
        if (targetSched && (targetSched.status === 'completed' || targetSched.status === 'failed')) {
          console.log(`[handleOpenAIQuestions] Schedule ${scheduleId} is already ${targetSched.status}. Redirecting to completed view.`);
          handleOpenCompletedReview(scheduleId, topicId, title, reviewRound || targetSched.review_round, keywords, pdfName);
          return;
        }
      }
    }

    // 1) 동시 호출 방지 락 체킹
    if (loadingTopicLockRef.current) {
      console.log('[handleOpenAIQuestions] Denied: Concurrency lock active.');
      return;
    }
    // Save current active session progress before starting the new one!
    forceSaveActiveSessions();
    loadingTopicLockRef.current = true;

    setShowAnswerSheet(false);
    let finalScheduleId = scheduleId;
    let finalReviewRound = reviewRound;
    
    try {
      if (!isPractice && !finalScheduleId) {
        const topicObj = allTopics.find(t => String(t.id) === String(topicId));
        if (topicObj && topicObj.schedules) {
          const pendingSched = topicObj.schedules.find(s => s.status === 'pending');
          if (pendingSched) {
            finalScheduleId = pendingSched.id;
            finalReviewRound = pendingSched.review_round;
          }
        }
      }

      const topicObj = allTopics.find(t => String(t.id) === String(topicId));
      const topicCategory = topicObj ? topicObj.category : (passedCategory || '일반');

      const activeInfo = {
        topicId,
        title,
        keywords,
        pdfName,
        mode,
        scheduleId: finalScheduleId,
        reviewRound: finalReviewRound,
        isBonus,
        category: topicCategory
      };
      localStorage.setItem('anti_last_active_review', JSON.stringify(activeInfo));
      setLastActiveReview(activeInfo);

      console.log(`[handleOpenAIQuestions] Initiating review: topicId=${topicId}, title="${title}", keywords="${keywords}", pdfName="${pdfName}", mode=${mode}, scheduleId=${finalScheduleId}, reviewRound=${finalReviewRound}, isBonus=${isBonus}, category=${topicCategory}, isRestore=${isRestore}`);
      setReviewMobileTab('list');
      requestAnimationFrame(() => {
        if (reviewSplitContainerRef.current) reviewSplitContainerRef.current.scrollLeft = 0;
      });

      const targetTopic = { id: topicId, title, keywords, pdf_name: pdfName, schedule_id: finalScheduleId, review_round: finalReviewRound, isBonus, isPractice, category: topicCategory };
      
      const activeSid = getOrCreateSessionId(topicId, finalScheduleId, finalReviewRound);
      let hasLoadedFromServer = false;

      setSelectedTopic(targetTopic);
      selectedTopicRef.current = targetTopic;
      setLoadingAI(true);
      setGeneratingTopicId(topicId);
      savedQuizScroll.current = 0;
      if (quizBodyRef.current) {
        quizBodyRef.current.scrollTop = 0;
      }
      setAiProgressMessage('1단계: 문제 ID 확인 중 (서버 DB 조회)...');
      setAiProgressPercent(15);
      setAiQuestions([]);
      setRevealedQuestions({});
      setSelectedAnswers({});
      setReviewOptionExplanations({});
      setTableAnswers({});
      setTableGradingResults({});
      setShowAnswersState({});
      setExamShowAnswersState({});
      setTutorAnswers({});
      setTutorInputText({});
      setChatHistory([]);
      setIsFallback(false);
      setAiError('');

      if (typeof topicId === 'string' && topicId.startsWith('mixed_')) {
        const activeSid = `sess_${topicId}`;
        let restoredData = null;
        try {
          const checkRes = await fetch(`${API_BASE}/api/session/review?topicId=${topicId}&scheduleId=${finalScheduleId || ''}&sessionId=${activeSid}`);
          if (checkRes.ok) {
            const checkData = await checkRes.json();
            const minLen = topicId.startsWith('mixed_') ? 11 : 1;
            if (checkData.success && checkData.data && checkData.data.questions && checkData.data.questions.length >= minLen) {
              restoredData = checkData.data;
            }
          }
        } catch (e) {
          console.warn('Restoring mixed review failed:', e);
        }

        if (restoredData) {
          console.log('[handleOpenAIQuestions] Restoring mixed review from server directly without rebuilding questions.');
          setSelectedTopic(targetTopic);
          selectedTopicRef.current = targetTopic;
          setReviewSessionId(activeSid);
          
          setAiQuestions(restoredData.questions.map(q => healQuizQuestionObject({ ...q, category: topicCategory })));
          setSelectedAnswers(restoredData.selectedAnswers || {});
          setRevealedQuestions(restoredData.revealedQuestions || {});
          setTableAnswers(restoredData.tableAnswers || {});
          setTableGradingResults(restoredData.tableGradingResults || {});
          setTutorAnswers(restoredData.tutorAnswers || {});
          setTutorInputText(restoredData.tutorInputText || {});
          setChatHistory(restoredData.chatHistory || []);
          
          lastSyncStateRef.current = {
            selectedAnswers: restoredData.selectedAnswers || {},
            revealedQuestions: restoredData.revealedQuestions || {},
            tableAnswers: restoredData.tableAnswers || {},
            tableGradingResults: restoredData.tableGradingResults || {},
            tutorAnswers: restoredData.tutorAnswers || {},
            tutorInputText: restoredData.tutorInputText || {},
            chatHistory: restoredData.chatHistory || []
          };
          
          setLoadingAI(false);
          loadingTopicLockRef.current = false;
          return;
        }

        const tables = await loadFormulaTables();
        const acronyms = await loadFormulaAcronyms();
        const overviews = await loadFormulaOverviews();
        const images = await loadFormulaImages();

        const combinedItems = [
          ...tables.map(t => ({ ...t, mixedType: 'table' })),
          ...acronyms.map(a => ({ ...a, mixedType: 'acronym' })),
          ...overviews.map(o => ({ ...o, mixedType: 'overview' })),
          ...images.map(img => {
            let itemDate = '';
            if (img.id && img.id.startsWith('img_')) {
              try {
                const ts = parseInt(img.id.replace('img_', ''), 10);
                if (!isNaN(ts)) {
                  itemDate = new Date(ts).toISOString();
                }
              } catch (e) {} // anti-lens: ok non-fatal fallback guard
            }
            return {
              ...img,
              mixedType: 'image',
              createdAt: img.createdAt || itemDate || new Date().toISOString()
            };
          })
        ];
        
        const todayItems = combinedItems.filter(item => {
          if (!item.createdAt) return false;
          return item.createdAt.startsWith(referenceDate);
        });
        
        const otherItems = combinedItems.filter(item => {
          if (!item.createdAt) return true;
          return !item.createdAt.startsWith(referenceDate);
        });
        
        const rng = getSeededRandom(Math.random().toString());
        
        const shuffledToday = [...todayItems];
        for (let i = shuffledToday.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [shuffledToday[i], shuffledToday[j]] = [shuffledToday[j], shuffledToday[i]];
        }
        
        const shuffledOthers = [...otherItems];
        for (let i = shuffledOthers.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [shuffledOthers[i], shuffledOthers[j]] = [shuffledOthers[j], shuffledOthers[i]];
        }
        
        const finalPool = [...shuffledToday, ...shuffledOthers];
        
        // --- 100% Robust Category Selection Algorithm ---
        const tablesPool = finalPool.filter(x => x.mixedType === 'table');
        const acronymsPool = finalPool.filter(x => x.mixedType === 'acronym');
        const overviewsPool = finalPool.filter(x => x.mixedType === 'overview');
        const imagesPool = finalPool.filter(x => x.mixedType === 'image');
        
        const selectedItems = [];
        
        // 1. Pick 1 image if available (ensures at least 1 image is always shown!)
        if (imagesPool.length > 0) selectedItems.push(imagesPool.shift());
        // 2. Pick 1 overview if available
        if (overviewsPool.length > 0) selectedItems.push(overviewsPool.shift());
        // 3. Pick 1 acronym if available
        if (acronymsPool.length > 0) selectedItems.push(acronymsPool.shift());
        // 4. Pick 1 table if available
        if (tablesPool.length > 0) selectedItems.push(tablesPool.shift());
        
        // 5. Keep picking from remaining pools round-robin until we have 10 items
        const pools = [imagesPool, overviewsPool, acronymsPool, tablesPool];
        let poolIdx = 0;
        let attempts = 0;
        while (selectedItems.length < 10 && attempts < 100) {
          attempts++;
          const activePool = pools[poolIdx];
          if (activePool && activePool.length > 0) {
            selectedItems.push(activePool.shift());
          }
          poolIdx = (poolIdx + 1) % pools.length;
          
          if (pools.every(p => p.length === 0)) {
            break;
          }
        }
        
        const questions = await Promise.all(selectedItems.map(async (item, qIdx) => {
          if (item.mixedType === 'table') {
            const parsed = parseHtmlTable(item.html || item.content);
            const answers = {};
            const rows = (parsed.rows || []).map((row, rIdx) => {
              return row.map((cell, cIdx) => {
                if (cIdx === 0) return cell;
                const inputId = `INPUT_${rIdx}_${cIdx}`;
                answers[inputId] = cell;
                return `[${inputId}]`;
              });
            });
            
            return {
              id: `mixed_q_${qIdx}`,
              type: '주관식 (표채우기)',
              subtype: '표채우기',
              question: item.title,
              tableData: {
                headers: parsed.headers && parsed.headers.length > 0 ? parsed.headers : ['구분', '내용'],
                rows: rows
              },
              answers: answers,
              explanation: item.html || item.content || item.title,
              mixedType: 'table',
              originalId: item.id
            };
          } else if (item.mixedType === 'image') {
            let specificQuestion = '[그림 암기 복습] 아래 제시된 공학 그림/그래프 자료가 나타내는 핵심 공학 주제(개념명)와 공학적 의미(또는 설명)를 서술하시오.';
            try {
              const qRes = await fetch(`${API_BASE}/api/image-standards/generate-question`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  title: item.title,
                  analysis: item.analysis || '',
                  intuitive: item.intuitive || '',
                  preferredModel: getStageModel('question'),
                  stageModels: stageModelsRef.current
                })
              });
              if (qRes.ok) {
                const qBody = await qRes.json();
                if (qBody && qBody.success && qBody.question) {
                  specificQuestion = qBody.question;
                }
              }
            } catch (e) {
              console.warn('Failed to generate specific question, using fallback:', e);
            }

            const explanationHtml = `
**📊 그림/그래프 공학적 분석**

${item.analysis || ''}

---

**💡 직관적 본질 (비유)**

${item.intuitive || ''}
            `;
            return {
              id: `mixed_q_${qIdx}`,
              type: '주관식 (그림)',
              subtype: '그림',
              question: specificQuestion,
              imageSrc: item.base64Images?.[0] || item.base64Image,
              imageSrcs: item.base64Images || (item.base64Image ? [item.base64Image] : []),
              answer: item.title,
              concept: item.title,
              explanation: explanationHtml,
              mixedType: 'image',
              originalId: item.id
            };
          } else if (item.mixedType === 'overview') {
            const parsed = parseOverviewContent(item.content);
            const answers = {};
            const rows = [];
            const tableHeaders = ['구분', '내용'];
            let comparisonTableData = null;

            if (parsed.definition) {
              answers['INPUT_0_1'] = parsed.definition;
              rows.push(['학술적 정의', '[INPUT_0_1]']);
            }
            if (parsed.mechanism) {
              const rowIdx = rows.length;
              answers[`INPUT_${rowIdx}_1`] = parsed.mechanism;
              rows.push(['공학적 작동 메커니즘', `[INPUT_${rowIdx}_1]`]);
            }
            if (rows.length === 0) {
              const labelName = (item.title && item.title.length <= 30) ? item.title.trim() : '핵심 평가 항목';
              const fallbackVal = item.content || item.answer || item.concept || '서술 답안';
              answers['INPUT_0_1'] = fallbackVal;
              rows.push([labelName, '[INPUT_0_1]']);
            }

            let rawCompText = parsed.comparison || '';
            if (!rawCompText) {
              const matchedTable = (tables || []).find(t => t.title && item.title && (t.title.trim() === item.title.trim() || t.title.includes(item.title) || item.title.includes(t.title)));
              if (matchedTable) {
                rawCompText = matchedTable.html || matchedTable.content || '';
              }
            }

            if (rawCompText) {
              let normalizedComparison = rawCompText;
              normalizedComparison = normalizedComparison.split('\n').map(line => {
                let l = line.trim();
                if (l && l.includes('|')) {
                  if (!l.startsWith('|')) l = '| ' + l;
                  if (!l.endsWith('|')) l = l + ' |';
                }
                return l;
              }).join('\n');

              const parsedComp = parseMarkdownTable(normalizedComparison) || parseHtmlTable(normalizedComparison);
              if (parsedComp && parsedComp.tableData && parsedComp.tableData.headers && parsedComp.tableData.rows && parsedComp.tableData.rows.length > 0) {
                const compRows = parsedComp.tableData.rows.map((row, rIdx) => {
                  return row.map((cell, cIdx) => {
                    if (cIdx === 0) return cell;
                    const inputId = `INPUT_${rows.length + rIdx}_${cIdx}`;
                    answers[inputId] = cell;
                    return `[${inputId}]`;
                  });
                });
                comparisonTableData = {
                  headers: parsedComp.tableData.headers,
                  rows: compRows
                };
              }
            }

            let explanationHtml = '';
            if (parsed.definition) {
              explanationHtml += `📖 **학술적 정의**\n${parsed.definition}\n\n`;
            }
            if (parsed.mechanism) {
              explanationHtml += `⚙️ **공학적 작동 메커니즘**\n${parsed.mechanism}\n\n`;
            }
            if (parsed.comparison) {
              explanationHtml += `⚖️ **비교표 / 장단점**\n${parsed.comparison}\n\n`;
            }

            return {
              id: `mixed_q_${qIdx}`,
              type: '주관식 (표채우기)',
              subtype: '표채우기',
              question: '[개요 복습] ' + item.title,
              tableData: {
                headers: tableHeaders,
                rows: rows
              },
              comparisonTableData: comparisonTableData,
              answers: answers,
              explanation: explanationHtml || item.content || item.title,
              mixedType: 'overview',
              originalId: item.id
            };
          } else {
            const parsed = parseAcronymContent(item.content);
            const blankRows = parsed.rows.map(() => {
              return ['', ''];
            });
            
            return {
              id: `mixed_q_${qIdx}`,
              type: '주관식 (앞글자)',
              question: item.title,
              acronym: parsed.acronym,
              sentence: parsed.sentence,
              correctRows: parsed.rows,
              tableData: {
                headers: ['두', '내용 (암기단어 : 설명)'],
                rows: blankRows
              },
              explanation: item.content,
              mixedType: 'acronym',
              originalId: item.id
            };
          }
        }));
        
        let flowQuestion = null;
        try {
          const flowRes = await fetch(`${API_BASE}/api/mixed/random-flow-question`);
          if (flowRes.ok) {
            const flowData = await flowRes.json();
            if (flowData && flowData.success && flowData.question) {
              flowQuestion = flowData.question;
            }
          }
        } catch (e) {
          console.warn('Failed to fetch random flow question:', e);
        }

        if (!flowQuestion) {
          flowQuestion = {
            id: 'mixed_q_10',
            type: '주관식 (표채우기)',
            subtype: '표채우기',
            question: `[평사투영 암반사면안정 해석 절차]
아래 흐름도 빈칸에 들어갈 올바른 분석 단계를 서술하시오.

\`\`\`
┌──────────────────────────────────────────────┐
│           1단계: 불연속면 조사 및 분석         │
└──────────────────────┬───────────────────────┘
                       ▼
┌──────────────────────────────────────────────┐
│       2단계: 평사투영망 상에 불연속면 투영     │
└──────────────────────┬───────────────────────┘
                       ▼
┌──────────────────────────────────────────────┐
│           3단계: [INPUT_1] 영역 설정          │
└──────────────────────┬───────────────────────┘
                       ▼
┌──────────────────────────────────────────────┐
│       4단계: 사면의 경사면 평사투영 투영        │
└──────────────────────┬───────────────────────┘
                       ▼
┌──────────────────────────────────────────────┐
│       5단계: 위험 영역 내 교점 분석          │
│          - [INPUT_2] 파괴: 교점이 위험선 내  │
│          - 전도 파괴: 극점이 전도 영역 내    │
└──────────────────────────────────────────────┘
\`\`\``,
            tableData: {
              headers: ['구분', '내용'],
              rows: [
                ['3단계 분석 영역', '[INPUT_1]'],
                ['5단계 위험 분석', '[INPUT_2]']
              ]
            },
            answers: {
              INPUT_1: '위험',
              INPUT_2: '평면'
            },
            explanation: `평사투영법을 이용한 암반 사면의 안정성 해석 절차:
1단계: 불연속면(절리, 단층 등)의 방향성(주향/경사)을 현장 조사하여 통계 분석합니다.
2단계: 조사된 불연속면의 극점(Pole) 또는 대원(Great Circle)을 평사투영망(Stereonet) 상에 투영합니다.
3단계: 사면의 방향과 경사각을 기준으로 파괴가 발생할 수 있는 '위험 영역(Daylight Envelope 및 마찰각 원)'을 설정합니다.
4단계: 사면의 실제 경사면을 투영하여 안정성 검토 기준선이 형성됩니다.
5단계: 위험 영역 내에 불연속면의 교점 또는 극점이 위치하는지 분석하여 평면파괴(교점이 위험선 내에 위치) 또는 전도파괴(극점이 전도 영역에 위치) 가능성을 판정합니다.`,
            mixedType: 'overview'
          };
        }

        flowQuestion.id = 'mixed_q_10';
        questions.push(flowQuestion);
        
        setSelectedTopic(targetTopic);
        selectedTopicRef.current = targetTopic;
        setReviewSessionId(activeSid);
        
        setAiQuestions(questions);
        setSelectedAnswers({});
        setRevealedQuestions({});
        setTableAnswers({});
        setTableGradingResults({});
        setTutorAnswers({});
        setTutorInputText({});
        setChatHistory([]);
        
        lastSyncStateRef.current = {
          selectedAnswers: {},
          revealedQuestions: {},
          tableAnswers: {},
          tableGradingResults: {},
          tutorAnswers: {},
          tutorInputText: {},
          chatHistory: []
        };
        
        await fetch(`${API_BASE}/api/session/review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topicId: topicId,
            scheduleId: finalScheduleId,
            sessionId: activeSid,
            questions: questions,
            selectedAnswers: {},
            revealedQuestions: {},
            tableAnswers: {},
            tableGradingResults: {},
            savedQuizScroll: 0
          })
        }).catch(e => console.warn('Saving initial mixed review failed:', e));
        
        setLoadingAI(false);
        loadingTopicLockRef.current = false;
        return;
      }

      const canonicalSid = getOrCreateSessionId(topicId, finalScheduleId, finalReviewRound);

      try {
        console.log(`[handleOpenAIQuestions] STEP 1: Checking for existing server review session for topicId=${topicId}, canonicalSid=${canonicalSid}`);
        const checkRes = await fetch(`${API_BASE}/api/session/review?topicId=${topicId}&scheduleId=${finalScheduleId || ''}&sessionId=${canonicalSid}`);
        if (checkRes.ok) {
          const checkData = await checkRes.json();
          if (checkData.success && checkData.data && checkData.data.questions && checkData.data.questions.length > 0) {
            const serverData = checkData.data;
            console.log('[handleOpenAIQuestions] STEP 1 Success! Existing server session found. Restoring directly without server fetch.');
            
            const restoredSid = serverData.sessionId || canonicalSid;
            setReviewSessionId(restoredSid);
            
            savedQuizScroll.current = serverData.savedQuizScroll || 0;
            if (quizBodyRef.current) {
              quizBodyRef.current.scrollTop = serverData.savedQuizScroll || 0;
            }
            setAiQuestions(serverData.questions.map(q => healQuizQuestionObject({ ...q, category: topicCategory })));
            setSelectedAnswers(serverData.selectedAnswers || {});
            setRevealedQuestions(serverData.revealedQuestions || {});
            setTableAnswers(serverData.tableAnswers || {});
            setTableGradingResults(serverData.tableGradingResults || {});
            setTutorAnswers(serverData.tutorAnswers || {});
            setTutorInputText(serverData.tutorInputText || {});
            setChatHistory(serverData.chatHistory || []);
            
            // lastSyncStateRef 동조화하여 덮어쓰기 오작동 방지
            lastSyncStateRef.current = {
              selectedAnswers: serverData.selectedAnswers || {},
              revealedQuestions: serverData.revealedQuestions || {},
              tableAnswers: serverData.tableAnswers || {},
              tableGradingResults: serverData.tableGradingResults || {},
              tutorAnswers: serverData.tutorAnswers || {},
              tutorInputText: serverData.tutorInputText || {},
              chatHistory: serverData.chatHistory || []
            };

            setLoadingAI(false);
            setRestoringReviewSession(false);
            hasLoadedFromServer = true;
          }
        }
      } catch (e) {
        console.warn('[handleOpenAIQuestions] STEP 1 server session check failed:', e);
      }

      if (hasLoadedFromServer) {
        loadingTopicLockRef.current = false; // 락 해제
        return;
      }

      setAiProgressMessage('2단계: 문제 출제 지침(Standards) 확인 및 적용 중...');
      setAiProgressPercent(45);
      await new Promise(resolve => setTimeout(resolve, 800));

      console.log('[handleOpenAIQuestions] STEP 2: No active session found. Initiating question generation...');
      setAiProgressMessage('3단계: 지침 기반 신규 예상 문제 생성 중 (Gemini AI)...');
      setAiProgressPercent(60);
      
      const newSid = getOrCreateSessionId(topicId, finalScheduleId, finalReviewRound);
      setReviewSessionId(newSid);

      const progressId = 'gen_' + Math.random().toString(36).substring(2, 9);
      startProgressPolling(progressId);

      let url = `${API_BASE}/api/topics/${topicId}/ai-questions`;
      const queryParams = [`progressId=${progressId}`];
      if (mode === 'local') queryParams.push('local=true');
      if (finalScheduleId) queryParams.push(`scheduleId=${finalScheduleId}`);
      if (isPractice) queryParams.push('isPractice=true');
      if (newSid) queryParams.push(`sessionId=${newSid}`);
      const curModel = getStageModel('question');
      if (curModel) queryParams.push(`preferredModel=${encodeURIComponent(curModel)}`);
      url += '?' + queryParams.join('&');
      
      console.log(`[handleOpenAIQuestions] Fetching questions: URL=${url}`);
      const res = await fetch(url, { method: 'POST' });
      const rawText = await res.text();
      let data = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch (parseErr) {
        data = { error: `서버 응답 오류 (HTTP ${res.status}): ${rawText.slice(0, 120)}` };
      }

      if (selectedTopicRef.current?.id !== topicId) {
        console.log(`[handleOpenAIQuestions] Topic changed. Ignoring loaded data for topicId=${topicId}`);
        stopProgressPolling();
        loadingTopicLockRef.current = false; // 락 해제
        return;
      }

      if (res.ok) {
        stopProgressPolling('성공적으로 예상 문제를 생성했습니다!', 100, true, data);
        const questionsList = data.questions || [];
        setAiQuestions(questionsList);
        setIsFallback(!!data.isFallback);
        setAiError(data.error || '');
        lastQuizTopicId.current = topicId;
        lastQuizScheduleId.current = finalScheduleId;

        const activeSid = data.sessionId || newSid;
        if (activeSid) {
          setReviewSessionId(activeSid);
        }

        if (data.scheduleId) {
          finalScheduleId = data.scheduleId;
          lastQuizScheduleId.current = data.scheduleId;
          setSelectedTopic(prev => {
            if (prev && String(prev.id) === String(topicId)) {
              const updated = { ...prev, schedule_id: data.scheduleId };
              selectedTopicRef.current = updated;
              return updated;
            }
            return prev;
          });
        }

        if (questionsList.length > 0) {
          console.log('[handleOpenAIQuestions] Questions generated. Saving initial set to server immediately...');
          await syncReviewSessionImmediately(questionsList, { selectedAnswers: {}, revealedQuestions: {}, tableAnswers: {}, tableGradingResults: {} }, activeSid);
        }

        
        setSelectedAnswers(data.selectedAnswers || {});
        setRevealedQuestions(data.revealedQuestions || {});
        setTableAnswers(data.tableAnswers || {});
        setTableGradingResults(data.tableGradingResults || {});
        setTutorInputText(prev => {
          const copy = { ...prev };
          Object.keys(copy).forEach(k => {
            if (k.startsWith('r_')) delete copy[k];
          });
          return { ...copy, ...(data.tutorInputText || {}) };
        });
        setTutorAnswers(prev => {
          const copy = { ...prev };
          Object.keys(copy).forEach(k => {
            if (k.startsWith('r_')) delete copy[k];
          });
          return { ...copy, ...(data.tutorAnswers || {}) };
        });
        setChatHistory(data.chatHistory || []);

        // lastSyncStateRef 동조화하여 덮어쓰기 오작동 방지
        lastSyncStateRef.current = {
          selectedAnswers: data.selectedAnswers || {},
          revealedQuestions: data.revealedQuestions || {},
          tableGradingResults: data.tableGradingResults || {},
          chatHistory: data.chatHistory || []
        };

        updateSyncTime(new Date());
        updateNeonSyncTime(new Date());
      } else {
        stopProgressPolling('문제 생성에 실패했습니다.', 100, false);
        showNotification(data.error || 'AI 기출문제를 생성하지 못했습니다.', 'error');
      }
    } catch (err) {
      stopProgressPolling('문제 생성 중 오류가 발생했습니다.', 100, false);
      if (selectedTopicRef.current?.id === topicId) {
        console.error('AI call error:', err);
        showNotification('서버 통신 오류로 AI 예상문제를 로드하지 못했습니다.', 'error');
        setAiError(err.message || '서버 통신 오류');
      }
    } finally {
      loadingTopicLockRef.current = false; // 락 최종 해제
      if (selectedTopicRef.current?.id === topicId) {
        setGeneratingTopicId(null);
        setLoadingAI(false);
      }
    }
  };

  const handleOpenLastActiveReview = () => {
    const saved = localStorage.getItem('anti_last_active_review');
    if (!saved) {
      showNotification('최근 진행 중이었던 복습 내역이 없습니다.', 'info');
      return;
    }
    try {
      const info = JSON.parse(saved);
      if (info.isReadOnly || info.mode === 'completed') {
        handleOpenCompletedReview(info.scheduleId, info.topicId, info.title, info.reviewRound, info.keywords, info.pdfName);
      } else {
        handleOpenAIQuestions(info.topicId, info.title, info.keywords, info.pdfName, info.mode || 'ai', info.scheduleId, info.reviewRound, info.isBonus, false, info.category);
      }
    } catch (err) {
      console.error('Error opening last active review:', err);
      showNotification('복습 내역을 불러오는 중 오류가 발생했습니다.', 'error');
    }
  };

  // ── Reset Single Multiple-Choice Answer (다시 풀기) ──────────────────
  const handleResetSingleReviewAnswer = (idx) => {
    setSelectedAnswers(prev => {
      const copy = { ...prev };
      delete copy[idx];
      selectedAnswersRef.current = copy;
      if (!selectedTopic?.isReadOnly) {
        lastSyncStateRef.current.selectedAnswers = copy;
        fetch(`${API_BASE}/api/session/review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topicId: selectedTopic.id,
            scheduleId: selectedTopic.schedule_id,
            sessionId: reviewSessionId,
            questions: aiQuestions,
            selectedAnswers: copy,
            revealedQuestions: revealedQuestionsRef.current,
            tableAnswers: tableAnswersRef.current,
            tableGradingResults: tableGradingResultsRef.current,
            tutorAnswers: tutorAnswersRef.current,
            tutorInputText: tutorInputTextRef.current,
            chatHistory: chatHistoryRef.current,
            savedQuizScroll: quizBodyRef.current ? quizBodyRef.current.scrollTop : (savedQuizScroll.current || 0)
          })
        }).catch(e => console.warn('복습 세션 즉시 동기화 실패:', e));
      }
      return copy;
    });
    setRevealedQuestions(prev => {
      const copy = { ...prev };
      delete copy[idx];
      revealedQuestionsRef.current = copy;
      return copy;
    });
    setReviewOptionExplanations(prev => {
      const copy = { ...prev };
      delete copy[idx];
      return copy;
    });
    showNotification('해당 문제의 풀이 상태를 초기화했습니다.', 'info');
  };

  // ── Reset All Review Answers (다시 풀기) ──────────────────

  const handleResetSingleExamAnswer = (idx) => {
    setExamAnswers(prev => {
      const copy = { ...prev };
      delete copy[idx];
      examAnswersRef.current = copy;
      if (examQuestions.length > 0 && !loadingExam) {
        fetch(`${API_BASE}/api/session/exam`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            examQuestions: examQuestionsRef.current,
            examRevealed: examRevealedRef.current,
            examAnswers: copy,
            examTopic,
            tableAnswers: examTableAnswersRef.current,
            tableGradingResults: examTableGradingResultsRef.current,
            tutorAnswers: tutorAnswersRef.current,
            tutorInputText: tutorInputTextRef.current,
            chatHistory: chatHistoryRef.current,
            savedExamScroll: examBodyRef.current ? examBodyRef.current.scrollTop : (savedExamScroll.current || 0)
          })
        }).catch(e => console.warn('종합평가 세션 즉시 동기화 실패:', e));
      }
      return copy;
    });
    setExamOptionExplanations(prev => {
      const copy = { ...prev };
      delete copy[idx];
      return copy;
    });
    showNotification('해당 문제의 풀이 상태를 초기화했습니다.', 'info');
  };

  // ── Open Original Report (복습하기 원 보고서 팝업 띄우기) ──────────────────
  const handleOpenOriginalReport = () => {
    if (!selectedTopic?.id) return;
    const isPdf = selectedTopic.pdf_name && selectedTopic.pdf_name.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      if (!window.confirm(`[${selectedTopic.pdf_name}] 파일을 다운로드하시겠습니까?`)) {
        return;
      }
    }
    const url = `${API_BASE}/api/topics/${selectedTopic.id}/pdf`;
    window.open(url, `_blank`, 'width=1200,height=900,status=no,menubar=no,toolbar=no,resizable=yes,scrollbars=yes');
  };

  // ── Refresh All Review Questions (복습하기 전체 문제 재생성) ──────────────────

  // ── Refresh Exam Questions (종합평가 1~10번 삭제 및 하단 10문항 추가) ──────────────────
  const handleRefreshExamQuestions = async () => {
    if (!window.confirm("종합평가 리프레쉬를 진행하시겠습니까?\n1~10번까지의 문제를 삭제하고, 추가로 10문제를 하단에 생성하여 추가합니다.\n(기존 남은 문제들은 계속해서 풀이가 가능합니다)")) {
      return;
    }
    
    const deleteCount = Math.min(10, examQuestions.length);
    const remainingQuestions = examQuestions.slice(deleteCount);

    // Shift keys of answer/revealed indices by deleteCount
    const newAnswers = {};
    Object.keys(examAnswers).forEach(key => {
      const idx = parseInt(key);
      if (idx >= deleteCount) {
        newAnswers[idx - deleteCount] = examAnswers[key];
      }
    });

    const newRevealed = {};
    Object.keys(examRevealed).forEach(key => {
      const idx = parseInt(key);
      if (idx >= deleteCount) {
        newRevealed[idx - deleteCount] = examRevealed[key];
      }
    });

    const newOptionExplanations = {};
    Object.keys(examOptionExplanations).forEach(key => {
      const idx = parseInt(key);
      if (idx >= deleteCount) {
        newOptionExplanations[idx - deleteCount] = examOptionExplanations[key];
      }
    });

    const newDetailedAnswers = {};
    Object.keys(detailedAnswers).forEach(key => {
      const idx = parseInt(key);
      if (idx >= deleteCount) {
        newDetailedAnswers[idx - deleteCount] = detailedAnswers[key];
      }
    });

    const newTableAnswers = {};
    Object.keys(tableAnswers).forEach(key => {
      const parts = key.split('_');
      const idx = parseInt(parts[0], 10);
      if (isNaN(idx)) {
        newTableAnswers[key] = tableAnswers[key];
      } else {
        if (idx >= deleteCount) {
          const suffix = parts.slice(1).join('_');
          newTableAnswers[`${idx - deleteCount}_${suffix}`] = tableAnswers[key];
        }
      }
    });

    const newTableGradingResults = {};
    Object.keys(tableGradingResults).forEach(key => {
      const parts = key.split('_');
      const idx = parseInt(parts[0], 10);
      if (isNaN(idx)) {
        newTableGradingResults[key] = tableGradingResults[key];
      } else {
        if (idx >= deleteCount) {
          const suffix = parts.slice(1).join('_');
          newTableGradingResults[`${idx - deleteCount}_${suffix}`] = tableGradingResults[key];
        }
      }
    });

    const newTutorAnswers = {};
    Object.keys(tutorAnswers).forEach(key => {
      if (key.startsWith('e_')) {
        const parts = key.split('_');
        if (parts.length === 3) {
          const topicId = parts[1];
          const idx = parseInt(parts[2], 10);
          if (idx >= deleteCount) {
            newTutorAnswers[`e_${topicId}_${idx - deleteCount}`] = tutorAnswers[key];
          }
        } else if (parts.length === 2) {
          const idx = parseInt(parts[1], 10);
          if (idx >= deleteCount) {
            newTutorAnswers[`e_${idx - deleteCount}`] = tutorAnswers[key];
          }
        }
      } else {
        newTutorAnswers[key] = tutorAnswers[key];
      }
    });

    const newTutorInputText = {};
    Object.keys(tutorInputText).forEach(key => {
      if (key.startsWith('e_')) {
        const parts = key.split('_');
        if (parts.length === 3) {
          const topicId = parts[1];
          const idx = parseInt(parts[2], 10);
          if (idx >= deleteCount) {
            newTutorInputText[`e_${topicId}_${idx - deleteCount}`] = tutorInputText[key];
          }
        } else if (parts.length === 2) {
          const idx = parseInt(parts[1], 10);
          if (idx >= deleteCount) {
            newTutorInputText[`e_${idx - deleteCount}`] = tutorInputText[key];
          }
        }
      } else {
        newTutorInputText[key] = tutorInputText[key];
      }
    });

    const newExamShowAnswersState = {};
    Object.keys(examShowAnswersState).forEach(key => {
      const idx = parseInt(key, 10);
      if (idx >= deleteCount) {
        newExamShowAnswersState[idx - deleteCount] = examShowAnswersState[key];
      }
    });

    // Update state to immediately reflect the deletion & shifts (so they can keep playing!)
    setExamQuestions(remainingQuestions);
    setExamAnswers(newAnswers);
    setExamRevealed(newRevealed);
    setExamOptionExplanations(newOptionExplanations);
    setDetailedAnswers(newDetailedAnswers);
    setTableAnswers(newTableAnswers);
    setTableGradingResults(newTableGradingResults);
    setTutorAnswers(newTutorAnswers);
    setTutorInputText(newTutorInputText);
    setExamShowAnswersState(newExamShowAnswersState);

    setLoadingExam(true);
    
    try {
      // 2. 전체 토픽 통합 종합평가 추가 10문제 생성
      const res = await fetch(`${API_BASE}/api/exam/additional`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        const newQs = data.questions || [];
        const updatedQuestions = [...remainingQuestions, ...newQs];
        
        setExamQuestions(updatedQuestions);
        
        // Sync to server session
        await fetch(`${API_BASE}/api/session/exam`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            preferredModel: getStageModel('question'),
            examQuestions: updatedQuestions, 
            examRevealed: newRevealed, 
            examAnswers: newAnswers, 
            examTopic,
            savedExamScroll: examBodyRef.current ? examBodyRef.current.scrollTop : (savedExamScroll.current || 0) 
          })
        }).catch(e => console.warn('종합평가 세션 동기화 실패:', e));
        
        showNotification('1~10번 문항을 삭제하고 새로운 10개 문항을 하단에 추가했습니다.', 'success');
      } else {
        showNotification(data.error || '종합평가 생성에 실패했습니다.', 'error');
      }
    } catch (err) {
      showNotification('서버 통신 오류: ' + err.message, 'error');
    } finally {
      setLoadingExam(false);
    }
  };

  // ── Add Questions (종합평가 10문항 하단에 추가 - 기존 문제 보존) ──────────────────
  const handleAddExamQuestions = async () => {
    if (!window.confirm("종합평가 문제 추가를 진행하시겠습니까?\n하단에 새로운 10문제를 생성하여 추가합니다.\n(기존 문제들은 풀이 내역과 함께 모두 안전하게 보존됩니다)")) {
      return;
    }

    setLoadingExam(true);
    
    try {
      // 2. 전체 토픽 통합 종합평가 추가 10문제 생성
      const res = await fetch(`${API_BASE}/api/exam/additional`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        const newQs = data.questions || [];
        const updatedQuestions = [...examQuestions, ...newQs];
        
        setExamQuestions(updatedQuestions);
        
        // Sync to server session
        await fetch(`${API_BASE}/api/session/exam`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            preferredModel: getStageModel('question'),
            examQuestions: updatedQuestions, 
            examRevealed, 
            examAnswers, 
            examTopic,
            savedExamScroll: examBodyRef.current ? examBodyRef.current.scrollTop : (savedExamScroll.current || 0) 
          })
        }).catch(e => console.warn('종합평가 세션 동기화 실패:', e));
        
        showNotification('새로운 10개 문항을 하단에 추가했습니다.', 'success');
      } else {
        showNotification(data.error || '종합평가 생성에 실패했습니다.', 'error');
      }
    } catch (err) {
      showNotification('서버 통신 오류: ' + err.message, 'error');
    } finally {
      setLoadingExam(false);
    }
  };

  // ── Delete a single Comprehensive Exam Question (종합평가 단일 문제 삭제) ──────────────────
  const handleDeleteExamQuestion = (deleteIdx) => {
    if (!window.confirm(`Q${deleteIdx + 1}번 문제를 종합평가에서 영구 삭제하시겠습니까?\n삭제 시 이후 문제들의 응답 상태 및 해설 내역이 앞으로 한 칸씩 안전하게 자동 정렬됩니다.`)) {
      return;
    }

    const updatedQuestions = examQuestions.filter((_, i) => i !== deleteIdx);

    const newAnswers = {};
    Object.keys(examAnswers).forEach(key => {
      const idx = parseInt(key);
      if (idx < deleteIdx) {
        newAnswers[idx] = examAnswers[key];
      } else if (idx > deleteIdx) {
        newAnswers[idx - 1] = examAnswers[key];
      }
    });

    const newRevealed = {};
    Object.keys(examRevealed).forEach(key => {
      const idx = parseInt(key);
      if (idx < deleteIdx) {
        newRevealed[idx] = examRevealed[key];
      } else if (idx > deleteIdx) {
        newRevealed[idx - 1] = examRevealed[key];
      }
    });

    const newOptionExplanations = {};
    Object.keys(examOptionExplanations).forEach(key => {
      const idx = parseInt(key);
      if (idx < deleteIdx) {
        newOptionExplanations[idx] = examOptionExplanations[key];
      } else if (idx > deleteIdx) {
        newOptionExplanations[idx - 1] = examOptionExplanations[key];
      }
    });

    const newDetailedAnswers = {};
    Object.keys(detailedAnswers).forEach(key => {
      const idx = parseInt(key);
      if (idx < deleteIdx) {
        newDetailedAnswers[idx] = detailedAnswers[key];
      } else if (idx > deleteIdx) {
        newDetailedAnswers[idx - 1] = detailedAnswers[key];
      }
    });

    const newTableAnswers = {};
    Object.keys(tableAnswers).forEach(key => {
      const parts = key.split('_');
      const idx = parseInt(parts[0], 10);
      if (isNaN(idx)) {
        newTableAnswers[key] = tableAnswers[key];
      } else {
        if (idx < deleteIdx) {
          newTableAnswers[key] = tableAnswers[key];
        } else if (idx > deleteIdx) {
          const suffix = parts.slice(1).join('_');
          newTableAnswers[`${idx - 1}_${suffix}`] = tableAnswers[key];
        }
      }
    });

    const newTableGradingResults = {};
    Object.keys(tableGradingResults).forEach(key => {
      const parts = key.split('_');
      const idx = parseInt(parts[0], 10);
      if (isNaN(idx)) {
        newTableGradingResults[key] = tableGradingResults[key];
      } else {
        if (idx < deleteIdx) {
          newTableGradingResults[key] = tableGradingResults[key];
        } else if (idx > deleteIdx) {
          const suffix = parts.slice(1).join('_');
          newTableGradingResults[`${idx - 1}_${suffix}`] = tableGradingResults[key];
        }
      }
    });

    const newTutorAnswers = {};
    Object.keys(tutorAnswers).forEach(key => {
      if (key.startsWith('e_')) {
        const parts = key.split('_');
        if (parts.length === 3) {
          const topicId = parts[1];
          const idx = parseInt(parts[2], 10);
          if (idx < deleteIdx) {
            newTutorAnswers[key] = tutorAnswers[key];
          } else if (idx > deleteIdx) {
            newTutorAnswers[`e_${topicId}_${idx - 1}`] = tutorAnswers[key];
          }
        } else if (parts.length === 2) {
          const idx = parseInt(parts[1], 10);
          if (idx < deleteIdx) {
            newTutorAnswers[key] = tutorAnswers[key];
          } else if (idx > deleteIdx) {
            newTutorAnswers[`e_${idx - 1}`] = tutorAnswers[key];
          }
        }
      } else {
        newTutorAnswers[key] = tutorAnswers[key];
      }
    });

    const newTutorInputText = {};
    Object.keys(tutorInputText).forEach(key => {
      if (key.startsWith('e_')) {
        const parts = key.split('_');
        if (parts.length === 3) {
          const topicId = parts[1];
          const idx = parseInt(parts[2], 10);
          if (idx < deleteIdx) {
            newTutorInputText[key] = tutorInputText[key];
          } else if (idx > deleteIdx) {
            newTutorInputText[`e_${topicId}_${idx - 1}`] = tutorInputText[key];
          }
        } else if (parts.length === 2) {
          const idx = parseInt(parts[1], 10);
          if (idx < deleteIdx) {
            newTutorInputText[key] = tutorInputText[key];
          } else if (idx > deleteIdx) {
            newTutorInputText[`e_${idx - 1}`] = tutorInputText[key];
          }
        }
      } else {
        newTutorInputText[key] = tutorInputText[key];
      }
    });

    const newExamShowAnswersState = {};
    Object.keys(examShowAnswersState).forEach(key => {
      const idx = parseInt(key, 10);
      if (idx < deleteIdx) {
        newExamShowAnswersState[idx] = examShowAnswersState[key];
      } else if (idx > deleteIdx) {
        newExamShowAnswersState[idx - 1] = examShowAnswersState[key];
      }
    });

    setExamQuestions(updatedQuestions);
    setExamAnswers(newAnswers);
    setExamRevealed(newRevealed);
    setExamOptionExplanations(newOptionExplanations);
    setDetailedAnswers(newDetailedAnswers);
    setTableAnswers(newTableAnswers);
    setTableGradingResults(newTableGradingResults);
    setTutorAnswers(newTutorAnswers);
    setTutorInputText(newTutorInputText);
    setExamShowAnswersState(newExamShowAnswersState);

    // Sync to server session
    fetch(`${API_BASE}/api/session/exam`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        examQuestions: updatedQuestions, 
        examRevealed: newRevealed, 
        examAnswers: newAnswers, 
        examTopic,
        savedExamScroll: examBodyRef.current ? examBodyRef.current.scrollTop : (savedExamScroll.current || 0) 
      })
    }).catch(e => console.warn('종합평가 세션 동기화 실패:', e));

    showNotification('해당 문제를 성공적으로 삭제했습니다.', 'info');
  };

  // Regenerate a single question (mode: 'review' or 'exam')
  const handleRegenerateQuestion = (mode, idx, currentQ) => {
    setRegenTargetInfo({ mode, idx, currentQ });
    setShowRegenTypeModal(true);
  };

  const executeRegenerateQuestion = async (targetTypeSelection) => {
    if (!regenTargetInfo) return;
    const { mode, idx, currentQ } = regenTargetInfo;
    setShowRegenTypeModal(false);
    setRegenTargetInfo(null);

    const isReview = mode === 'review';
    const key = isReview
      ? (selectedTopic ? `r_${selectedTopic.id}_${idx}` : `r_${idx}`)
      : (examTopic ? `e_${examTopic.id || 'integrated'}_${idx}` : `e_${idx}`);
    const setRegenerating = isReview ? setRegeneratingReview : setRegeneratingExam;
    
    setRegenerating(prev => ({ ...prev, [idx]: true }));
    const progressId = 'regen_' + Math.random().toString(36).substring(2, 9);
    startProgressPolling(progressId);

    try {
      // Find latest updated table content from formulaTables state if available (tiered match)
      const cleanQTitle = (currentQ?.question || '').replace(/^\[.*?\]\s*/, '').trim();
      const tables = formulaTables || [];
      const matchingTable =
        (currentQ?.id != null ? tables.find(t => t.id === currentQ.id) : null) ||
        (currentQ?.originalId != null ? tables.find(t => t.id === currentQ.originalId) : null) ||
        (cleanQTitle ? tables.find(t => t.title && t.title.trim() === cleanQTitle) : null) ||
        (cleanQTitle.length >= 2
          ? tables.find(t => {
              const title = t.title ? t.title.trim() : '';
              return title.length >= 2 && (cleanQTitle.includes(title) || title.includes(cleanQTitle));
            })
          : null);
      const latestTableContent = matchingTable ? (matchingTable.comparison || matchingTable.markdown || matchingTable.content || matchingTable.html) : null;

      const body = {
        mode,
        topicId: isReview ? selectedTopic?.id : null,
        currentQuestion: currentQ,
        questionIdx: idx,
        allQuestions: isReview ? aiQuestions : examQuestions,
        progressId,
        targetTypeSelection,
        formulaTables,
        latestTableContent
      };

      console.log('[변환] 요청 시작:', { mode, idx, topicId: body.topicId, type: currentQ?.type, targetTypeSelection });

      const res = await fetch(`${API_BASE}/api/question/regenerate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, preferredModel: getStageModel('question') })
      });
      
      console.log('[변환] 응답 수신:', { status: res.status, ok: res.ok });
      
      let data;
      try {
        data = await res.json();
      } catch (jsonErr) {
        console.error('[변환] 응답 JSON 파싱 실패:', jsonErr);
        stopProgressPolling('JSON 파싱 오류', 100, false);
        showNotification(`서버 응답을 처리할 수 없습니다 (HTTP ${res.status}). Vercel 서버리스 함수 타임아웃일 수 있습니다.`, 'error');
        return;
      }

      if (!res.ok) {
        console.error('[변환] 서버 에러:', data);
        stopProgressPolling('서버 오류 발생', 100, false);
        showNotification(data.error || `서버 오류 (HTTP ${res.status})`, 'error');
        return;
      }

      if (res.ok && data.question) {
        stopProgressPolling('성공적으로 변환했습니다!', 100);
        if (isReview) {
          const updated = aiQuestions.map((q, i) => i === idx ? data.question : q);
          const nextSelectedAnswers = { ...selectedAnswers };
          delete nextSelectedAnswers[idx];
          const nextRevealedQuestions = { ...revealedQuestions };
          delete nextRevealedQuestions[idx];

          const nextTableAnswers = { ...tableAnswers };
          Object.keys(nextTableAnswers).forEach(k => {
            if (k.startsWith(`${idx}_`)) delete nextTableAnswers[k];
          });
          
          const nextTableGradingResults = { ...tableGradingResults };
          Object.keys(nextTableGradingResults).forEach(k => {
            if (k.startsWith(`${idx}_`)) delete nextTableGradingResults[k];
          });

          const nextTutorAnswers = { ...tutorAnswers };
          delete nextTutorAnswers[key];

          const nextTutorInputText = { ...tutorInputText };
          delete nextTutorInputText[key];

          const nextShowAnswersState = { ...showAnswersState };
          delete nextShowAnswersState[idx];

          setAiQuestions(updated);
          setSelectedAnswers(nextSelectedAnswers);
          setRevealedQuestions(nextRevealedQuestions);
          setTableAnswers(nextTableAnswers);
          setTableGradingResults(nextTableGradingResults);
          setTutorAnswers(nextTutorAnswers);
          setTutorInputText(nextTutorInputText);
          setShowAnswersState(nextShowAnswersState);

          tableAnswersRef.current = nextTableAnswers;
          tableGradingResultsRef.current = nextTableGradingResults;
          tutorAnswersRef.current = nextTutorAnswers;
          tutorInputTextRef.current = nextTutorInputText;

          // 주관식인 경우 혹시 열려있는 아코디언 섹션도 초기화
          setOpenSections(prev => {
            const copy = { ...prev };
            Object.keys(copy).forEach(key => {
              if (key.startsWith(`${idx}-`)) {
                delete copy[key];
              }
            });
            return copy;
          });

          // 즉시 DB 저장
          syncReviewSessionImmediately(updated, {
            selectedAnswers: nextSelectedAnswers,
            revealedQuestions: nextRevealedQuestions,
            tableAnswers: nextTableAnswers,
            tableGradingResults: nextTableGradingResults,
            tutorAnswers: nextTutorAnswers,
            tutorInputText: nextTutorInputText
          });
        } else {
          const updated = examQuestions.map((q, i) => i === idx ? data.question : q);
          const nextExamAnswers = { ...examAnswers };
          delete nextExamAnswers[idx];
          const nextExamRevealed = { ...examRevealed };
          delete nextExamRevealed[idx];

          setExamQuestions(updated);
          setExamAnswers(nextExamAnswers);
          setExamRevealed(nextExamRevealed);

          setTableAnswers(prev => {
            const copy = { ...prev };
            Object.keys(copy).forEach(k => {
              if (k.startsWith(`${idx}_`)) delete copy[k];
            });
            return copy;
          });
          setTableGradingResults(prev => {
            const copy = { ...prev };
            Object.keys(copy).forEach(k => {
              if (k.startsWith(`${idx}_`)) delete copy[k];
            });
            return copy;
          });
          setTutorAnswers(prev => {
            const copy = { ...prev };
            delete copy[key];
            return copy;
          });
          setTutorInputText(prev => {
            const copy = { ...prev };
            delete copy[key];
            return copy;
          });
          setExamShowAnswersState(prev => {
            const copy = { ...prev };
            delete copy[idx];
            return copy;
          });

          // 즉시 DB 저장
          fetch(`${API_BASE}/api/session/exam`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              examQuestions: updated, 
              examRevealed: nextExamRevealed, 
              examAnswers: nextExamAnswers, 
              examTopic,
              savedExamScroll: examBodyRef.current ? examBodyRef.current.scrollTop : (savedExamScroll.current || 0) 
            })
          }).catch(e => console.warn('종합평가 세션 동기화 실패:', e));
        }
        showNotification('해당 문제를 성공적으로 변환했습니다.', 'success');
      } else {
        stopProgressPolling('변환 실패', 100, false);
        showNotification(data.error || '문제를 변환하지 못했습니다.', 'error');
      }
    } catch (err) {
      console.error('Regenerate question error:', err);
      stopProgressPolling('네트워크 오류', 100, false);
      showNotification(`서버 통신 오류로 문제를 변환하지 못했습니다. (${err.message || '알 수 없는 오류'})`, 'error');
    } finally {
      setRegenerating(prev => ({ ...prev, [idx]: false }));
    }
  };

  // Adjust a single question based on user feedback (mode: 'review' or 'exam')
  const handleAdjustQuestion = async (mode, idx, currentQ) => {
    const isReview = mode === 'review';
    const key = isReview
      ? (selectedTopic ? `r_${selectedTopic.id}_${idx}` : `r_${idx}`)
      : (examTopic ? `e_${examTopic.id || 'integrated'}_${idx}` : `e_${idx}`);
    const feedbackText = adjustingText[key] || '';

    if (!feedbackText.trim()) {
      showNotification('의견을 입력해 주세요.', 'warning');
      return;
    }

    setAdjustingLoading(prev => ({ ...prev, [key]: true }));
    const progressId = 'adjust_' + Math.random().toString(36).substring(2, 9);
    startProgressPolling(progressId);

    try {
      const body = {
        mode,
        topicId: isReview ? selectedTopic?.id : null,
        currentQuestion: currentQ,
        questionIdx: idx,
        userFeedback: feedbackText,
        progressId
      };

      const res = await fetch(`${API_BASE}/api/question/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, preferredModel: getStageModel('question') })
      });
      
      const data = await res.json();

      if (res.ok && data.question) {
        stopProgressPolling('성공적으로 조정했습니다!', 100);
        if (isReview) {
          // 1. 해당 인덱스 문항 교체 및 서버 세션 동기화 저장
          setAiQuestions(prev => {
            const updated = prev.map((q, i) => i === idx ? data.question : q);
            syncReviewSessionImmediately(updated);
            return updated;
          });
          // 2. 해당 인덱스의 선택 답안, 정답 확인 여부 초기화
          setSelectedAnswers(prev => {
            const copy = { ...prev };
            delete copy[idx];
            return copy;
          });
          setRevealedQuestions(prev => {
            const copy = { ...prev };
            delete copy[idx];
            return copy;
          });
          setTableAnswers(prev => {
            const copy = { ...prev };
            Object.keys(copy).forEach(k => {
              if (k.startsWith(`${idx}_`)) delete copy[k];
            });
            return copy;
          });
          setTableGradingResults(prev => {
            const copy = { ...prev };
            Object.keys(copy).forEach(k => {
              if (k.startsWith(`${idx}_`)) delete copy[k];
            });
            return copy;
          });
          setTutorAnswers(prev => {
            const copy = { ...prev };
            delete copy[key];
            return copy;
          });
          setTutorInputText(prev => {
            const copy = { ...prev };
            delete copy[key];
            return copy;
          });
          setShowAnswersState(prev => {
            const copy = { ...prev };
            delete copy[idx];
            return copy;
          });
          // 3. 주관식인 경우 혹시 열려있는 아코디언 섹션도 초기화
          setOpenSections(prev => {
            const copy = { ...prev };
            Object.keys(copy).forEach(k => {
              if (k.startsWith(`${idx}-`)) {
                delete copy[k];
              }
            });
            return copy;
          });
          // 4. 보기별 해설도 초기화
          setReviewOptionExplanations(prev => {
            const copy = { ...prev };
            delete copy[idx];
            return copy;
          });
        } else {
          // 종합평가인 경우 문항 교체 및 서버 세션 동기화 저장
          setExamQuestions(prev => {
            const updated = prev.map((q, i) => i === idx ? data.question : q);
            fetch(`${API_BASE}/api/session/exam`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ 
                examQuestions: updated, 
                examRevealed, 
                examAnswers, 
                examTopic,
                savedExamScroll: examBodyRef.current ? examBodyRef.current.scrollTop : (savedExamScroll.current || 0) 
              })
            }).catch(e => console.warn('종합평가 세션 동기화 실패:', e));
            return updated;
          });
          setExamAnswers(prev => {
            const copy = { ...prev };
            delete copy[idx];
            return copy;
          });
          setExamRevealed(prev => {
            const copy = { ...prev };
            delete copy[idx];
            return copy;
          });
          setTableAnswers(prev => {
            const copy = { ...prev };
            Object.keys(copy).forEach(k => {
              if (k.startsWith(`${idx}_`)) delete copy[k];
            });
            return copy;
          });
          setTableGradingResults(prev => {
            const copy = { ...prev };
            Object.keys(copy).forEach(k => {
              if (k.startsWith(`${idx}_`)) delete copy[k];
            });
            return copy;
          });
          setTutorAnswers(prev => {
            const copy = { ...prev };
            delete copy[key];
            return copy;
          });
          setTutorInputText(prev => {
            const copy = { ...prev };
            delete copy[key];
            return copy;
          });
          setExamShowAnswersState(prev => {
            const copy = { ...prev };
            delete copy[idx];
            return copy;
          });
          // 보기별 해설 초기화
          setExamOptionExplanations(prev => {
            const copy = { ...prev };
            delete copy[idx];
            return copy;
          });
        }
        
        // 입력창 상태 초기화 및 닫기
        setAdjustingText(prev => {
          const copy = { ...prev };
          delete copy[key];
          return copy;
        });
        setAdjustingInputKey(null);
        showNotification('의견을 반영하여 문제를 성공적으로 조정했습니다.', 'success');
      } else {
        stopProgressPolling('조정 실패', 100, false);
        showNotification(data.error || '문제를 조정하지 못했습니다.', 'error');
      }
    } catch (err) {
      console.error('Adjust question error:', err);
      stopProgressPolling('네트워크 오류', 100, false);
      showNotification('서버 통신 오류로 문제를 조정하지 못했습니다.', 'error');
    } finally {
      setAdjustingLoading(prev => ({ ...prev, [key]: false }));
    }
  };


  // Open review quiz AND mark schedule as complete simultaneously
  // (removed - now handled by separate buttons)

  // ── Request Option Explanation for Multiple Choice Questions ──────────
  const handleRequestOptionExplanation = async (mode, idx, question, options, answer) => {
    const isReview = mode === 'review';
    const explanations = isReview ? reviewOptionExplanations : examOptionExplanations;
    const setExplanations = isReview ? setReviewOptionExplanations : setExamOptionExplanations;

    // 이미 가져온 해설이 있다면 무시
    if (explanations[idx]) return;
    
    setExplanations(prev => ({ ...prev, [idx]: { loading: true, text: '', error: '' } }));
    const progressId = 'opt_exp_' + Math.random().toString(36).substring(2, 9);
    startProgressPolling(progressId);

    try {
      const res = await fetch(`${API_BASE}/api/question/option-explanation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, options, answer, preferredModel: getStageModel('tutor'), progressId })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '보기별 해설을 생성하지 못했습니다.');
      stopProgressPolling('분석이 완료되었습니다!', 100);
      setExplanations(prev => ({ ...prev, [idx]: { loading: false, text: data.text, error: '' } }));
    } catch (err) {
      stopProgressPolling('분석 실패', 100, false);
      setExplanations(prev => ({ ...prev, [idx]: { loading: false, text: '', error: err.message } }));
    }
  };

  // ── Ask AI Tutor In-Card (Expanded panel) ───────────────────────────
  const handleAskCardTutor = async (key, q, customQuery) => {
    const userQuery = (typeof customQuery === 'string' ? customQuery : (tutorInputText[key] || '')).trim();
    if (!userQuery) return;

    const currentImg = tutorAttachedImages[key];

    setTutorAnswers(prev => ({
      ...prev,
      [key]: { loading: true, text: '', error: '' }
    }));

    const progressId = 'tutor_' + Math.random().toString(36).substring(2, 9);
    startProgressPolling(progressId, userQuery);

    try {
      let contextPrompt = `[학습 문맥 정보]\n`;
      contextPrompt += `■ 문제: ${q.question}\n`;
      if (q.options && q.options.length > 0) {
        contextPrompt += `■ 보기:\n${q.options.map((opt, i) => `${i + 1}) ${opt}`).join('\n')}\n`;
      }
      if (q.answers && typeof q.answers === 'object') {
        contextPrompt += `■ 정답/모범 답안 (표 빈칸):\n${Object.entries(q.answers).map(([k, v]) => `- ${k.replace('INPUT_', '')}: ${v}`).join('\n')}\n`;
      } else {
        contextPrompt += `■ 정답/모범 답안: ${getCanonicalModelAnswer(q)}\n`;
      }
      if (q.explanation) contextPrompt += `■ 기존 해설: ${q.explanation}\n`;
      if (q.concept) contextPrompt += `■ 핵심 개념: ${q.concept}\n`;
      if (q.formula) contextPrompt += `■ 공식: ${q.formula}\n`;
      
      // 사용자 입력 정보 추가
      const isExam = key.startsWith('e_');
      const parts = key.split('_');
      const idx = parseInt(parts[parts.length - 1], 10);
      const isMC = q.options && q.options.length > 0;
      
      let userAttemptInfo = '';
      if (isMC) {
        const userAnswer = isExam ? examAnswers[idx] : selectedAnswers[idx];
        if (userAnswer) {
          userAttemptInfo += `■ 사용자가 선택한 답안: ${userAnswer}\n`;
          const isCorrect = userAnswer === q.answer;
          userAttemptInfo += `■ 채점 결과: ${isCorrect ? '정답' : '오답'}\n`;
        }
      } else if (q.tableData || q.comparisonTableData) {
        // 표 채우기 문항
        const inputIds = Object.keys(q.answers || {});
        if (inputIds.length > 0) {
          userAttemptInfo += `■ 사용자가 표에 입력한 답안 및 채점 결과:\n`;
          inputIds.forEach(inputId => {
            const normalizedId = /^[A-F]$/i.test(inputId) ? `INPUT_${inputId.toUpperCase().charCodeAt(0) - 65 + 1}` : inputId;
            const userVal = tableAnswers[`${idx}_${normalizedId}`] || '(미입력)';
            const correctVal = q.answers[inputId] || '';
            const grading = tableGradingResults[`${idx}_${normalizedId}`];
            const inputNum = normalizedId.match(/\d+/) ? parseInt(normalizedId.match(/\d+/)[0], 10) : 1;
            const inputLetter = String.fromCharCode(64 + inputNum);
            
            userAttemptInfo += `- [빈칸 ${inputLetter}] 사용자 입력: "${userVal}" (모범 답안: "${correctVal}")`;
            if (grading) {
              userAttemptInfo += ` → 결과: ${grading.isCorrect ? '정답 인정' : '오답 판정'} (사유: ${grading.reason || ''})`;
            }
            userAttemptInfo += `\n`;
          });
        }
      } else if (q.userAnswer) {
        userAttemptInfo += `■ 사용자가 입력한 답안: "${q.userAnswer}"\n`;
        if (q.gradingResult) {
          userAttemptInfo += `■ 채점 점수: ${q.gradingResult.score}/10점\n`;
          userAttemptInfo += `■ 채점 사유: ${q.gradingResult.reason || ''}\n`;
        }
      } else {
        // 일반 주관식 문항
        const userVal = tableAnswers[`${idx}_INPUT`];
        if (userVal) {
          userAttemptInfo += `■ 사용자가 입력한 답안: "${userVal}"\n`;
          const grading = tableGradingResults[`${idx}_INPUT`];
          if (grading) {
            userAttemptInfo += `■ 채점 결과: ${grading.isCorrect ? '정답 인정' : '오답 판정'} (사유: ${grading.reason || ''})\n`;
          }
        }
      }
      
      if (userAttemptInfo) {
        contextPrompt += `\n[사용자 답안 및 채점 정보]\n${userAttemptInfo}`;
      }
      
      contextPrompt += `\n[사용자 질문]\n${userQuery}\n\n`;
      contextPrompt += `[답변 지침]\n위 문제의 문맥과 사용자의 입력 답안/채점 정보를 바탕으로 사용자의 질문에만 직접적이고 깊이 있게 답변해 주세요. 불필요한 서론이나 인사말은 생략하고 본론으로 바로 대답해야 하며, 수식은 LaTeX 형식($...$ 또는 $$...$$)을 사용해 정밀하게 표현해야 합니다. 목록이나 설명 작성 시 동일한 별표(*)를 남발하지 말고 문장 수준에 따라 머리기호 불릿(1수준: 작은 크기 불릿 •, 2수준: 작은 빈 불릿 ◦, 3수준: 일반 점 ·, 4수준: - 또는 *)으로 명확히 구분해 주십시오.`;

       const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          history: [],
          message: contextPrompt,
          preferredModel: getStageModel('tutor'),
          progressId
        })
      });
      
      let data = {};
      const contentType = res.headers.get("content-type");
      if (contentType && contentType.includes("application/json")) {
        data = await res.json();
      } else {
        const errText = await res.text();
        throw new Error(errText || `서버 오류가 발생했습니다. (상태 코드: ${res.status})`);
      }
      if (!res.ok) throw new Error(data.error || '답변을 생성하지 못했습니다.');
      
      stopProgressPolling('답변 생성이 완료되었습니다!', 100, true, data);
      setTutorAnswers(prev => ({
        ...prev,
        [key]: { loading: false, text: data.text, error: '' }
      }));
      requestAnimationFrame(() => {
        setTimeout(() => {
          const cardTutorEl = document.getElementById(`tutor-answer-panel-${key}`);
          if (cardTutorEl) {
            cardTutorEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 100);
      });
    } catch (err) {
      stopProgressPolling('답변 생성 실패', 100, false);
      setTutorAnswers(prev => ({
        ...prev,
        [key]: { loading: false, text: '', error: err.message }
      }));
    }
  };

  function renderCardTutorChat(key, q) {
    const isCollapsed = !!tutorCollapsed[key];
    const hasPanel = !!(tutorAnswers[key]?.text || tutorAnswers[key]?.loading || tutorAnswers[key]?.error);
    return (
      <div className="mt-2.5 w-full text-left">
        <div className="flex justify-between items-center mb-1">
          <label className="block text-[14px] sm:text-[16px] font-black text-violet-400">💬 AI 튜터 질문하기 (이 문제에 대해 물어보세요):</label>
          {hasPanel && (
            <button
              onClick={() => setTutorCollapsed(prev => ({ ...prev, [key]: !prev[key] }))}
              className="text-[10px] sm:text-xs text-slate-500 hover:text-slate-300 transition-all cursor-pointer font-bold select-none active:scale-95 duration-150 bg-transparent border-0 p-0 hover:underline"
            >
              {isCollapsed ? '[열기]' : '[접기]'}
            </button>
          )}
        </div>
        <div className="flex gap-2">
          <textarea
            rows={1}
            value={tutorInputText[key] || ''}
            onChange={(e) => {
              const text = e.target.value;
              setTutorInputText(prev => ({ ...prev, [key]: text }));
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                const isPending = tutorAnswers[key]?.loading;
                const hasText = (tutorInputText[key] || '').trim();
                const hasImg = tutorAttachedImages[key];
                if (!isPending && (hasText || hasImg)) {
                  handleAskCardTutor(key, q);
                }
              }
            }}
            onPaste={(e) => handleCardTutorPasteImage(e, key)}
            placeholder="이 문제에 대해 물어보세요 (클립보드 스크린샷 붙여넣기 지원)..."
            className="flex-1 text-[14px] sm:text-[16px] p-2 rounded-xl bg-slate-900 border border-slate-750 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-violet-500/50 resize-none leading-relaxed"
          />
          <button
            disabled={tutorAnswers[key]?.loading || (!(tutorInputText[key] || '').trim() && !tutorAttachedImages[key])}
            onClick={() => handleAskCardTutor(key, q)}
            className="text-[10px] sm:text-xs px-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-extrabold transition-all cursor-pointer flex items-center justify-center whitespace-nowrap active:scale-95 duration-200"
          >
            {tutorAnswers[key]?.loading ? '작성 중...' : '질문'}
          </button>
        </div>

        {/* 첨부 이미지 미리보기 */}
        {tutorAttachedImages[key] && (
          <div className="mt-1.5 p-1 bg-slate-900 border border-slate-800 rounded-lg flex items-center justify-between gap-1.5 max-w-full">
            <div className="flex items-center gap-1.5 overflow-hidden">
              <img 
                src={`data:${tutorAttachedImages[key].mimeType};base64,${tutorAttachedImages[key].data}`} 
                alt="첨부 이미지" 
                className="w-6 h-6 rounded object-cover border border-slate-700"
              />
              <span className="text-[9px] text-slate-300 truncate font-mono">
                {tutorAttachedImages[key].name}
              </span>
            </div>
            <button 
              type="button"
              onClick={() => handleClearCardTutorAttachedImage(key)}
              className="text-slate-400 hover:text-white p-0.5 hover:bg-slate-850 rounded-full transition-colors shrink-0"
            >
              <X size={12} />
            </button>
          </div>
        )}

        {/* AI Tutor In-Card Answer Panel */}
        {!isCollapsed && (
          <>
            {tutorAnswers[key]?.loading && (
              <div className="py-2.5 flex flex-col gap-1.5 animate-pulse select-text mt-2 border-0 sm:border-t sm:border-violet-500/10">
                <div className="text-[14px] sm:text-[16px] text-violet-400 font-bold flex items-center gap-1.5">
                  <div className="w-1.5 h-1.5 bg-violet-500 rounded-full animate-ping"></div>
                  <span>⏳ AI 튜터가 답변을 구성하는 중...</span>
                </div>
                <div className="h-4 bg-slate-850 rounded w-5/6"></div>
                <div className="h-4 bg-slate-850 rounded w-4/6"></div>
              </div>
            )}
            {tutorAnswers[key]?.error && (
              <div className="text-[14px] sm:text-[16px] text-rose-400 font-bold select-text mt-2 border-0 sm:border-t sm:border-violet-500/10 pt-2">❌ 답변 오류: {tutorAnswers[key].error}</div>
            )}
            {tutorAnswers[key]?.text && !tutorAnswers[key]?.loading && (
              <div id={`tutor-answer-panel-${key}`} className="mt-2.5 pt-2.5 border-0 sm:border-t sm:border-violet-500/20 select-text scroll-mt-14">
                <div className="text-[14px] sm:text-[16px] font-black text-violet-400 mb-1.5">💬 AI 튜터 답변</div>
                <div className="tutor-response-content text-[14px] sm:text-[16px] text-slate-200 leading-relaxed whitespace-pre-wrap select-text text-left w-full mt-1 [&_svg]:w-full [&_svg]:max-w-full [&_svg]:h-auto">
                  <LatexRenderer text={tutorAnswers[key].text} katexLoaded={katexLoaded} enableAddFormula={true} formulaSource="tutor" isMarkdown={true} />
                </div>
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  // ── Ask AI Tutor About a Specific Question ──────────────────────────

  // ── Request Detailed Answer for Exam Questions ────────────────────────

  // ── Scroll Quiz Question Up/Down for Desktop Split-View ────────────
  const handleScrollQuestion = (direction) => {
    if (!quizBodyRef.current) return;
    const cards = quizBodyRef.current.querySelectorAll('.quiz-card-item');
    if (cards.length === 0) return;

    const containerTop = quizBodyRef.current.getBoundingClientRect().top;
    
    // 현재 화면(컨테이너 기준)의 상단에 가장 가까운 카드를 찾습니다.
    let currentIndex = 0;
    let minDiff = Infinity;
    
    cards.forEach((card, idx) => {
      const rect = card.getBoundingClientRect();
      const diff = Math.abs(rect.top - containerTop - 10);
      if (diff < minDiff) {
        minDiff = diff;
        currentIndex = idx;
      }
    });

    let targetIndex = currentIndex;
    if (direction === 'down') {
      targetIndex = Math.min(currentIndex + 1, cards.length - 1);
      // 만약 현재 카드의 top이 이미 컨테이너보다 아래에 있다면 그 카드가 타겟이 될 수 있음
      const curRect = cards[currentIndex].getBoundingClientRect();
      if (curRect.top - containerTop > 20) {
        targetIndex = currentIndex;
      }
    } else if (direction === 'up') {
      targetIndex = Math.max(currentIndex - 1, 0);
      // 만약 현재 카드의 top이 컨테이너보다 위에 있다면 현재 카드가 타겟이 될 수 있음
      const curRect = cards[currentIndex].getBoundingClientRect();
      if (curRect.top - containerTop < -20) {
        targetIndex = currentIndex;
      }
    }

    quizBodyRef.current?.scrollTo({ top: cards[targetIndex].offsetTop, behavior: 'smooth' });
  };

  // ── Scroll Exam Question Up/Down for Desktop Split-View ────────────
  const handleScrollExamQuestion = (direction) => {
    if (!examBodyRef.current) return;
    const cards = examBodyRef.current.querySelectorAll('.exam-card-item');
    if (cards.length === 0) return;

    const containerTop = examBodyRef.current.getBoundingClientRect().top;
    
    // 현재 화면(컨테이너 기준)의 상단에 가장 가까운 카드를 찾습니다.
    let currentIndex = 0;
    let minDiff = Infinity;
    
    cards.forEach((card, idx) => {
      const rect = card.getBoundingClientRect();
      const diff = Math.abs(rect.top - containerTop - 10);
      if (diff < minDiff) {
        minDiff = diff;
        currentIndex = idx;
      }
    });

    let targetIndex = currentIndex;
    if (direction === 'down') {
      targetIndex = Math.min(currentIndex + 1, cards.length - 1);
      // 만약 현재 카드의 top이 이미 컨테이너보다 아래에 있다면 그 카드가 타겟이 될 수 있음
      const curRect = cards[currentIndex].getBoundingClientRect();
      if (curRect.top - containerTop > 20) {
        targetIndex = currentIndex;
      }
    } else if (direction === 'up') {
      targetIndex = Math.max(currentIndex - 1, 0);
      // 만약 현재 카드의 top이 컨테이너보다 위에 있다면 현재 카드가 타겟이 될 수 있음
      const curRect = cards[currentIndex].getBoundingClientRect();
      if (curRect.top - containerTop < -20) {
        targetIndex = currentIndex;
      }
    }

    examBodyRef.current?.scrollTo({ top: cards[targetIndex].offsetTop, behavior: 'smooth' });
  };

  const scrollToLastTutorResponse = (containerEl) => {
    if (!containerEl) return;
    requestAnimationFrame(() => {
      const bubbles = containerEl.querySelectorAll('.tutor-msg-bubble-container');
      if (bubbles && bubbles.length > 0) {
        const lastBubble = bubbles[bubbles.length - 1];
        if (lastBubble) {
          const containerRect = containerEl.getBoundingClientRect();
          const bubbleRect = lastBubble.getBoundingClientRect();
          containerEl.scrollTop = containerEl.scrollTop + (bubbleRect.top - containerRect.top);
        }
      } else {
        containerEl.scrollTop = containerEl.scrollHeight;
      }
    });
  };

  const handleFormulaImageAttachment = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showNotification('이미지 파일만 첨부할 수 있습니다.', 'error');
      return;
    }

    const compressed = await compressImageFile(file);
    if (compressed) {
      setFormulaAttachedImage(compressed);
    }
  };

  const handleClearFormulaAttachedImage = () => {
    setFormulaAttachedImage(null);
  };

  const handleClearCardTutorAttachedImage = (key) => {
    setTutorAttachedImages(prev => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  };

  const handleCardTutorPasteImage = async (e, key) => {
    const files = e.clipboardData?.files;
    if (files && files.length > 0) {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.type.startsWith('image/')) {
          const compressed = await compressImageFile(file);
          if (compressed) {
            setTutorAttachedImages(prev => ({ ...prev, [key]: compressed }));
            showNotification('클립보드 이미지가 첨부되었습니다!');
          }
          e.preventDefault();
          return;
        }
      }
    }

    const items = e.clipboardData?.items;
    if (items) {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/') || item.kind === 'file') {
          const file = item.getAsFile();
          if (!file) continue;

          const compressed = await compressImageFile(file);
          if (compressed) {
            setTutorAttachedImages(prev => ({
              ...prev,
              [key]: {
                ...compressed,
                name: compressed.name || `clipboard-image-${Date.now().toString().slice(-4)}.jpg`
              }
            }));
            showNotification('클립보드 이미지가 첨부되었습니다!');
          }
          e.preventDefault();
          return;
        }
      }
    }
  };

  const handleFormulaPasteImage = async (e) => {
    const files = e.clipboardData?.files;
    if (files && files.length > 0) {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.type.startsWith('image/')) {
          const compressed = await compressImageFile(file);
          if (compressed) {
            setFormulaAttachedImage(compressed);
            showNotification('클립보드 이미지가 첨부되었습니다!');
          }
          e.preventDefault();
          return;
        }
      }
    }

    const items = e.clipboardData?.items;
    if (items) {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/') || item.kind === 'file') {
          const file = item.getAsFile();
          if (!file) continue;

          const compressed = await compressImageFile(file);
          if (compressed) {
            setFormulaAttachedImage({
              ...compressed,
              name: compressed.name || `clipboard-image-${Date.now().toString().slice(-4)}.jpg`
            });
            showNotification('클립보드 이미지가 첨부되었습니다!');
          }
          e.preventDefault();
          return;
        }
      }
    }
  };

  // ── Gemini Sidebar Image Attachment Handlers ───────────────────────
  const handleImageAttachment = async (e) => {
    const rawFiles = Array.from(e.target.files || []);
    if (!rawFiles || rawFiles.length === 0) return;

    const validFiles = rawFiles.filter(f => f.type.startsWith('image/'));
    if (validFiles.length === 0) {
      showNotification('이미지 파일만 첨부할 수 있습니다.', 'error');
      return;
    }

    const compressedList = [];
    for (let i = 0; i < validFiles.length; i++) {
      const f = validFiles[i];
      const comp = await compressImageFile(f);
      if (comp) {
        compressedList.push({
          ...comp,
          id: `img_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 7)}`,
          name: comp.name || f.name || `image_${Date.now().toString().slice(-4)}.jpg`
        });
      }
    }

    if (compressedList.length > 0) {
      setAttachedImages(prev => [...prev, ...compressedList]);
      showNotification(`${compressedList.length}개의 이미지가 추가 첨부되었습니다!`);
    }

    // Reset input value to allow re-selecting same files
    e.target.value = '';
  };

  const handleRemoveAttachedImage = (idOrIndex) => {
    setAttachedImages(prev => prev.filter((img, idx) => (img.id ? img.id !== idOrIndex : idx !== idOrIndex)));
  };

  const handleClearAttachedImage = () => {
    setAttachedImages([]);
  };

  const handlePasteImage = async (e) => {
    const foundImages = [];

    // 1. clipboardData.files 우선 검사 (모던 브라우저 및 OS 캡처 비트맵 파일 직접 맵핑 대응)
    const files = e.clipboardData?.files;
    if (files && files.length > 0) {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.type.startsWith('image/')) {
          const compressed = await compressImageFile(file);
          if (compressed) {
            foundImages.push({
              ...compressed,
              id: `paste_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 7)}`,
              name: compressed.name || `screenshot_${Date.now().toString().slice(-4)}.jpg`
            });
          }
        }
      }
    }

    // 2. clipboardData.items 보조 검사 (브라우저 호환성 백업 및 특수 클립보드 항목 대응)
    if (foundImages.length === 0) {
      const items = e.clipboardData?.items;
      if (items) {
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.type.startsWith('image/') || item.kind === 'file') {
            const file = item.getAsFile();
            if (!file) continue;

            const compressed = await compressImageFile(file);
            if (compressed) {
              foundImages.push({
                ...compressed,
                id: `paste_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 7)}`,
                name: compressed.name || `screenshot_${Date.now().toString().slice(-4)}.jpg`
              });
            }
          }
        }
      }
    }

    if (foundImages.length > 0) {
      e.preventDefault();
      setAttachedImages(prev => [...prev, ...foundImages]);
      showNotification(`${foundImages.length}개의 스크린샷이 추가 첨부되었습니다!`);
    }
  };

  // ── Real-Time Global AI Tutor Event Handlers ───────────────────────
  const handleRealTimeImageAttachment = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showNotification('이미지 파일만 첨부할 수 있습니다.', 'error');
      return;
    }

    const compressed = await compressImageFile(file);
    if (compressed) {
      setRealTimeAttachedImage(compressed);
    }
  };

  const handleClearRealTimeAttachedImage = () => {
    setRealTimeAttachedImage(null);
  };

  const handleRealTimePasteImage = async (e) => {
    const files = e.clipboardData?.files;
    if (files && files.length > 0) {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.type.startsWith('image/')) {
          const compressed = await compressImageFile(file);
          if (compressed) {
            setRealTimeAttachedImage(compressed);
            showNotification('클립보드 이미지가 첨부되었습니다!');
          }
          e.preventDefault();
          return;
        }
      }
    }

    const items = e.clipboardData?.items;
    if (items) {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/') || item.kind === 'file') {
          const file = item.getAsFile();
          if (!file) continue;

          const compressed = await compressImageFile(file);
          if (compressed) {
            setRealTimeAttachedImage({
              ...compressed,
              name: compressed.name || `clipboard-image-${Date.now().toString().slice(-4)}.jpg`
            });
            showNotification('클립보드 이미지가 첨부되었습니다!');
          }
          e.preventDefault();
          return;
        }
      }
    }
  };

  const handleRealTimeDragOver = (e) => {
    e.preventDefault();
  };

  const handleRealTimeDrop = async (e) => {
    e.preventDefault();
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.type.startsWith('image/')) {
          const compressed = await compressImageFile(file);
          if (compressed) {
            setRealTimeAttachedImage(compressed);
            showNotification('드롭한 이미지가 첨부되었습니다!');
          }
          return;
        }
      }
    }
  };

  const handleSendRealTimeMessage = async (e, customMessage, overrideAcronymMode = false) => {
    if (e) e.preventDefault();
    const userMessage = (typeof customMessage === 'string' ? customMessage : realTimeTutorInput).trim();
    if (!userMessage && !realTimeAttachedImage) return;

    const apiMessage = userMessage;
    const currentAttachedImage = realTimeAttachedImage;

    if (typeof customMessage !== 'string') {
      setRealTimeTutorInput('');
      if (realTimeTutorInputRef.current) {
        realTimeTutorInputRef.current.style.height = 'auto';
      }
    }
    setRealTimeAttachedImage(null);

    setRealTimeChatHistory(prev => [...prev, { role: 'user', text: userMessage, image: currentAttachedImage }]);
    setIsRealTimeChatLoading(true);

    const progressId = 'realtime_tutor_' + Math.random().toString(36).substring(2, 9);
    startProgressPolling(progressId, userMessage);

    try {
      const data = await safeFetchJson(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          history: realTimeChatHistory.map(h => ({ role: h.role, text: h.text })), 
          message: apiMessage,
          image: currentAttachedImage ? { mimeType: currentAttachedImage.mimeType, data: currentAttachedImage.data } : null,
          acronymMode: overrideAcronymMode || acronymModeActive,
          preferredModel: getStageModel('tutor'),
          progressId
        })
      });
      stopProgressPolling('답변 생성이 완료되었습니다!', 100, true, data);
      setRealTimeChatHistory(prev => [...prev, { role: 'model', text: data.text }]);
    } catch (err) {
      stopProgressPolling('답변 생성 실패', 100, false);
      setRealTimeChatHistory(prev => [...prev, { role: 'model', text: `오류가 발생했습니다: ${err.message}` }]);
    } finally {
      setIsRealTimeChatLoading(false);
      setTimeout(() => {
        scrollToLastTutorResponse(realTimeChatBodyRef.current);
      }, 100);
    }
  };

  const handleRealTimeResizeStart = (e) => {
    e.stopPropagation();
    const isTouch = e.type === 'touchstart';
    const clientX = isTouch ? e.touches[0].clientX : e.clientX;
    const clientY = isTouch ? e.type === 'touchstart' ? e.touches[0].clientY : e.clientY : e.clientY;

    const startWidth = latestRealTimeTutorSizeRef.current.width;
    const startHeight = latestRealTimeTutorSizeRef.current.height;
    const startX = clientX;
    const startY = clientY;

    // Standard drag state lock
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'se-resize';

    // Temporarily disable pointer-events on all iframes to prevent event interception
    const iframes = document.querySelectorAll('iframe');
    iframes.forEach(iframe => {
      iframe.style.pointerEvents = 'none';
    });

    let realTimeResizeRafId = null;

    const handleResizeMove = (moveEvent) => {
      const currentX = (moveEvent.touches && moveEvent.touches.length > 0) ? moveEvent.touches[0].clientX : moveEvent.clientX;
      const currentY = (moveEvent.touches && moveEvent.touches.length > 0) ? moveEvent.touches[0].clientY : moveEvent.clientY;

      const dx = currentX - startX;
      const dy = currentY - startY;

      const newWidth = Math.max(320, Math.min(window.innerWidth - 32, startWidth + dx));
      const newHeight = Math.max(400, Math.min(window.innerHeight - 32, startHeight + dy));

      latestRealTimeTutorSizeRef.current = { width: newWidth, height: newHeight };

      if (realTimeResizeRafId) cancelAnimationFrame(realTimeResizeRafId);
      realTimeResizeRafId = requestAnimationFrame(() => {
        document.documentElement.style.setProperty('--realtime-tutor-w', `${newWidth}px`);
        document.documentElement.style.setProperty('--realtime-tutor-h', `${newHeight}px`);
      });
    };

    const handleResizeEnd = () => {
      if (realTimeResizeRafId) cancelAnimationFrame(realTimeResizeRafId);

      // Restore iframe pointer-events and text selection
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      const iframes = document.querySelectorAll('iframe');
      iframes.forEach(iframe => {
        iframe.style.pointerEvents = 'auto';
      });

      const finalSize = latestRealTimeTutorSizeRef.current;
      setRealTimeTutorSize(finalSize);
      localStorage.setItem('anti_realtime_tutor_size', JSON.stringify(finalSize));
      window.removeEventListener('mousemove', handleResizeMove);
      window.removeEventListener('mouseup', handleResizeEnd);
      window.removeEventListener('touchmove', handleResizeMove);
      window.removeEventListener('touchend', handleResizeEnd);
    };

    window.addEventListener('mousemove', handleResizeMove);
    window.addEventListener('mouseup', handleResizeEnd);
    window.addEventListener('touchmove', handleResizeMove, { passive: false });
    window.addEventListener('touchend', handleResizeEnd);
  };

  const handleRealTimeMoveStart = (e) => {
    if (e.target.closest('button, svg, path, input, textarea')) return;

    const isTouch = e.type === 'touchstart';
    const clientX = isTouch ? e.touches[0].clientX : e.clientX;
    const clientY = isTouch ? e.touches[0].clientY : e.clientY;

    const startXPos = latestRealTimeTutorPosRef.current.x;
    const startYPos = latestRealTimeTutorPosRef.current.y;
    const startX = clientX;
    const startY = clientY;

    // Standard drag state lock
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';

    // Temporarily disable pointer-events on all iframes to prevent event interception
    const iframes = document.querySelectorAll('iframe');
    iframes.forEach(iframe => {
      iframe.style.pointerEvents = 'none';
    });

    let realTimeMoveRafId = null;

    const handleMove = (moveEvent) => {
      const currentX = (moveEvent.touches && moveEvent.touches.length > 0) ? moveEvent.touches[0].clientX : moveEvent.clientX;
      const currentY = (moveEvent.touches && moveEvent.touches.length > 0) ? moveEvent.touches[0].clientY : moveEvent.clientY;

      const dx = currentX - startX;
      const dy = currentY - startY;

      const currentSize = latestRealTimeTutorSizeRef.current;
      const newX = Math.max(0, Math.min(window.innerWidth - currentSize.width, startXPos + dx));
      const newY = Math.max(0, Math.min(window.innerHeight - currentSize.height, startYPos + dy));

      latestRealTimeTutorPosRef.current = { x: newX, y: newY };

      if (realTimeMoveRafId) cancelAnimationFrame(realTimeMoveRafId);
      realTimeMoveRafId = requestAnimationFrame(() => {
        document.documentElement.style.setProperty('--realtime-tutor-x', `${newX}px`);
        document.documentElement.style.setProperty('--realtime-tutor-y', `${newY}px`);
      });
    };

    const handleMoveEnd = () => {
      if (realTimeMoveRafId) cancelAnimationFrame(realTimeMoveRafId);

      // Restore iframe pointer-events and text selection
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      const iframes = document.querySelectorAll('iframe');
      iframes.forEach(iframe => {
        iframe.style.pointerEvents = 'auto';
      });

      const finalPos = latestRealTimeTutorPosRef.current;
      setRealTimeTutorPos(finalPos);
      localStorage.setItem('anti_realtime_tutor_pos', JSON.stringify(finalPos));
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleMoveEnd);
      window.removeEventListener('touchmove', handleMove, { passive: false });
      window.removeEventListener('touchend', handleMoveEnd);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleMoveEnd);
    window.addEventListener('touchmove', handleMove, { passive: false });
    window.addEventListener('touchend', handleMoveEnd);
  };

  const handleRequestHint = async (questionText) => {
    if (!questionText) return;
    setHintText('');
    setIsHintLoading(true);
    setShowHintModal(true);
    const progressId = 'hint_' + Math.random().toString(36).substring(2, 9);
    startProgressPolling(progressId);

    try {
      const res = await fetch(`${API_BASE}/api/hint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionText, preferredModel: getStageModel('tutor'), progressId })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '힌트 생성 실패');
      stopProgressPolling('힌트 생성이 완료되었습니다!', 100);
      setHintText(data.hint);
    } catch (err) {
      stopProgressPolling('힌트 생성 실패', 100, false);
      setHintText(`힌트를 가져오지 못했습니다: ${err.message}`);
    } finally {
      setIsHintLoading(false);
    }
  };

  // Unified standards/instructions CRUD managers (Phase 3-D)
  const getActiveStandardsTopic = () => selectedTopic || examTopic;
  const engineeringStandardsMgr = useStandardsManager(STANDARDS_SPECS.engineering, { showNotification });
  const gradingStandardsMgr = useStandardsManager(STANDARDS_SPECS.grading, { showNotification });
  const generationStandardsMgr = useStandardsManager(STANDARDS_SPECS.generation, { showNotification });
  const lockscreenStandardsMgr = useStandardsManager(STANDARDS_SPECS.lockscreen, { showNotification });
  const otherStandardsMgr = useStandardsManager(STANDARDS_SPECS.other, { showNotification });
  const topicInstructionsMgr = useStandardsManager(STANDARDS_SPECS.topicInstructions, { showNotification, getActiveTopic: getActiveStandardsTopic });

  const handleOpenManageStandardsModal = engineeringStandardsMgr.openManage;
  const handleOpenManageGradingStandardsModal = gradingStandardsMgr.openManage;
  const handleOpenManageGenerationStandardsModal = generationStandardsMgr.openManage;
  const handleOpenManageLockscreenStandardsModal = lockscreenStandardsMgr.openManage;
  const handleOpenManageOtherStandardsModal = otherStandardsMgr.openManage;
  const handleOpenManageTopicInstructionsModal = topicInstructionsMgr.openManage;

  const handleTogglePreferredModel = (e) => {
    if (e && e.currentTarget) {
      const rect = e.currentTarget.getBoundingClientRect();
      setModelPopupPos({ top: rect.bottom + 8, left: rect.left + rect.width / 2 });
    } else {
      setModelPopupPos(null);
    }
    setShowModelSelectModal(true);
  };

  const handleStageModelChange = async (stageKey, nextModel) => {
    const current = stageModelsRef.current || stageModels || DEFAULT_STAGE_MODELS;
    const updated = { ...current, [stageKey]: nextModel };
    stageModelsRef.current = updated;
    setStageModels(updated);
    localStorage.setItem('anti_stage_models', JSON.stringify(updated));
    if (stageKey === 'grading') {
      stickyGradingModelRef.current = { model: null, baseModel: null, expiresAt: 0 };
    }
    if (stageKey === 'tutor') {
      preferredModelRef.current = nextModel;
      setPreferredModel(nextModel);
      localStorage.setItem('anti_preferred_model', nextModel);
    }
    try {
      await fetch(`${API_BASE}/api/preferred-model`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: stageKey, model: nextModel, stageModels: updated })
      });
    } catch (error) {
      console.warn('Failed to sync stage model to server:', error);
    }
  };

  const handleToggleGradingFallback = async () => {
    const nextVal = !allowGradingFallbackRef.current;
    allowGradingFallbackRef.current = nextVal;
    setAllowGradingFallback(nextVal);
    localStorage.setItem('anti_grading_allow_fallback', String(nextVal));
    stickyGradingModelRef.current = { model: null, baseModel: null, expiresAt: 0 };
    try {
      const response = await fetch(`${API_BASE}/api/preferred-model`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ allowGradingFallback: nextVal })
      });
      if (!response.ok) {
        throw new Error(`Server returned ${response.status}`);
      }
      showNotification(
        nextVal
          ? '채점 시 오류/한도 초과가 발생하면 백업 모델로 자동 전환됩니다.'
          : '채점 시 선택한 모델로 고정됩니다 (동일 모델 다중 API 키만 재시도).',
        'success'
      );
    } catch (error) {
      console.warn('Failed to sync allowGradingFallback to server:', error);
    }
  };



  const handleVerifyPin = async (e) => {
    if (e) e.preventDefault();
    if (!pinInput.trim()) {
      setPinError('PIN 코드를 입력해주세요.');
      triggerPinShake();
      return;
    }
    
    setIsPinVerifying(true);
    setPinError('');
    try {
      const res = await fetch(`${API_BASE}/api/verify-pin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        sessionStorage.setItem('pin_verified', 'true');
        sessionStorage.setItem('just_logged_in', 'true');
        setIsPinVerified(true);
        showNotification('성공적으로 인증되었습니다.', 'success');
      } else {
        setPinError(data.error || '올바르지 않은 PIN 코드입니다.');
        triggerPinShake();
      }
    } catch (err) {
      console.error(err);
      setPinError('서버 연결 오류가 발생했습니다.');
      triggerPinShake();
    } finally {
      setIsPinVerifying(false);
    }
  };

  const triggerPinShake = () => {
    setIsPinInputShaking(true);
    setTimeout(() => {
      setIsPinInputShaking(false);
    }, 500);
  };

  // ── Save Chat to Neon Helper ───────────────────────────────────
  const saveChatToNeon = (updatedChatHistory) => {
    if (showExam) {
      if (examQuestions.length > 0 && !loadingExam) {
        fetch(`${API_BASE}/api/session/exam`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            examQuestions: examQuestionsRef.current,
            examRevealed: examRevealedRef.current,
            examAnswers: examAnswersRef.current,
            examTopic,
            tableAnswers: examTableAnswersRef.current,
            tableGradingResults: examTableGradingResultsRef.current,
            tutorAnswers: tutorAnswersRef.current,
            tutorInputText: tutorInputTextRef.current,
            chatHistory: updatedChatHistory,
            savedExamScroll: examBodyRef.current ? examBodyRef.current.scrollTop : (savedExamScroll.current || 0)
          })
        }).catch(e => console.warn('종합평가 세션 즉시 동기화 실패:', e));
      }
    } else {
      if (selectedTopic && selectedTopic.id && !selectedTopic.isReadOnly) {
        fetch(`${API_BASE}/api/session/review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topicId: selectedTopic.id,
            scheduleId: selectedTopic.schedule_id,
            sessionId: reviewSessionId,
            questions: aiQuestions,
            selectedAnswers: selectedAnswersRef.current,
            revealedQuestions: revealedQuestionsRef.current,
            tableAnswers: tableAnswersRef.current,
            tableGradingResults: tableGradingResultsRef.current,
            tutorAnswers: tutorAnswersRef.current,
            tutorInputText: tutorInputTextRef.current,
            chatHistory: updatedChatHistory,
            savedQuizScroll: quizBodyRef.current ? quizBodyRef.current.scrollTop : (savedQuizScroll.current || 0)
          })
        }).catch(e => console.warn('복습 세션 즉시 동기화 실패:', e));
      }
    }
  };

  // ── Gemini Sidebar Chat Handler ───────────────────────────────
  const handleSendChat = async (customMessage, overrideAcronymMode = false) => {
    const userMessage = (typeof customMessage === 'string' ? customMessage : chatInputRef.current).trim();
    if ((!userMessage && attachedImages.length === 0) || isChatLoading) return;
    
    const currentAttachedImages = [...attachedImages];
    if (typeof customMessage !== 'string') {
      chatInputRef.current = '';
      sidebarChatInputRef.current?.reset?.();
      mobileChatInputRef.current?.reset?.();
    }
    setAttachedImages([]);
    
    // 공식이 첨부되어 있다면 프롬프트 상단에 메타 정보로 추가하고 즉시 비웁니다.
    let apiMessage = userMessage;
    if (tutorAttachedFormula) {
      apiMessage = `[수험생이 첨부한 공식: ${tutorAttachedFormula}]\n\n${userMessage}`;
    }
    const sentAttachedFormula = tutorAttachedFormula;
    setTutorAttachedFormula(null); // 전송 후 즉시 비우기

    const userMsgIdx = chatHistory.length;
    let displayMessage = userMessage;
    if (sentAttachedFormula) {
      displayMessage = `$$${sentAttachedFormula}$$\n\n${userMessage}`;
    }
    
    const newUserMsg = { 
      role: 'user', 
      text: displayMessage, 
      image: currentAttachedImages[0] || null,
      images: currentAttachedImages 
    };
    const historyWithUser = [...chatHistoryRef.current, newUserMsg];
    setChatHistory(historyWithUser);
    chatHistoryRef.current = historyWithUser;
    saveChatToNeon(historyWithUser);
    
    setIsChatLoading(true);

    requestAnimationFrame(() => {
      if (chatBodyRef.current) chatBodyRef.current.scrollTop = chatBodyRef.current.scrollHeight;
    });

    const progressId = 'tutor_' + Math.random().toString(36).substring(2, 9);
    startProgressPolling(progressId, userMessage);

    try {
      const data = await safeFetchJson(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          history: historyWithUser.map(h => ({ role: h.role, text: h.text })), 
          message: apiMessage,
          image: currentAttachedImages.length === 1 ? { mimeType: currentAttachedImages[0].mimeType, data: currentAttachedImages[0].data } : null,
          images: currentAttachedImages.map(img => ({ mimeType: img.mimeType, data: img.data })),
          acronymMode: overrideAcronymMode || acronymModeActive,
          preferredModel: getStageModel('tutor'),
          progressId
        })
      });
      stopProgressPolling('답변 생성이 완료되었습니다!', 100, true, data);
      
      const newModelMsg = { role: 'model', text: data.text };
      const historyWithModel = [...chatHistoryRef.current, newModelMsg];
      setChatHistory(historyWithModel);
      chatHistoryRef.current = historyWithModel;
      saveChatToNeon(historyWithModel);
    } catch (err) {
      stopProgressPolling('답변 생성 실패', 100, false);
      
      const newErrorMsg = { role: 'model', text: `오류가 발생했습니다: ${err.message}` };
      const historyWithError = [...chatHistoryRef.current, newErrorMsg];
      setChatHistory(historyWithError);
      chatHistoryRef.current = historyWithError;
      saveChatToNeon(historyWithError);
    } finally {
      setIsChatLoading(false);
      setTimeout(() => {
        scrollToLastTutorResponse(chatBodyRef.current);
      }, 100);
    }
  };


  const suggestAcronymTopicFromImage = async (compressedData) => {
    try {
      const rawBase64 = compressedData.data.split(',')[1] || compressedData.data;
      const res = await fetch(`${API_BASE}/api/topics/suggest-title`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: rawBase64, mimeType: compressedData.type || 'image/png' })
      });
      const data = await res.json();
      if (data.title) {
        setAcronymPromptTopic(prev => {
          if (!prev.trim()) {
            showNotification(`[추천 제목] "${data.title}"이(가) 자동으로 입력되었습니다.`, 'success');
            return data.title;
          }
          return prev;
        });
      }
    } catch (err) {
      console.warn('Failed to suggest acronym topic:', err);
    }
  };

  const handleAcronymPaste = async (e) => {
    if (!e.clipboardData) return;
    const items = e.clipboardData.items;
    for (const item of items) {
      if (item.type.indexOf('image/') !== -1) {
        // Only prevent default if we actually found an image, so text paste still works
        e.preventDefault();
        const file = item.getAsFile();
        if (file) {
          try {
            const compressed = await compressImageFile(file);
            if (compressed) {
              setAcronymPromptImage({
                ...compressed,
                name: 'clipboard.png'
              });
              showNotification('클립보드 이미지가 첨부되었습니다.', 'success');
              
              // Start background title suggestion
              suggestAcronymTopicFromImage(compressed);
            }
          } catch (err) {
            console.error('Pasted image compression failed', err);
          }
        }
        return;
      }
    }
  };

  const handleAcronymClipboardRead = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imageTypes = item.types.filter(type => type.startsWith('image/'));
          if (imageTypes.length > 0) {
            const blob = await item.getType(imageTypes[0]);
            const file = new File([blob], 'pasted-image.png', { type: blob.type });
            const compressed = await compressImageFile(file);
            if (compressed) {
              setAcronymPromptImage({ ...compressed, name: 'clipboard.png' });
              showNotification('클립보드 이미지가 첨부되었습니다.', 'success');
              
              // Start background title suggestion
              suggestAcronymTopicFromImage(compressed);
            }
            return;
          }
        }
        showNotification('클립보드에 이미지가 없습니다.', 'error');
      } else {
        showNotification('이 브라우저에서는 클립보드 읽기를 지원하지 않습니다.', 'error');
      }
    } catch (err) {
      console.error('Clipboard read failed:', err);
      showNotification('클립보드 접근 권한이 없거나 실패했습니다.', 'error');
    }
  };

  const handleAcronymPromptRequest = (chatType = 'sidebar') => {
    setAcronymPromptTopic('');
    setAcronymPromptImage(null);
    setAcronymPromptCount('4');
    setAcronymRecommendations([]);
    setIsAcronymRecommending(false);
    setShowAcronymPromptModal(true);
  };

  const handleGenerateAcronymSubmit = async () => {
    await handleGenerateAcronymSubmitWithTopic(acronymPromptTopic);
  };

  const handleGenerateAcronymSubmitWithTopic = async (topicVal, isRecommendation = false) => {
    const topic = topicVal.trim();
    const count = parseInt(acronymPromptCount, 10) || 4;
    if (!topic) return;

    // Immediately close modal & clean up prompt state to avoid duplicate submits
    const currentImage = acronymPromptImage;
    setShowAcronymPromptModal(false);
    setAcronymPromptTopic('');
    setAcronymPromptImage(null);

    showNotification(`[${topic}] 앞글자 암기법 생성을 시작했습니다.`, 'info');

    // Create a temporary loading card in the acronyms list
    const tempId = 'acronym-loading-' + Date.now();
    const newLoadingAcronym = {
      id: tempId,
      title: topic,
      content: '', // empty content represents loading state
      isLoading: true,
      createdAt: new Date().toISOString()
    };
    
    setFormulaAcronyms(prev => [newLoadingAcronym, ...prev]);

    try {
      const query = `${topic}에 대한 앞글자(두문자) 암기법을 생성해줘. 총 ${count}개 항목으로 구성해줘.`;
      
      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preferredModel: getStageModel('tutor'),
          history: [],
          message: query,
          image: currentImage ? { mimeType: currentImage.mimeType, data: currentImage.data } : null,
          acronymMode: true
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '앞글자 생성 실패');

      let aiText = data.text || '';
      
      let parsedTitle = topic;
      const titleMatch = aiText.match(/^제목:\s*([^\n]+)/m);
      if (titleMatch) {
        parsedTitle = titleMatch[1].trim();
        aiText = aiText.replace(/^제목:[^\n]*\n?/m, '');
      }

      const finalContent = aiText.trim();

      setFormulaAcronyms(prev => {
        const updated = prev.map(ac => {
          if (ac.id === tempId) {
            return {
              id: 'acronym-' + Date.now(),
              title: parsedTitle,
              content: finalContent,
              createdAt: new Date().toISOString()
            };
          }
          return ac;
        });
        handleSaveFormulaAcronyms(updated, false);
        return updated;
      });

      showNotification(`[${parsedTitle}] 앞글자 암기법이 생성되었습니다!`, 'success');
      setExportAddedTarget({ type: 'acronym', title: parsedTitle });
    } catch (err) {
      console.error('Failed to generate acronym:', err);
      setFormulaAcronyms(prev => prev.filter(ac => ac.id !== tempId));
      showNotification(`생성 실패: ${err.message}`, 'error');
    }
  };

  const handleOverviewPromptRequest = () => {
    setOverviewPromptTopic('');
    setOverviewRecommendations([]);
    setIsOverviewRecommending(false);
    setShowOverviewPromptModal(true);
  };

  const handleGenerateOverviewSubmit = async () => {
    await handleGenerateOverviewSubmitWithTopic(overviewPromptTopic);
  };

  const handleGenerateOverviewSubmitWithTopic = async (topicVal, isRecommendation = false) => {
    const topic = topicVal.trim();
    if (!topic) return;

    // Immediately close modal & clean up prompt state to avoid duplicate submits
    setShowOverviewPromptModal(false);
    setOverviewPromptTopic('');

    showNotification(`[${topic}] 주제 개요 생성을 시작했습니다.`, 'info');

    // Create a temporary loading card in the overviews list
    const tempId = 'overview-loading-' + Date.now();
    const newLoadingOverview = {
      id: tempId,
      title: topic,
      content: '', // empty content represents loading state
      isLoading: true,
      createdAt: new Date().toISOString()
    };
    
    setFormulaOverviews(prev => [newLoadingOverview, ...prev]);

    try {
      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preferredModel: getStageModel('tutor'),
          history: [],
          message: topic,
          image: null,
          overviewMode: true
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '개요 생성 실패');

      const aiText = (data.text || '').trim();

      setFormulaOverviews(prev => {
        const updated = prev.map(ov => {
          if (ov.id === tempId) {
            return {
              id: 'overview-' + Date.now(),
              title: topic,
              content: aiText,
              createdAt: new Date().toISOString()
            };
          }
          return ov;
        });
        handleSaveFormulaOverviews(updated, false);
        return updated;
      });

      showNotification(`[${topic}] 개요가 생성되었습니다!`, 'success');
      setExportAddedTarget({ type: 'overview', title: topic });
    } catch (err) {
      console.error('Failed to generate overview:', err);
      setFormulaOverviews(prev => prev.filter(ov => ov.id !== tempId));
      showNotification(`생성 실패: ${err.message}`, 'error');
    }
  };


const handleDragAiSubmit = (forcedQuestion = null) => {
    const qText = forcedQuestion ? forcedQuestion.trim() : selectionPopup.question.trim();
    if (!qText) return;
    
    // Build table context string if available
    const tableCtx = selectionPopup.tableContext;
    let contextPrefix = '';
    if (tableCtx && (tableCtx.colHeader || tableCtx.rowHeader || tableCtx.tableTitle)) {
      const parts = [];
      if (tableCtx.tableTitle) parts.push(`표: ${tableCtx.tableTitle}`);
      if (tableCtx.colHeader) parts.push(`열: ${tableCtx.colHeader}`);
      if (tableCtx.rowHeader) parts.push(`행: ${tableCtx.rowHeader}`);
      contextPrefix = `[표 위치 맥락]: ${parts.join(' / ')}\n\n`;
    }

    // Construct the prompt
    const finalPrompt = `${contextPrefix}[선택한 본문 문구]\n"${selectionPopup.text}"\n\n[이 문구에 대한 질문]\n${qText}`;
    
    // Check if user selected card tutor and we have a valid question key
    if (selectionPopup.tutorType === 'card' && selectionPopup.questionKey && !showFormulaExam) {
      const isExam = selectionPopup.questionKey.startsWith('e_');
      const parts = selectionPopup.questionKey.split('_');
      const idx = parseInt(parts[parts.length - 1], 10);
      const qObj = isExam ? examQuestions[idx] : aiQuestions[idx];
      
      if (qObj) {
        // Update tutor text state
        setTutorInputText(prev => ({ ...prev, [selectionPopup.questionKey]: qText }));
        // Open card tutor
        setActiveTutorInputKey(selectionPopup.questionKey);
        setTutorCollapsed(prev => ({ ...prev, [selectionPopup.questionKey]: false }));
        // Send request
        handleAskCardTutor(selectionPopup.questionKey, qObj, qText);
        
        // Scroll card into view
        setTimeout(() => {
          const bodyRef = isExam ? examBodyRef : quizBodyRef;
          const cardClass = isExam ? '.exam-card-item' : '.quiz-card-item';
          const cards = bodyRef.current?.querySelectorAll(cardClass);
          if (cards && cards[idx]) {
            bodyRef.current.scrollTo({
              top: cards[idx].offsetTop - 20,
              behavior: 'smooth'
            });
          }
        }, 100);
      }
    } else {
      if (selectionPopup.tutorType === 'realtime') {
        handleSendRealTimeMessage(null, finalPrompt);
      } else {
        // Send to Chat Sidebar
        if (showFormulaExam) {
          handleSendFormulaChatMessage(null, finalPrompt);
        } else {
          handleSendChat(finalPrompt);
        }
        
        // If on mobile portrait, switch to the tutor chat tab
        if (!isDesktop) {
          if (showExam) {
            setExamMobileTab('tutor');
          } else if (showFormulaExam) {
            setFormulaMobileTab('tutor');
          } else {
            setReviewMobileTab('tutor');
          }
        }
      }
    }
    
    // Close the popup
    setSelectionPopup({ show: false, text: '', x: 0, y: 0, question: '', questionKey: '', tutorType: 'sidebar' });
  };

  const handleGenerateTopicProblem = async (topic) => {
    if (!topic) return;
    
    setChatHistory(prev => [...prev, { role: 'model', text: '📝 문제를 생성 중입니다... 잠시만 기다려주세요.' }]);
    setIsChatLoading(true);

    const progressId = 'tutor_' + Math.random().toString(36).substring(2, 9);
    startProgressPolling(progressId);

    const promptText = `[수험생이 선택하여 문제를 출제받고자 하는 토픽 정보: 토픽명 - ${topic.title || ''}]

위 토픽의 핵심 이론과 공식을 활용하여 풀 수 있는 정량적(수치 계산이 포함된) 주관식 문제를 하나 출제해주세요.
반드시 다음 지침을 준수해야 합니다:
1. 계산에 필요한 조건과 수치(예: 탄성계수 E = 200 GPa, 포아송비 v = 0.3 등)를 구체적이고 명확하게 제시하세요.
2. 처음 출제하는 답변에는 절대 정답 수치나 풀이 과정(해설)을 함께 적지 마세요. 사용자가 직접 주관식 답안을 계산하여 입력하고 피드백을 받을 수 있도록 오직 문제 내용과 질문만 제공해야 합니다.
3. 사용자가 주관식 답안을 입력할 수 있도록 "답안을 댓글(채팅)창에 주관식으로 입력해 주세요."와 같은 안내를 덧붙여 주세요.
4. 친절하고 전문적인 AI 공학 튜터의 톤앤매너로 출제해주세요.`;

    try {
      const data = await safeFetchJson(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preferredModel: getStageModel('tutor'),
          history: [],
          message: promptText,
          image: null,
          progressId
        })
      });
      
      stopProgressPolling('문제가 성공적으로 출제되었습니다!', 100);
      setChatHistory(prev => {
        const filtered = prev.filter(msg => msg.text !== '📝 문제를 생성 중입니다... 잠시만 기다려주세요.');
        return [...filtered, { role: 'model', text: data.text }];
      });
    } catch (err) {
      stopProgressPolling('문제 출제 실패', 100, false);
      setChatHistory(prev => {
        const filtered = prev.filter(msg => msg.text !== '📝 문제를 생성 중입니다... 잠시만 기다려주세요.');
        return [...filtered, { role: 'model', text: `문제를 출제하는 중 오류가 발생했습니다: ${err.message}` }];
      });
    } finally {
      setIsChatLoading(false);
      requestAnimationFrame(() => {
        if (chatBodyRef.current) {
          chatBodyRef.current.scrollTop = chatBodyRef.current.scrollHeight;
        }
      });
    }
  };

  // Open Comprehensive Exam (70 questions from ALL topics via Gemini)
  const handleOpenExam = async () => {
    setExamMobileTab('list');
    requestAnimationFrame(() => {
      if (examSplitContainerRef.current) examSplitContainerRef.current.scrollLeft = 0;
    });
    // 1) ALWAYS try to retrieve the latest session from the server first (ensures perfect Mobile-PC linkage)
    setLoadingExam(true);
    setShowExam(true);
    try {
      const sessionRes = await fetch(`${API_BASE}/api/session/exam?t=${Date.now()}`);
      const sessionData = await sessionRes.json();
      if (sessionData?.data?.examQuestions?.length > 0) {
        // Server has a valid session → Restore it perfectly
        const d = sessionData.data;
        setExamQuestions(d.examQuestions);
        setExamRevealed(d.examRevealed || {});
        setExamAnswers(d.examAnswers || {});
        setExamTopic(d.examTopic || { title: '전체 토픽 통합 종합평가' });
        savedExamScroll.current = d.savedExamScroll || 0;
        if (d.tableAnswers) setExamTableAnswers(d.tableAnswers);
        if (d.tableGradingResults) setExamTableGradingResults(d.tableGradingResults);
        if (d.chatHistory) setChatHistory(d.chatHistory);
        if (d.tutorAnswers) {
          setTutorAnswers(prev => {
            const copy = { ...prev };
            Object.keys(copy).forEach(k => {
              if (k.startsWith('e_')) delete copy[k];
            });
            return { ...copy, ...d.tutorAnswers };
          });
        }
        if (d.tutorInputText) {
          setTutorInputText(prev => {
            const copy = { ...prev };
            Object.keys(copy).forEach(k => {
              if (k.startsWith('e_')) delete copy[k];
            });
            return { ...copy, ...d.tutorInputText };
          });
        }
        
        setLoadingExam(false);
        requestAnimationFrame(() => {
          if (examBodyRef.current) examBodyRef.current.scrollTop = savedExamScroll.current;
        });
        return;
      } else {
        // If server session is empty but we had local memory state,
        // it means the session was ended/reset on another device. We should sync and clear local state.
        setExamQuestions([]);
        setExamRevealed({});
        setExamAnswers({});
        setExamTopic(null);
        setExamTableAnswers({});
        setExamTableGradingResults({});
        setShowAnswersState({});
        setExamShowAnswersState({});
        savedExamScroll.current = 0;
      }
    } catch (e) {
      console.warn('서버 세션 확인 실패, 로컬 상태를 사용합니다:', e);
      // Fallback to local memory only if server query fails
      if (examQuestions.length > 0) {
        setLoadingExam(false);
        requestAnimationFrame(() => {
          if (examBodyRef.current) examBodyRef.current.scrollTop = savedExamScroll.current;
        });
        return;
      }
    }

    // 2) No server session and no local memory → Create new questions
    const countInput = window.prompt("새로운 종합평가 시험을 구성합니다.\n출제할 문제 수를 입력해 주세요. (기본값: 40)", "40");
    if (countInput === null) {
      setLoadingExam(false);
      setShowExam(false);
      return;
    }
    let count = parseInt(countInput, 10);
    if (isNaN(count) || count <= 0) {
      count = 40;
    }

    savedExamScroll.current = 0;
    setExamTopic({ title: '전체 토픽 통합 종합평가' });
    setExamQuestions([]);
    setExamRevealed({});
    setExamAnswers({});
    setExamOptionExplanations({});
    setExamTableAnswers({});
    setExamTableGradingResults({});
    setShowAnswersState({});
    setExamShowAnswersState({});

    const progressId = `exam_gen_${Date.now()}`;
    startProgressPolling(progressId);

    try {
      const res = await fetch(`${API_BASE}/api/exam/all?progressId=${progressId}&count=${count}`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        const qs = data.questions || [];
        // Fisher-Yates shuffle – 주관식/객관식 랜덤 혼합
        for (let i = qs.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [qs[i], qs[j]] = [qs[j], qs[i]];
        }
        setExamQuestions(qs);
        
        // Save the newly created session to the server immediately
        fetch(`${API_BASE}/api/session/exam`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            examQuestions: qs, 
            examRevealed: {}, 
            examAnswers: {}, 
            examTopic: { title: '전체 토픽 통합 종합평가' },
            tableAnswers: {},
            tableGradingResults: {},
            savedExamScroll: 0 
          }),
        }).catch(e => console.warn('서버 세션 초기 저장 실패:', e));

      } else {
        showNotification(data.error || '종합평가 생성에 실패했습니다.', 'error');
        setShowExam(false);
      }
    } catch (err) {
      showNotification('서버 통신 오류: ' + err.message, 'error');
      setShowExam(false);
    } finally {
      stopProgressPolling('종합평가 완료', 100, true);
      setLoadingExam(false);
    }
  };

  // 필수공식 타이틀/지문 정화 및 콤팩트 규격화 함수
  const normalizeAndCompactifyFormulas = (formulas) => {
    if (!Array.isArray(formulas)) return [];
    return formulas.map(f => {
      let title = f.title || "";
      
      // 1. JSON 깨짐 버그 데이터 정화 ({ "title": "..." } 형태 등)
      if (title.includes('{') || title.includes('"title"')) {
        const titleMatch = title.match(/"title"\s*:\s*"([^"]+)"/);
        if (titleMatch && titleMatch[1]) {
          title = titleMatch[1];
        } else {
          title = title.replace(/[{}\[\]"']/g, '').replace(/title\s*:\s*/g, '').trim();
        }
      }
      
      title = title.replace(/^["'`\s\t\n]+|["'`\s\t\n]+$/g, '').trim();

      // 2. 디폴트 공식 및 기존 공식 타이틀/질문 강제 콤팩트 변환
      let newTitle = title;
      
      const compactTitles = {
        "Barton의 암반 Q분류": "바톤 암반 Q분류(Barton Q-system, $Q$)",
        "Terzaghi 얕은기초 극한 지지력": "테르자기 극한지지력(Terzaghi Ultimate Bearing Capacity, $q_{ult}$)",
        "연약지반 Sand Mat 최소 소요 두께": "연약지반 샌드매트 최소두께(Sand Mat Minimum Thickness, $H$)",
        "평사투영 극점 변환 반경 (등면적 투영)": "슈미트네트 극점반경(Schmidt Net Pole Radius, $r$)",
        "락볼트 인발시험 설계 지반 고착력": "락볼트 고착력 계산식(Rockbolt Bond Strength, $P$)",
        "Rankine 주동토압": "랭킹 주동토압계수(Rankine Active Earth Pressure Coefficient, $K_a$)",
        "Terzaghi 1차원 압밀 지배 미분방정식": "테르자기 1차 압밀방정식(Terzaghi 1D Consolidation, $C_v$)",
        "보상도 (보상기초 하중 상쇄 비율)": "보상기초 보상도(Compensated Foundation Safety Factor, $C$)",
        "터널 배면 싱글쉘 정수압 분포 공식": "싱글쉘 터널 설계수압(Single Shell Tunnel Design Water Pressure, $p_w$)",
        "가설 흙막이 벽체 지반스프링상수": "가설흙막이 수평지반반력계수(Temporary Retaining Wall Horizontal Subgrade Reaction Coefficient, $k_h$)"
      };

      if (compactTitles[newTitle]) {
        newTitle = compactTitles[newTitle];
      }

      // 사족 전면 완전 삭제: 질문을 그냥 콤팩트한 공식 타이틀명 자체로 정돈!
      const newQuestion = newTitle;
      let newFormula = f.formula || "";
      let newConcept = f.concept;

      return {
        ...f,
        title: newTitle,
        question: newQuestion,
        formula: newFormula,
        concept: newConcept
      };
    });
  };

  const handleSaveFormulaQuestions = async (qs = formulaQuestions, showToast = true) => {
    try {
      const healedQs = Array.isArray(qs) ? qs.map(healFormulaQuestionObject) : qs;
      latestFormulaQuestionsRef.current = healedQs;
      setFormulaQuestions(healedQs);
      
      // Sync with database for cross-device support (AWAITED to avoid timing issues)
      const res = await fetch(`${API_BASE}/api/session/formula`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formulaQuestions: healedQs })
      });

      if (!res.ok) {
        throw new Error('Database sync returned non-OK status');
      }

      if (showToast) {
        showNotification('필수공식 리스트가 성공적으로 저장되었습니다!', 'success');
      }
    } catch (err) {
      console.warn('필수공식 저장 실패:', err);
      if (showToast) {
        showNotification('서버 저장 실패: 저장에 실패했습니다.', 'error');
      }
    }
  };

  const loadFormulaTables = async () => {
    setLoadingFormulaTables(true);
    let loadedData = null;

    try {
      const res = await fetch(`${API_BASE}/api/session/tables?t=${Date.now()}`);
      if (res.ok) {
        const body = await res.json();
        if (body && body.data && Array.isArray(body.data.formulaTables)) {
          loadedData = body.data.formulaTables;
          console.log('[Sync] Loaded formula tables from database.');
        }
      }
    } catch (err) {
      console.warn('[Sync] Database formula tables loading failed:', err);
    }

    if (!loadedData) {
      loadedData = [];
    }

    setFormulaTables(loadedData);

    setLoadingFormulaTables(false);
    return loadedData;
  };

  const handleSaveFormulaTables = async (tables = formulaTables, showToast = true) => {
    try {
      setFormulaTables(tables);
      
      const res = await fetch(`${API_BASE}/api/session/tables`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formulaTables: tables })
      });

      if (!res.ok) {
        throw new Error('Database sync returned non-OK status');
      }

      if (showToast) {
        showNotification('필수암기 표 리스트가 저장되었습니다!', 'success');
      }
    } catch (err) {
      console.warn('필수암기 표 저장 실패:', err);
      if (showToast) {
        showNotification('서버 저장 실패: 저장에 실패했습니다.', 'error');
      }
    }
  };

  const handleAddRow = (tableId, parsed) => {
    const emptyRow = Array(parsed.headers.length).fill('');
    const updatedRows = [...parsed.rows, emptyRow];
    const newHtml = rebuildTableHtml(parsed.headers, updatedRows);
    const updatedTables = formulaTables.map(item => item.id === tableId ? { ...item, html: newHtml, content: newHtml, comparison: newHtml } : item);
    setFormulaTables(updatedTables);
    handleSaveFormulaTables(updatedTables, false);
    showNotification('새 행이 추가되었습니다.', 'success');
  };

  const handleAddColumn = (tableId, parsed) => {
    const updatedHeaders = [...parsed.headers, '새 열'];
    const updatedRows = parsed.rows.map(row => [...row, '']);
    const newHtml = rebuildTableHtml(updatedHeaders, updatedRows);
    const updatedTables = formulaTables.map(item => item.id === tableId ? { ...item, html: newHtml, content: newHtml, comparison: newHtml } : item);
    setFormulaTables(updatedTables);
    handleSaveFormulaTables(updatedTables, false);
    showNotification('새 열이 추가되었습니다.', 'success');
  };

  const handleMoveRow = (tableId, rIdx, direction) => {
    const table = formulaTables.find(item => item.id === tableId);
    if (!table) return;
    const parsed = parseHtmlTable(table.html);
    const rows = [...parsed.rows];
    if (direction === 'up' && rIdx > 0) {
      const temp = rows[rIdx];
      rows[rIdx] = rows[rIdx - 1];
      rows[rIdx - 1] = temp;
    } else if (direction === 'down' && rIdx < rows.length - 1) {
      const temp = rows[rIdx];
      rows[rIdx] = rows[rIdx + 1];
      rows[rIdx + 1] = temp;
    } else {
      return;
    }
    const newHtml = rebuildTableHtml(parsed.headers, rows);
    const updatedTables = formulaTables.map(item => item.id === tableId ? { ...item, html: newHtml } : item);
    setFormulaTables(updatedTables);
    handleSaveFormulaTables(updatedTables, false);
    showNotification('행 순서가 변경되었습니다.', 'success');
  };

  const handleMoveColumn = (tableId, colIdx, direction) => {
    const table = formulaTables.find(item => item.id === tableId);
    if (!table) return;
    const parsed = parseHtmlTable(table.html);
    const headers = [...parsed.headers];
    const rows = parsed.rows.map(row => [...row]);
    
    let targetIdx = colIdx;
    if (direction === 'left' && colIdx > 1) {
      targetIdx = colIdx - 1;
    } else if (direction === 'right' && colIdx < headers.length - 1) {
      targetIdx = colIdx + 1;
    } else {
      return;
    }

    const tempHeader = headers[colIdx];
    headers[colIdx] = headers[targetIdx];
    headers[targetIdx] = tempHeader;

    rows.forEach(row => {
      const tempCell = row[colIdx];
      row[colIdx] = row[targetIdx];
      row[targetIdx] = tempCell;
    });

    const newHtml = rebuildTableHtml(headers, rows);
    const updatedTables = formulaTables.map(item => item.id === tableId ? { ...item, html: newHtml } : item);
    setFormulaTables(updatedTables);
    handleSaveFormulaTables(updatedTables, false);
    showNotification('열 순서가 변경되었습니다.', 'success');
  };

  const handleDeleteColumn = (tableId, colIdx) => {
    const table = formulaTables.find(item => item.id === tableId);
    if (!table) return;
    const parsed = parseHtmlTable(table.html);
    const headers = [...parsed.headers];
    if (headers.length <= 2) {
      showNotification('최소 1개의 열(헤더 제외)은 유지되어야 합니다.', 'warning');
      return;
    }
    headers.splice(colIdx, 1);
    const rows = parsed.rows.map(row => {
      const newRow = [...row];
      newRow.splice(colIdx, 1);
      return newRow;
    });

    const newHtml = rebuildTableHtml(headers, rows);
    const updatedTables = formulaTables.map(item => item.id === tableId ? { ...item, html: newHtml } : item);
    setFormulaTables(updatedTables);
    handleSaveFormulaTables(updatedTables, false);
    showNotification('열이 삭제되었습니다.', 'success');
  };

  const handleRegenerateTable = async (tableId) => {
    const table = formulaTables.find(item => item.id === tableId);
    if (!table) return;

    const parsed = parseHtmlTable(table.html);
    const title = table.title || '새 비교표';
    const headers = parsed.headers;
    const rowHeaders = parsed.rows.map(row => row[0] || '');

    setTableRegeneratingIds(prev => ({ ...prev, [tableId]: true }));
    showNotification('AI가 표 내용을 분석 및 재작성하고 있습니다. 잠시만 기다려 주세요...', 'info');

    try {
      const res = await fetch(`${API_BASE}/api/table/regenerate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, headers, rowHeaders })
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || '서버 오류가 발생했습니다.');
      }

      const data = await res.json();
      if (data.success && Array.isArray(data.rows)) {
        const markdown = data.markdown || null;
        const newHtml = rebuildTableHtml(headers, data.rows);
        const updatedTables = formulaTables.map(item => item.id === tableId ? { ...item, html: newHtml, markdown: markdown } : item);
        setFormulaTables(updatedTables);
        
        // Save to DB (UI refreshes automatically)
        await handleSaveFormulaTables(updatedTables, false);
        showNotification('표 내용이 성공적으로 재작성되었습니다!', 'success');
      } else {
        throw new Error('응답 형식 분석에 실패했습니다.');
      }
    } catch (err) {
      console.error('Table regeneration failed:', err);
      showNotification(`표 재작성 실패: ${err.message}`, 'error');
    } finally {
      setTableRegeneratingIds(prev => ({ ...prev, [tableId]: false }));
    }
  };

  const loadFormulaAcronyms = async () => {
    setLoadingFormulaAcronyms(true);
    let loadedData = null;

    try {
      const res = await fetch(`${API_BASE}/api/session/acronyms?t=${Date.now()}`);
      if (res.ok) {
        const body = await res.json();
        if (body && body.data && Array.isArray(body.data.formulaAcronyms)) {
          loadedData = body.data.formulaAcronyms.map(item => ({ ...item, isOptimizing: false }));
          console.log('[Sync] Loaded formula acronyms from database. Count:', loadedData.length);
        }
      }
    } catch (err) {
      console.warn('[Sync] Database formula acronyms loading failed:', err);
    }

    if (!loadedData) {
      loadedData = [];
    }

    setFormulaAcronyms(loadedData);

    setLoadingFormulaAcronyms(false);
    return loadedData;
  };

  const handleSaveFormulaAcronyms = async (acronyms = formulaAcronyms, showToast = true) => {
    try {
      const sanitizedAcronyms = acronyms.map(({ isOptimizing, ...rest }) => rest);
      setFormulaAcronyms(acronyms);
      
      const res = await fetch(`${API_BASE}/api/session/acronyms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formulaAcronyms: sanitizedAcronyms })
      });

      if (!res.ok) {
        throw new Error('Database sync returned non-OK status');
      }

      if (showToast) {
        showNotification('필수암기 앞글자 리스트가 저장되었습니다!', 'success');
      }
    } catch (err) {
      console.warn('필수암기 앞글자 저장 실패:', err);
      if (showToast) {
        showNotification('서버 저장 실패: 저장에 실패했습니다.', 'error');
      }
    }
  };

  const loadFormulaOverviews = async () => {
    setLoadingFormulaOverviews(true);
    let loadedData = null;

    try {
      const res = await fetch(`${API_BASE}/api/session/overviews?t=${Date.now()}`);
      if (res.ok) {
        const body = await res.json();
        if (body && body.data && Array.isArray(body.data.formulaOverviews)) {
          loadedData = body.data.formulaOverviews;
          console.log('[Sync] Loaded formula overviews from database.');
        }
      }
    } catch (err) {
      console.warn('[Sync] Database formula overviews loading failed:', err);
    }

    if (!loadedData) {
      loadedData = [];
    }

    setFormulaOverviews(loadedData);

    setLoadingFormulaOverviews(false);
    return loadedData;
  };

  const handleRefreshOverview = async (ov) => {
    setFormulaOverviews(prev => prev.map(item => item.id === ov.id ? { ...item, isLoading: true } : item));
    
    try {
      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preferredModel: getStageModel('tutor'),
          history: [],
          message: ov.title,
          image: null,
          overviewMode: true
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '개요 생성 실패');

      const aiText = (data.text || '').trim();

      setFormulaOverviews(prev => {
        const updated = prev.map(item => {
          if (item.id === ov.id) {
            return {
              ...item,
              content: aiText,
              isLoading: false,
              createdAt: new Date().toISOString()
            };
          }
          return item;
        });
        handleSaveFormulaOverviews(updated, false);
        return updated;
      });

      showNotification(`[${ov.title}] 개요가 재생성되었습니다!`, 'success');
    } catch (err) {
      console.error('Failed to regenerate overview:', err);
      setFormulaOverviews(prev => prev.map(item => item.id === ov.id ? { ...item, isLoading: false } : item));
      showNotification(`재생성 실패: ${err.message}`, 'error');
    }
  };

  const handleSaveFormulaOverviews = async (overviews = formulaOverviews, showToast = true) => {
    try {
      setFormulaOverviews(overviews);
      
      const res = await fetch(`${API_BASE}/api/session/overviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formulaOverviews: overviews })
      });
      if (res.ok) {
        if (showToast) {
          showNotification('필수암기 개요 리스트가 저장되었습니다!', 'success');
        }
      }
    } catch (err) {
      console.warn('필수암기 개요 저장 실패:', err);
      if (showToast) {
        showNotification('서버 저장 실패: 저장에 실패했습니다.', 'error');
      }
    }
  };


const loadFormulaImages = async () => {
    setLoadingFormulaImages(true);
    let loadedData = null;

    try {
      const res = await fetch(`${API_BASE}/api/session/images?t=${Date.now()}`);
      if (res.ok) {
        const body = await res.json();
        if (body && body.data && Array.isArray(body.data.formulaImages) && body.data.formulaImages.length > 0) {
          loadedData = body.data.formulaImages;
          console.log(`[Sync] Loaded ${loadedData.length} formula images from database.`);
        }
      }
    } catch (err) {
      console.warn('[Sync] Database formula images loading failed:', err);
    }

    if (!loadedData) {
      loadedData = [];
    }

    setFormulaImages(loadedData);
    // No local caching of database images

    setLoadingFormulaImages(false);
    return loadedData;
  };

  const handleSaveFormulaImages = async (images = formulaImages, showToast = true) => {
    try {
      // 압축된 이미지 배열 생성 (413 Payload Too Large 방지)
      const compressedImages = [];
      for (const imgObj of images) {
        let newObj = { ...imgObj };
        
        // 단일 이미지 압축
        if (newObj.base64Image && typeof newObj.base64Image === 'string' && newObj.base64Image.startsWith('data:image')) {
          newObj.base64Image = await compressImage(newObj.base64Image, 1200, 1200, 0.7);
        }
        
        // 다중 이미지 배열 압축
        if (newObj.base64Images && Array.isArray(newObj.base64Images)) {
          newObj.base64Images = await Promise.all(
            newObj.base64Images.map(async (img) => {
              if (typeof img === 'string' && img.startsWith('data:image')) {
                return await compressImage(img, 1200, 1200, 0.7);
              }
              return img;
            })
          );
        }
        compressedImages.push(newObj);
      }

      setFormulaImages(compressedImages);
      // No local caching of database images
      
      const res = await fetch(`${API_BASE}/api/session/images`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formulaImages: compressedImages })
      });
      if (res.ok) {
        if (showToast) {
          showNotification('필수암기 그림 리스트가 저장되었습니다!', 'success');
        }
      }
    } catch (err) {
      console.warn('필수암기 그림 저장 실패:', err);
      if (showToast) {
        showNotification('서버 저장 실패: 저장에 실패했습니다.', 'error');
      }
    }
  };


  const matchUserRowsToCorrectRows = (userLetters, correctRows) => {
    if (!correctRows) return [];
    const rowCount = correctRows.length;
    const assignedIndices = new Set();
    const mappedRows = Array(rowCount).fill(null);

    // Phase 1: Direct matches
    for (let rIdx = 0; rIdx < rowCount; rIdx++) {
      const userLetter = userLetters[rIdx] || '';
      const correctRow = correctRows[rIdx];
      if (correctRow && correctRow.acronym === userLetter) {
        mappedRows[rIdx] = correctRow;
        assignedIndices.add(rIdx);
      }
    }

    // Phase 2: Permuted matches
    for (let rIdx = 0; rIdx < rowCount; rIdx++) {
      if (mappedRows[rIdx] !== null) continue;
      const userLetter = userLetters[rIdx] || '';
      const matchIdx = correctRows.findIndex((r, cIdx) => 
        r.acronym === userLetter && !assignedIndices.has(cIdx)
      );
      if (matchIdx !== -1) {
        mappedRows[rIdx] = correctRows[matchIdx];
        assignedIndices.add(matchIdx);
      }
    }

    // Phase 3: Fallback for unmatched rows
    for (let rIdx = 0; rIdx < rowCount; rIdx++) {
      if (mappedRows[rIdx] !== null) continue;
      const firstUnassignedIdx = correctRows.findIndex((_, cIdx) => !assignedIndices.has(cIdx));
      if (firstUnassignedIdx !== -1) {
        mappedRows[rIdx] = correctRows[firstUnassignedIdx];
        assignedIndices.add(firstUnassignedIdx);
      } else {
        mappedRows[rIdx] = correctRows[rIdx];
      }
    }

    return mappedRows;
  };

  const getAcronymRows = (content) => {
    if (!content) return [];
    if (content.includes('|')) {
      const lines = content.split('\n');
      const rows = [];
      for (const line of lines) {
        if (!line.includes('|')) continue;
        let cleanLine = line.trim();
        if (cleanLine.startsWith('|')) cleanLine = cleanLine.substring(1);
        if (cleanLine.endsWith('|')) cleanLine = cleanLine.substring(0, cleanLine.length - 1);
        const parts = cleanLine.split('|').map(p => {
          if (!p) return '';
          let res = p;
          if (res.startsWith(' ')) res = res.substring(1);
          if (res.endsWith(' ')) res = res.substring(0, res.length - 1);
          return res;
        });
        if (parts.length < 3) continue;
        const col1 = parts[0];
        const col2 = parts[1];
        const col3 = parts[2];
        if (col1 === '두문자' || col1 === '두' || col1.includes('---')) continue;
        rows.push({
          acronym: col1,
          word: col2,
          description: col3
        });
      }
      if (rows.length > 0) return rows;
    }

    // Fallback parser for old bullet points
    const rows = [];
    const lines = content.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('•') || trimmed.startsWith('-') || trimmed.startsWith('*')) {
        const match = trimmed.match(/^[•\-*]\s*([^(:\s]+)\s*\(([^)]+)\)\s*:\s*(.+)$/);
        if (match) {
          rows.push({
            acronym: match[1].trim(),
            word: match[2].trim(),
            description: match[3].trim()
          });
        } else {
          const colonIndex = trimmed.indexOf(':');
          if (colonIndex !== -1) {
            const left = trimmed.substring(1, colonIndex).trim();
            const right = trimmed.substring(colonIndex + 1).trim();
            rows.push({
              acronym: left[0] || '',
              word: left,
              description: right
            });
          }
        }
      }
    }
    return rows;
  };

  const handleMoveAcronymRow = async (acronymId, rowIdx, direction) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;
    const updated = [...formulaAcronyms];
    const ac = updated[acronymIdx];
    const rows = getAcronymRows(ac.content);
    if (rows.length === 0) {
      showNotification('앞글자 표 파싱 실패: 마크다운 표 형태가 잘못되었습니다.', 'warning');
      return;
    }

    const targetIdx = direction === 'up' ? rowIdx - 1 : rowIdx + 1;
    if (targetIdx < 0 || targetIdx >= rows.length) return;

    // Swap rows
    const temp = rows[rowIdx];
    rows[rowIdx] = rows[targetIdx];
    rows[targetIdx] = temp;

    const newAcronymLetters = rows.map(r => r.acronym).join('');
    const sentenceMatch = ac.content.match(/^연상문장:\s*([^\n]+)/m);
    const existingSentence = sentenceMatch ? sentenceMatch[1].trim() : '';

    // First update: swap rows instantly with a loading message on the sentence
    let tempContent = `두문자: ${newAcronymLetters}\n`;
    tempContent += `연상문장: (연상문장 생성 중...)\n`;
    tempContent += `| 두문자 | 암기단어 | 설명 |\n`;
    tempContent += `| :---: | :---: | :--- |\n`;
    for (const r of rows) {
      tempContent += `| ${r.acronym} | ${r.word} | ${r.description} |\n`;
    }

    updated[acronymIdx] = { ...ac, content: tempContent.trim() };
    setFormulaAcronyms(updated);

    // Call LLM in background to generate new sentence containing the topic title/keyword
    try {
      const itemsText = rows.map((r, i) => `${i+1}. 두문자: ${r.acronym}, 암기단어: ${r.word}, 설명: ${r.description}`).join('\n');
      const prompt = `토픽 제목: "${ac.title}"\n` +
        `새로운 두문자 조합: "${newAcronymLetters}"\n` +
        `각 항목 정보:\n${itemsText}\n\n` +
        `요청: 위의 두문자 조합과 항목 정보, 그리고 토픽 제목을 바탕으로 암기하기 가장 쉬운 짧고 직관적인 연상문장(한 줄)을 한국어로 창작해줘.\n` +
        `필수 조건:\n` +
        `1. 문장 내에 반드시 토픽 제목(또는 토픽 제목을 상징하는 핵심 키워드/단어. 예: '부등침하'의 경우 '부등' 혹은 '부등침하')을 자연스럽게 포함해야 함.\n` +
        `2. 두문자 결합 규칙 (핵심 - 매우 중요): 두문자 조합("${newAcronymLetters}")에서 글자들이 연속될 때, 가능한 한 2글자 이상씩 서로 합쳐서 의미 있는 단어나 구(예: "지지", "오용", "차단", "배치" 등)로 묶어서 연상문장에 포함시켜야 합니다. 개별 한 글자씩 따로 쪼개어 연상문장에 넣지 말고, 적어도 두 글자 이상을 합친 단어 형태로 묶어서 쌍따옴표를 씌우십시오. (예: "지"와 "지"를 따로 쓰는 것 대신 "지지"로 합치고, "오"와 "용"을 따로 쓰는 대신 "오용"으로 합쳐서 연상문장을 구성함)\n` +
        `3. 누락 금지: 새로운 두문자 조합("${newAcronymLetters}")의 모든 글자는 단 하나도 누락되지 않고 반드시 문장 속 쌍따옴표 안에 결합된 단어로 포함되어야 합니다.\n` +
        `4. 오직 생성된 연상문장 1줄만 반환하고, 양쪽 끝의 따옴표나 '연상문장:' 접두사, 다른 불필요한 설명은 일절 덧붙이지 마십시오.`;

      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preferredModel: getStageModel('tutor'),
          history: [],
          message: prompt,
          image: null
        })
      });

      const data = await res.json();
      if (res.ok && data.text) {
        let cleanSentence = data.text.trim();
        // Clean any leading/trailing quotes or prefix
        cleanSentence = cleanSentence.replace(/^연상문장:\s*/, '').replace(/^"|"$/g, '').trim();

        let finalContent = `두문자: ${newAcronymLetters}\n`;
        finalContent += `연상문장: ${cleanSentence}\n`;
        finalContent += `| 두문자 | 암기단어 | 설명 |\n`;
        finalContent += `| :---: | :---: | :--- |\n`;
        for (const r of rows) {
          finalContent += `| ${r.acronym} | ${r.word} | ${r.description} |\n`;
        }

        const freshAcronyms = [...formulaAcronyms];
        const freshIdx = freshAcronyms.findIndex(item => item.id === acronymId);
        if (freshIdx !== -1) {
          freshAcronyms[freshIdx] = { ...freshAcronyms[freshIdx], content: finalContent.trim() };
          setFormulaAcronyms(freshAcronyms);
          await handleSaveFormulaAcronyms(freshAcronyms, false);
          showNotification('순서 변경 및 연상문장 자동 재구성이 완료되었습니다.', 'success');
        }
      } else {
        throw new Error('LLM response error');
      }
    } catch (err) {
      console.warn('Failed to auto-regenerate sentence:', err);
      // Restore previous sentence if generation fails
      let restoreContent = `두문자: ${newAcronymLetters}\n`;
      if (existingSentence) {
        restoreContent += `연상문장: ${existingSentence}\n`;
      }
      restoreContent += `| 두문자 | 암기단어 | 설명 |\n`;
      restoreContent += `| :---: | :---: | :--- |\n`;
      for (const r of rows) {
        restoreContent += `| ${r.acronym} | ${r.word} | ${r.description} |\n`;
      }
      const freshAcronyms = [...formulaAcronyms];
      const freshIdx = freshAcronyms.findIndex(item => item.id === acronymId);
      if (freshIdx !== -1) {
        freshAcronyms[freshIdx] = { ...freshAcronyms[freshIdx], content: restoreContent.trim() };
        setFormulaAcronyms(freshAcronyms);
        await handleSaveFormulaAcronyms(freshAcronyms, false);
      }
    }
  };

  const handleAddAcronymRow = async (acronymId) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;
    const updated = [...formulaAcronyms];
    const ac = updated[acronymIdx];
    const rows = getAcronymRows(ac.content);

    rows.push({ acronym: '새', word: '새 암기단어', description: '새 설명' });

    const newAcronymLetters = rows.map(r => r.acronym).join('');
    const sentenceMatch = ac.content.match(/^연상문장:\s*([^\n]+)/m);
    const existingSentence = sentenceMatch ? sentenceMatch[1].trim() : '';

    let newContent = `두문자: ${newAcronymLetters}\n`;
    if (existingSentence) {
      newContent += `연상문장: ${existingSentence}\n`;
    }
    newContent += `| 두문자 | 암기단어 | 설명 |\n`;
    newContent += `| :---: | :---: | :--- |\n`;
    for (const r of rows) {
      newContent += `| ${r.acronym} | ${r.word} | ${r.description} |\n`;
    }

    updated[acronymIdx] = { ...ac, content: newContent.trim() };
    setFormulaAcronyms(updated);
    await handleSaveFormulaAcronyms(updated, false);
  };

  const handleDeleteAcronymRow = async (acronymId, rowIdx) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;
    const updated = [...formulaAcronyms];
    const ac = updated[acronymIdx];
    const rows = getAcronymRows(ac.content);
    if (rows.length <= 1) {
      showNotification('최소 한 개의 행은 유지되어야 합니다.', 'warning');
      return;
    }

    rows.splice(rowIdx, 1);

    const newAcronymLetters = rows.map(r => r.acronym).join('');
    const sentenceMatch = ac.content.match(/^연상문장:\s*([^\n]+)/m);
    const existingSentence = sentenceMatch ? sentenceMatch[1].trim() : '';

    let newContent = `두문자: ${newAcronymLetters}\n`;
    if (existingSentence) {
      newContent += `연상문장: ${existingSentence}\n`;
    }
    newContent += `| 두문자 | 암기단어 | 설명 |\n`;
    newContent += `| :---: | :---: | :--- |\n`;
    for (const r of rows) {
      newContent += `| ${r.acronym} | ${r.word} | ${r.description} |\n`;
    }

    updated[acronymIdx] = { ...ac, content: newContent.trim() };
    setFormulaAcronyms(updated);
    await handleSaveFormulaAcronyms(updated, false);
  };

  const handleUpdateAcronymRowCell = async (acronymId, rowIdx, field, value) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;
    const updated = [...formulaAcronyms];
    const ac = updated[acronymIdx];
    const rows = getAcronymRows(ac.content);
    if (rows.length === 0) {
      showNotification('앞글자 표 파싱 실패: 마크다운 표 형태가 잘못되었습니다.', 'warning');
      return;
    }

    if (field === 'combined') {
      const colonIndex = value.indexOf(':');
      if (colonIndex !== -1) {
        rows[rowIdx].word = value.substring(0, colonIndex).trim();
        rows[rowIdx].description = value.substring(colonIndex + 1).trim();
      } else {
        rows[rowIdx].word = value.trim();
        rows[rowIdx].description = '';
      }
    } else {
      rows[rowIdx][field] = value;
    }

    const newAcronymLetters = rows.map(r => r.acronym).join('');
    const sentenceMatch = ac.content.match(/^연상문장:\s*([^\n]+)/m);
    const existingSentence = sentenceMatch ? sentenceMatch[1].trim() : '';

    let newContent = `두문자: ${newAcronymLetters}\n`;
    if (existingSentence) {
      newContent += `연상문장: ${existingSentence}\n`;
    }
    newContent += `| 두문자 | 암기단어 | 설명 |\n`;
    newContent += `| :---: | :---: | :--- |\n`;
    for (const r of rows) {
      newContent += `| ${r.acronym || ' '} | ${r.word || ' '} | ${r.description || ' '} |\n`;
    }

    updated[acronymIdx] = { ...ac, content: newContent.trim() };
    setFormulaAcronyms(updated);
    await handleSaveFormulaAcronyms(updated, false);
  };

  const handleUpdateAcronymSentence = async (acronymId, newSentence) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;
    const updated = [...formulaAcronyms];
    const ac = updated[acronymIdx];
    const rows = getAcronymRows(ac.content);
    if (rows.length === 0) {
      showNotification('앞글자 표 파싱 실패: 마크다운 표 형태가 잘못되었습니다.', 'warning');
      return;
    }

    const acronymHeaderMatch = ac.content.match(/^두문자:\s*([^\n]+)/m);
    const acronymHeaderText = acronymHeaderMatch ? acronymHeaderMatch[1].trim() : rows.map(r => r.acronym).join('');

    let newContent = `두문자: ${acronymHeaderText}\n`;
    newContent += `연상문장: ${newSentence}\n`;
    newContent += `| 두문자 | 암기단어 | 설명 |\n`;
    newContent += `| :---: | :---: | :--- |\n`;
    for (const r of rows) {
      newContent += `| ${r.acronym || ' '} | ${r.word || ' '} | ${r.description || ' '} |\n`;
    }

    updated[acronymIdx] = { ...ac, content: newContent.trim() };
    setFormulaAcronyms(updated);
    await handleSaveFormulaAcronyms(updated, false);
  };

  const handleAddAcronymKeyword = async (acronymId, keyword, title, currentContent) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;

    showNotification(`[${keyword}] 키워드 추가 및 재분석을 시작했습니다.`, 'info');

    // Set isLoading state on the card to show loading pulse/spinner
    const updated = [...formulaAcronyms];
    updated[acronymIdx] = { ...updated[acronymIdx], isLoading: true };
    setFormulaAcronyms(updated);

    if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
      setActiveAnswerPopupData({
        ...activeAnswerPopupData,
        content: updated[acronymIdx]
      });
    }

    try {
      const prompt = `[키워드추가]\n토픽: ${title}\n기존 두문자표 내용:\n${currentContent}\n\n추가할 키워드: ${keyword}`;

      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preferredModel: getStageModel('tutor'),
          history: [],
          message: prompt,
          image: null,
          acronymMode: true
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '답변 생성 실패');

      const newContent = data.text.trim();

      const freshAcronyms = [...formulaAcronyms];
      const freshIdx = freshAcronyms.findIndex(item => item.id === acronymId);
      if (freshIdx !== -1) {
        freshAcronyms[freshIdx] = {
          ...freshAcronyms[freshIdx],
          content: newContent,
          isLoading: false
        };
        setFormulaAcronyms(freshAcronyms);
        if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
          setActiveAnswerPopupData({
            ...activeAnswerPopupData,
            content: freshAcronyms[freshIdx]
          });
        }
        await handleSaveFormulaAcronyms(freshAcronyms, false);
        showNotification('키워드가 추가되었고, 새로운 두문자 조합과 연상문장이 적용되었습니다.', 'success');
      }
    } catch (err) {
      showNotification(`키워드 추가 실패: ${err.message}`, 'error');
      const freshAcronyms = [...formulaAcronyms];
      const freshIdx = freshAcronyms.findIndex(item => item.id === acronymId);
      if (freshIdx !== -1) {
        freshAcronyms[freshIdx] = {
          ...freshAcronyms[freshIdx],
          isLoading: false
        };
        setFormulaAcronyms(freshAcronyms);
        if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
          setActiveAnswerPopupData({
            ...activeAnswerPopupData,
            content: freshAcronyms[freshIdx]
          });
        }
      }
    }
  };

  const getAcronymRecommendKeywords = (ac) => {
    const list = [];
    // 1. matching topic keywords from DB
    const matchingTopic = allTopics.find(t => t.title === ac.title);
    if (matchingTopic && matchingTopic.keywords) {
      matchingTopic.keywords.split(',').forEach(k => {
        const trimmed = k.trim();
        if (trimmed) list.push(trimmed);
      });
    }

    // 2. dynamically match related topics from allTopics based on title
    const normalizedTitle = (ac.title || '').replace(/\s+/g, '').toLowerCase();
    allTopics.forEach(t => {
      if (!t || t.id === matchingTopic?.id) return;
      const tNorm = (t.title || '').replace(/\s+/g, '').toLowerCase();
      if (tNorm && (normalizedTitle.includes(tNorm) || tNorm.includes(normalizedTitle))) {
        if (t.keywords) {
          t.keywords.split(',').forEach(k => {
            const trimmed = k.trim();
            if (trimmed) list.push(trimmed);
          });
        }
      }
    });

    // 3. dynamically extract keyword tokens from acronym title
    if (ac.title) {
      ac.title.split(/[\s,()\/·+_\-[\]{}]+/).forEach(tok => {
        const trimmed = tok.trim();
        if (trimmed.length >= 2) list.push(trimmed);
      });
    }

    // Deduplicate
    const uniqueCandidates = Array.from(new Set(list));

    // 3. Extract existing words in the acronym table to filter them out
    const existingNormalizedWords = new Set();
    const normalize = s => (s || '').replace(/\s+/g, '').toLowerCase();

    try {
      const parsed = parseAcronymContent(ac.content);
      if (parsed && Array.isArray(parsed.rows)) {
        parsed.rows.forEach(r => {
          if (r.word) {
            existingNormalizedWords.add(normalize(r.word));
          }
        });
      }
    } catch (e) {} // anti-lens: ok non-fatal fallback guard

    // Filter out candidates that already exist in the table (by normalized match)
    let filteredCandidates = uniqueCandidates.filter(candidate => {
      const normalizedCandidate = normalize(candidate);
      return !existingNormalizedWords.has(normalizedCandidate);
    });

    // 4. Fallbacks - ONLY if we still have absolutely no keywords to recommend
    if (filteredCandidates.length === 0) {
      const fallbacks = ['투수계수', '전단강도', '과잉간극수압', '사면안정', '압밀도', '유효응력', '주동토압', '극한지지력', '점착력'];
      const filteredFallbacks = fallbacks.filter(candidate => {
        const normalizedCandidate = normalize(candidate);
        return !existingNormalizedWords.has(normalizedCandidate);
      });
      filteredCandidates = filteredFallbacks;
    }

    return filteredCandidates;
  };

  const handleRecommendKeywordClick = (ac) => {
    const recs = getAcronymRecommendKeywords(ac);
    if (recs.length === 0) return;
    
    const currIdx = acronymKeywordIndices[ac.id] !== undefined ? acronymKeywordIndices[ac.id] : 0;
    const nextIdx = (currIdx + 1) % recs.length;
    const recommendedWord = recs[currIdx];

    setAcronymKeywordInputs(prev => ({
      ...prev,
      [ac.id]: recommendedWord
    }));
    setAcronymKeywordIndices(prev => ({
      ...prev,
      [ac.id]: nextIdx
    }));
  };

  const handleDeleteAcronymCard = async (acronymId, title, targetWindow = window) => {
    if (targetWindow.confirm(`[${title}] 앞글자를 필수암기 리스트에서 삭제하시겠습니까?`)) {
      const updated = formulaAcronyms.filter(x => x.id !== acronymId);
      setFormulaAcronyms(updated);
      await handleSaveFormulaAcronyms(updated, false);
      showNotification(`[${title}] 앞글자가 삭제되었습니다.`, 'info');
    }
  };

  const handleRegenerateAcronym = async (acronymId) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;
    const ac = formulaAcronyms[acronymIdx];
    const topic = ac.title;
    const rows = getAcronymRows(ac.content);
    const count = rows.length > 0 ? rows.length : 4;
    const originalContent = ac.content;

    // 현재 생성된 데이터 소거 및 로딩 상태 설정
    setFormulaAcronyms(prev => prev.map(item => {
      if (item.id === acronymId) {
        return { ...item, content: '', isLoading: true };
      }
      return item;
    }));

    if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
      setActiveAnswerPopupData(prev => ({
        ...prev,
        content: { ...prev.content, content: '', isLoading: true }
      }));
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45000); // 45s safety timeout

    try {
      const query = `[완전재생성]\n"${topic}" 토픽에 대한 앞글자(두문자) 암기법을 완전히 처음부터 새로 작성해줘. 총 ${count}개 항목으로 구성해줘. 기존의 두문자나 암기단어에 구애받지 말고, 지반공학 기술사 시험에 부합하는 최고의 암기 효율을 가진 완전히 새로운 두문자, 암기단어, 매칭설명, 연상문장을 창작해줘.`;

      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          preferredModel: getStageModel('tutor'),
          history: [],
          message: query,
          image: null,
          acronymMode: true
        })
      });

      clearTimeout(timeoutId);

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '앞글자 완전재생성 실패');

      let aiText = data.text || '';
      
      let parsedTitle = topic;
      const titleMatch = aiText.match(/^제목:\s*([^\n]+)/m);
      if (titleMatch) {
        parsedTitle = titleMatch[1].trim();
        aiText = aiText.replace(/^제목:[^\n]*\n?/m, '');
      }

      const finalContent = aiText.trim();

      setFormulaAcronyms(prev => prev.map((item) => {
        if (item.id === acronymId) {
          return {
            ...item,
            title: parsedTitle,
            content: finalContent,
            isLoading: false
          };
        }
        return item;
      }));

      const updatedList = formulaAcronyms.map((item) => {
        if (item.id === acronymId) {
          return {
            ...item,
            title: parsedTitle,
            content: finalContent,
            isLoading: false
          };
        }
        return item;
      });
      await handleSaveFormulaAcronyms(updatedList, false);

      if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
        setActiveAnswerPopupData(prev => ({
          ...prev,
          title: parsedTitle,
          content: { ...prev.content, title: parsedTitle, content: finalContent, isLoading: false }
        }));
      }

      showNotification(`[${parsedTitle}] 앞글자 암기법이 완전히 새로 생성되었습니다!`, 'success');
    } catch (err) {
      clearTimeout(timeoutId);
      console.error('Failed to regenerate acronym:', err);
      const errMsg = err.name === 'AbortError' ? '요청 시간이 초과되었습니다 (45초 제한).' : err.message;
      showNotification(`완전변경 실패: ${errMsg}`, 'error');

      setFormulaAcronyms(prev => prev.map((item) => {
        if (item.id === acronymId) {
          return { ...item, content: originalContent, isLoading: false };
        }
        return item;
      }));

      if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
        setActiveAnswerPopupData(prev => ({
          ...prev,
          content: { ...prev.content, content: originalContent, isLoading: false }
        }));
      }
    }
  };

  const handleOptimizeAcronym = async (acronymId) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;
    const updated = [...formulaAcronyms];
    const ac = updated[acronymIdx];
    const rows = getAcronymRows(ac.content);
    if (rows.length === 0) {
      showNotification('재조합을 실행할 수 없습니다: 테이블 형식 또는 행이 존재하지 않습니다.', 'warning');
      return;
    }

    // Show inline optimizing loading status on card
    setFormulaAcronyms(prev => prev.map((item) => {
      if (item.id === acronymId) {
        return { ...item, isOptimizing: true };
      }
      return item;
    }));

    if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
      setActiveAnswerPopupData(prev => ({
        ...prev,
        content: { ...prev.content, isOptimizing: true }
      }));
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45000); // 45s safety timeout

    try {
      const currentCombination = rows.map(r => r.acronym).join('');
      // Shuffle the rows so the LLM doesn't bias towards the current order
      const shuffledRows = [...rows].sort(() => Math.random() - 0.5);
      const itemsStr = shuffledRows.map(r => `- 기존두문자키워드: "${r.acronym}", 암기단어: "${r.word}", 설명: "${r.description}"`).join('\n');
      
      const query = `다음 두문자 암기 카드에 대해, 사용자가 입력/수정한 **'암기단어'를 고정 키워드(Keyword)**로 삼아서 지반공학 기술사 시험에 부합하는 전문적이고 상세한 **'매칭설명 (설명)'을 새로 작성 및 수정**하여 마크다운 표를 재구성하십시오.

[매우 중요한 지침]:
1. **암기단어 고정 및 정돈**: 표의 '암기단어' 열은 아래 제시된 대상 항목들의 '암기단어' 텍스트를 그대로(또는 의미가 더 분명해지도록 맞춤법만 정돈하여) 유지해야 합니다. 임의로 전혀 무관한 엉뚱한 단어로 교체하지 마십시오.
2. **매칭설명 상세화 (수정)**: 사용자가 지정한 각각의 '암기단어'에 대응하는 '설명' 열의 내용을 지반공학적 거동 메커니즘, 역학적 원리, 설계 및 시공 제어 스펙을 명확하게 설명하는 수준으로 새롭고 정교하게 작성(수정)하십시오.
3. **두문자 추출**: 각 항목의 암기단어에서 **반드시 오직 한 글자(1글자)**만 두문자로 추출하여 표의 '두문자' 열과 상단의 '두문자' 필드를 채우십시오.
4. **순서 재배치**: 추출한 1글자 두문자들의 조합이 최대한 말이 되는 단어 지향적인 조합이나 재미있는 말장난이 되도록 행들의 순서(정렬)를 정밀하게 재배치하십시오.
5. **연상문장 창작**: 이 두문자들이 직관적으로 녹아들어가며 암기를 돕는 아주 짧고 기발한 한 줄 연상문장을 새로 생성하십시오.

대상 항목들 (사용자가 수정한 암기단어 정보):
${itemsStr}

반드시 다음 형식 포맷을 100% 준수하여 출력하십시오 (설명글이나 꼬리말은 절대 금지):
제목: ${ac.title}
두문자: [재조합된 1글자 두문자들의 연달아 구성된 조합]
연상문장: [외우기 쉬운 짧고 명료한 연상문장]

| 두문자 | 암기단어 | 설명 |
| :---: | :---: | :--- |
[정렬 및 매칭설명이 수정된 항목들을 마크다운 표로 작성]`;

      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          preferredModel: getStageModel('tutor'),
          history: [],
          message: query,
          image: null,
          acronymMode: true
        })
      });

      clearTimeout(timeoutId);

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '앞글자 재조합 실패');

      let aiText = data.text || '';
      
      let parsedTitle = ac.title;
      const titleMatch = aiText.match(/^제목:\s*([^\n]+)/m);
      if (titleMatch) {
        parsedTitle = titleMatch[1].trim();
        aiText = aiText.replace(/^제목:[^\n]*\n?/m, '');
      }

      const finalContent = aiText.trim();

      setFormulaAcronyms(prev => prev.map((item) => {
        if (item.id === acronymId) {
          return {
            ...item,
            title: parsedTitle,
            content: finalContent,
            isOptimizing: false
          };
        }
        return item;
      }));

      // Get fresh list with updated values for saving
      const updatedList = formulaAcronyms.map((item) => {
        if (item.id === acronymId) {
          return {
            ...item,
            title: parsedTitle,
            content: finalContent,
            isOptimizing: false
          };
        }
        return item;
      });
      await handleSaveFormulaAcronyms(updatedList, false);

      if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
        setActiveAnswerPopupData(prev => ({
          ...prev,
          title: parsedTitle,
          content: { ...prev.content, title: parsedTitle, content: finalContent, isOptimizing: false }
        }));
      }

      showNotification(`[${parsedTitle}] 앞글자 암기법이 최적의 조합으로 재구성되었습니다!`, 'success');
    } catch (err) {
      clearTimeout(timeoutId);
      console.error('Failed to optimize acronym:', err);
      const errMsg = err.name === 'AbortError' ? '요청 시간이 초과되었습니다 (45초 제한).' : err.message;
      showNotification(`재조합 실패: ${errMsg}`, 'error');
    } finally {
      // Ensure isOptimizing is ALWAYS set back to false
      setFormulaAcronyms(prev => prev.map((item) => {
        if (item.id === acronymId) {
          return { ...item, isOptimizing: false };
        }
        return item;
      }));

      if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
        setActiveAnswerPopupData(prev => ({
          ...prev,
          content: { ...prev.content, isOptimizing: false }
        }));
      }
    }
  };


  const latestChatHistoryRef = useRef([]);
  latestChatHistoryRef.current = (formulaChatHistory && formulaChatHistory.length > 0)
    ? formulaChatHistory
    : ((realTimeChatHistory && realTimeChatHistory.length > 0) ? realTimeChatHistory : chatHistory);

  useEffect(() => {
    window.__handleTableConfirmRequest = (html, title) => {
      setTableConfirmTarget({ html, title, isLoading: true });
      
      const activeChatHistory = latestChatHistoryRef.current || [];
      
      fetch('/api/table/suggest-title-and-refine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableHtml: html,
          chatHistory: activeChatHistory.map(h => ({ role: h.role, text: h.text }))
        })
      })
      .then(res => res.json())
      .then(data => {
        setTableConfirmTarget({
          html: data.html || html,
          title: data.title || title,
          isLoading: false
        });
      })
      .catch(err => {
        console.warn('AI table refinement error:', err);
        setTableConfirmTarget({ html, title, isLoading: false });
      });
    };
    window.__handleAcronymConfirmRequest = (title, content) => {
      setAcronymConfirmTarget({ title, content });
    };
    window.__handleGlobalRowDelete = (param1, param2, param3) => {
      let rowTitle = '';
      let precedingTitle = '';
      let originalTableMd = '';

      if (param1 && typeof param1 === 'object' && param1.getAttribute) {
        const btn = param1;
        rowTitle = (btn.getAttribute('data-row-title') || '').replace(/__DOLLAR_TEMP__/g, '$').trim();
        precedingTitle = (btn.getAttribute('data-preceding-title') || '').replace(/__DOLLAR_TEMP__/g, '$').trim();
        originalTableMd = (btn.getAttribute('data-entire-table') || '').replace(/__DOLLAR_TEMP__/g, '$').trim();
      } else {
        rowTitle = (param1 || '').replace(/__DOLLAR_TEMP__/g, '$').trim();
        precedingTitle = (param2 || '').replace(/__DOLLAR_TEMP__/g, '$').trim();
        const rawTableMd = (param3 || '').replace(/__DOLLAR_TEMP__/g, '$');
        originalTableMd = rawTableMd.replace(/\\n/g, '\n').trim();
      }

      if (!rowTitle) return;
      if (!window.confirm(`'${rowTitle}' 행을 비교표에서 삭제하시겠습니까?`)) return;

      const lines = originalTableMd.split('\n').map(l => l.trim()).filter(Boolean);
      if (lines.length < 2) return;

      const separatorIdx = lines.findIndex(l => l.includes('|') && l.includes('-') && /^[|:\s\-]+$/.test(l));
      if (separatorIdx === -1) return;

      const parseRowCells = (rowText) => {
        let cells = rowText.split('|').map(c => c.trim());
        while (cells.length > 0 && cells[0] === '') cells.shift();
        while (cells.length > 0 && cells[cells.length - 1] === '') cells.pop();
        return cells;
      };

      const headers = parseRowCells(lines[0]);
      const dataLines = lines.slice(separatorIdx + 1);
      const rows = dataLines.map(line => parseRowCells(line));

      const updatedRows = rows.filter(r => (r[0] || '').trim() !== rowTitle);
      const newCompTableMd = '| ' + headers.join(' | ') + ' |<br>| ' + headers.map(() => '---').join(' | ') + ' |<br>' + updatedRows.map(r => '| ' + r.join(' | ') + ' |').join('<br>');

      setFormulaOverviews(prevOverviews => {
        let found = false;
        const updated = prevOverviews.map(ov => {
          const contentStr = ov.content || '';
          const parsed = parseOverviewContent(contentStr);
          if (!parsed.comparison) return ov;

          const normalizeTable = (tableStr) => {
            if (!tableStr) return '';
            return tableStr
              .replace(/<br\s*\/?>/gi, '\n')
              .replace(/\|[ \t]*\|/g, '\n|')
              .split('\n')
              .map(l => l.trim())
              .filter(Boolean)
              .join('\n');
          };

          const normalizedComparison = normalizeTable(parsed.comparison);
          const normalizedTarget = normalizeTable(originalTableMd);

          if (normalizedComparison.includes(normalizedTarget) || normalizedTarget.includes(normalizedComparison)) {
            let updatedContent = contentStr;
            let replaced = false;

            const lines = contentStr.split('\n');
            const compIdx = lines.findIndex(line => line.trim().match(/^\|\s*(비교표|비교|장단점)\s*\|/i));

            if (compIdx !== -1) {
              const line = lines[compIdx].trim();
              const match = line.match(/^(\|\s*(비교표|비교|장단점)\s*\|)(.*)\|$/i);
              if (match) {
                lines[compIdx] = `${match[1]} ${newCompTableMd.trim()} |`;
                updatedContent = lines.join('\n');
                replaced = true;
              }
            }

            if (!replaced) {
              const match = contentStr.match(/^([\s\S]*\|\s*(비교표|비교|장단점)\s*\|)(.*?)(?=\s*\|\s*(공학적 의미\/한계성|공학적 의미 및 한계성|의미\/한계성|직관적의미|직관적)\s*\||$)/i);
              if (match) {
                let nestedPart = match[3].trim();
                if (nestedPart.endsWith('|')) {
                  nestedPart = nestedPart.slice(0, -1).trim();
                }
                updatedContent = contentStr.replace(nestedPart, newCompTableMd.trim());
                replaced = true;
              }
            }

            if (replaced) {
              found = true;
              return {
                ...ov,
                content: updatedContent
              };
            }
          }
          return ov;
        });

        if (found) {
          handleSaveFormulaOverviews(updated, false);
          showNotification('행이 성공적으로 삭제되었습니다.', 'info');
        } else {
          showNotification('행이 임시로 화면에서 삭제되었습니다. (데이터베이스 영구 저장은 [개요] 탭에서 가능합니다.)', 'warning');
        }
        return updated;
      });
    };
    return () => {
      delete window.__handleTableConfirmRequest;
      delete window.__handleAcronymConfirmRequest;
      delete window.__handleGlobalRowDelete;
    };
  }, []);

  const handleConfirmTableExport = () => {
    if (!tableConfirmTarget) return;
    const finalTitle = tableConfirmTarget.title.trim() || '새 비교표';
    const newTable = {
      id: 'table-' + Date.now(),
      title: finalTitle,
      html: tableConfirmTarget.html,
      comparison: tableConfirmTarget.markdown || null,
      createdAt: new Date().toISOString()
    };
    const updated = [newTable, ...formulaTables];
    handleSaveFormulaTables(updated, false);
    setTableConfirmTarget(null);
    setExportAddedTarget({ type: 'table', title: finalTitle });
  };

  const handleConfirmAcronymExport = () => {
    if (!acronymConfirmTarget) return;
    const finalTitle = acronymConfirmTarget.title.trim() || '새 앞글자 암기법';
    const newAcronym = {
      id: 'acronym-' + Date.now(),
      title: finalTitle,
      content: acronymConfirmTarget.content,
      createdAt: new Date().toISOString()
    };
    const updated = [newAcronym, ...formulaAcronyms];
    handleSaveFormulaAcronyms(updated, false);
    setAcronymConfirmTarget(null);
    setExportAddedTarget({ type: 'acronym', title: finalTitle });
  };

  const initializeFormulaQuiz = useCallback(() => {
    if (!formulaQuestions || formulaQuestions.length < 1) return;
    
    const todayStr = new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD
    const lastDate = localStorage.getItem('anti_last_quiz_date') || '';
    let currentQuiz = [];
    try {
      const saved = localStorage.getItem('anti_formula_quiz_questions');
      if (saved) {
        currentQuiz = JSON.parse(saved);
      }
    } catch (e) {
      console.warn('Failed to parse saved formula quiz:', e);
    }
    
    if (lastDate !== todayStr) {
      const unsolved = currentQuiz.filter(q => !q.isCorrect);
      const needed = Math.max(0, 3 - unsolved.length);
      const newQuestions = [];
      for (let i = 0; i < needed; i++) {
        const newQ = generateRandomQuizQuestion(formulaQuestions);
        if (newQ) newQuestions.push(newQ);
      }
      const updatedQuiz = [...unsolved, ...newQuestions];
      
      setFormulaQuizQuestions(updatedQuiz);
      localStorage.setItem('anti_formula_quiz_questions', JSON.stringify(updatedQuiz));
      localStorage.setItem('anti_last_quiz_date', todayStr);
    } else {
      if (currentQuiz.length === 0) {
        const newQuestions = [];
        for (let i = 0; i < 3; i++) {
          const newQ = generateRandomQuizQuestion(formulaQuestions);
          if (newQ) newQuestions.push(newQ);
        }
        setFormulaQuizQuestions(newQuestions);
        localStorage.setItem('anti_formula_quiz_questions', JSON.stringify(newQuestions));
        localStorage.setItem('anti_last_quiz_date', todayStr);
      } else {
        setFormulaQuizQuestions(currentQuiz);
      }
    }
  }, [formulaQuestions]);


useEffect(() => {
    if (showFormulaExam && formulaQuestions.length >= 1) {
      initializeFormulaQuiz();
    }
  }, [showFormulaExam, formulaQuestions, initializeFormulaQuiz]);


const loadFormulaQuestions = async () => {
    setLoadingFormula(true);
    let loadedData = null;

    // 1) Try Database Sync
    try {
      const res = await fetch(`${API_BASE}/api/session/formula?t=${Date.now()}`);
      if (res.ok) {
        const body = await res.json();
        if (body && body.data && Array.isArray(body.data.formulaQuestions) && body.data.formulaQuestions.length > 0) {
          loadedData = body.data.formulaQuestions;
          console.log('[Sync] Loaded formula questions from database.');
        }
      }
    } catch (err) {
      console.warn('[Sync] Database formula loading failed:', err);
    }

    // 2) Fallback to Defaults if still empty
    if (!loadedData) {
      const defaultFormulas = [
        {
          title: "바톤 암반 Q분류(Barton Q-system, $Q$)",
          question: "바톤 암반 Q분류(Barton Q-system, $Q$)",
          concept: "암반의 공학적 특성을 6가지 독립된 변수를 통해 정량화하여 터널 1차 지보 설계를 설계하는 지수 공식",
          memorizationTip: "💡 **직관적 의미**: 첫 번째 항($RQD/J_n$)은 암반 블록의 크기를, 두 번째 항($J_r/J_a$)은 절리면 전단강도(거칠기와 변질)를, 세 번째 항($J_w/SRF$)은 가해지는 유효 응력 환경을 나타내며, 이들의 물리적 결합으로 암반 등급을 평가합니다.",
          formula: "$$Q = \\frac{RQD}{J_n} \\times \\frac{J_r}{J_a} \\times \\frac{J_w}{SRF}$$\n\n- $Q$: 암반 등급 지수\n- $RQD$: 암질지수 (Rock Quality Designation)\n- $J_n$: 절리군 수 (Joint set number)\n- $J_r$: 절리면 거칠기 계수 (Joint roughness number)\n- $J_a$: 절리면 변질 계수 (Joint alteration number)\n- $J_w$: 절리수 보정 계수 (Joint water reduction factor)\n- $SRF$: 응력 감소 계수 (Stress Reduction Factor)",
          structure: "1. RQD/Jn: 블록의 크기\n2. Jr/Ja: 블록 전단강도\n3. Jw/SRF: 지반 유효응력 분포 상태"
        },
        {
          title: "테르자기 극한지지력(Terzaghi Ultimate Bearing Capacity, $q_{ult}$)",
          question: "테르자기 극한지지력(Terzaghi Ultimate Bearing Capacity, $q_{ult}$)",
          concept: "흙의 전단파괴 형상을 대수나선 등으로 모델화하여 기초 저면 아래 지반이 전단 파괴 없이 지탱할 수 있는 최대 하중 강도 식",
          memorizationTip: "💡 **직관적 의미**: 점착력 성분($c N_c$), 기초 저면 유효 상재압에 의한 저항 성분($q N_q$), 기초 하부 흙의 자체 중량에 의한 저항 성분($0.5 \\gamma B N_{\\gamma}$)이 지반 지지력 평형을 이루는 세 가지 물리적 저항력의 합입니다.",
          formula: "$$q_{ult} = c N_c + q N_q + 0.5 \\gamma B N_{\\gamma}$$\n\n- $q_{ult}$: 극한 지지력\n- $c$: 흙의 점착력\n- $q$: 기초 저면의 유효상재하중 ($\\gamma D_f$)\n- $\\gamma$: 기초 저면 아래 흙의 단위중량\n- $B$: 기초의 폭 (단변 길이)\n- $N_c, N_q, N_{\\gamma}$: 지반의 내부마찰각($\\phi$)에 의해 정의되는 지지력 계수",
          structure: "1. 점착력 성분 ($c N_c$)\n2. 마찰각 및 상재하중 성분 ($q N_q$)\n3. 기초 자중 및 마찰 성분 ($0.5 \\gamma B N_{\\gamma}$)"
        },
        {
          title: "연약지반 샌드매트 최소두께(Sand Mat Minimum Thickness, $H$)",
          question: "연약지반 샌드매트 최소두께(Sand Mat Minimum Thickness, $H$)",
          concept: "표층 개량 및 연약지반 상부에 무거운 주행성 장비(Trafficability)를 얹기 위한 하중 지지 소요 두께식",
          memorizationTip: "💡 **직관적 의미**: 분자($q - q_a$)는 지반이 견디지 못하고 남는 '장비의 초과 접지압'을 나타내며, 분모($2 \\gamma \\tan\\theta$)는 '모래의 전단 마찰력을 통해 수평 측방향으로 하중을 분산해 버티는 저항력'을 의미합니다.",
          formula: "$$H = \\frac{q - q_a}{2 \\gamma \\tan\\theta}$$\n\n- $H$: 샌드매트의 소요 최소 두께\n- $q$: 포설 장비의 접지압\n- $q_a$: 지반의 허용 지지력\n- $\\gamma$: 모래의 단위중량\n- $\\theta$: 하중 분산각 (일반적으로 $45^\\circ$ 적용)",
          structure: "1. 상부 장비 접지압 분산 원리\n2. 모래의 전단 부착각과 저면 마찰 저항"
        },
        {
          title: "슈미트네트 극점반경(Schmidt Net Pole Radius, $r$)",
          question: "슈미트네트 극점반경(Schmidt Net Pole Radius, $r$)",
          concept: "통계적 밀도 보정을 위해 면적 왜곡을 줄인 슈미트 네트(Schmidt Net) 평면 변환 투영식",
          memorizationTip: "💡 **직관적 의미**: 구체 표면의 단위 면적을 평면에 왜곡 없이 1:1로 매핑하기 위해 중심 반경 $R$에 사인($\\sin$) 함수와 투영각($45^\\circ - \\alpha/2$)을 결합하여 등면적 투영 거리를 산정합니다.",
          formula: "$$r = \\sqrt{2} R \\sin\\left(45^\\circ - \\frac{\\alpha}{2}\\right)$$\n\n- $r$: 투영원 중심으로부터 극점(Pole)까지의 평면 거리\n- $R$: 투영구(Sphere)의 반경\n- $\\alpha$: 불연속면의 경사각 (Dip angle)",
          structure: "1. 등면적 조건 구면 투영 원리\n2. 극점(Pole) 매핑 기하학"
        },
        {
          title: "락볼트 고착력 계산식(Rockbolt Bond Strength, $P$)",
          question: "락볼트 고착력 계산식(Rockbolt Bond Strength, $P$)",
          concept: "인발 하중 재하 시 천공홀 배면의 마찰 부착 면적을 기반으로 볼트 탈락에 지탱하는 한계 고착력 식",
          memorizationTip: "💡 **직관적 의미**: 변수들 중 $\\pi d L$은 볼트가 지반과 닿아 접착되는 '원통형 주면적'을 의미하고, 여기에 접착 강도인 '허용 부착 전단강도 $\\tau$'를 곱하여 총 인발 저항 한계를 결정합니다.",
          formula: "$$P = \\pi \\cdot d \\cdot L \\cdot \\tau_{allow}$$\n\n- $P$: 락볼트의 최대 허용 인발 저항력 (인발 하중)\n- $d$: 락볼트 천공 구멍의 직경\n- $L$: 그라우팅 정착 길이 (고착 영역)\n- $\\tau_{allow}$: 지반과 그라우팅재(또는 그라우트와 락볼트) 간의 허용 부착 전단강도",
          structure: "1. 부착 저항 주면적 ($\\pi d L$)\n2. 정착 한계 부착 전단저항 특성"
        },
        {
          title: "랭킹 주동토압계수(Rankine Active Earth Pressure Coefficient, $K_a$)",
          question: "랭킹 주동토압계수(Rankine Active Earth Pressure Coefficient, $K_a$)",
          concept: "지반이 인장 변형을 일으켜 한계 주동 소성 평형 상태에 도달할 때 가설 옹벽 배면에 수평으로 밀어내는 토압식",
          memorizationTip: "💡 **직관적 의미**: 주동토압 계수 $K_a$는 지반 파괴각($45^\\circ + \\phi/2$)에 의해 감소되는 수평압 비율이며, 토압 $p_a$는 수직 자중압($K_a \\gamma z$)에서 점토의 점착력에 따른 인장 응력 저항성($2c\\sqrt{K_a}$)을 차감한 알짜 수평 토압입니다.",
          formula: "$$K_a = \\tan^2\\left(45^\\circ - \\frac{\\phi}{2}\\right) = \\frac{1 - \\sin\\phi}{1 + \\sin\\phi}$$\n$$p_a = K_a \\gamma z - 2 c \\sqrt{K_a}$$\n\n- $K_a$: 주동토압 계수\n- $\\phi$: 흙의 내부마찰각\n- $p_a$: 깊이 $z$에서의 주동토압 강도\n- $\\gamma$: 흙의 단위중량\n- $z$: 검토 단면 깊이\n- $c$: 흙의 점착력",
          structure: "1. 흙의 유효 상재압에 의한 주동토압력\n2. 흙의 자립 점착력에 의한 인장 저항력 감쇄 ($2c\\sqrt{K_a}$)"
        },
        {
          title: "테르자기 1차 압밀방정식(Terzaghi 1D Consolidation, $C_v$)",
          question: "테르자기 1차 압밀방정식(Terzaghi 1D Consolidation, $C_v$)",
          concept: "외부 점진/순간 하중 재하 시 시간이 경과함에 따라 과잉간극수압이 상하 배수층을 통해 소산되어 나가는 속도를 규정한 1차원 미분방정식",
          memorizationTip: "💡 **직관적 의미**: 좌변($\\partial u / \\partial t$)은 특정 깊이에서 시간당 '과잉간극수압의 소산 속도'를 뜻하며, 우변의 2차 미분항($\\partial^2 u / \\partial z^2$)은 깊이에 따른 '수압 구배(기울기)의 변화율(곡률)'을, 압밀계수 $C_v$는 지반의 물 확산 능력을 의미합니다.",
          formula: "$$\\frac{\\partial u}{\\partial t} = C_v \\frac{\\partial^2 u}{\\partial z^2}$$\n\n- $u$: 과잉간극수압 (Excess Pore Water Pressure)\n- $t$: 하중 작용 후 경과 시간 (Time)\n- $z$: 수직 배수 거리 깊이 (Depth)\n- $C_v$: 압밀계수 (Coefficient of Consolidation)\n\n2) 압밀계수 ($C_v$)의 정의\n\n$$C_v = \\frac{k}{m_v \\gamma_w} = \\frac{k(1+e_0)}{a_v \\gamma_w}$$\n\n- $k$: 점토의 투수계수 (Coefficient of Permeability)\n- $m_v$: 체적압축계수 (Coefficient of Volume Compressibility)\n- $\\gamma_w$: 물의 단위중량 (Unit Weight of Water)",
          structure: "1. 시간에 따른 수압 변화 항 (\\partial u / \\partial t)\n2. 깊이에 따른 2차 수두 배수 확산 항 (\\partial^2 u / \\partial z^2)"
        },
        {
          title: "보상기초 보상도(Compensated Foundation Safety Factor, $C$)",
          question: "보상기초 보상도(Compensated Foundation Safety Factor, $C$)",
          concept: "구조물 자중을 굴착한 흙의 총 중량으로 완벽히 치환 상쇄하여 순 침하 하중을 Zero로 수렴시키는 평가 공식",
          memorizationTip: "💡 **직관적 의미**: 분자($\\gamma D_f$)는 기초 공사를 위해 '파내서 배출한 흙의 총 자중(보상 압력)'을 의미하며, 분모($q$)는 지반 위에 얹어질 '새로운 구조물의 총 자중하중'을 의미합니다. 이 비율이 1.0에 가까울수록 지반 침하가 거의 생기지 않습니다.",
          formula: "$$C = \\frac{\\gamma D_f}{q}$$\n\n- $C$: 보상도 (Compensational ratio, $C = 1.0$이면 완전 보상)\n- $\\gamma$: 굴착하여 배출한 흙의 단위중량\n- $D_f$: 기초의 굴착 깊이\n- $q$: 상부 구조물 총 자중 및 하중 합산값",
          structure: "1. 흙의 굴착 자중 상쇄량 (\\gamma D_f)\n2. 실제 침하를 유발하는 순응력 ($q_{net} = q - \\gamma D_f$)"
        },
        {
          title: "싱글쉘 터널 설계수압(Single Shell Tunnel Design Water Pressure, $p_w$)",
          question: "싱글쉘 터널 설계수압(Single Shell Tunnel Design Water Pressure, $p_w$)",
          concept: "방수가 완벽히 차단된 비배수 터널 아치 배면에 상부 수위 높이에 비례하여 수직으로 가해지는 정수압식",
          memorizationTip: "💡 **직관적 의미**: 물의 단위 체적당 무게인 '물의 단위중량 $\\gamma_w$'에 터널 위쪽의 '지하수위 수두 높이 $H$'를 곱하여 아치 표면에 연직으로 누르는 정수압 강도를 나타냅니다.",
          formula: "$$p_w = \\gamma_w \\times H$$\n\n- $p_w$: 라이닝 배면 작용 설계 수압\n- $\\gamma_w$: 지하수(물)의 단위중량 ($9.81\\,\\text{kN/m}^3$)\n- $H$: 설계 지하수위 면으로부터 터널 아치 정상까지의 수직 거리 (수두 높이)",
          structure: "1. 비배수 터널의 전수압 설계 한계\n2. 심도와 수두의 완전 비례 관계"
        },
        {
          title: "가설흙막이 수평지반반력계수(Temporary Retaining Wall Horizontal Subgrade Reaction Coefficient, $k_h$)",
          question: "가설흙막이 수평지반반력계수(Temporary Retaining Wall Horizontal Subgrade Reaction Coefficient, $k_h$)",
          concept: "벽체 배면의 지반 탄소성 반응을 등가의 선형 탄성 연속 압축 스프링 강성값으로 치환하는 반력 산정식",
          memorizationTip: "💡 **직관적 의미**: $k_{h0}$는 $30\\,\\text{cm}$ 직경의 표준 강체 원판으로 얻은 기초 반력 강성이며, 우측 항($(B_H/0.3)^{-3/4}$)은 실제 기초의 폭 $B_H$가 커짐에 따라 지반 변형 영향 범위가 넓어져 강성이 반비례하여 감소하는 '치수 효과(Size Effect)'를 보정해 줍니다.",
          formula: "$$k_h = k_{h0} \\left(\\frac{B_H}{0.3}\\right)^{-3/4}$$\n\n- $k_h$: 설계 수평 지반반력계수 (탄성 스프링 상수)\n- $k_{h0}$: 직경 $30\\,\\text{cm}$ 강체 원판에 의한 표준 수평 지반반력계수 ($k_{h0} = \\frac{1}{0.3} E_0$)\n- $B_H$: 가상의 기초 환산폭 ($B_H = \\sqrt{A/h}$ 또는 벽체 영향 단위폭)\n- $E_0$: 지반의 탄성계수 (보통 표준관입시험 N치 연동: $E_0 = 2800 N$)",
          structure: "1. 치수 효과(Size Effect) 보정 지수 ($-3/4$승)\n2. 지반의 유효 지반 반력 강성 변환식"
        }
      ];

      // Shuffle defaults randomly
      const shuffled = [...defaultFormulas];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      loadedData = shuffled;
      console.log('[Fallback] Loaded default formula questions.');
    }

    // DB 등에서 불러온 기존 공식 데이터에 새로운 암기 팁(memorizationTip)이 누락되어 있다면 defaultFormulas에서 가져와 보충해줍니다.
    if (Array.isArray(loadedData)) {
      const defaultFormulasLocal = [
        {
          title: "바톤 암반 Q분류(Barton Q-system, $Q$)",
          memorizationTip: "💡 **직관적 의미**: 첫 번째 항($RQD/J_n$)은 암반 블록의 크기를, 두 번째 항($J_r/J_a$)은 절리면 전단강도(거칠기와 변질)를, 세 번째 항($J_w/SRF$)은 가해지는 유효 응력 환경을 나타내며, 이들의 물리적 결합으로 암반 등급을 평가합니다."
        },
        {
          title: "테르자기 극한지지력(Terzaghi Ultimate Bearing Capacity, $q_{ult}$)",
          memorizationTip: "💡 **직관적 의미**: 점착력 성분($c N_c$), 기초 저면 유효 상재압에 의한 저항 성분($q N_q$), 기초 하부 흙의 자체 중량에 의한 저항 성분($0.5 \\gamma B N_{\\gamma}$)이 지반 지지력 평형을 이루는 세 가지 물리적 저항력의 합입니다."
        },
        {
          title: "연약지반 샌드매트 최소두께(Sand Mat Minimum Thickness, $H$)",
          memorizationTip: "💡 **직관적 의미**: 분자($q - q_a$)는 지반이 견디지 못하고 남는 '장비의 초과 접지압'을 나타내며, 분모($2 \\gamma \\tan\\theta$)는 '모래의 전단 마찰력을 통해 수평 측방향으로 하중을 분산해 버티는 저항력'을 의미합니다."
        },
        {
          title: "슈미트네트 극점반경(Schmidt Net Pole Radius, $r$)",
          memorizationTip: "💡 **직관적 의미**: 구체 표면의 단위 면적을 평면에 왜곡 없이 1:1로 매핑하기 위해 중심 반경 $R$에 사인($\\sin$) 함수와 투영각($45^\\circ - \\alpha/2$)을 결합하여 등면적 투영 거리를 산정합니다."
        },
        {
          title: "락볼트 고착력 계산식(Rockbolt Bond Strength, $P$)",
          memorizationTip: "💡 **직관적 의미**: 변수들 중 $\\pi d L$은 볼트가 지반과 닿아 접착되는 '원통형 주면적'을 의미하고, 여기에 접착 강도인 '허용 부착 전단강도 $\\tau$'를 곱하여 총 인발 저항 한계를 결정합니다."
        },
        {
          title: "랭킹 주동토압계수(Rankine Active Earth Pressure Coefficient, $K_a$)",
          memorizationTip: "💡 **직관적 의미**: 주동토압 계수 $K_a$는 지반 파괴각($45^\\circ + \\phi/2$)에 의해 감소되는 수평압 비율이며, 토압 $p_a$는 수직 자중압($K_a \\gamma z$)에서 점토의 점착력에 따른 인장 응력 저항성($2c\\sqrt{K_a}$)을 차감한 알짜 수평 토압입니다."
        },
        {
          title: "테르자기 1차 압밀방정식(Terzaghi 1D Consolidation, $C_v$)",
          memorizationTip: "💡 **직관적 의미**: 좌변($\\partial u / \\partial t$)은 특정 깊이에서 시간당 '과잉간극수압의 소산 속도'를 뜻하며, 우변의 2차 미분항($\\partial^2 u / \\partial z^2$)은 깊이에 따른 '수압 구배(기울기)의 변화율(곡률)'을, 압밀계수 $C_v$는 지반의 물 확산 능력을 의미합니다."
        },
        {
          title: "보상기초 보상도(Compensated Foundation Safety Factor, $C$)",
          memorizationTip: "💡 **직관적 의미**: 분자($\\gamma D_f$)는 기초 공사를 위해 '파내서 배출한 흙의 총 자중(보상 압력)'을 의미하며, 분모($q$)는 지반 위에 얹어질 '새로운 구조물의 총 자중하중'을 의미합니다. 이 비율이 1.0에 가까울수록 지반 침하가 거의 생기지 않습니다."
        },
        {
          title: "싱글쉘 터널 설계수압(Single Shell Tunnel Design Water Pressure, $p_w$)",
          memorizationTip: "💡 **직관적 의미**: 물의 단위 체적당 무게인 '물의 단위중량 $\\gamma_w$'에 터널 위쪽의 '지하수위 수두 높이 $H$'를 곱하여 아치 표면에 연직으로 누르는 정수압 강도를 나타냅니다."
        },
        {
          title: "가설흙막이 수평지반반력계수(Temporary Retaining Wall Horizontal Subgrade Reaction Coefficient, $k_h$)",
          memorizationTip: "💡 **직관적 의미**: $k_{h0}$는 $30\\,\\text{cm}$ 직경의 표준 강체 원판으로 얻은 기초 반력 강성이며, 우측 항($(B_H/0.3)^{-3/4}$)은 실제 기초의 폭 $B_H$가 커짐에 따라 지반 변형 영향 범위가 넓어져 강성이 반비례하여 감소하는 '치수 효과(Size Effect)'를 보정해 줍니다."
        }
      ];

      loadedData = loadedData.map(q => {
        if (!q.memorizationTip) {
          const matched = defaultFormulasLocal.find(df => df.title === q.title || (q.title && df.title && (df.title.includes(q.title) || q.title.includes(df.title))));
          if (matched) {
            return { ...q, memorizationTip: matched.memorizationTip };
          }
        }
        return q;
      });
    }

    const cleaned = normalizeAndCompactifyFormulas(loadedData).map(healFormulaQuestionObject);
    latestFormulaQuestionsRef.current = cleaned;
    setFormulaQuestions(cleaned);

    setLoadingFormula(false);
    return cleaned;
  };


  const loadTheoryQuestions = async () => { return []; };


const loadAnswersheetQuestions = async () => {
    setLoadingAnswersheet(true);
    let loadedData = null;

    try {
      const res = await fetch(`${API_BASE}/api/session/answersheet?t=${Date.now()}`);
      if (res.ok) {
        const body = await res.json();
        if (body && body.data && Array.isArray(body.data.answersheetQuestions)) {
          loadedData = body.data.answersheetQuestions;
          console.log('[Sync] Loaded answersheet questions from database.');
        }
      }
    } catch (err) {
      console.warn('[Sync] Database answersheet loading failed:', err);
    }

    if (loadedData === null) {
      loadedData = [];
    }

    const cleaned = (loadedData || []).map(healQuizQuestionObject);
    // Auto-sort by answersheet_report_id in ascending order
    cleaned.sort((a, b) => (a.answersheet_report_id || 0) - (b.answersheet_report_id || 0));
    latestAnswersheetQuestionsRef.current = cleaned;
    setAnswersheetQuestions(cleaned);

    setLoadingAnswersheet(false);
    return loadedData;
  };

  const handleSaveAnswersheetQuestions = async (qs = answersheetQuestions, showToast = true) => {
    try {
      const healedQs = Array.isArray(qs) ? qs.map(healQuizQuestionObject) : qs;
      if (Array.isArray(healedQs)) {
        // Auto-sort by answersheet_report_id in ascending order
        healedQs.sort((a, b) => (a.answersheet_report_id || 0) - (b.answersheet_report_id || 0));
      }
      latestAnswersheetQuestionsRef.current = healedQs;
      setAnswersheetQuestions(healedQs);
      
      const res = await fetch(`${API_BASE}/api/session/answersheet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answersheetQuestions: healedQs })
      });

      if (!res.ok) {
        throw new Error('Database sync returned non-OK status');
      }

      if (showToast) {
        showNotification('답안지 리스트가 성공적으로 저장되었습니다!', 'success');
      }
    } catch (err) {
      console.warn('답안지 저장 실패:', err);
      if (showToast) {
        showNotification('서버 저장 실패: 저장에 실패했습니다.', 'error');
      }
    }
  };

  const handleUploadAnswersheetPdf = async (file) => {
    if (!file) return;
    const fileNameLower = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || fileNameLower.endsWith('.pdf');
    const isHtml = file.type === 'text/html' || fileNameLower.endsWith('.html') || fileNameLower.endsWith('.htm');
    
    if (!isPdf && !isHtml) {
      showNotification('PDF 또는 HTML 파일 형식만 업로드 가능합니다.', 'error');
      return;
    }

    setUploadingAnswersheetPdf(true);
    showNotification(`[${file.name}] 문서를 업로드하여 답안지에 추가 중...`, 'info');

    try {
      const formData = new FormData();
      formData.append('pdf', file);
      formData.append('fileNameUtf8', file.name);

      const res = await fetch(`${API_BASE}/api/session/answersheet/upload`, {
        method: 'POST',
        body: formData
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || '답안지 업로드 실패');
      }

      const data = await res.json();
      const theories = data.theories || [];
      if (theories.length === 0) {
        throw new Error('답안지 문항을 생성하지 못했습니다.');
      }

      const currentQs = await loadAnswersheetQuestions();
      const newItems = theories.map(t => ({
        title: t.title,
        concept: t.concept || '업로드된 원보고서입니다.',
        assumptions: t.assumptions || '',
        formula: t.formula || t.answer || '',
        answersheet_report_id: t.answersheet_report_id,
        pdf_name: t.pdf_name,
        category: t.category || (file.name.toLowerCase().match(/\.(png|jpg|jpeg|gif|webp)$/) ? '계산' : '일반')
      }));
      const updated = [...newItems, ...currentQs];
      latestAnswersheetQuestionsRef.current = updated;
      setAnswersheetQuestions(updated);
      handleSaveAnswersheetQuestions(updated, false);

      showNotification(`[${file.name}] 보고서가 성공적으로 답안지 탭에 연동 추가되었습니다!`, 'success');
    } finally {
      setUploadingAnswersheetPdf(false);
    }
  };

  const handleAnswersheetDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setAnswersheetDragActive(true);
    } else if (e.type === 'dragleave') {
      setAnswersheetDragActive(false);
    }
  };

  const handleAnswersheetDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setAnswersheetDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      const fileNameLower = file.name.toLowerCase();
      const isPdf = file.type === 'application/pdf' || fileNameLower.endsWith('.pdf');
      const isHtml = file.type === 'text/html' || fileNameLower.endsWith('.html') || fileNameLower.endsWith('.htm');
      if (isPdf || isHtml) {
        setAnswersheetFile(file);
        if (!answersheetUploadTitle.trim()) {
          const baseName = file.name.replace(/\.[^/.]+$/, "");
          setAnswersheetUploadTitle(baseName);
        }
      } else {
        showNotification('PDF 또는 HTML 파일 형식만 업로드 가능합니다.', 'error');
      }
    }
  };

  const handleAnswersheetFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const fileNameLower = file.name.toLowerCase();
      const isPdf = file.type === 'application/pdf' || fileNameLower.endsWith('.pdf');
      const isHtml = file.type === 'text/html' || fileNameLower.endsWith('.html') || fileNameLower.endsWith('.htm');
      if (isPdf || isHtml) {
        setAnswersheetFile(file);
        if (!answersheetUploadTitle.trim()) {
          const baseName = file.name.replace(/\.[^/.]+$/, "");
          setAnswersheetUploadTitle(baseName);
        }
      } else {
        showNotification('PDF 또는 HTML 파일 형식만 업로드 가능합니다.', 'error');
      }
    }
  };


const handleOpenAnswerSheet = async () => {
    setShowAnswerSheet(true);
    setShowExam(false);
    setShowFormulaExam(false);
    setShowTheoryExam(false);
    setAnswersheetMobileTab('list');
    requestAnimationFrame(() => {
      if (answersheetSplitContainerRef.current) answersheetSplitContainerRef.current.scrollLeft = 0;
    });

    await loadAnswersheetQuestions();

    requestAnimationFrame(() => {
      if (answersheetBodyRef.current) answersheetBodyRef.current.scrollTop = savedAnswersheetScroll.current;
    });
  };

  useEffect(() => {
    loadFormulaQuestions().catch(e => console.warn('서버 필수공식 사전로딩 실패:', e));
    loadFormulaTables().catch(e => console.warn('서버 필수암기 표 사전로딩 실패:', e));
    loadFormulaAcronyms().catch(e => console.warn('서버 필수암기 앞글자 사전로딩 실패:', e));
    loadFormulaOverviews().catch(e => console.warn('서버 필수암기 개요 사전로딩 실패:', e));
    loadFormulaImages().catch(e => console.warn('서버 필수암기 그림 사전로딩 실패:', e));
    loadTheoryQuestions().catch(e => console.warn('서버 이론유도 사전로딩 실패:', e));
  }, []);

  useEffect(() => {
    const bufferSelectId = (e) => {
      if (memoMountedRef.current) return;
      const id = e?.detail?.id;
      if (!id) return;
      const sid = String(id);
      const valid =
        formulaOverviews?.some(ov => String(ov.id) === sid) ||
        formulaTables?.some(t => String(t.id) === sid) ||
        formulaAcronyms?.some(ac => String(ac.id) === sid) ||
        formulaImages?.some(img => String(img.id) === sid);
      if (valid) pendingMemoSelectIdRef.current = id;
    };
    window.addEventListener('anti-memorization-select-id', bufferSelectId);
    return () => window.removeEventListener('anti-memorization-select-id', bufferSelectId);
  }, [formulaOverviews, formulaTables, formulaAcronyms, formulaImages]);

  // ── 필수공식 및 이론유도 오픈 상태 브라우저 새로고침 영구 유지 연동
  useEffect(() => {
    localStorage.setItem('anti_show_formula_exam', showFormulaExam ? 'true' : 'false');
  }, [showFormulaExam]);

  useEffect(() => {
    localStorage.setItem('anti_show_theory_exam', showTheoryExam ? 'true' : 'false');
  }, [showTheoryExam]);

  useEffect(() => {
    localStorage.setItem('anti_show_exam', showExam ? 'true' : 'false');
  }, [showExam]);

  useEffect(() => {
    localStorage.setItem('anti_show_answersheet', showAnswerSheet ? 'true' : 'false');
  }, [showAnswerSheet]);

  useEffect(() => {
    localStorage.setItem('anti_formula_revealed', JSON.stringify(formulaRevealed));
  }, [formulaRevealed]);

  useEffect(() => {
    localStorage.setItem('anti_theory_revealed', JSON.stringify(theoryRevealed));
  }, [theoryRevealed]);

  useEffect(() => {
    localStorage.setItem('anti_answersheet_revealed', JSON.stringify(answersheetRevealed));
  }, [answersheetRevealed]);

  useEffect(() => {
    localStorage.setItem('anti_formula_subtab', formulaSubTab);
  }, [formulaSubTab]);

  useEffect(() => {
    localStorage.setItem('anti_show_floating_memorization', showFloatingMemorization);
  }, [showFloatingMemorization]);

  useEffect(() => {
    localStorage.setItem('anti_show_floating_calculator', showFloatingCalculator);
  }, [showFloatingCalculator]);

  useEffect(() => {
    localStorage.setItem('anti_expanded_overview_ids', JSON.stringify(expandedOverviewIds));
  }, [expandedOverviewIds]);

  useEffect(() => {
    localStorage.setItem('anti_expanded_table_ids', JSON.stringify(expandedTableIds));
  }, [expandedTableIds]);

  useEffect(() => {
    localStorage.setItem('anti_locked_table_ids', JSON.stringify(lockedTableIds));
  }, [lockedTableIds]);

  useEffect(() => {
    localStorage.setItem('anti_locked_acronym_ids', JSON.stringify(lockedAcronymIds));
  }, [lockedAcronymIds]);

  useEffect(() => {
    localStorage.setItem('anti_locked_overview_ids', JSON.stringify(lockedOverviewIds));
  }, [lockedOverviewIds]);


const handleOpenFormulaExam = async () => {
    setShowFormulaExam(true);
    setFormulaMobileTab('list');
    requestAnimationFrame(() => {
      if (formulaSplitContainerRef.current) formulaSplitContainerRef.current.scrollLeft = 0;
    });
    
    // Always load the latest synced data from database to ensure multi-device sync
    const latest = await loadFormulaQuestions();
    loadFormulaImages().catch(e => console.warn('서버 필수암기 그림 로딩 실패:', e));
    
    requestAnimationFrame(() => {
      if (formulaBodyRef.current) formulaBodyRef.current.scrollTop = savedFormulaScroll.current;
    });
  };

  const handleScrollFormula = (direction) => {
    if (!formulaBodyRef.current) return;
    const cards = formulaBodyRef.current.querySelectorAll('.formula-card-item');
    if (cards.length === 0) return;

    const containerTop = formulaBodyRef.current.getBoundingClientRect().top;
    
    let currentIndex = 0;
    let minDiff = Infinity;
    
    cards.forEach((card, idx) => {
      const rect = card.getBoundingClientRect();
      const diff = Math.abs(rect.top - containerTop - 10);
      if (diff < minDiff) {
        minDiff = diff;
        currentIndex = idx;
      }
    });

    let targetIndex = currentIndex;
    if (direction === 'down') {
      targetIndex = Math.min(currentIndex + 1, cards.length - 1);
    } else if (direction === 'up') {
      targetIndex = Math.max(currentIndex - 1, 0);
    }

    const targetCard = cards[targetIndex];
    if (targetCard) {
      targetCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };


  // 정답확인 클릭 시 카드가 스크롤 영역 상단에 부드럽게 안착되도록 돕는 헬퍼 함수
  const scrollToFormulaCard = (idx) => {
    setTimeout(() => {
      const cardEl = document.getElementById(`formula-card-${idx}`);
      if (cardEl && formulaBodyRef.current) {
        const container = formulaBodyRef.current;
        const offsetTop = cardEl.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop - 16;
        container.scrollTo({ top: offsetTop, behavior: 'smooth' });
      }
    }, 120);
  };


  // 실시간 튜터 대화에서 공식 마이닝 및 필수공식 리스트 추가 함수

  // 특정 큰 수식 블록 우측에서 개별 추가 시 지능적 마이닝 처리 함수
  const handleAddSpecificFormula = (mathContent, fullText) => {
    if (!mathContent || !fullText) return;

    const lines = fullText.split('\n').map(l => l.trim()).filter(Boolean);
    
    // 이 수식이 위치한 line index 찾기
    let targetMathLineIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes(mathContent)) {
        targetMathLineIdx = i;
        break;
      }
    }

    // 1. Title 마이닝 (수식 윗방향으로 헤더나 의미 있는 구절 탐색)
    let title = "실시간 추출 공식";
    if (targetMathLineIdx !== -1) {
      for (let i = targetMathLineIdx - 1; i >= 0; i--) {
        const line = lines[i];
        const cleanLine = line.replace(/^(#+\s*|\*+\s*)/, '').replace(/\*+$/, '').trim();
        // markdown header 거나, 짧고 강렬한 구절(3~35자) 이면서 수식이 들어있지 않은 줄
        if (cleanLine && cleanLine.length >= 3 && cleanLine.length <= 35 && !cleanLine.includes('$') && !cleanLine.includes(':')) {
          title = cleanLine;
          break;
        }
      }
    }

    // Title 기본 예외 처리 및 정리 (수식 기호 기반 보완)
    if (title === "실시간 추출 공식" || title.length > 40) {
      if (mathContent.includes('Z =') || mathContent.includes('Z=')) {
        title = "투수계수 가설검정 Z통계량";
      } else if (mathContent.includes('k =') || mathContent.includes('k=')) {
        title = "Darcy 투수계수 산정식";
      }
    }

    // 2. formula (LaTeX 대표 수식 + 바로 아래 기호설명 병합)
    let formula = `$$${mathContent}$$`;
    const definitionLines = [];
    
    if (targetMathLineIdx !== -1) {
      // 수식 바로 아래 줄부터 기호 정의가 나오는지 순방향 탐색 (최대 4줄 검사)
      for (let i = targetMathLineIdx + 1; i < Math.min(lines.length, targetMathLineIdx + 5); i++) {
        const line = lines[i];
        if (line.startsWith('여기서') || line.startsWith('-') || line.startsWith('*') || line.includes('는') || line.includes('은')) {
          definitionLines.push(line);
        } else {
          break;
        }
      }
    }

    if (definitionLines.length > 0) {
      formula += "\n\n" + definitionLines.join('\n');
    }

    // 3. concept (수식 이전 줄들 중 설명글 탐색)
    let concept = "실시간 공식 튜터링 대화에서 개별 추출된 전공 공식입니다.";
    if (targetMathLineIdx !== -1) {
      for (let i = targetMathLineIdx - 1; i >= 0; i--) {
        const line = lines[i];
        const cleanLine = line.replace(/^(#+\s*|\*+\s*)/, '').replace(/\*+$/, '').trim();
        if (
          cleanLine &&
          cleanLine.length > 10 &&
          !cleanLine.includes('$') &&
          !cleanLine.includes(':') &&
          !cleanLine.startsWith('-') &&
          !cleanLine.startsWith('*') &&
          cleanLine !== title
        ) {
          concept = cleanLine;
          break;
        }
      }
    }

    // 4. Question 합성
    const question = title;

    // 5. initialFormula 정의 (실시간 AI 로딩 인디케이터 부착)
    const initialFormula = formula + "\n\n⏳ 각 변수/상수의 상세 의미를 AI가 분석하고 있습니다...";

    const newFormula = {
      id: `f-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`, // 실시간 비동기 매칭용 고유 ID
      title,
      question,
      concept,
      formula: initialFormula
    };

    setFormulaQuestions(prev => {
      const updated = [newFormula, ...prev].map(healFormulaQuestionObject);
      handleSaveFormulaQuestions(updated, false);
      return updated;
    });

    setFormulaAddedTarget({ title });

    // 6. 백그라운드 AI 정밀 공식 작명 및 변수/상수 해설 API 비동기 가동
    fetch(`${API_BASE}/api/formula/suggest-title`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mathContent, fullText })
    })
      .then(res => {
        if (!res.ok) {
          throw new Error(`HTTP error! status: ${res.status}`);
        }
        return res.json();
      })
      .then(data => {
        if (data && data.error) {
          throw new Error(data.error);
        }
        if (data && data.title) {
          const suggestedTitle = data.title;
          const suggestedConcept = data.concept;
          const suggestedStructure = data.structure;
          setFormulaQuestions(prev => {
            const updated = prev.map(f => {
              if (f.id === newFormula.id) {
                return {
                  ...f,
                  title: suggestedTitle,
                  question: suggestedTitle,
                  concept: suggestedConcept || f.concept,
                  formula: `$$${mathContent}$$` + (suggestedStructure ? "\n\n" + suggestedStructure : ""),
                  structure: suggestedStructure || f.structure,
                  memorizationTip: data.memorizationTip || f.memorizationTip
                };
              }
              return f;
            }).map(healFormulaQuestionObject);
            handleSaveFormulaQuestions(updated, false);
            return updated;
          });
          showNotification(`[${suggestedTitle}] 공식과 변수 해설이 AI 추천 분석을 거쳐 정밀 업데이트되었습니다!`, 'success');
        } else {
          throw new Error('API returned empty title');
        }
      })
      .catch(err => {
        console.warn('AI 타이틀 추천 반영 실패 (로컬 기본값 보존):', err);
        setFormulaQuestions(prev => {
          const updated = prev.map(f => {
            if (f.id === newFormula.id) {
              return {
                ...f,
                formula: `$$${mathContent}$$`,
                structure: ''
              };
            }
            return f;
          }).map(healFormulaQuestionObject);
          handleSaveFormulaQuestions(updated, false);
          return updated;
        });
      });
  };

  window.__handleAddSpecificFormula = handleAddSpecificFormula;

  // 필수공식 개별 리프레쉬 (AI 분석 재요청 및 갱신)
  const handleRefreshFormula = (idx) => {
    if (idx === null || idx === undefined) return;
    const q = formulaQuestions[idx];
    if (!q) return;

    // 수식 본문 내 LaTeX 추출
    let mathContent = "";
    const match = q.formula.match(/\$\$(.*?)\$\$/s);
    if (match) {
      mathContent = match[1].trim();
    } else {
      mathContent = q.formula.replace(/^\$\$|\$\$$/g, '').trim();
    }

    setRefreshingFormulaIdx(idx);
    showNotification(`[${q.title || `Q${idx + 1}`}] 공식을 AI가 정밀 분석하여 재생성하고 있습니다...`);

    const progressId = `formula_ref_${Date.now()}`;
    const newRecord = {
      id: progressId,
      taskName: 'AI 공식 재분석',
      topicTitle: q.title || `Q${idx + 1}`,
      startTime: new Date().toISOString(),
      endTime: null,
      status: 'running',
      modelName: getStageModel('tutor'),
      percent: 30,
      timeline: [
        '준비 중...',
        '1단계: 수식 데이터 및 LaTeX 구문 분석 완료',
        '2단계: Gemini API 호출하여 공식명, 핵심개념, 기호정의 분석 중...'
      ],
      validationLogs: []
    };
    setAiHistory(prev => {
      const updated = [newRecord, ...prev].slice(0, 50);
      localStorage.setItem('anti_ai_history', JSON.stringify(updated));
      return updated;
    });

    fetch(`${API_BASE}/api/formula/suggest-title`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mathContent,
        fullText: `${q.concept || ''}\n${q.formula || ''}`
      })
    })
      .then(res => {
        if (!res.ok) {
          throw new Error(`HTTP error! status: ${res.status}`);
        }
        return res.json();
      })
      .then(data => {
        if (data && data.error) {
          throw new Error(data.error);
        }
        if (data && data.title) {
          const suggestedTitle = data.title;
          const suggestedConcept = data.concept;
          const suggestedStructure = data.structure;
          setFormulaQuestions(prev => {
            const updated = prev.map((f, i) => {
              if (i === idx) {
                return {
                  ...f,
                  title: suggestedTitle,
                  question: suggestedTitle,
                  concept: suggestedConcept || f.concept,
                  formula: `$$${mathContent}$$` + (suggestedStructure ? "\n\n" + suggestedStructure : ""),
                  structure: suggestedStructure || f.structure,
                  memorizationTip: data.memorizationTip || f.memorizationTip
                };
              }
              return f;
            }).map(healFormulaQuestionObject);
            latestFormulaQuestionsRef.current = updated;
            handleSaveFormulaQuestions(updated, false);
            return updated;
          });

          setAiHistory(prev => {
            const updated = prev.map(item => {
              if (item.id === progressId) {
                return {
                  ...item,
                  status: 'success',
                  endTime: new Date().toISOString(),
                  percent: 100,
                  modelName: data.modelName || item.modelName,
                  timeline: [
                    ...item.timeline,
                    '3단계: AI 추천 제목, 핵심개념, 기호정의 분석 성공',
                    '4단계: 공식 카드 데이터 갱신 완료!'
                  ]
                };
              }
              return item;
            });
            localStorage.setItem('anti_ai_history', JSON.stringify(updated));
            return updated;
          });

          showNotification(`[${suggestedTitle}] 공식의 제목, 핵심개념, 기호정의 분석 갱신이 완료되었습니다!`, 'success');
        } else {
          throw new Error('API returned empty title');
        }
      })
      .catch(err => {
        console.warn('공식 리프레쉬 AI 추천 반영 실패:', err);

        setAiHistory(prev => {
          const updated = prev.map(item => {
            if (item.id === progressId) {
              return {
                ...item,
                status: 'failure',
                endTime: new Date().toISOString(),
                percent: 100,
                timeline: [
                  ...item.timeline,
                  `오류 발생: ${err.message || 'AI 분석 호출 실패'}`
                ]
              };
            }
            return item;
          });
          localStorage.setItem('anti_ai_history', JSON.stringify(updated));
          return updated;
        });

        showNotification('AI 재분석 호출 중 오류가 발생했습니다.', 'error');
      })
      .finally(() => {
        setRefreshingFormulaIdx(null);
      });
  };

  // 필수공식 개별 AI 조정 (사용자 의견 반영 재작성)

  // 필수공식 이론유도 질문 (실시간 튜터 연동)

  // Formula AI Tutor handlers
  const handleFormulaSelect = (idx) => {
    setSelectedFormulaIdx(idx);
  };

  const handleGenerateFormulaProblem = async (idx) => {
    if (idx === -1) return;
    setSelectedFormulaIdx(idx);
    setFormulaMobileTab('tutor');
    
    // Explicitly set loading state for the specific index to prevent state races
    const topicKey = selectedTopic?.id || 'default';
    const chatKey = `anti_formula_chat_history_${topicKey}_${idx}`;
    const initialHistory = [{ role: 'model', text: '📝 문제를 생성 중입니다... 잠시만 기다려주세요.' }];
    localStorage.setItem(chatKey, JSON.stringify(initialHistory));
    setFormulaChatHistory(initialHistory);
    
    setIsFormulaChatLoading(true);

    const selected = formulaQuestions[idx];
    if (!selected) {
      setIsFormulaChatLoading(false);
      return;
    }

    const progressId = 'tutor_' + Math.random().toString(36).substring(2, 9);
    startProgressPolling(progressId);

    const promptText = `[수험생이 선택하여 문제를 출제받고자 하는 공식 정보: 공식명 - ${selected.title || ''}, 공식 - ${selected.formula || ''}, 주요 개념 - ${selected.concept || ''}]

위 공식을 활용하여 풀 수 있는 정량적(수치 계산이 포함된) 주관식 문제를 하나 출제해주세요.
반드시 다음 지침을 준수해야 합니다:
1. 계산에 필요한 조건과 수치(예: 탄성계수 E = 200 GPa, 포아송비 v = 0.3 등)를 구체적이고 명확하게 제시하세요.
2. 처음 출제하는 답변에는 절대 정답 수치나 풀이 과정(해설)을 함께 적지 마세요. 사용자가 직접 주관식 답안을 계산하여 입력하고 피드백을 받을 수 있도록 오직 문제 내용과 질문만 제공해야 합니다.
3. 사용자가 주관식 답안을 입력할 수 있도록 "답안을 댓글(채팅)창에 주관식으로 입력해 주세요."와 같은 안내를 덧붙여 주세요.
4. 친절하고 전문적인 AI 공학 튜터의 톤앤매너로 출제해주세요.`;

    try {
      const data = await safeFetchJson(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preferredModel: getStageModel('tutor'),
          history: [],
          message: promptText,
          image: null,
          progressId
        })
      });
      
      stopProgressPolling('공식 문제 생성이 완료되었습니다!', 100);
      const newHistory = [{ role: 'model', text: data.text }];
      localStorage.setItem(chatKey, JSON.stringify(newHistory));
      setFormulaChatHistory(newHistory);
    } catch (err) {
      stopProgressPolling('공식 문제 생성 실패', 100, false);
      const newHistory = [{ role: 'model', text: `문제를 출제하는 중 오류가 발생했습니다: ${err.message}` }];
      localStorage.setItem(chatKey, JSON.stringify(newHistory));
      setFormulaChatHistory(newHistory);
    } finally {
      setIsFormulaChatLoading(false);
      requestAnimationFrame(() => {
        if (formulaChatBodyRef.current) {
          formulaChatBodyRef.current.scrollTop = formulaChatBodyRef.current.scrollHeight;
        }
      });
    }
  };

  const handleSendFormulaChatMessage = async (e, customMessage, targetFormulaIdx = selectedFormulaIdx) => {
    if (e) e.preventDefault();
    const userMessage = (typeof customMessage === 'string' ? customMessage : formulaChatInput).trim();
    if (isFormulaChatLoading || !userMessage) return;
    
    const currentAttachedImage = formulaAttachedImage;
    if (typeof customMessage !== 'string') {
      setFormulaChatInput('');
      setFormulaAttachedImage(null);
      if (e && e.target) {
        const textarea = e.target.querySelector?.('textarea') || (e.target.tagName === 'TEXTAREA' ? e.target : null);
        if (textarea) {
          textarea.style.height = 'auto';
        }
      }
    }
    
    const updatedHistory = [...formulaChatHistory, { role: 'user', text: userMessage, image: currentAttachedImage }];
    saveFormulaChatHistory(updatedHistory);
    setIsFormulaChatLoading(true);
    
    requestAnimationFrame(() => {
      if (formulaChatBodyRef.current) {
        formulaChatBodyRef.current.scrollTop = formulaChatBodyRef.current.scrollHeight;
      }
    });
    
    let promptText = userMessage;
    if (targetFormulaIdx !== -1) {
      const selected = formulaQuestions[targetFormulaIdx];
      if (selected) {
        promptText = `[수험생이 선택하여 논의 중인 공식 정보: 공식명 - ${selected.title || ''}, 공식 - ${selected.formula || ''}, 주요 개념 - ${selected.concept || ''}]\n\n질문: ${userMessage}`;
      }
    }
    
    const progressId = 'tutor_' + Math.random().toString(36).substring(2, 9);
    startProgressPolling(progressId, userMessage);

    try {
      const data = await safeFetchJson(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          history: formulaChatHistory.map(h => ({ 
            role: h.role, 
            text: h.text,
            image: h.image ? { mimeType: h.image.mimeType, data: h.image.data } : null
          })),
          message: promptText,
          image: currentAttachedImage ? { mimeType: currentAttachedImage.mimeType, data: currentAttachedImage.data } : null,
          preferredModel: getStageModel('tutor'),
          progressId
        })
      });
      stopProgressPolling('답변 생성이 완료되었습니다!', 100, true, data);
      saveFormulaChatHistory(prev => [...prev, { role: 'model', text: data.text }]);
    } catch (err) {
      stopProgressPolling('답변 생성 실패', 100, false);
      saveFormulaChatHistory(prev => [...prev, { role: 'model', text: `오류가 발생했습니다: ${err.message}` }]);
    } finally {
      setIsFormulaChatLoading(false);
      setTimeout(() => {
        scrollToLastTutorResponse(formulaChatBodyRef.current);
      }, 100);
    }
  };

  const handleDeriveFormula = (idx) => {
    handleFormulaSelect(idx);
    setFormulaMobileTab('tutor');
    
    const targetFormula = formulaQuestions[idx];
    if (targetFormula) {
      const derivePrompt = `이 공식(${targetFormula.formula || ''})의 유도과정을 자세히 설명해 주세요.`;
      handleSendFormulaChatMessage(null, derivePrompt, idx);
    }
  };

  // View full report text

  // Toggle reveal state for specific question index

  // Drag and Drop File Handlers


const getCategoryBadgeText = (category, pdfName, title, keywords) => {
    const extractTopicNumber = (str) => {
      if (!str) return '';
      // Check if it matches a pattern like "1-1 - Text" or "01-02 - Text"
      const match = str.match(/([a-zA-Z0-9_-]+)\s*-\s*(.+)/);
      if (match) {
        const val = match[1].trim();
        if (/^[A-Z]?\d+([-\.]\d+)*[a-z]?$/i.test(val)) return val;
      }
      // Check if it is a plain topic number like "1-1", "01-02", "1"
      const trimmed = str.trim();
      if (/^[A-Z]?\d+([-\.]\d+)*[a-z]?$/i.test(trimmed)) {
        return trimmed;
      }
      return '';
    };

    let aa = extractTopicNumber(pdfName) || extractTopicNumber(keywords) || extractTopicNumber(title);
    if (aa) {
      return `${category} (${aa})`;
    }
    return category;
  };

  // Helper colors for spaced repetition rounds
  const getRoundBadgeStyle = (round) => {
    switch (round) {
      case 1: return 'bg-violet-950/60 text-violet-300 border border-violet-500/30';
      case 2: return 'bg-indigo-950/60 text-indigo-300 border border-indigo-500/30';
      case 3: return 'bg-blue-950/60 text-blue-300 border border-blue-500/30';
      case 4: return 'bg-amber-950/60 text-amber-300 border border-amber-500/30';
      case 5: return 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/30';
      case 6: return 'bg-rose-950/60 text-rose-300 border border-rose-500/30';
      default: return 'bg-slate-900 text-slate-300';
    }
  };

  // Completion calculation for header stats
  const totalCompletedCount = Array.isArray(allTopics) 
    ? allTopics.reduce((acc, topic) => {
        if (!topic) return acc;
        const completedForTopic = topic.schedules?.filter(s => s && s.status === 'completed' && s.review_round !== 99).length || 0;
        return acc + completedForTopic;
      }, 0)
    : 0;
  const totalScheduleCount = Array.isArray(allTopics) ? allTopics.length * 6 : 0;
  const overallProgressPercent = totalScheduleCount > 0 ? Math.round((totalCompletedCount / totalScheduleCount) * 100) : 0;
  const isModalOpen = !!(selectedTopic || showExam || showFormulaExam || showTheoryExam);

  // ── Restore active modal data on mount after all functions are defined
  useEffect(() => {
    const restoreActiveSession = async () => {
      try {
        setRestoringReviewSession(true); // Ensure sync is locked during restoration
        const saved = localStorage.getItem('anti_app_state');
        if (saved) {
          const s = JSON.parse(saved);
          if (s.selectedTopic) {
            let topicId = s.selectedTopic.id;
            if (typeof topicId === "string" && topicId.startsWith("mixed_") && topicId.includes("_sess_")) {
              topicId = topicId.split("_sess_")[0];
              s.selectedTopic.id = topicId;
            }
            let scheduleId = s.selectedTopic.schedule_id || "";
            if (typeof scheduleId === "string" && scheduleId.startsWith("mixed_") && scheduleId.includes("_sess_")) {
              scheduleId = scheduleId.split("_sess_")[0];
              s.selectedTopic.schedule_id = scheduleId;
            }

            console.log('[Mount Restore] Querying active review session from server for topic:', s.selectedTopic.title);
            const isMixed = topicId && typeof topicId === 'string' && topicId.startsWith('mixed_');
            const canonicalSid = isMixed 
              ? `sess_${topicId}` 
              : getOrCreateSessionId(topicId, scheduleId, s.selectedTopic?.review_round);
            const activeSid = canonicalSid;
            const resolvedSid = canonicalSid;
            
            let resData = null;
            try {
              const res = await fetch(`${API_BASE}/api/session/review?topicId=${topicId}&scheduleId=${scheduleId || ''}&sessionId=${canonicalSid}`);
              if (res.ok) {
                resData = await res.json();
              }
            } catch (e) {
              console.warn('[Mount Restore] Server review session query failed (Network/500), relying on local cache fallback:', e);
            }

            let restoreSuccess = false;

            // 1. If server session exists, restore from server (database takes absolute priority)
            const minLen = isMixed ? 11 : 1;
            if (resData && resData.success && resData.data && resData.data.questions && resData.data.questions.length >= minLen) {
              const server = resData.data;
              console.log('[Mount Restore] Server review session found. Syncing latest state from DB.');
              updateSyncTime(new Date());
              updateNeonSyncTime(new Date());
              
              setSelectedTopic(s.selectedTopic);
              setReviewSessionId(server.sessionId || canonicalSid);

              savedQuizScroll.current = server.savedQuizScroll || 0;
              setAiQuestions(server.questions.map(q => healQuizQuestionObject({ ...q, category: s.selectedTopic.category })));
              setSelectedAnswers(server.selectedAnswers || {});
              setRevealedQuestions(server.revealedQuestions || {});
              setTableAnswers(server.tableAnswers || {});
              setTableGradingResults(server.tableGradingResults || {});
              setTutorAnswers(server.tutorAnswers || {});
              setTutorInputText(server.tutorInputText || {});
              setChatHistory(server.chatHistory || []);

              lastSyncStateRef.current = {
                selectedAnswers: server.selectedAnswers || {},
                revealedQuestions: server.revealedQuestions || {},
                tableAnswers: server.tableAnswers || {},
                tableGradingResults: server.tableGradingResults || {},
                tutorAnswers: server.tutorAnswers || {},
                tutorInputText: server.tutorInputText || {},
                chatHistory: server.chatHistory || []
              };
              
              setLoadingAI(false);
              setRestoringReviewSession(false);
              restoreSuccess = true;
            }

            // 3. Fallback: If no server session and no local cache, generate new session
            if (!restoreSuccess) {
              console.log('[Mount Restore] No local cache and no server review session found. Generating via handleOpenAIQuestions...');
              await handleOpenAIQuestions(
                s.selectedTopic.id, 
                s.selectedTopic.title, 
                s.selectedTopic.keywords, 
                s.selectedTopic.pdf_name, 
                s.selectedTopic.mode || 'ai', 
                s.selectedTopic.schedule_id, 
                s.selectedTopic.review_round, 
                s.selectedTopic.isBonus,
                false,
                s.selectedTopic.category,
                true
              );
              setRestoringReviewSession(false);
            }
          } else {
            setRestoringReviewSession(false);
          }
        } else {
          setRestoringReviewSession(false);
        }
      } catch (err) {
        console.error('[Mount Restore] Critical error during session restoration:', err);
        setRestoringReviewSession(false);
      }
    };

    restoreActiveSession();

    // Unconditionally load answersheet questions on mount to prevent state desync and subsequent data loss
    loadAnswersheetQuestions().catch(e => console.warn('[Mount Restore] Failed to load answersheet:', e));
  }, []);

  const toggleDesktopNav = useCallback(() => {
    if (isTabletScreen) {
      setTabletNavHidden(prev => {
        const nextHidden = !prev;
        const nextOpen = !nextHidden;
        setDesktopNavOpen(nextOpen);
        try {
          localStorage.setItem('anti_desktop_nav_open', String(nextOpen));
        } catch (e) {} // anti-lens: ok storage access fallback
        return nextHidden;
      });
    } else {
      setDesktopNavOpen(prev => {
        const nextOpen = !prev;
        setTabletNavHidden(!nextOpen);
        try {
          localStorage.setItem('anti_desktop_nav_open', String(nextOpen));
        } catch (e) {} // anti-lens: ok storage access fallback
        return nextOpen;
      });
    }
  }, [isTabletScreen]);

  if (!isPinVerified) {
    return (
      <div className="fixed inset-0 z-[9999999] flex flex-col items-center justify-center bg-slateCustom-950 text-slate-100 p-4 font-sans select-none">
        <style>{`
          @keyframes shake {
            0%, 100% { transform: translateX(0); }
            10%, 30%, 50%, 70%, 90% { transform: translateX(-6px); }
            20%, 40%, 60%, 80% { transform: translateX(6px); }
          }
          .animate-shake {
            animation: shake 0.5s ease-in-out;
          }
        `}</style>

        {/* Toast Notification */}
        {notification && (
          <div className={`fixed top-6 right-6 z-50 flex items-center gap-3 px-6 py-4 rounded-xl shadow-2xl transition-all duration-300 transform scale-100 ${
            notification.type === 'error' 
              ? 'bg-rose-950/90 text-rose-200 border border-rose-500/50' 
              : 'bg-emerald-950/90 text-emerald-200 border border-emerald-500/50'
          }`}>
            {notification.type === 'error' ? <Info size={20} /> : <CheckCircle size={20} />}
            <span className="text-sm font-semibold">{notification.message}</span>
          </div>
        )}

        <div className={`w-full max-w-[360px] bg-slateCustom-900 border border-white/20 rounded-3xl p-8 shadow-2xl flex flex-col items-center space-y-6 text-center transition-all ${isPinInputShaking ? 'animate-shake' : ''}`}>
          
          <div className="p-4 bg-violet-500/10 text-violet-400 rounded-2xl">
            <Lock size={36} className="text-violet-500 animate-pulse" />
          </div>

          <div className="space-y-1">
            <h2 className="text-lg font-black text-white">Spaced Repetition System</h2>
            <p className="text-xs text-slate-400 font-semibold">웹 시스템 진입을 위해 PIN 코드를 입력하십시오.</p>
          </div>

          <form onSubmit={handleVerifyPin} className="w-full space-y-4">
            <div className="space-y-2">
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="PIN CODE"
                className="w-full text-center bg-slate-950/60 border border-slate-800 focus:border-violet-500 rounded-2xl px-4 py-3 text-sm text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-violet-500 transition-all font-mono font-bold tracking-widest"
                disabled={isPinVerifying}
                autoFocus
              />
              {pinError && (
                <p className="text-[10px] text-rose-400 font-bold leading-normal">{pinError}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={isPinVerifying}
              className="w-full py-3 bg-violet-600 hover:bg-violet-500 text-white rounded-2xl text-xs font-bold transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 shadow-md shadow-violet-950/40"
            >
              {isPinVerifying ? (
                <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <span>진입하기 🔓</span>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  reviewActionsRef.current = {
    gradeAcronymQuestion,
    gradeTableQuestion,
    gradeSingleTableCell,
    gradeSingleAcronymCell,
    handleSendChat,
    handleImageAttachment,
    handlePasteImage,
    gradingLoading,
  };

  const isAnyFullScreenModalOpen = !!(selectedTopic || showExam || showFormulaExam || showTheoryExam || showAnswerSheet);
  const isFloatingOverlayVisible = !!(showFormulaExam || showAnswerSheet || selectedTopic !== null || showExam);
  const isFloatingCalcOpen = showFloatingCalculator && isFloatingOverlayVisible;
  const isFloatingMemoOpen = showFloatingMemorization && isFloatingOverlayVisible;
  if (isFloatingCalcOpen) hasOpenedCalcRef.current = true;
  if (isFloatingMemoOpen) hasOpenedMemorizationRef.current = true;

  const isDesktopNavOpen = isTabletScreen
    ? !tabletNavHidden
    : desktopNavOpen;

  return (
    <div className="min-h-screen bg-slateCustom-950 pb-16 flex flex-col justify-start w-full max-w-full overflow-x-hidden">

      {(showLockscreenQuiz || isLockscreenPoolModalOpen || selectedPoolQuestion) && (
        <ChunkErrorBoundary
          fullScreen={Boolean(showLockscreenQuiz)}
          onClose={() => {
            setShowLockscreenQuiz(false);
            showLockscreenQuizRef.current = false;
            setIsLockscreenPoolModalOpen(false);
            setSelectedPoolQuestion(null);
          }}
        >
          <React.Suspense fallback={showLockscreenQuiz ? LOCKSCREEN_FALLBACK : null}>
            <LockscreenOverlays
              cleanSuggestedModelAnswer={cleanSuggestedModelAnswer}
              fetchLockscreenPool={fetchLockscreenPool}
              fetchLockscreenQuestion={fetchLockscreenQuestion}
              generatingSlideTopicIds={generatingSlideTopicIds}
              getLockscreenAnswersMap={getLockscreenAnswersMap}
              getLockscreenQuestionKey={getLockscreenQuestionKey}
              handleGradeLockscreenAnswer={handleGradeLockscreenAnswer}
              handleNextLockscreenQuestion={handleNextLockscreenQuestion}
              handleOpenLockscreenHint={handleOpenLockscreenHint}
              handleOpenQuestionPreview={handleOpenQuestionPreview}
              handleOpenTopicSlides={handleOpenTopicSlides}
              handlePrevLockscreenQuestion={handlePrevLockscreenQuestion}
              handleSelectRecentQuestion={handleSelectRecentQuestion}
              handleUnlockLockscreen={handleUnlockLockscreen}
              hasLockscreenSlide={hasLockscreenSlide}
              isLoadingPool={isLoadingPool}
              isLockscreenPoolModalOpen={isLockscreenPoolModalOpen}
              katexLoaded={katexLoaded}
              lockscreenGradingLoading={lockscreenGradingLoading}
              lockscreenGradingResult={lockscreenGradingResult}
              lockscreenHint={lockscreenHint}
              lockscreenHintLoading={lockscreenHintLoading}
              lockscreenHistory={lockscreenHistory}
              lockscreenHistoryIndex={lockscreenHistoryIndex}
              lockscreenLoading={lockscreenLoading}
              lockscreenPool={lockscreenPool}
              lockscreenQuestion={lockscreenQuestion}
              lockscreenScrollRef={lockscreenScrollRef}
              lockscreenUserAnswer={lockscreenUserAnswer}
              realTimeTutorInputRef={realTimeTutorInputRef}
              requestOpenRealTimeTutor={requestOpenRealTimeTutor}
              recentLockscreenDropdownRef={recentLockscreenDropdownRef}
              recentLockscreenQuestions={recentLockscreenQuestions}
              renderCardTutorChat={renderCardTutorChat}
              resolveTopicInfo={resolveTopicInfo}
              saveLockscreenAnswerForQuestion={saveLockscreenAnswerForQuestion}
              selectedPoolQuestion={selectedPoolQuestion}
              setIsLockscreenPoolModalOpen={setIsLockscreenPoolModalOpen}
              setIsRealTimeTutorOpen={setIsRealTimeTutorOpen}
              setLockscreenGradingResult={setLockscreenGradingResult}
              setLockscreenHint={setLockscreenHint}
              setLockscreenLoading={setLockscreenLoading}
              setLockscreenUserAnswer={setLockscreenUserAnswer}
              setSelectedPoolQuestion={setSelectedPoolQuestion}
              setShowLockscreenHint={setShowLockscreenHint}
              setShowLockscreenQuiz={setShowLockscreenQuiz}
              setShowRecentLockscreenDropdown={setShowRecentLockscreenDropdown}
              showLockscreenHint={showLockscreenHint}
              showLockscreenQuiz={showLockscreenQuiz}
              showLockscreenQuizRef={showLockscreenQuizRef}
              showRecentLockscreenDropdown={showRecentLockscreenDropdown}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}
      {/* Mobile Mock Status Bar on Main Page */}
      
      {/* Toast Notification */}
      {notification && (
        <div className={`fixed top-6 right-6 z-50 flex items-center gap-3 px-6 py-4 rounded-xl shadow-2xl transition-all duration-300 transform scale-100 ${
          notification.type === 'error' 
            ? 'bg-rose-950/90 text-rose-200 border border-rose-500/50' 
            : 'bg-emerald-950/90 text-emerald-200 border border-emerald-500/50'
        }`}>
          {notification.type === 'error' ? <Info size={20} /> : <CheckCircle size={20} />}
          <span className="text-sm font-semibold">{notification.message}</span>
        </div>
      )}

      {/* Floating AI Progress Popup (Hidden on Mobile View) */}
      {showAiProgress && isDesktop && (() => {
        const pid = activeProgressIdRef.current || '';
        const taskLabel = pid.startsWith('grade_') || pid.startsWith('grade_cell_') || pid.startsWith('grade_acronym')
          ? '채점'
          : pid.startsWith('gen_') || pid.startsWith('ref_') || pid.startsWith('recreate_')
          ? '문제 생성'
          : pid.startsWith('exp_')
          ? '해설 생성'
          : pid.startsWith('hint_')
          ? '힌트 생성'
          : pid.startsWith('tutor_') || pid.startsWith('guide_')
          ? 'AI 튜터'
          : pid.startsWith('exam_')
          ? '종합평가'
          : 'AI 분석';
        const taskColor = taskLabel === '채점'
          ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
          : taskLabel === '문제 생성' || taskLabel === '종합평가'
          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
          : taskLabel === 'AI 튜터'
          ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30'
          : 'bg-violet-500/20 text-violet-300 border-violet-500/30';
        const statusVerb = taskLabel === '채점' ? '채점 중' : taskLabel === 'AI 튜터' ? '응답 중' : '생성 중';
        return (
          <div className="fixed bottom-6 right-6 z-[9999] max-w-sm w-[90vw] sm:w-96 rounded-2xl bg-slate-950/90 border border-violet-500/40 p-4 shadow-2xl shadow-violet-950/50 flex flex-col gap-3 backdrop-blur-xl animate-fade-in-up">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-violet-950 border border-violet-500/20 text-violet-400 rounded-xl flex items-center justify-center">
                <svg className="animate-spin h-5 w-5 text-violet-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <p className="text-[10px] font-black text-violet-400 uppercase tracking-widest">AI TASK PROGRESS</p>
                  <span className={`px-1.5 py-0.5 text-[9px] font-black rounded border ${taskColor}`}>{taskLabel}</span>
                </div>
                <h5 className="text-xs font-extrabold text-white truncate" title={aiProgressMessage}>
                  {aiProgressMessage || '준비 중...'}
                </h5>
              </div>
              <div className="flex items-center gap-2 text-right shrink-0">
                <span className="text-xs font-black text-violet-400">{aiProgressPercent}%</span>
                <button
                  type="button"
                  onClick={handleCancelAiTask}
                  className="px-2 py-0.5 text-[10px] font-black rounded-lg bg-rose-500/20 hover:bg-rose-500/40 text-rose-300 border border-rose-500/30 transition-all cursor-pointer active:scale-95"
                  title="AI 작업 취소"
                >
                  취소
                </button>
              </div>
            </div>
            <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-gradient-to-r from-violet-500 to-fuchsia-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${aiProgressPercent}%` }}
              />
            </div>
            <div className="flex justify-between items-center text-[10px] text-slate-400 font-bold">
              <span>진행 상황</span>
              <span className="text-slate-300">{aiProgressPercent}% {statusVerb}...</span>
            </div>
          </div>
        );
      })()}

      {/* Top Premium Navbar */}
      <header className={`w-full glass-panel border-b border-slate-800 py-5 px-6 md:px-12 flex flex-col md:flex-row justify-between items-center gap-4 sticky top-0 z-40 ${isAnyFullScreenModalOpen ? 'hidden' : ''}`}>
        <div className="flex items-center justify-between w-full md:w-auto gap-4 ">
          <div className="flex items-center gap-3">
            <div className="p-2 md:p-3 bg-gradient-to-tr from-brand-600 to-indigo-500 rounded-2xl glow-purple flex items-center justify-center">
              {(!isDesktop) ? (
                <span className="text-xl select-none leading-none">👦👧</span>
              ) : (
                <Brain className="text-white" size={28} />
              )}
            </div>
            <div>
              <h1 className="text-lg md:text-2xl font-extrabold tracking-tight flex items-center gap-3">
                {(!isDesktop) ? (
                  <div className="relative flex items-center select-none">
                    <button
                      onClick={() => setShowMobileNavbarMemoryPopup(prev => !prev)}
                      className="flex items-center justify-center bg-slateCustom-900 text-violet-400 border border-slate-800 font-black text-xs px-2.5 py-1 rounded-lg transition-all shadow-md cursor-pointer active:scale-95"
                      title="두문자 또는 개요 생성 팝업 열기"
                    >
                      두·개
                    </button>
                    {showMobileNavbarMemoryPopup && (
                      <>
                        <div className="fixed inset-0 z-[200]" onClick={() => setShowMobileNavbarMemoryPopup(false)} />
                        <div className="absolute left-0 top-full mt-1.5 z-[201] bg-slate-900 border border-slate-700/60 rounded-xl shadow-2xl overflow-hidden min-w-[110px] animate-fadeIn">
                          <button
                            onClick={() => { setShowMobileNavbarMemoryPopup(false); handleAcronymPromptRequest(); }}
                            className="flex items-center justify-center gap-2 w-full px-4 py-2.5 text-xs font-black text-emerald-400 hover:bg-emerald-950/40 hover:text-emerald-300 transition-colors cursor-pointer"
                          >
                            <span>두문자</span>
                          </button>
                          <div className="h-px bg-slate-800" />
                          <button
                            onClick={() => { setShowMobileNavbarMemoryPopup(false); handleOverviewPromptRequest(); }}
                            className="flex items-center justify-center gap-2 w-full px-4 py-2.5 text-xs font-black text-rose-400 hover:bg-rose-955/40 hover:text-rose-300 transition-colors cursor-pointer"
                          >
                            <span>개요</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <span className="bg-gradient-to-r from-white via-slate-100 to-brand-400 bg-clip-text text-transparent">
                    기술사 Spaced Repetition 복습 시스템
                  </span>
                )}
              </h1>
              {isDesktop && (
                <p className="text-xs md:text-sm text-slate-400 font-medium">
                  에빙하우스 망각곡선 기반 스케줄링 & AI 기출 예상문제 출제 비서
                </p>
              )}
            </div>

            {/* API Temperature Badges (출제, 채점, AI튜터) */}
            <div className="hidden lg:flex items-center gap-1.5 ml-4 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-700/50 text-[11px] font-black tracking-tight shadow-md select-none">
              <span className="text-slate-400 font-extrabold mr-0.5">API 온도:</span>
              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30" title="문제 출제 온도는 1.0 (독창적 창의적 문제 출제)">
                출제 1.0
              </span>
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30" title="채점 온도는 0.7 (유연하고 공정한 판정)">
                채점 0.7
              </span>
              <span className="px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300 border border-indigo-500/30" title="AI 튜터 온도는 0.7 (자연스럽고 풍부한 답변)">
                튜터 0.7
              </span>
            </div>
          </div>

          {/* AI Tutor & Lockscreen Buttons on Mobile */}
          {(!isDesktop) && (viewMode === 'dashboard' || viewMode === 'all_topics') && !selectedTopic && !showExam && !showFormulaExam && !showTheoryExam && !showAnswerSheet && (
            <div className="flex items-center gap-1.5">
              <button 
                onClick={() => triggerLockscreenQuiz(true)}
                className="flex items-center gap-1 bg-gradient-to-tr from-indigo-700 to-violet-600 active:scale-95 text-white font-bold text-xs px-2.5 py-1.5 rounded-xl transition-all shadow-md select-none cursor-pointer border-none"
                title="기출문제 1교시 락스크린 퀴즈 즉시 풀기"
              >
                <span>🔒 락스크린</span>
              </button>
              <button 
                onClick={() => setIsRealTimeTutorOpen(true)}
                className="flex items-center gap-1.5 bg-gradient-to-tr from-brand-600 to-indigo-500 text-white font-bold text-xs px-3 py-1.5 rounded-xl transition-all shadow-md select-none cursor-pointer border-none"
              >
                <MessageSquare size={13} />
                <span>AI 튜터</span>
              </button>
            </div>
          )}
        </div>
 
        {/* Date Tester Slider & Tabs */}
        <div className="flex flex-wrap items-center gap-4 w-full md:w-auto">
          {(!isDesktop) ? null : (
            <>
              {/* AI Tutor & Lockscreen Buttons on PC */}
              {(viewMode === 'dashboard' || viewMode === 'all_topics') && !selectedTopic && !showExam && !showFormulaExam && !showTheoryExam && !showAnswerSheet && (
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => triggerLockscreenQuiz(true)}
                    className="flex items-center gap-1.5 bg-gradient-to-tr from-indigo-700 to-violet-600 hover:from-indigo-600 hover:to-violet-500 text-white font-bold text-sm px-3.5 py-2 rounded-xl transition-all shadow-md hover:shadow-lg cursor-pointer select-none border-none active:scale-95"
                    title="기출문제 제1교시 주관식 락스크린 퀴즈 즉시 풀기"
                  >
                    <span>🔒 락스크린</span>
                  </button>
                  <div className="relative flex items-center">
                    <button
                      onClick={() => setShowMainMemoryTypePopup(prev => !prev)}
                      className="flex items-center gap-2 px-3.5 py-2 rounded-xl font-bold text-sm bg-violet-950/80 border border-solid border-violet-500/30 text-violet-400 hover:bg-violet-900/60 transition-all shadow-md cursor-pointer select-none"
                      title="두문자 또는 개요 생성 팝업 열기"
                    >
                      <Sparkles size={14} />
                      <span>두/개</span>
                    </button>
                    {showMainMemoryTypePopup && (
                      <>
                        <div className="fixed inset-0 z-[200]" onClick={() => setShowMainMemoryTypePopup(false)} />
                        <div className="absolute right-0 top-full mt-1.5 z-[201] bg-slate-900 border border-slate-700/60 rounded-xl shadow-2xl overflow-hidden min-w-[120px] animate-fadeIn">
                          <button
                            onClick={() => { setShowMainMemoryTypePopup(false); handleAcronymPromptRequest(); }}
                            className="flex items-center gap-2 w-full px-4 py-2.5 text-xs font-black text-emerald-400 hover:bg-emerald-950/40 hover:text-emerald-300 transition-colors cursor-pointer text-left border-none"
                          >
                            <span>두문자 생성</span>
                          </button>
                          <div className="h-px bg-slate-800" />
                          <button
                            onClick={() => { setShowMainMemoryTypePopup(false); handleOverviewPromptRequest(); }}
                            className="flex items-center gap-2 w-full px-4 py-2.5 text-xs font-black text-rose-400 hover:bg-rose-955/40 hover:text-rose-300 transition-colors cursor-pointer text-left border-none"
                          >
                            <span>개요 생성</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                  <button 
                    onClick={() => setIsRealTimeTutorOpen(true)}
                    className="flex items-center gap-2 bg-gradient-to-tr from-brand-600 to-indigo-500 hover:from-brand-500 hover:to-indigo-400 text-white font-bold text-sm px-4 py-2 rounded-xl transition-all shadow-md hover:shadow-lg cursor-pointer select-none border-none"
                  >
                    <MessageSquare size={15} />
                    <span>실시간 AI 튜터</span>
                  </button>
                </div>
              )}
              <div className="flex items-center gap-3 bg-slateCustom-900 border border-slate-800 rounded-xl px-4 py-2 w-full md:w-auto">
                <Calendar size={16} className="text-brand-400" />
                <label className="text-xs font-semibold text-slate-400 whitespace-nowrap">복습 기준일:</label>
                <input 
                  type="date" 
                  value={referenceDate}
                  onChange={(e) => setReferenceDate(e.target.value)}
                  className="bg-transparent text-sm font-bold text-white border-0 focus:ring-0 focus:outline-none cursor-pointer w-full"
                />
                {referenceDate !== getTodayString() && (
                  <button 
                    onClick={() => setReferenceDate(getTodayString())}
                    className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white transition-colors flex-shrink-0"
                    title="오늘 날짜로 리셋"
                  >
                    <RefreshCw size={14} />
                  </button>
                )}
              </div>
            </>
          )}

          <div className="flex md:hidden flex-col gap-2 w-full">
            {/* 첫 번째 줄: 오늘의 복습, 복습토픽, 종합평가, 답 */}
            <div className="flex gap-1.5 w-full">
              <button
                onClick={async () => { forceSaveActiveSessions(); setViewMode('dashboard'); setSelectedTopic(null); setShowExam(false); setShowFormulaExam(false); setShowTheoryExam(false); setShowAnswerSheet(false); }}
                className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-xl transition-all duration-200 border border-slate-800/80 cursor-pointer ${
                  viewMode === 'dashboard' && !selectedTopic && !showExam && !showFormulaExam && !showTheoryExam && !showAnswerSheet
                    ? 'bg-brand-600 text-white shadow-md'
                    : 'bg-slateCustom-900/60 text-slate-400 hover:text-white hover:bg-slate-800/50'
                }`}
              >
                <Calendar size={12} className="shrink-0" />
                <span className="text-[10px] font-bold whitespace-nowrap">오늘 복습</span>
              </button>
              <button
                onClick={async () => { forceSaveActiveSessions(); setViewMode('all_topics'); setSelectedTopic(null); setShowExam(false); setShowFormulaExam(false); setShowTheoryExam(false); setShowAnswerSheet(false); }}
                className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-xl transition-all duration-200 border border-slate-800/80 cursor-pointer ${
                  viewMode === 'all_topics' && !selectedTopic && !showExam && !showFormulaExam && !showTheoryExam && !showAnswerSheet
                    ? 'bg-brand-600 text-white shadow-md'
                    : 'bg-slateCustom-900/60 text-slate-400 hover:text-white hover:bg-slate-800/50'
                }`}
              >
                <List size={12} className="shrink-0" />
                <span className="text-[10px] font-bold whitespace-nowrap">복습토픽</span>
              </button>
              <button
                onClick={async () => { forceSaveActiveSessions(); setSelectedTopic(null); setShowFormulaExam(false); setShowTheoryExam(false); setShowAnswerSheet(false); handleOpenExam(); }}
                className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-xl transition-all duration-200 border border-slate-800/80 cursor-pointer ${
                  showExam
                    ? 'bg-gradient-to-tr from-amber-600 to-yellow-500 text-white border-amber-500 shadow-md'
                    : 'bg-slateCustom-900/60 text-amber-400 hover:text-amber-200 hover:bg-amber-955/40'
                }`}
              >
                <Award size={12} className="shrink-0" />
                <span className="text-[10px] font-bold whitespace-nowrap">종합평가</span>
              </button>
              <button
                onClick={async () => { forceSaveActiveSessions(); setSelectedTopic(null); setShowExam(false); setShowFormulaExam(false); setShowTheoryExam(false); handleOpenAnswerSheet(); }}
                className={`flex-1 flex items-center justify-center py-2 border border-slate-800/80 rounded-xl transition-all duration-200 cursor-pointer ${
                  showAnswerSheet
                    ? 'bg-gradient-to-tr from-emerald-600 to-teal-500 text-white shadow-lg'
                    : 'bg-slateCustom-900/60 text-emerald-400 hover:text-emerald-200 hover:bg-emerald-950/40'
                }`}
              >
                <span className="text-[10px] font-bold whitespace-nowrap">답</span>
              </button>
            </div>
            
            {/* 두 번째 줄: 필수공식 5개 서브탭 버튼 */}
            <div className="grid grid-cols-5 gap-1 w-full">
              {[
                { label: '공식', tab: 'formula' },
                { label: '표', tab: 'table' },
                { label: '두글자', tab: 'acronym' },
                { label: '개요', tab: 'overview' },
                { label: '그림', tab: 'image' }
              ].map((b) => (
                <button
                  key={b.tab}
                  onClick={async () => {
                    forceSaveActiveSessions();
                    setSelectedTopic(null);
                    setShowExam(false);
                    setShowTheoryExam(false);
                    setShowAnswerSheet(false);
                    setFormulaSubTab(b.tab);
                    handleOpenFormulaExam();
                  }}
                  className={`py-2 rounded-xl text-[10.5px] font-bold cursor-pointer transition-all duration-150 active:scale-95 select-none border text-center whitespace-nowrap ${
                    showFormulaExam && formulaSubTab === b.tab
                      ? 'bg-gradient-to-tr from-rose-600 to-pink-500 text-white border-rose-500 shadow-md glow-rose'
                      : 'bg-slateCustom-900/60 text-slate-100 border-slate-800/80 hover:text-white hover:bg-rose-955/40'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            {/* 공부중 버튼 instead of 복습기준일 on mobile portrait under all_topics and dashboard, placed under the 6 switcher buttons */}
            {!isDesktop && (viewMode === 'all_topics' || viewMode === 'dashboard') && lastActiveReview && (
              <button
                onClick={handleOpenLastActiveReview}
                className="flex bg-light-rainbow-animate border rounded-2xl py-1.5 px-3 items-center gap-2 cursor-pointer transition-all duration-300 hover:scale-[1.02] active:scale-95 text-left shadow-[0_4px_20px_rgba(0,0,0,0.12)] relative overflow-hidden group select-none w-full mt-2"
                title={`가장 최근 진행한 복습: [${lastActiveReview.title}] (클릭 시 이어서 학습)`}
              >
                <div className="absolute inset-0 bg-gradient-to-tr from-white/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                <div className="p-1.5 bg-slate-950/10 text-slate-900 rounded-lg group-hover:bg-slate-950/15 transition-all duration-300 flex-shrink-0 relative">
                  <Clock size={16} className="text-slate-950" />
                </div>
                <div className="min-w-0 flex-grow relative text-slate-950">
                  <h3 className="text-xs font-black text-slate-950 truncate leading-tight">
                    {lastActiveReview.title}
                  </h3>
                </div>
              </button>
            )}
          </div>
        </div>
      </header>


      {/* Main Content Area */}
      {!isAnyFullScreenModalOpen && (
      <main
        className={`w-full mx-auto px-3 md:px-12 mt-8 flex-grow ${isTabletScreen || viewMode === 'all_topics' ? 'max-w-none xl:max-w-none 2xl:max-w-none' : 'max-w-7xl xl:max-w-[85rem] 2xl:max-w-[95rem]'}`}
        style={{
          paddingLeft: isTabletScreen 
            ? (tabletNavHidden ? '12px' : '144px')
            : (isDesktop ? (isDesktopNavOpen ? '144px' : '24px') : '12px'),
          paddingRight: '12px',
          transition: 'padding-left 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        }}
      >
        {/* Statistics Dashboard Banner */}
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

        {viewMode === 'dashboard' ? (
          /* DASHBOARD VIEW (Two Column) */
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
        ) : (
          /* TOTAL SPaced Grid TRACKER VIEW */
          <section className={`min-h-0 flex flex-col ${(isDesktop) ? 'glass-panel rounded-3xl p-6 md:p-8 border border-slate-800/80 shadow-2xl bg-slateCustom-900/40 h-[calc(100vh-325px)] overflow-hidden' : 'h-full bg-transparent rounded-none p-0 border-0 shadow-none'}`}>
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6 flex-shrink-0">
              <div className="flex items-center gap-4 flex-wrap">
                <div className="flex items-center gap-2">
                  <List size={20} className="text-brand-400" />
                  <h2 className="text-lg font-bold text-white">복습 토픽</h2>
                </div>
                
                {/* Filter buttons */}
                <div className="flex items-center bg-slateCustom-900/60 p-1 rounded-xl border border-slate-800/80">
                  {['전체', '일반', '계산'].map((filterVal) => (
                    <button
                      key={filterVal}
                      type="button"
                      onClick={() => setTopicFilter(filterVal)}
                      className={`px-3 py-1.5 text-[11px] font-extrabold rounded-lg transition-all duration-200 select-none cursor-pointer ${
                        topicFilter === filterVal
                          ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-md'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slateCustom-900/40'
                      }`}
                    >
                      {filterVal}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleOpenManageStandardsModal}
                  className="hidden md:flex items-center justify-center px-3 py-1.5 rounded-xl border border-violet-500/20 bg-violet-500/10 text-violet-400 hover:bg-violet-500/20 hover:border-violet-500/30 transition-all active:scale-98 text-[11px] font-black cursor-pointer shadow-md"
                >
                  <span>기준</span>
                </button>

                <button
                  type="button"
                  onClick={handleTogglePreferredModel}
                  title="단계별 API 모델 설정 (Claude / 3.5 Lite · 3.8 Flash · 4 Hydrogen · Helium · 4 Neon · 4 Carbon)"
                  className="flex items-center justify-center px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-500/40 transition-all active:scale-98 text-[11px] font-black cursor-pointer shadow-md select-none"
                >
                  <span>API</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenManageGradingStandardsModal}
                  className="hidden md:flex items-center justify-center px-3 py-1.5 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 hover:border-rose-500/30 transition-all active:scale-98 text-[11px] font-black cursor-pointer shadow-md"
                >
                  <span>채점</span>
                </button>


<button
                  type="button"
                  onClick={handleOpenManageGenerationStandardsModal}
                  className="hidden md:flex items-center justify-center px-3 py-1.5 rounded-xl border border-amber-500/20 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 hover:border-amber-500/30 transition-all active:scale-98 text-[11px] font-black cursor-pointer shadow-md"
                >
                  <span>문제</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenManageLockscreenStandardsModal}
                  className="hidden md:flex items-center justify-center px-3 py-1.5 rounded-xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-400 hover:bg-indigo-500/20 hover:border-indigo-500/30 transition-all active:scale-98 text-[11px] font-black cursor-pointer shadow-md"
                >
                  <span>락스크린</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenManageOtherStandardsModal}
                  className="hidden md:flex items-center justify-center px-3 py-1.5 rounded-xl border border-teal-500/20 bg-teal-500/10 text-teal-400 hover:bg-teal-500/20 hover:border-teal-500/30 transition-all active:scale-98 text-[11px] font-black cursor-pointer shadow-md"
                >
                  <span>기타지침</span>
                </button>
              </div>
              
              {/* Search bar inside allTopics view */}
              <div className="relative w-full md:w-80 flex gap-2">
                <div className="relative flex-grow">
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        setSearchQuery(searchInput);
                      }
                    }}
                    placeholder="토픽 제목 또는 키워드 검색..."
                    className="w-full bg-slateCustom-900 border border-slate-800 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 outline-none transition-all duration-200"
                  />
                  <div className="absolute left-3 top-3 text-slate-500">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
                    </svg>
                  </div>
                </div>
                
                {/* Dynamically toggle between Search and Clear button */}
                {searchQuery && searchQuery === searchInput ? (
                  <button 
                    onClick={() => {
                      setSearchInput('');
                      setSearchQuery('');
                    }}
                    className="flex-shrink-0 text-slate-400 hover:text-white text-xs font-bold bg-slate-800 hover:bg-slate-700 rounded-xl px-4 py-2.5 transition-colors border border-slate-700"
                  >
                    지우기
                  </button>
                ) : (
                  <button 
                    onClick={() => setSearchQuery(searchInput)}
                    className="flex-shrink-0 text-brand-300 hover:text-white text-xs font-bold bg-brand-950/60 hover:bg-brand-900/60 border border-brand-500/30 rounded-xl px-4 py-2.5 transition-colors"
                  >
                    검색
                  </button>
                )}
              </div>
            </div>

            {loadingTopics ? (
              <div className="py-12 flex flex-col items-center justify-center gap-4">
                <RefreshCw className="animate-spin text-brand-500" size={32} />
                <p className="text-sm font-medium text-slate-400">전체 목록을 로딩하는 중입니다...</p>
              </div>
            ) : allTopics.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm text-slate-400">아직 등록된 학습 토픽이 없습니다. 첫 번째 토픽을 등록해 복습 스케줄을 확인해 보세요!</p>
              </div>
            ) : (() => {
              const filteredTopics = allTopics.filter(topic => {
                const cat = topic.category || '일반';
                const catMatch = topicFilter === '전체' ? true : cat === topicFilter;
                if (!catMatch) return false;
                if (searchQuery) {
                  return topic.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         (topic.keywords && topic.keywords.toLowerCase().includes(searchQuery.toLowerCase()));
                }
                return true;
              });

              if (filteredTopics.length === 0) {
                return (
                  <div className="py-12 text-center bg-slateCustom-900/10 rounded-2xl border border-slate-800/40 w-full">
                    <p className="text-sm text-slate-400">선택한 조건에 해당하는 복습 토픽이 없습니다.</p>
                  </div>
                );
              }

              // Calculate bottom 5% threshold logic (only among studied topics to prevent unstudied 0-scores skewing the metric)
              const studiedScores = allTopics
                .map(t => {
                  const completedAll = t.schedules?.filter(s => s.status === 'completed' && s.score !== null && s.score !== undefined) || [];
                  return completedAll.length > 0
                    ? Math.round(completedAll.reduce((sum, s) => sum + (s.score || 0), 0) / completedAll.length)
                    : -1;
                })
                .filter(score => score >= 0);

              const sortedScores = [...studiedScores].sort((a, b) => a - b);
              const cutoffIndex = Math.floor(sortedScores.length * 0.05);
              const thresholdScore = sortedScores.length > 0 ? sortedScores[cutoffIndex] : -1;
              const minScore = sortedScores.length > 0 ? sortedScores[0] : 0;
              const maxScore = sortedScores.length > 0 ? sortedScores[sortedScores.length - 1] : 0;
              return (
                <div className={`overflow-x-auto md:pr-2 custom-vertical-scrollbar ${
                  (isDesktop) 
                    ? 'flex-1 min-h-0 overflow-y-scroll' 
                    : 'md:max-h-[calc(100vh-300px)] md:overflow-y-scroll'
                }`}>
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 bg-[#0f172a] z-10 shadow-sm">
                      <tr className="border-b border-slate-800 text-slate-400 text-xs uppercase tracking-wider font-bold">
                        <th className={`py-2.5 px-3 ${(isDesktop) ? '' : 'min-w-[66vw] max-w-[66vw] w-[66vw]'}`}>토픽 정보</th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">1회차<span className="hidden md:inline"> 복습 (등록 1일 후)</span></th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">2회차<span className="hidden md:inline"> 복습 (완료 4일 후)</span></th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">3회차<span className="hidden md:inline"> 복습 (완료 7일 후)</span></th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">4회차<span className="hidden md:inline"> 복습 (완료 14일 후)</span></th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">5회차<span className="hidden md:inline"> 복습 (완료 35일 후)</span></th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">6회차<span className="hidden md:inline"> 복습 (완료 60일 후)</span></th>
                        <th className="py-2.5 px-2 text-center">도구</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800 text-sm">
                      {filteredTopics.map((topic, idx) => {
                        const isFirstMatch = searchQuery && idx === 0; // Highlight the first matching item since it's filtered
                        
                        const completedNormal = topic.schedules?.filter(s => s.status === 'completed' && s.review_round < 99 && s.score !== null && s.score !== undefined) || [];
                        const completedWeak = topic.schedules?.filter(s => s.status === 'completed' && s.review_round === 99 && s.score !== null && s.score !== undefined) || [];
                        const completedAll = topic.schedules?.filter(s => s.status === 'completed' && s.score !== null && s.score !== undefined) || [];

                        const reviewScore = completedNormal.length > 0 
                          ? Math.round(completedNormal.reduce((sum, s) => sum + (s.score || 0), 0) / completedNormal.length)
                          : 0;

                        const weaknessScore = completedWeak.length > 0
                          ? Math.round(completedWeak.reduce((sum, s) => sum + (s.score || 0), 0) / completedWeak.length)
                          : 0;

                        const totalScore = completedAll.length > 0
                          ? Math.round(completedAll.reduce((sum, s) => sum + (s.score || 0), 0) / completedAll.length)
                          : 0;

                        const hasCompleted = completedAll.length > 0;
                        const isRed = hasCompleted && minScore !== maxScore && totalScore <= thresholdScore;

                        return (
                          <tr 
                            key={topic.id} 
                            className={`transition-all duration-300 ${
                              isFirstMatch 
                                ? 'bg-brand-950/20 border-l-4 border-l-brand-500 scale-[1.005] shadow-md shadow-brand-500/10' 
                                : 'hover:bg-slateCustom-900/40 hover:scale-[1.002]'
                            }`}
                          >
                            <td className={`py-2.5 px-3 ${(isDesktop) ? 'max-w-md xl:max-w-2xl' : 'min-w-[66vw] max-w-[66vw] w-[66vw]'}`}>
                              <div className="space-y-1">
                                {editingTopicId === topic.id ? (
                                  <div className="flex items-center gap-1.5 w-full select-text" onClick={(e) => e.stopPropagation()}>
                                    <input
                                      type="text"
                                      value={editingTitleText}
                                      onChange={(e) => setEditingTitleText(e.target.value)}
                                      className="flex-grow bg-slate-950 border border-violet-500 rounded-lg px-2 py-1 text-xs text-white focus:outline-none"
                                      autoFocus
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSaveTopicTitle(topic.id);
                                        else if (e.key === 'Escape') setEditingTopicId(null);
                                      }}
                                    />
                                    <button
                                      onClick={() => handleSaveTopicTitle(topic.id)}
                                      className="px-2 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded text-[10px] font-bold cursor-pointer transition-colors"
                                    >
                                      저장
                                    </button>
                                    <button
                                      onClick={() => setEditingTopicId(null)}
                                      className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[10px] font-bold cursor-pointer transition-colors"
                                    >
                                      취소
                                    </button>
                                  </div>
                                ) : (
                                  (isDesktop) ? (
                                    /* PC: Single Line (title + review button inline) */
                                    <div className="flex items-center gap-3 w-full min-w-0">
                                      {topic.category === '계산' ? (
                                        <span className="bg-violet-950/40 text-violet-400 border border-violet-500/20 px-2 py-0.5 rounded-lg text-[11px] font-black select-none shrink-0">
                                          {getCategoryBadgeText('계산', topic.pdf_name, topic.title, topic.keywords)}
                                        </span>
                                      ) : (
                                        <span className="bg-slate-950/40 text-slate-400 border border-slate-800 px-2 py-0.5 rounded-lg text-[11px] font-black select-none shrink-0">
                                          {getCategoryBadgeText('일반', topic.pdf_name, topic.title, topic.keywords)}
                                        </span>
                                      )}
                                      <span className="text-slate-500 text-[11px] md:text-[13px] font-black font-mono shrink-0 select-none bg-slate-950/60 px-1.5 py-0.5 rounded-lg border border-slate-900">
                                        id{String(topic.id).padStart(2, '0')}
                                      </span>
                                      <h4 
                                        onDoubleClick={() => {
                                          setEditingTopicId(topic.id);
                                          setEditingTitleText(topic.title);
                                        }}
                                        ref={isFirstMatch ? firstMatchRef : null}
                                        className={`font-bold text-sm md:text-[17px] truncate transition-colors cursor-pointer hover:text-violet-400 decoration-dotted hover:underline min-w-0 flex-grow ${
                                          completedTopicIds.includes(topic.id) ? 'text-yellow-400' : 'text-white'
                                        }`}
                                        title="더블클릭 시 제목을 수정합니다."
                                      >
                                        {topic.title}
                                      </h4>
                                      <div className="inline-flex items-center gap-1.5 font-mono select-none shrink-0 border border-slate-800/80 bg-slate-950/40 rounded-xl px-2.5 py-0.5">
                                        <span className={`text-[13px] md:text-[15px] font-extrabold ${isRed ? 'text-rose-500 font-black animate-pulse' : 'text-slate-200'}`} title="전체 평균 점수">
                                          {totalScore}점
                                        </span>
                                        <span className="text-slate-700 text-xs">|</span>
                                        <div className="flex flex-col items-center justify-center text-[9px] md:text-[10px] leading-none">
                                          <span className="pb-0.5 border-b border-slate-700 font-bold text-violet-400" title="복습 평균 점수 (분자)">
                                            {reviewScore}점
                                          </span>
                                          <span className="pt-0.5 font-bold text-amber-500" title="약점 평균 점수 (분모)">
                                            {weaknessScore}점
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  ) : (
                                    /* Mobile: Double line title with ellipsis + inline review button */
                                    <div className="flex items-center gap-2 w-full min-w-0">
                                      {topic.category === '계산' ? (
                                        <span className="bg-violet-950/40 text-violet-400 border border-violet-500/20 px-1.5 py-0.5 rounded text-[9px] font-black select-none shrink-0">
                                          {getCategoryBadgeText('계산', topic.pdf_name, topic.title, topic.keywords)}
                                        </span>
                                      ) : (
                                        <span className="bg-slate-950/40 text-slate-400 border border-slate-800 px-1.5 py-0.5 rounded text-[9px] font-black select-none shrink-0">
                                          {getCategoryBadgeText('일반', topic.pdf_name, topic.title, topic.keywords)}
                                        </span>
                                      )}
                                      <span className="text-slate-500 text-[9px] font-black font-mono shrink-0 select-none bg-slate-950/60 px-1.5 py-0.5 rounded-md border border-slate-900">
                                        id{String(topic.id).padStart(2, '0')}
                                      </span>
                                      <h4 
                                        onDoubleClick={() => {
                                          setEditingTopicId(topic.id);
                                          setEditingTitleText(topic.title);
                                        }}
                                        ref={isFirstMatch ? firstMatchRef : null}
                                        style={{
                                          display: '-webkit-box',
                                          WebkitLineClamp: 2,
                                          WebkitBoxOrient: 'vertical',
                                          overflow: 'hidden',
                                          textOverflow: 'ellipsis',
                                          wordBreak: 'break-all',
                                          whiteSpace: 'normal'
                                        }}
                                        className={`font-bold text-xs transition-colors cursor-pointer hover:text-violet-400 decoration-dotted hover:underline min-w-0 flex-grow ${
                                          completedTopicIds.includes(topic.id) ? 'text-yellow-400' : 'text-white'
                                        }`}
                                        title="더블클릭 시 제목을 수정합니다."
                                      >
                                        {topic.title}
                                      </h4>
                                      <div className="inline-flex items-center gap-1 font-mono select-none shrink-0 border border-slate-800/80 bg-slate-950/40 rounded-lg px-1.5 py-0.5">
                                        <span className={`text-[11px] font-extrabold ${isRed ? 'text-rose-500 font-black' : 'text-slate-200'}`} title="전체 평균 점수">
                                          {totalScore}점
                                        </span>
                                        <span className="text-slate-800 text-[10px]">|</span>
                                        <div className="flex flex-col items-center justify-center text-[8px] leading-none">
                                          <span className="pb-0.5 border-b border-slate-700 font-bold text-violet-400" title="복습 평균 점수 (분자)">
                                            {reviewScore}점
                                          </span>
                                          <span className="pt-0.5 font-bold text-amber-500" title="약점 평균 점수 (분모)">
                                            {weaknessScore}점
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  )
                                )}
                              </div>
                            </td>
                            
                            {/* 6 spaced rounds status grid */}
                            {[1, 2, 3, 4, 5, 6].map((round) => {
                              const sched = topic.schedules?.find(s => s.review_round === round);
                              const finishedRounds = topic.schedules
                                ? topic.schedules
                                    .filter(s => (s.status === 'completed' || s.status === 'failed') && s.review_round < 99)
                                    .map(s => s.review_round)
                                : [];
                              const lastFinishedRound = finishedRounds.length > 0 ? Math.max(...finishedRounds) : 0;
                              const nextRoundToReview = lastFinishedRound + 1;

                              // 완료/실패된 일반 복습 목록 중 최근 2개 회차만 clickable로 활성화
                              const finishedSchedules = topic.schedules
                                ? topic.schedules
                                    .filter(s => (s.status === 'completed' || s.status === 'failed') && s.review_round < 99)
                                    .sort((a, b) => b.review_round - a.review_round)
                                : [];
                              const isClickable = sched ? finishedSchedules.slice(0, 2).some(s => s.id === sched.id) : false;

                              return (
                                <td key={round} className="py-2.5 px-2 text-center">
                                  {(() => {
                                    if (sched && (sched.status === 'completed' || sched.status === 'failed')) {
                                      const badgeHandlers = isClickable
                                        ? createRoundBadgeHandlers(sched.id, topic.id, topic.title, round, topic.keywords, topic.pdf_name)
                                        : {};
                                      return (
                                        <div className="flex flex-col items-center justify-center" title={`복습 예정일: ${sched.planned_date}`}>
                                          <button
                                            {...badgeHandlers}
                                            className={`inline-flex items-center gap-0.5 text-[11px] md:text-[13px] border px-2 py-0.5 rounded-full font-semibold shadow-sm focus:outline-none whitespace-nowrap ${
                                              isClickable
                                                ? 'cursor-pointer transition-all duration-200 hover:scale-105 active:scale-95'
                                                : 'cursor-default opacity-65'
                                            } ${
                                              sched.status === 'completed'
                                                ? (sched.score === 100
                                                    ? 'text-emerald-400 bg-emerald-950/40 hover:bg-emerald-900/60 hover:text-emerald-200 border-emerald-500/30'
                                                    : sched.score >= 80
                                                      ? 'text-blue-400 bg-blue-950/40 hover:bg-blue-900/60 hover:text-blue-200 border-blue-500/30'
                                                      : 'text-orange-400 bg-orange-950/40 hover:bg-orange-900/60 hover:text-orange-200 border-orange-500/30'
                                                  )
                                                : 'text-rose-400 bg-rose-950/40 hover:bg-rose-900/60 hover:text-rose-200 border-rose-500/30'
                                            }`}
                                            title={isClickable
                                              ? `클릭 시 복습 내용 보기 / 길게 누르면 복습 취소 (예정일: ${sched.planned_date}) ${sched.score !== null && sched.score !== undefined ? `(성적: ${sched.score}점)` : ''}`
                                              : `보존 정책에 따라 상세 기록이 만료된 회차입니다. (성적: ${sched.score !== null && sched.score !== undefined ? `${sched.score}점` : '없음'})`
                                            }
                                          >
                                            {sched.score !== null && sched.score !== undefined ? `${sched.score}점` : (sched.status === 'completed' ? '완료' : '실패')}
                                          </button>
                                          <span className="text-[10px] text-slate-500 mt-1 font-semibold select-none">
                                            {formatReviewDate(sched.completed_at, sched.planned_date)}
                                          </span>
                                        </div>
                                      );
                                    } else {
                                      if (round === nextRoundToReview && sched) {
                                        const p = new Date(sched.planned_date);
                                        const r = new Date(referenceDate);
                                        const diffDays = Math.round((p.getTime() - r.getTime()) / (1000 * 60 * 60 * 24));
                                        return (
                                          <div className="flex flex-col items-center justify-center" title={`복습 예정일: ${sched.planned_date}`}>
                                            {diffDays > 0 ? (
                                              <span className="inline-flex items-center gap-0.5 text-[10px] md:text-[12px] text-violet-400 bg-violet-950/40 border border-violet-500/30 px-2 py-0.5 rounded-full font-black whitespace-nowrap shadow-sm">
                                                {diffDays}일후
                                              </span>
                                            ) : diffDays < 0 ? (
                                              <button
                                                onClick={() => handleOpenAIQuestions(topic.id, topic.title, topic.keywords, topic.pdf_name, 'ai', sched.id, round, false, false, topic.category)}
                                                className="inline-flex items-center gap-0.5 text-[10px] md:text-[12px] text-rose-400 bg-rose-950/40 border border-rose-500/30 px-2 py-0.5 rounded-full font-black whitespace-nowrap shadow-sm cursor-pointer transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-rose-900/60 hover:text-rose-200 hover:border-rose-400/50 focus:outline-none"
                                                title="클릭하면 이 회차의 AI 복습을 시작합니다"
                                              >
                                                {Math.abs(diffDays)}일 지연
                                              </button>
                                            ) : (
                                              <button
                                                onClick={() => handleOpenAIQuestions(topic.id, topic.title, topic.keywords, topic.pdf_name, 'ai', sched.id, round, false, false, topic.category)}
                                                className="inline-flex items-center gap-0.5 text-[10px] md:text-[12px] text-amber-400 bg-amber-950/40 border border-amber-500/30 px-2 py-0.5 rounded-full font-black whitespace-nowrap shadow-sm cursor-pointer transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-amber-900/60 hover:text-amber-200 hover:border-amber-400/50 focus:outline-none"
                                                title="클릭하면 이 회차의 AI 복습을 시작합니다"
                                              >
                                                오늘 복습
                                              </button>
                                            )}
                                          </div>
                                        );
                                      } else if (sched && sched.status === 'pending' && round < nextRoundToReview) {
                                        return (
                                          <div className="flex flex-col items-center justify-center" title={`복습 예정일: ${sched.planned_date}`}>
                                            <span className="inline-flex items-center gap-0.5 text-[10px] md:text-[12px] text-sky-400 bg-sky-950/40 border border-sky-500/30 px-2 py-0.5 rounded-full font-black whitespace-nowrap shadow-sm">
                                              재복습중
                                            </span>
                                          </div>
                                        );
                                      } else if (round >= nextRoundToReview) {
                                        return (
                                          <div className="flex flex-col items-center justify-center">
                                            <span className="inline-flex items-center gap-0.5 text-[10px] md:text-[12px] text-slate-400 bg-slateCustom-900 border border-slate-800 px-2 py-0.5 rounded-full font-medium whitespace-nowrap">
                                              대기
                                            </span>
                                          </div>
                                        );
                                      } else {
                                        return (
                                          <span className="text-xs text-slate-600 cursor-help" title="이전 회차 복습 완료 시 생성">-</span>
                                        );
                                      }
                                    }
                                  })()}
                                </td>
                              );
                            })}

                            {/* Column 8: 작업/도구 */}
                            <td className="py-2.5 px-2 text-center">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleStartPracticeReview(topic);
                                  }}
                                  className="inline-flex items-center justify-center p-1.5 rounded-xl bg-violet-950/60 hover:bg-violet-900/60 text-violet-300 border border-violet-500/20 transition-all duration-200 cursor-pointer hover:scale-105 active:scale-95"
                                  title="복습하기 (이 토픽을 연습 복습합니다. 복습 계획이나 회차에는 영향을 주지 않습니다)"
                                >
                                  <BookOpen size={14} />
                                </button>
                                {topic.pdf_name && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleCopyReportToAnswersheet(topic.id, topic.title);
                                    }}
                                    className="inline-flex items-center justify-center p-1.5 rounded-xl bg-teal-950/60 hover:bg-teal-900/60 text-teal-300 border border-teal-500/20 transition-all duration-200 cursor-pointer hover:scale-105 active:scale-95"
                                    title="답안지 추가 (이 토픽의 원보고서 보기를 답안지탭에 추가합니다)"
                                  >
                                    <Copy size={14} />
                                  </button>
                                )}
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteTopic(topic.id, topic.title);
                                  }}
                                  className="inline-flex items-center justify-center p-1.5 rounded-xl bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 border border-rose-500/20 transition-all duration-200 cursor-pointer hover:scale-105 active:scale-95"
                                  title="삭제 (이 토픽과 모든 복습 일정을 영구 삭제합니다)"
                                >
                                  <Trash2 size={14} />
                                </button>
                                {topic.pdf_name && (topic.pdf_name.toLowerCase().endsWith('.html') || topic.pdf_name.toLowerCase().endsWith('.htm')) && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenHtmlEditModal(topic);
                                    }}
                                    className="inline-flex items-center justify-center p-1.5 rounded-xl bg-amber-950/60 hover:bg-amber-900/60 text-amber-300 border border-amber-500/20 transition-all duration-200 cursor-pointer hover:scale-105 active:scale-95"
                                    title="HTML 원문수정 (이 토픽의 원본 HTML 코드를 편집합니다)"
                                  >
                                    <FileCode size={14} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </section>
        )}
      </main>
      )}

      {showHtmlEditModal && (
        <ChunkErrorBoundary onClose={() => setShowHtmlEditModal(false)}>
          <React.Suspense fallback={null}>
            <HtmlEditModal
              editHtmlTextareaRef={editHtmlTextareaRef}
              editImages={editImages}
              editingHtmlCode={editingHtmlCode}
              editingHtmlTopicCategory={editingHtmlTopicCategory}
              editingHtmlTopicTitle={editingHtmlTopicTitle}
              handleEditImageUpload={handleEditImageUpload}
              handleSaveHtmlEdit={handleSaveHtmlEdit}
              loadingHtmlCode={loadingHtmlCode}
              removeEditImage={removeEditImage}
              savingHtmlCode={savingHtmlCode}
              setEditingHtmlCode={setEditingHtmlCode}
              setShowHtmlEditModal={setShowHtmlEditModal}
              showHtmlEditModal={showHtmlEditModal}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}

      {selectedTopic && (
        <ChunkErrorBoundary fullScreen onClose={() => setSelectedTopic(null)}>
          <React.Suspense fallback={FULL_SCREEN_FALLBACK}>
            <ReviewModal
              activeTutorInputKey={activeTutorInputKey}
              adjustingInputKey={adjustingInputKey}
              adjustingLoading={adjustingLoading}
              adjustingText={adjustingText}
              aiProgressMessage={aiProgressMessage}
              aiProgressPercent={aiProgressPercent}
              aiQuestions={aiQuestions}
              attachedImages={attachedImages}
              cellGradingLoading={cellGradingLoading}
              chatBodyRef={chatBodyRef}
              chatHistory={chatHistory}
              chatInputRef={chatInputRef}
              evaluatingJitKeys={evaluatingJitKeys}
              examTableGradingResults={examTableGradingResults}
              examTopic={examTopic}
              floatedTableId={floatedTableId}
              flushQuizScrollSave={flushQuizScrollSave}
              forceSaveActiveSessions={forceSaveActiveSessions}
              generatingSlideTopicIds={generatingSlideTopicIds}
              generatingTopicId={generatingTopicId}
              getDisplayReviewScore={getDisplayReviewScore}
              getSubjectiveColorClasses={getSubjectiveColorClasses}
              getSubjectiveContainerClasses={getSubjectiveContainerClasses}
              getSubjectiveStatusText={getSubjectiveStatusText}
              getSubjectiveTextColorClass={getSubjectiveTextColorClass}
              getTableBannerStatusText={getTableBannerStatusText}
              getTableBannerTitleClasses={getTableBannerTitleClasses}
              getTableContainerClasses={getTableContainerClasses}
              gradeAcronymQuestion={gradeAcronymQuestion}
              gradeSubjectiveQuestion={gradeSubjectiveQuestion}
              gradeTableQuestion={gradeTableQuestion}
              gradingLoading={gradingLoading}
              handleAcronymPromptRequest={handleAcronymPromptRequest}
              handleAdjustQuestion={handleAdjustQuestion}
              handleAskCardTutor={handleAskCardTutor}
              handleClearAttachedImage={handleClearAttachedImage}
              handleCloseReadOnlyQuiz={handleCloseReadOnlyQuiz}
              handleComposerImageAttach={handleComposerImageAttach}
              handleComposerPasteImage={handleComposerPasteImage}
              handleComposerSubmit={handleComposerSubmit}
              handleEvaluateJitAnswer={handleEvaluateJitAnswer}
              handleGenerateTopicProblem={handleGenerateTopicProblem}
              handleOpenAnswerPopup={handleOpenAnswerPopup}
              handleOpenManageTopicInstructionsModal={handleOpenManageTopicInstructionsModal}
              handleOpenOriginalReport={handleOpenOriginalReport}
              handleOpenTopicSlides={handleOpenTopicSlides}
              handleOverviewPromptRequest={handleOverviewPromptRequest}
              handlePullToRefreshReload={handlePullToRefreshReload}
              handleQuizCompleteClick={handleQuizCompleteClick}
              handleReadOnlyScoreUpdate={handleReadOnlyScoreUpdate}
              handleRegenerateQuestion={handleRegenerateQuestion}
              handleRemoveAttachedImage={handleRemoveAttachedImage}
              handleRequestHint={handleRequestHint}
              handleRequestOptionExplanation={handleRequestOptionExplanation}
              handleResetSingleReviewAnswer={handleResetSingleReviewAnswer}
              handleScrollQuestion={handleScrollQuestion}
              handleSwipeTouchEnd={handleSwipeTouchEnd}
              handleSwipeTouchStart={handleSwipeTouchStart}
              handleToggleFeedback={handleToggleFeedback}
              handleTogglePreferredModel={handleTogglePreferredModel}
              isChatLoading={isChatLoading}
              isDesktop={isDesktop}
              isDesktopNavOpen={isDesktopNavOpen}
              isMobileLandscape={isMobileLandscape}
              isSavingSession={isSavingSession}
              isTabletScreen={isTabletScreen}
              katexLoaded={katexLoaded}
              lastQuizScheduleId={lastQuizScheduleId}
              lastQuizScrollbarClickTime={lastQuizScrollbarClickTime}
              lastQuizTopicId={lastQuizTopicId}
              lastSyncStateRef={lastSyncStateRef}
              loadingAI={loadingAI}
              pdfjsLoaded={pdfjsLoaded}
              questionFeedback={questionFeedback}
              quizBodyRef={quizBodyRef}
              quizScrollSaverRef={quizScrollSaverRef}
              refreshActiveReviewSession={refreshActiveReviewSession}
              regeneratingReview={regeneratingReview}
              renderCardTutorChat={renderCardTutorChat}
              renderDetailedAcronymFeedback={renderDetailedAcronymFeedback}
              renderDetailedTableFeedback={renderDetailedTableFeedback}
              revealedQuestions={revealedQuestions}
              revealedQuestionsRef={revealedQuestionsRef}
              reviewMobileTab={reviewMobileTab}
              reviewOptionExplanations={reviewOptionExplanations}
              reviewPull={reviewPull}
              reviewQuizHandlers={reviewQuizHandlers}
              reviewRefreshing={reviewRefreshing}
              reviewSessionId={reviewSessionId}
              reviewSplitContainerRef={reviewSplitContainerRef}
              reviewTouchStartY={reviewTouchStartY}
              savedQuizScroll={savedQuizScroll}
              scrollToLastSolvedQuestion={scrollToLastSolvedQuestion}
              selectedAnswers={selectedAnswers}
              selectedTopic={selectedTopic}
              setActiveTutorInputKey={setActiveTutorInputKey}
              setAdjustingInputKey={setAdjustingInputKey}
              setAdjustingText={setAdjustingText}
              setAiError={setAiError}
              setAiQuestions={setAiQuestions}
              setAttachedImage={setAttachedImage}
              setChatHistory={setChatHistory}
              setExamShowAnswersState={setExamShowAnswersState}
              setFloatedTableId={setFloatedTableId}
              setFocusedQuestion={setFocusedQuestion}
              setIsFallback={setIsFallback}
              setLastActiveReview={setLastActiveReview}
              setOpenSections={setOpenSections}
              setRealTimeChatHistory={setRealTimeChatHistory}
              setRevealedQuestions={setRevealedQuestions}
              setReviewMobileTab={setReviewMobileTab}
              setReviewOptionExplanations={setReviewOptionExplanations}
              setReviewPull={setReviewPull}
              setReviewRefreshing={setReviewRefreshing}
              setSelectedAnswers={setSelectedAnswers}
              setSelectedTopic={setSelectedTopic}
              setShowAiHistoryModal={setShowAiHistoryModal}
              setShowAnswersState={setShowAnswersState}
              setShowMemoryTypeSelectPopup={setShowMemoryTypeSelectPopup}
              setShowMobileReviewMemoryPopup={setShowMobileReviewMemoryPopup}
              setTableAnswers={setTableAnswers}
              setTableGradingResults={setTableGradingResults}
              setTutorAnswers={setTutorAnswers}
              setTutorAttachedFormula={setTutorAttachedFormula}
              setTutorCollapsed={setTutorCollapsed}
              setTutorInputText={setTutorInputText}
              showExam={showExam}
              showFloatingCalculator={showFloatingCalculator}
              showMemoryTypeSelectPopup={showMemoryTypeSelectPopup}
              showMobileReviewMemoryPopup={showMobileReviewMemoryPopup}
              showNotification={showNotification}
              sidebarChatInputRef={sidebarChatInputRef}
              stableGradeSingleAcronymCell={stableGradeSingleAcronymCell}
              stableGradeSingleTableCell={stableGradeSingleTableCell}
              startResize={startResize}
              syncReviewSessionImmediately={syncReviewSessionImmediately}
              tableAnswers={tableAnswers}
              tableAnswersRef={tableAnswersRef}
              tableGradingResults={tableGradingResults}
              tabletNavHidden={tabletNavHidden}
              toggleOrFocusCalculator={toggleOrFocusCalculator}
              tutorAnswers={tutorAnswers}
              tutorAttachedFormula={tutorAttachedFormula}
              tutorCollapsed={tutorCollapsed}
              tutorFileInputRef={tutorFileInputRef}
              tutorInputText={tutorInputText}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}
      {(showHintModal || formulaConfirmTarget || formulaAddedTarget || exportAddedTarget || resetConfirmTarget || [engineeringStandardsMgr, gradingStandardsMgr, generationStandardsMgr, lockscreenStandardsMgr, otherStandardsMgr, topicInstructionsMgr].some(m => m.showManage || m.showEdit)) && (
        <ChunkErrorBoundary onClose={() => { setShowHintModal(false); setFormulaConfirmTarget(null); setFormulaAddedTarget(null); setExportAddedTarget(null); setResetConfirmTarget(null); [engineeringStandardsMgr, gradingStandardsMgr, generationStandardsMgr, lockscreenStandardsMgr, otherStandardsMgr, topicInstructionsMgr].forEach(m => { m.closeEdit(); m.closeManage(); }); }}>
          <React.Suspense fallback={null}>
            <MidConfirmModals
              StandardsManagerModal={StandardsManagerModal}
              chatBodyRef={chatBodyRef}
              engineeringStandardsMgr={engineeringStandardsMgr}
              exportAddedTarget={exportAddedTarget}
              formulaAddedTarget={formulaAddedTarget}
              formulaConfirmTarget={formulaConfirmTarget}
              generationStandardsMgr={generationStandardsMgr}
              getStageModel={getStageModel}
              gradingStandardsMgr={gradingStandardsMgr}
              handleAddSpecificFormula={handleAddSpecificFormula}
              handleHintHeaderMouseDown={handleHintHeaderMouseDown}
              handleHintHeaderTouchStart={handleHintHeaderTouchStart}
              handleResetReview={handleResetReview}
              hintModalPos={hintModalPos}
              hintText={hintText}
              isHintLoading={isHintLoading}
              katexLoaded={katexLoaded}
              lockscreenStandardsMgr={lockscreenStandardsMgr}
              mobileChatInputRef={mobileChatInputRef}
              otherStandardsMgr={otherStandardsMgr}
              requestOpenRealTimeTutor={requestOpenRealTimeTutor}
              resetConfirmTarget={resetConfirmTarget}
              setExamMobileTab={setExamMobileTab}
              setExportAddedTarget={setExportAddedTarget}
              setFormulaAddedTarget={setFormulaAddedTarget}
              setFormulaConfirmTarget={setFormulaConfirmTarget}
              setFormulaSubTab={setFormulaSubTab}
              setIsRealTimeTutorOpen={setIsRealTimeTutorOpen}
              setRealTimeTutorInput={setRealTimeTutorInput}
              setResetConfirmTarget={setResetConfirmTarget}
              setReviewMobileTab={setReviewMobileTab}
              setSelectedTopic={setSelectedTopic}
              setShowAcronymPromptModal={setShowAcronymPromptModal}
              setShowAnswerSheet={setShowAnswerSheet}
              setShowExam={setShowExam}
              setShowFormulaExam={setShowFormulaExam}
              setShowHintModal={setShowHintModal}
              setShowOverviewPromptModal={setShowOverviewPromptModal}
              setTutorAttachedFormula={setTutorAttachedFormula}
              setViewMode={setViewMode}
              showHintModal={showHintModal}
              showNotification={showNotification}
              sidebarChatInputRef={sidebarChatInputRef}
              topicInstructionsMgr={topicInstructionsMgr}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}

      {(showRegenTypeModal || showModelSelectModal || showAiHistoryModal) && (
        <ChunkErrorBoundary onClose={() => { setShowRegenTypeModal(false); setShowModelSelectModal(false); setShowAiHistoryModal(false); }}>
          <React.Suspense fallback={null}>
            <AiControlModals
        aiHistory={aiHistory}
        allowGradingFallback={allowGradingFallback}
        executeRegenerateQuestion={executeRegenerateQuestion}
        handleStageModelChange={handleStageModelChange}
        handleToggleGradingFallback={handleToggleGradingFallback}
        modelPopupPos={modelPopupPos}
        setAiHistory={setAiHistory}
        setRegenTargetInfo={setRegenTargetInfo}
        setShowAiHistoryModal={setShowAiHistoryModal}
        setShowModelSelectModal={setShowModelSelectModal}
        setShowRegenTypeModal={setShowRegenTypeModal}
        showAiHistoryModal={showAiHistoryModal}
        showModelSelectModal={showModelSelectModal}
        showRegenTypeModal={showRegenTypeModal}
        stageModels={stageModels}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}

      {showExam && (
        <ChunkErrorBoundary fullScreen onClose={() => setShowExam(false)}>
          <React.Suspense fallback={FULL_SCREEN_FALLBACK}>
            <ComprehensiveExamModal
              activeTutorInputKey={activeTutorInputKey}
              adjustingInputKey={adjustingInputKey}
              adjustingLoading={adjustingLoading}
              adjustingText={adjustingText}
              aiProgressMessage={aiProgressMessage}
              aiProgressPercent={aiProgressPercent}
              attachedImages={attachedImages}
              cellGradingLoading={cellGradingLoading}
              chatBodyRef={chatBodyRef}
              chatHistory={chatHistory}
              chatInputRef={chatInputRef}
              examAnswers={examAnswers}
              examBodyRef={examBodyRef}
              examMobileTab={examMobileTab}
              examOptionExplanations={examOptionExplanations}
              examPull={examPull}
              examQuestions={examQuestions}
              examQuizHandlers={examQuizHandlers}
              examRefreshing={examRefreshing}
              examRevealed={examRevealed}
              examSplitContainerRef={examSplitContainerRef}
              examTableAnswers={examTableAnswers}
              examTableAnswersRef={examTableAnswersRef}
              examTableGradingResults={examTableGradingResults}
              examTopic={examTopic}
              examTouchStartY={examTouchStartY}
              floatedTableId={floatedTableId}
              flushQuizScrollSave={flushQuizScrollSave}
              forceSaveActiveSessions={forceSaveActiveSessions}
              getExamTotalScore={getExamTotalScore}
              getSubjectiveColorClasses={getSubjectiveColorClasses}
              getSubjectiveContainerClasses={getSubjectiveContainerClasses}
              getSubjectiveStatusText={getSubjectiveStatusText}
              getSubjectiveTextColorClass={getSubjectiveTextColorClass}
              getTableBannerStatusText={getTableBannerStatusText}
              getTableBannerTitleClasses={getTableBannerTitleClasses}
              getTableContainerClasses={getTableContainerClasses}
              gradeAcronymQuestion={gradeAcronymQuestion}
              gradeSubjectiveQuestion={gradeSubjectiveQuestion}
              gradeTableQuestion={gradeTableQuestion}
              gradingLoading={gradingLoading}
              handleAcronymPromptRequest={handleAcronymPromptRequest}
              handleAddExamQuestions={handleAddExamQuestions}
              handleAdjustQuestion={handleAdjustQuestion}
              handleAskCardTutor={handleAskCardTutor}
              handleClearAttachedImage={handleClearAttachedImage}
              handleComposerImageAttach={handleComposerImageAttach}
              handleComposerPasteImage={handleComposerPasteImage}
              handleComposerSubmit={handleComposerSubmit}
              handleDeleteExamQuestion={handleDeleteExamQuestion}
              handleOpenAnswerPopup={handleOpenAnswerPopup}
              handleOverviewPromptRequest={handleOverviewPromptRequest}
              handlePullToRefreshReload={handlePullToRefreshReload}
              handleRefreshExamQuestions={handleRefreshExamQuestions}
              handleRegenerateQuestion={handleRegenerateQuestion}
              handleRemoveAttachedImage={handleRemoveAttachedImage}
              handleRequestHint={handleRequestHint}
              handleRequestOptionExplanation={handleRequestOptionExplanation}
              handleResetSingleExamAnswer={handleResetSingleExamAnswer}
              handleScrollExamQuestion={handleScrollExamQuestion}
              handleSwipeTouchEnd={handleSwipeTouchEnd}
              handleSwipeTouchStart={handleSwipeTouchStart}
              handleToggleFeedback={handleToggleFeedback}
              handleTogglePreferredModel={handleTogglePreferredModel}
              isChatLoading={isChatLoading}
              isDesktop={isDesktop}
              isDesktopNavOpen={isDesktopNavOpen}
              isMobileLandscape={isMobileLandscape}
              isTabletScreen={isTabletScreen}
              katexLoaded={katexLoaded}
              lastExamScrollbarClickTime={lastExamScrollbarClickTime}
              loadingExam={loadingExam}
              mobileChatInputRef={mobileChatInputRef}
              mobileTutorFileInputRef={mobileTutorFileInputRef}
              pdfjsLoaded={pdfjsLoaded}
              questionFeedback={questionFeedback}
              quizBodyRef={quizBodyRef}
              regeneratingExam={regeneratingExam}
              renderCardTutorChat={renderCardTutorChat}
              renderDetailedTableFeedback={renderDetailedTableFeedback}
              savedExamScroll={savedExamScroll}
              savedQuizScroll={savedQuizScroll}
              scrollToLastSolvedQuestion={scrollToLastSolvedQuestion}
              selectedTopic={selectedTopic}
              setActiveTutorInputKey={setActiveTutorInputKey}
              setAdjustingInputKey={setAdjustingInputKey}
              setAdjustingText={setAdjustingText}
              setAttachedImage={setAttachedImage}
              setChatHistory={setChatHistory}
              setExamAnswers={setExamAnswers}
              setExamMobileTab={setExamMobileTab}
              setExamOptionExplanations={setExamOptionExplanations}
              setExamPull={setExamPull}
              setExamQuestions={setExamQuestions}
              setExamRefreshing={setExamRefreshing}
              setExamRevealed={setExamRevealed}
              setExamShowAnswersState={setExamShowAnswersState}
              setExamTableAnswers={setExamTableAnswers}
              setExamTableGradingResults={setExamTableGradingResults}
              setExamTopic={setExamTopic}
              setFloatedTableId={setFloatedTableId}
              setFocusedQuestion={setFocusedQuestion}
              setRealTimeChatHistory={setRealTimeChatHistory}
              setSelectedTopic={setSelectedTopic}
              setShowAnswersState={setShowAnswersState}
              setShowExam={setShowExam}
              setTableAnswers={setTableAnswers}
              setTableGradingResults={setTableGradingResults}
              setTutorAnswers={setTutorAnswers}
              setTutorAttachedFormula={setTutorAttachedFormula}
              setTutorCollapsed={setTutorCollapsed}
              setTutorInputText={setTutorInputText}
              showExam={showExam}
              showFloatingCalculator={showFloatingCalculator}
              showNotification={showNotification}
              stableGradeSingleTableCell={stableGradeSingleTableCell}
              startResize={startResize}
              tabletNavHidden={tabletNavHidden}
              toggleOrFocusCalculator={toggleOrFocusCalculator}
              tutorAnswers={tutorAnswers}
              tutorAttachedFormula={tutorAttachedFormula}
              tutorCollapsed={tutorCollapsed}
              tutorInputText={tutorInputText}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}

      {showFormulaExam && (
        <ChunkErrorBoundary fullScreen onClose={() => setShowFormulaExam(false)}>
          <React.Suspense fallback={FULL_SCREEN_FALLBACK}>
            <FormulaExamModal
              acronymKeywordInputs={acronymKeywordInputs}
              activeEditAcronymCell={activeEditAcronymCell}
              activeEditCell={activeEditCell}
              editingAcronymId={editingAcronymId}
              editingAcronymText={editingAcronymText}
              editingAcronymValue={editingAcronymValue}
              editingCellValue={editingCellValue}
              editingFormulaIdx={editingFormulaIdx}
              editingFormulaText={editingFormulaText}
              editingOverviewId={editingOverviewId}
              editingOverviewText={editingOverviewText}
              editingTableIdx={editingTableIdx}
              editingTableText={editingTableText}
              editingTipIdx={editingTipIdx}
              editingTipText={editingTipText}
              expandedAcronymIds={expandedAcronymIds}
              expandedOverviewIds={expandedOverviewIds}
              expandedTableIds={expandedTableIds}
              forceSaveActiveSessions={forceSaveActiveSessions}
              formulaAcronyms={formulaAcronyms}
              formulaAttachedImage={formulaAttachedImage}
              formulaBodyRef={formulaBodyRef}
              formulaChatBodyRef={formulaChatBodyRef}
              formulaChatHistory={formulaChatHistory}
              formulaChatInput={formulaChatInput}
              formulaImages={formulaImages}
              formulaInputRevealed={formulaInputRevealed}
              formulaMobileTab={formulaMobileTab}
              formulaOverviews={formulaOverviews}
              formulaPull={formulaPull}
              formulaQuestions={formulaQuestions}
              formulaRefreshing={formulaRefreshing}
              formulaRevealed={formulaRevealed}
              formulaSearchQuery={formulaSearchQuery}
              formulaSplitContainerRef={formulaSplitContainerRef}
              formulaSubTab={formulaSubTab}
              formulaTables={formulaTables}
              formulaTouchStartY={formulaTouchStartY}
              formulaTutorFileInputRef={formulaTutorFileInputRef}
              generatingSlideTopicIds={generatingSlideTopicIds}
              getAcronymRows={getAcronymRows}
              handleAcronymPromptRequest={handleAcronymPromptRequest}
              handleAddAcronymKeyword={handleAddAcronymKeyword}
              handleAddAcronymRow={handleAddAcronymRow}
              handleAddColumn={handleAddColumn}
              handleAddRow={handleAddRow}
              handleClearFormulaAttachedImage={handleClearFormulaAttachedImage}
              handleDeleteAcronymCard={handleDeleteAcronymCard}
              handleDeleteAcronymRow={handleDeleteAcronymRow}
              handleDeleteColumn={handleDeleteColumn}
              handleDeriveFormula={handleDeriveFormula}
              handleFormulaImageAttachment={handleFormulaImageAttachment}
              handleFormulaPasteImage={handleFormulaPasteImage}
              handleFormulaSelect={handleFormulaSelect}
              handleGenerateFormulaProblem={handleGenerateFormulaProblem}
              handleMoveAcronymRow={handleMoveAcronymRow}
              handleMoveColumn={handleMoveColumn}
              handleMoveRow={handleMoveRow}
              handleOpenAnswerSheet={handleOpenAnswerSheet}
              handleOpenExam={handleOpenExam}
              handleOpenImagePreviewModal={handleOpenImagePreviewModal}
              handleOpenLastActiveReview={handleOpenLastActiveReview}
              handleOpenOriginalReport={handleOpenOriginalReport}
              handleOpenTopicSlides={handleOpenTopicSlides}
              handleOptimizeAcronym={handleOptimizeAcronym}
              handleOverviewPromptRequest={handleOverviewPromptRequest}
              handleRecommendKeywordClick={handleRecommendKeywordClick}
              handleRefreshFormula={handleRefreshFormula}
              handleRefreshOverview={handleRefreshOverview}
              handleRegenerateAcronym={handleRegenerateAcronym}
              handleRegenerateTable={handleRegenerateTable}
              handleSaveFormulaAcronyms={handleSaveFormulaAcronyms}
              handleSaveFormulaImages={handleSaveFormulaImages}
              handleSaveFormulaOverviews={handleSaveFormulaOverviews}
              handleSaveFormulaQuestions={handleSaveFormulaQuestions}
              handleSaveFormulaTables={handleSaveFormulaTables}
              handleScrollFormula={handleScrollFormula}
              handleSendFormulaChatMessage={handleSendFormulaChatMessage}
              handleSwipeTouchEnd={handleSwipeTouchEnd}
              handleSwipeTouchStart={handleSwipeTouchStart}
              handleTogglePreferredModel={handleTogglePreferredModel}
              handleUpdateAcronymRowCell={handleUpdateAcronymRowCell}
              handleUpdateAcronymSentence={handleUpdateAcronymSentence}
              isDesktop={isDesktop}
              isDesktopNavOpen={isDesktopNavOpen}
              isFormulaChatLoading={isFormulaChatLoading}
              isMobileLandscape={isMobileLandscape}
              isTabletScreen={isTabletScreen}
              katexLoaded={katexLoaded}
              lastActiveReview={lastActiveReview}
              latestFormulaQuestionsRef={latestFormulaQuestionsRef}
              loadFormulaAcronyms={loadFormulaAcronyms}
              loadFormulaOverviews={loadFormulaOverviews}
              loadFormulaQuestions={loadFormulaQuestions}
              loadFormulaTables={loadFormulaTables}
              loadingFormula={loadingFormula}
              loadingFormulaAcronyms={loadingFormulaAcronyms}
              loadingFormulaOverviews={loadingFormulaOverviews}
              loadingFormulaTables={loadingFormulaTables}
              lockedAcronymIds={lockedAcronymIds}
              lockedOverviewIds={lockedOverviewIds}
              lockedTableIds={lockedTableIds}
              quizBodyRef={quizBodyRef}
              refreshingFormulaIdx={refreshingFormulaIdx}
              saveFormulaChatHistory={saveFormulaChatHistory}
              savedFormulaScroll={savedFormulaScroll}
              savedQuizScroll={savedQuizScroll}
              scrollToFormulaCard={scrollToFormulaCard}
              selectedFormulaIdx={selectedFormulaIdx}
              selectedTopic={selectedTopic}
              setAcronymKeywordInputs={setAcronymKeywordInputs}
              setActiveEditAcronymCell={setActiveEditAcronymCell}
              setActiveEditCell={setActiveEditCell}
              setEditingAcronymId={setEditingAcronymId}
              setEditingAcronymText={setEditingAcronymText}
              setEditingAcronymValue={setEditingAcronymValue}
              setEditingCellValue={setEditingCellValue}
              setEditingFormulaIdx={setEditingFormulaIdx}
              setEditingFormulaText={setEditingFormulaText}
              setEditingOverviewId={setEditingOverviewId}
              setEditingOverviewText={setEditingOverviewText}
              setEditingTableIdx={setEditingTableIdx}
              setEditingTableText={setEditingTableText}
              setEditingTipIdx={setEditingTipIdx}
              setEditingTipText={setEditingTipText}
              setExpandedAcronymIds={setExpandedAcronymIds}
              setExpandedOverviewIds={setExpandedOverviewIds}
              setExpandedTableIds={setExpandedTableIds}
              setFormulaAcronyms={setFormulaAcronyms}
              setFormulaChatInput={setFormulaChatInput}
              setFormulaImages={setFormulaImages}
              setFormulaInputRevealed={setFormulaInputRevealed}
              setFormulaMobileTab={setFormulaMobileTab}
              setFormulaOverviews={setFormulaOverviews}
              setFormulaPull={setFormulaPull}
              setFormulaQuestions={setFormulaQuestions}
              setFormulaRefreshing={setFormulaRefreshing}
              setFormulaRevealed={setFormulaRevealed}
              setFormulaSearchQuery={setFormulaSearchQuery}
              setFormulaSubTab={setFormulaSubTab}
              setFormulaTables={setFormulaTables}
              setLockedAcronymIds={setLockedAcronymIds}
              setLockedOverviewIds={setLockedOverviewIds}
              setLockedTableIds={setLockedTableIds}
              setQuizPopupItem={setQuizPopupItem}
              setQuizPopupType={setQuizPopupType}
              setSelectedTopic={setSelectedTopic}
              setShowAnswerSheet={setShowAnswerSheet}
              setShowExam={setShowExam}
              setShowFormulaExam={setShowFormulaExam}
              setShowMemoryTypeSelectPopup={setShowMemoryTypeSelectPopup}
              setShowTheoryExam={setShowTheoryExam}
              setViewMode={setViewMode}
              showFloatingCalculator={showFloatingCalculator}
              showFormulaExam={showFormulaExam}
              showMemoryTypeSelectPopup={showMemoryTypeSelectPopup}
              showNotification={showNotification}
              startResize={startResize}
              tableRegeneratingIds={tableRegeneratingIds}
              tabletNavHidden={tabletNavHidden}
              toggleOrFocusCalculator={toggleOrFocusCalculator}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}

      {showAnswerSheet && (
        <ChunkErrorBoundary fullScreen onClose={() => setShowAnswerSheet(false)}>
          <React.Suspense fallback={FULL_SCREEN_FALLBACK}>
            <AnswerSheetModal
        answersheetAutoExtractedTitleRef={answersheetAutoExtractedTitleRef}
        answersheetBodyRef={answersheetBodyRef}
        answersheetDragActive={answersheetDragActive}
        answersheetFile={answersheetFile}
        answersheetFileInputRef={answersheetFileInputRef}
        answersheetInputRevealed={answersheetInputRevealed}
        answersheetMobileTab={answersheetMobileTab}
        answersheetPull={answersheetPull}
        answersheetQuestions={answersheetQuestions}
        answersheetRefreshing={answersheetRefreshing}
        answersheetSearchQuery={answersheetSearchQuery}
        answersheetSplitContainerRef={answersheetSplitContainerRef}
        answersheetTextareaRef={answersheetTextareaRef}
        answersheetTouchStartY={answersheetTouchStartY}
        answersheetUploadTitle={answersheetUploadTitle}
        editAnswersheetTitle={editAnswersheetTitle}
        editingAnswersheetIdx={editingAnswersheetIdx}
        getCategoryBadgeText={getCategoryBadgeText}
        handleAcronymPromptRequest={handleAcronymPromptRequest}
        handleAnswersheetDrag={handleAnswersheetDrag}
        handleAnswersheetDrop={handleAnswersheetDrop}
        handleAnswersheetFileChange={handleAnswersheetFileChange}
        handleOpenExam={handleOpenExam}
        handleOpenFormulaExam={handleOpenFormulaExam}
        handleOpenLastActiveReview={handleOpenLastActiveReview}
        handleOverviewPromptRequest={handleOverviewPromptRequest}
        handleSaveAnswersheetQuestions={handleSaveAnswersheetQuestions}
        handleUploadAnswersheetPdf={handleUploadAnswersheetPdf}
        isDesktop={isDesktop}
        isDesktopNavOpen={isDesktopNavOpen}
        isMobileLandscape={isMobileLandscape}
        isTabletScreen={isTabletScreen}
        lastActiveReview={lastActiveReview}
        latestAnswersheetQuestionsRef={latestAnswersheetQuestionsRef}
        loadAnswersheetQuestions={loadAnswersheetQuestions}
        savedAnswersheetScroll={savedAnswersheetScroll}
        setAnswersheetFile={setAnswersheetFile}
        setAnswersheetInputRevealed={setAnswersheetInputRevealed}
        setAnswersheetPull={setAnswersheetPull}
        setAnswersheetQuestions={setAnswersheetQuestions}
        setAnswersheetRefreshing={setAnswersheetRefreshing}
        setAnswersheetRevealed={setAnswersheetRevealed}
        setAnswersheetSearchQuery={setAnswersheetSearchQuery}
        setAnswersheetUploadTitle={setAnswersheetUploadTitle}
        setEditAnswersheetTitle={setEditAnswersheetTitle}
        setEditingAnswersheetIdx={setEditingAnswersheetIdx}
        setFormulaSubTab={setFormulaSubTab}
        setSelectedTopic={setSelectedTopic}
        setShowAnswerSheet={setShowAnswerSheet}
        setShowExam={setShowExam}
        setShowFormulaExam={setShowFormulaExam}
        setShowTheoryExam={setShowTheoryExam}
        setViewMode={setViewMode}
        showAnswerSheet={showAnswerSheet}
        showFloatingCalculator={showFloatingCalculator}
        showNotification={showNotification}
        startResize={startResize}
        tabletNavHidden={tabletNavHidden}
        toggleOrFocusCalculator={toggleOrFocusCalculator}
        uploadingAnswersheetPdf={uploadingAnswersheetPdf}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}
      {/* Floating Vertical Navigation - Left Center (Desktop Only, Rendered at end for DOM order stacking context safety) */}
      {(isDesktop || (!(showFormulaExam || showExam || showTheoryExam || showAnswerSheet) && !isModalOpen)) && (
        <>
          {/* Tablet: invisible left-edge swipe zone (40px wide) shown when nav is hidden */}
          {isTabletScreen && tabletNavHidden && (
            <div
              className="fixed left-0 top-0 w-10 h-full z-[95] floating-left-sidebar-swipe-zone"
              style={{ touchAction: 'none' }}
              aria-hidden="true"
            />
          )}

          {/* PC Floating Action Button to unfold left sidebar when collapsed */}
          {isDesktop && !isDesktopNavOpen && (
            <button
              onClick={toggleDesktopNav}
              className="fixed left-0 top-1/2 -translate-y-1/2 z-[95] flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-r-2xl glass-panel bg-slateCustom-950/95 border-r border-y border-brand-500/50 shadow-[4px_0_24px_rgba(99,102,241,0.25)] hover:border-brand-400 hover:shadow-[4px_0_30px_rgba(99,102,241,0.45)] text-brand-400 hover:text-white transition-all duration-300 hover:scale-105 active:scale-95 cursor-pointer group"
              title="네비게이션 메뉴 펼치기 (클릭)"
            >
              <ChevronRight size={18} className="group-hover:translate-x-0.5 transition-transform text-brand-400 group-hover:text-white" />
              <span className="text-[10px] font-black tracking-tight text-slate-300 group-hover:text-white [writing-mode:vertical-rl] select-none">
                메뉴
              </span>
            </button>
          )}

          {/* Nav panel – slides in/out on tablet and PC desktop */}
          <div
            className="fixed left-4 top-1/2 -translate-y-1/2 hidden md:flex flex-col gap-3.5 glass-panel p-3 border border-slate-800 shadow-2xl z-[90] rounded-2xl glow-purple animate-fade-in floating-left-sidebar"
            style={isTabletScreen ? {
              transform: `translateX(${tabletNavHidden ? 'calc(-100% - 2rem)' : '0'}) translateY(-50%)`,
              transition: 'transform 0.35s cubic-bezier(0.4, 0, 0.2, 1)',
            } : {
              transform: isDesktopNavOpen ? 'translateX(0) translateY(-50%)' : 'translateX(calc(-100% - 2rem)) translateY(-50%)',
              transition: 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
              pointerEvents: isDesktopNavOpen ? 'auto' : 'none',
            }}
          >
            {/* Header with Collapse Button for PC Desktop */}
            {isDesktop && (
              <div className="flex items-center justify-between pb-1.5 border-b border-slate-800/80 mb-0.5 w-full">
                <div className="flex items-center gap-1.5 pl-1">
                  <Brain size={13} className="text-brand-400" />
                  <span className="text-[10px] font-black text-slate-300 select-none">메뉴</span>
                </div>
                <button
                  onClick={toggleDesktopNav}
                  className="flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700/60 text-slate-400 hover:text-white transition-all cursor-pointer active:scale-95"
                  title="사이드바 접기 (버튼으로 감추기)"
                >
                  <ChevronLeft size={13} />
                  <span className="text-[9px] font-bold">접기</span>
                </button>
              </div>
            )}

            {/* Attached Handle Tab on Sidebar Right Edge for convenient closing */}
            {isDesktop && isDesktopNavOpen && (
              <button
                onClick={toggleDesktopNav}
                className="absolute -right-3.5 top-1/2 -translate-y-1/2 w-4 h-12 rounded-r-lg glass-panel bg-slateCustom-950 border-r border-y border-slate-700/80 hover:border-brand-500/60 flex items-center justify-center text-slate-400 hover:text-white shadow-lg transition-all cursor-pointer group"
                title="사이드바 접기"
              >
                <ChevronLeft size={12} className="group-hover:-translate-x-0.5 transition-transform" />
              </button>
            )}
            <button
              onClick={async () => {
                forceSaveActiveSessions();
                setViewMode('dashboard');
                setSelectedTopic(null);
                setShowExam(false);
                setShowFormulaExam(false);
                setShowTheoryExam(false);
                setShowAnswerSheet(false);
                // Keep visible briefly after click on tablet
                if (isTabletScreen) showTabletNavBriefly();
              }}
              className={`flex flex-col items-center justify-center gap-2 w-20 h-20 rounded-xl transition-all duration-300 transform hover:scale-105 active:scale-95 ${
                viewMode === 'dashboard' && !selectedTopic && !showExam && !showFormulaExam && !showTheoryExam && !showAnswerSheet
                  ? 'bg-gradient-to-tr from-brand-600 to-indigo-500 text-white shadow-lg glow-purple'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
              }`}
              title="오늘의 복습"
            >
              <Calendar size={20} />
              <span className="text-[10px] font-bold tracking-tight">오늘의 복습</span>
            </button>
            <button
              onClick={async () => {
                forceSaveActiveSessions();
                setViewMode('all_topics');
                setSelectedTopic(null);
                setShowExam(false);
                setShowFormulaExam(false);
                setShowTheoryExam(false);
                setShowAnswerSheet(false);
                if (isTabletScreen) showTabletNavBriefly();
              }}
              className={`flex flex-col items-center justify-center gap-2 w-20 h-20 rounded-xl transition-all duration-300 transform hover:scale-105 active:scale-95 ${
                viewMode === 'all_topics' && !selectedTopic && !showExam && !showFormulaExam && !showTheoryExam && !showAnswerSheet
                  ? 'bg-gradient-to-tr from-brand-600 to-indigo-500 text-white shadow-lg glow-purple'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
              }`}
              title={`복습토픽 (${allTopics.length})`}
            >
              <List size={20} />
              <span className="text-[10px] font-bold tracking-tight">복습토픽</span>
              <span className="text-[9px] px-1.5 py-0.5 bg-slateCustom-950 text-brand-400 rounded-full border border-brand-500/20 font-black">{allTopics.length}</span>
            </button>
            {/* 종합평가 버튼 */}
            <button
              onClick={async () => {
                forceSaveActiveSessions();
                setSelectedTopic(null);
                setShowFormulaExam(false);
                setShowTheoryExam(false);
                setShowAnswerSheet(false);
                handleOpenExam();
                if (isTabletScreen) showTabletNavBriefly();
              }}
              className={`flex flex-col items-center justify-center gap-2 w-20 h-20 rounded-xl transition-all duration-300 transform hover:scale-105 active:scale-95 ${
                showExam
                  ? 'bg-gradient-to-tr from-amber-600 to-yellow-500 text-white shadow-lg glow-amber'
                  : 'text-amber-400 hover:text-amber-200 hover:bg-amber-950/40'
              }`}
              title="전체 소스 기반 70문항 종합평가"
            >
              <Award size={20} />
              <span className="text-[10px] font-bold tracking-tight">종합평가</span>
            </button>
            {/* 필수공식 4개 버튼 + 그림 단독 버튼 세트 */}
            <div className="flex flex-col gap-1 w-20">
              {/* 필수공식 버튼 4개 조합 */}
              <div 
                className={`grid grid-cols-2 grid-rows-2 gap-1 w-full h-20 rounded-xl transition-all duration-300 transform hover:scale-105 p-1 ${
                  showFormulaExam && formulaSubTab !== 'image'
                    ? 'bg-rose-955/40 border border-rose-500/30 shadow-lg glow-rose' 
                    : 'bg-slate-900/60 border border-slate-800 hover:bg-slate-800/20'
                }`}
                title="필수공식 (공식, 표, 앞글자, 개요)"
              >
                {[
                  { label: '공식', tab: 'formula' },
                  { label: '표', tab: 'table' },
                  { label: '앞글자', tab: 'acronym' },
                  { label: '개요', tab: 'overview' }
                ].map((b) => (
                  <button
                    key={b.tab}
                    onClick={async () => {
                      forceSaveActiveSessions();
                      setSelectedTopic(null);
                      setShowExam(false);
                      setShowTheoryExam(false);
                      setShowAnswerSheet(false);
                      setFormulaSubTab(b.tab);
                      handleOpenFormulaExam();
                      if (isTabletScreen) showTabletNavBriefly();
                    }}
                    className={`rounded-lg flex items-center justify-center text-[10px] font-extrabold cursor-pointer transition-all duration-150 active:scale-95 select-none ${
                      showFormulaExam && formulaSubTab === b.tab
                        ? 'bg-rose-600 text-white shadow-sm border border-rose-500/20'
                        : 'bg-slateCustom-950/40 text-slate-400 hover:text-slate-200 border border-slate-850 hover:bg-slate-900/40'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>

              {/* 그림 단독 버튼 */}
              <button
                onClick={async () => {
                  forceSaveActiveSessions();
                  setSelectedTopic(null);
                  setShowExam(false);
                  setShowTheoryExam(false);
                  setShowAnswerSheet(false);
                  setFormulaSubTab('image');
                  handleOpenFormulaExam();
                  if (isTabletScreen) showTabletNavBriefly();
                }}
                className={`flex items-center justify-center gap-1.5 w-full h-9 rounded-xl transition-all duration-300 transform hover:scale-105 active:scale-95 ${
                  showFormulaExam && formulaSubTab === 'image'
                    ? 'bg-gradient-to-tr from-brand-600 to-indigo-500 text-white shadow-lg glow-purple'
                    : 'bg-slate-900/60 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800/40'
                }`}
                title="필수 암기 그림 자료"
              >
                <Image size={13} />
                <span className="text-[10px] font-bold tracking-tight select-none">그림</span>
              </button>

              {/* 플로팅 버튼 */}
              <button
                onClick={() => setShowFloatingMemorization(prev => !prev)}
                className={`flex items-center justify-center gap-1.5 w-full h-9 rounded-xl transition-all duration-300 transform hover:scale-105 active:scale-95 ${
                  showFloatingMemorization
                    ? 'bg-gradient-to-tr from-violet-600 to-fuchsia-500 text-white shadow-lg glow-purple'
                    : 'bg-slate-900/60 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800/40'
                }`}
                title="암기 자료 플로팅 창 토글"
              >
                <Layers size={13} />
                <span className="text-[10px] font-bold tracking-tight select-none">플로팅</span>
              </button>
            </div>

            {/* AI이력 버튼 */}
            <button
              onClick={() => setShowAiHistoryModal(true)}
              className={`flex flex-col items-center justify-center gap-2 w-20 h-20 rounded-xl transition-all duration-300 transform hover:scale-105 active:scale-95 ${
                showAiHistoryModal
                  ? 'bg-slate-800 text-white shadow-lg border border-slate-700/60'
                  : 'bg-slate-900/60 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800/40'
              }`}
              title="AI 작업 이력 및 자가검증 교정 로그를 조회합니다."
            >
              <Clock size={20} className="text-violet-400" />
              <span className="text-[10px] font-bold tracking-tight select-none">AI이력</span>
            </button>

                        {/* 답안지 버튼 */}
            <button
              onClick={async () => {
                forceSaveActiveSessions();
                setSelectedTopic(null);
                setShowExam(false);
                setShowFormulaExam(false);
                setShowTheoryExam(false);
                handleOpenAnswerSheet();
                if (isTabletScreen) showTabletNavBriefly();
              }}
              className={`flex flex-col items-center justify-center gap-2 w-20 h-20 rounded-xl transition-all duration-300 transform hover:scale-105 active:scale-95 ${
                showAnswerSheet
                  ? 'bg-gradient-to-tr from-emerald-600 to-teal-500 text-white shadow-lg glow-emerald'
                  : 'text-emerald-400 hover:text-emerald-200 hover:bg-emerald-950/40'
              }`}
              title="모범 답안지 및 기술 보고서 학습"
            >
              <span className="text-[14px] font-bold tracking-tight">답</span>
            </button>

            {/* Build & Neon Sync Info */}
            {isDesktop && (
              <div className="flex flex-col gap-1 mt-1 text-[8.5px] font-bold tracking-tight leading-tight select-none w-20 border-t border-slate-800/80 pt-2 text-left px-0.5 shrink-0">
                <span className="text-slate-500 whitespace-nowrap">
                  build : {buildTimeStr}
                </span>
                <span className="text-cyan-400/90 whitespace-nowrap font-semibold">
                  neon : {lastNeonSyncTime 
                    ? `${String(lastNeonSyncTime.getMonth() + 1).padStart(2, '0')}.${String(lastNeonSyncTime.getDate()).padStart(2, '0')} ${String(lastNeonSyncTime.getHours()).padStart(2, '0')}:${String(lastNeonSyncTime.getMinutes()).padStart(2, '0')}`
                    : '대기'}
                </span>
              </div>
            )}
          </div>
        </>
      )}

      {selectedTopic && !isDesktop && (
        <DraggableFloatingButton
          currentTab={reviewMobileTab}
          onToggle={(targetTab) => {
            setReviewMobileTab(targetTab);
            if (targetTab === 'list') {
              reviewSplitContainerRef.current?.scrollTo({ left: 0 });
            } else {
              const containerWidth = reviewSplitContainerRef.current?.clientWidth || 0;
              reviewSplitContainerRef.current?.scrollTo({ left: containerWidth });
            }
          }}
          theme="violet"
          onPullMove={(dy) => {
            if (dy > 0) {
              const dist = Math.min(dy * 0.4, 80);
              setReviewPull(dist);
            }
          }}
          onPullEnd={(dy) => {
            if (dy >= 60) {
              setReviewRefreshing(true);
              setReviewPull(40);
              showNotification('새로고침 중...', 'info');
              setTimeout(() => {
                handlePullToRefreshReload('review');
              }, 500);
            } else {
              setReviewPull(0);
            }
          }}
        />
      )}

      {showExam && !isDesktop && (
        <DraggableFloatingButton
          currentTab={examMobileTab}
          onToggle={(targetTab) => {
            setExamMobileTab(targetTab);
            if (targetTab === 'list') {
              examSplitContainerRef.current?.scrollTo({ left: 0 });
            } else {
              const containerWidth = examSplitContainerRef.current?.clientWidth || 0;
              examSplitContainerRef.current?.scrollTo({ left: containerWidth });
            }
          }}
          theme="amber"
          onPullMove={(dy) => {
            if (dy > 0) {
              const dist = Math.min(dy * 0.4, 80);
              setExamPull(dist);
            }
          }}
          onPullEnd={(dy) => {
            if (dy >= 60) {
              setExamRefreshing(true);
              setExamPull(40);
              showNotification('새로고침 중...', 'info');
              setTimeout(() => {
                handlePullToRefreshReload('exam');
              }, 500);
            } else {
              setExamPull(0);
            }
          }}
        />
      )}

      {showFormulaExam && !isDesktop && (
        <DraggableFloatingButton
          currentTab={formulaMobileTab}
          onToggle={(targetTab) => {
            setFormulaMobileTab(targetTab);
            if (targetTab === 'list') {
              formulaSplitContainerRef.current?.scrollTo({ left: 0 });
            } else {
              const containerWidth = formulaSplitContainerRef.current?.clientWidth || 0;
              formulaSplitContainerRef.current?.scrollTo({ left: containerWidth });
            }
          }}
          theme="rose"
        />
      )}

      {(hasOpenedCalcRef.current || isFloatingCalcOpen) && (
        <ChunkErrorBoundary isOpen={isFloatingCalcOpen} onClose={handleCloseFloatingCalculator}>
          <React.Suspense fallback={null}>
            <FloatingCalculator
              isVisible={isFloatingCalcOpen}
              onClose={handleCloseFloatingCalculator}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}

      {(hasOpenedMemorizationRef.current || isFloatingMemoOpen) && (
        <ChunkErrorBoundary isOpen={isFloatingMemoOpen} onClose={handleCloseFloatingMemorization}>
          <React.Suspense fallback={null}>
            <FloatingMemorization
              isVisible={isFloatingMemoOpen}
              onClose={handleCloseFloatingMemorization}
              focusedQuestion={isFloatingMemoOpen ? focusedQuestion : null}
              pendingMemoSelectIdRef={pendingMemoSelectIdRef}
              memoMountedRef={memoMountedRef}
          formulaTables={formulaTables}
          setFormulaTables={setFormulaTables}
          loadingFormulaTables={loadingFormulaTables}
          expandedTableIds={expandedTableIds}
          setExpandedTableIds={setExpandedTableIds}
          handleSaveFormulaTables={handleSaveFormulaTables}
          editingTableIdx={editingTableIdx}
          setEditingTableIdx={setEditingTableIdx}
          editingTableText={editingTableText}
          setEditingTableText={setEditingTableText}
          formulaAcronyms={formulaAcronyms}
          setFormulaAcronyms={setFormulaAcronyms}
          loadingFormulaAcronyms={loadingFormulaAcronyms}
          handleSaveFormulaAcronyms={handleSaveFormulaAcronyms}
          editingAcronymId={editingAcronymId}
          setEditingAcronymId={setEditingAcronymId}
          editingAcronymText={editingAcronymText}
          setEditingAcronymText={setEditingAcronymText}
          handleUpdateAcronymSentence={handleUpdateAcronymSentence}
          handleUpdateAcronymRowCell={handleUpdateAcronymRowCell}
          handleDeleteAcronymCard={handleDeleteAcronymCard}
          handleOptimizeAcronym={handleOptimizeAcronym}
          handleRegenerateAcronym={handleRegenerateAcronym}
          handleAddAcronymKeyword={handleAddAcronymKeyword}
          getAcronymRows={getAcronymRows}
          formulaOverviews={formulaOverviews}
          setFormulaOverviews={setFormulaOverviews}
          loadingFormulaOverviews={loadingFormulaOverviews}
          handleSaveFormulaOverviews={handleSaveFormulaOverviews}
          formulaImages={formulaImages}
          setFormulaImages={setFormulaImages}
          handleSaveFormulaImages={handleSaveFormulaImages}
          showNotification={showNotification}
          API_BASE={API_BASE}
          LatexRenderer={LatexRenderer}
          katexLoaded={katexLoaded}
          isDesktop={isDesktop}
          handleRegenerateTable={handleRegenerateTable}
          tableRegeneratingIds={tableRegeneratingIds}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}

      {(selectionPopup.show || isRealTimeTutorOpen) && (
        <ChunkErrorBoundary isOpen={Boolean(selectionPopup.show || isRealTimeTutorOpen)} onClose={() => { setSelectionPopup(prev => ({ ...prev, show: false })); setIsRealTimeTutorOpen(false); }}>
          <React.Suspense fallback={null}>
            <GlobalTutorPopups
              generatingSlideTopicIds={generatingSlideTopicIds}
              handleClearRealTimeAttachedImage={handleClearRealTimeAttachedImage}
              handleDragAiSubmit={handleDragAiSubmit}
              handlePopupDragStart={handlePopupDragStart}
              handleRealTimeChatScroll={handleRealTimeChatScroll}
              handleRealTimeDragOver={handleRealTimeDragOver}
              handleRealTimeDrop={handleRealTimeDrop}
              handleRealTimeImageAttachment={handleRealTimeImageAttachment}
              handleRealTimeMoveStart={handleRealTimeMoveStart}
              handleRealTimePasteImage={handleRealTimePasteImage}
              handleRealTimeResizeStart={handleRealTimeResizeStart}
              handleSendRealTimeMessage={handleSendRealTimeMessage}
              handleStartSlideGeneration={handleStartSlideGeneration}
              isDesktop={isDesktop}
              isRealTimeChatLoading={isRealTimeChatLoading}
              isRealTimeTutorOpen={isRealTimeTutorOpen}
              katexLoaded={katexLoaded}
              onConsumeRealTimeTutorFocus={handleConsumeRealTimeTutorFocus}
              realTimeAttachedImage={realTimeAttachedImage}
              realTimeChatBodyRef={realTimeChatBodyRef}
              realTimeChatHistory={realTimeChatHistory}
              realTimeFileInputRef={realTimeFileInputRef}
              realTimeTutorFocusReq={realTimeTutorFocusReq}
              realTimeTutorInput={realTimeTutorInput}
              realTimeTutorInputRef={realTimeTutorInputRef}
              scrollToLastTutorResponse={scrollToLastTutorResponse}
              selectedTopic={selectedTopic}
              selectionPopup={selectionPopup}
              setIsRealTimeTutorOpen={setIsRealTimeTutorOpen}
              setRealTimeChatHistory={setRealTimeChatHistory}
              setRealTimeTutorInput={setRealTimeTutorInput}
              setSelectionPopup={setSelectionPopup}
              showLockscreenQuiz={showLockscreenQuiz}
              showNotification={showNotification}
              showTopicSlideModal={showTopicSlideModal}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}

      {(tableConfirmTarget || acronymConfirmTarget || showAcronymPromptModal || activeAnswerPopupData) && (
        <ChunkErrorBoundary onClose={() => { setTableConfirmTarget(null); setAcronymConfirmTarget(null); setShowAcronymPromptModal(false); setActiveAnswerPopupData(null); }}>
          <React.Suspense fallback={null}>
            <ExportPreQuizModals
              acronymConfirmTarget={acronymConfirmTarget}
              acronymPromptCount={acronymPromptCount}
              acronymPromptImage={acronymPromptImage}
              acronymPromptTopic={acronymPromptTopic}
              acronymRecommendations={acronymRecommendations}
              activeAnswerPopupData={activeAnswerPopupData}
              formulaAcronyms={formulaAcronyms}
              getAcronymRows={getAcronymRows}
              handleAcronymClipboardRead={handleAcronymClipboardRead}
              handleAcronymPaste={handleAcronymPaste}
              handleAnswerPopupMoveStart={handleAnswerPopupMoveStart}
              handleConfirmAcronymExport={handleConfirmAcronymExport}
              handleConfirmTableExport={handleConfirmTableExport}
              handleGenerateAcronymSubmit={handleGenerateAcronymSubmit}
              handleGeneratorPopupMoveStart={handleGeneratorPopupMoveStart}
              isAcronymRecommending={isAcronymRecommending}
              isDesktop={isDesktop}
              katexLoaded={katexLoaded}
              setAcronymConfirmTarget={setAcronymConfirmTarget}
              setAcronymPromptCount={setAcronymPromptCount}
              setAcronymPromptImage={setAcronymPromptImage}
              setAcronymPromptTopic={setAcronymPromptTopic}
              setAcronymRecommendations={setAcronymRecommendations}
              setActiveAnswerPopupData={setActiveAnswerPopupData}
              setIsAcronymRecommending={setIsAcronymRecommending}
              setShowAcronymPromptModal={setShowAcronymPromptModal}
              setTableConfirmTarget={setTableConfirmTarget}
              showAcronymPromptModal={showAcronymPromptModal}
              tableConfirmTarget={tableConfirmTarget}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}

      {/* Interactive Quiz Question Generator Modal */}
      {quizPopupItem && (
        isDesktop ? (
          <PopoutWindow
            title={`✏️ 문제출제 퀴즈 - ${quizPopupItem.title || '학습 퀴즈'}`}
            onClose={() => {
              setQuizPopupItem(null);
              setQuizPopupType(null);
            }}
            initWidth={1000}
            initHeight={920}
            storageKey={`anti_quiz_popout_${quizPopupType}`}
          >
            <ChunkErrorBoundary onClose={() => { setQuizPopupItem(null); setQuizPopupType(null); }}><React.Suspense fallback={<div className="flex items-center justify-center h-full text-xs text-slate-400">퀴즈 모달 로딩 중...</div>}>
              <InteractiveQuizModal
                item={quizPopupItem}
                type={quizPopupType}
                itemList={
                  quizPopupType === 'table' ? formulaTables :
                  quizPopupType === 'acronym' ? formulaAcronyms :
                  quizPopupType === 'overview' ? formulaOverviews : []
                }
                onSelectNextItem={(newItem) => setQuizPopupItem(newItem)}
                formulaTables={formulaTables}
                onClose={() => {
                  setQuizPopupItem(null);
                  setQuizPopupType(null);
                }}
                katexLoaded={katexLoaded}
              />
            </React.Suspense></ChunkErrorBoundary>
          </PopoutWindow>
        ) : (
          <div className="fixed inset-0 z-[99999] flex items-center justify-center p-2 bg-black/80 backdrop-blur-md">
            <div className="relative w-full max-w-4xl h-[92vh] bg-slate-950 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden">
              <ChunkErrorBoundary onClose={() => { setQuizPopupItem(null); setQuizPopupType(null); }}><React.Suspense fallback={<div className="flex items-center justify-center h-full text-xs text-slate-400">퀴즈 모달 로딩 중...</div>}>
                <InteractiveQuizModal
                  item={quizPopupItem}
                  type={quizPopupType}
                  itemList={
                    quizPopupType === 'table' ? formulaTables :
                    quizPopupType === 'acronym' ? formulaAcronyms :
                    quizPopupType === 'overview' ? formulaOverviews : []
                  }
                  onSelectNextItem={(newItem) => setQuizPopupItem(newItem)}
                  formulaTables={formulaTables}
                  onClose={() => {
                    setQuizPopupItem(null);
                    setQuizPopupType(null);
                  }}
                  katexLoaded={katexLoaded}
                />
              </React.Suspense></ChunkErrorBoundary>
            </div>
          </div>
        )
      )}

      {svgZoomContent && (
        <ChunkErrorBoundary onClose={() => setSvgZoomContent(null)}>
          <React.Suspense fallback={null}>
            <SvgZoomModal
              svgContent={svgZoomContent}
              onClose={() => setSvgZoomContent(null)}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}

      {/* 📊 Topic Slide Deck (NotebookLM PPT) Modal */}
      {showTopicSlideModal && (
        <ChunkErrorBoundary onClose={() => setShowTopicSlideModal(false)}>
          <React.Suspense fallback={null}>
            <TopicSlidePlugin
            isOpen={showTopicSlideModal}
            topicId={topicSlideModalId}
            topicTitle={topicSlideModalTitle}
            onClose={() => setShowTopicSlideModal(false)}
            apiBase={API_BASE}
            isGenerating={!!generatingSlideTopicIds[String(topicSlideModalId)] || !!generatingSlideTopicIds[String(topicSlideModalTitle)]}
            onStartSlideGeneration={handleStartSlideGeneration}
            slideRefreshTick={slideRefreshTick}
            showNotification={showNotification}
              onOpenTutor={requestOpenRealTimeTutor}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}

      {(showOverviewPromptModal || previewModalImageUrl) && (
        <ChunkErrorBoundary onClose={() => { setShowOverviewPromptModal(false); setPreviewModalImageUrl(null); }}>
          <React.Suspense fallback={null}>
            <OverviewPromptAndPreviewModals
              formulaOverviews={formulaOverviews}
              handleGenerateOverviewSubmit={handleGenerateOverviewSubmit}
              handleGeneratorPopupMoveStart={handleGeneratorPopupMoveStart}
              isDesktop={isDesktop}
              isOverviewRecommending={isOverviewRecommending}
              overviewPromptTopic={overviewPromptTopic}
              overviewRecommendations={overviewRecommendations}
              previewModalImageUrl={previewModalImageUrl}
              setIsOverviewRecommending={setIsOverviewRecommending}
              setOverviewPromptTopic={setOverviewPromptTopic}
              setOverviewRecommendations={setOverviewRecommendations}
              setPreviewModalImageUrl={setPreviewModalImageUrl}
              setShowOverviewPromptModal={setShowOverviewPromptModal}
              showOverviewPromptModal={showOverviewPromptModal}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}
    </div>
  );
}


// Vercel build trigger comment - fresh push
// Rollback commit triggered
