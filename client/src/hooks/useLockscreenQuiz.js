import { useEffect, useRef, useState } from 'react';
import { API_BASE } from '../utils/config';
import { parseLlmJson } from '../utils/latexUtils';
import { safeLocalStorage, safeSessionStorage } from '../utils/storage';
const localStorage = safeLocalStorage;
const sessionStorage = safeSessionStorage;

export function useLockscreenQuiz({
  buildGradingRequestPayload,
  getStageModel,
  recordStickyGradingModel,
  resolveTopicInfo,
  showNotification,
  slideRefreshTick
}) {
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

  return {
    cleanSuggestedModelAnswer,
    fetchLockscreenPool,
    fetchLockscreenQuestion,
    getLockscreenAnswersMap,
    getLockscreenQuestionKey,
    handleGradeLockscreenAnswer,
    handleNextLockscreenQuestion,
    handleOpenLockscreenHint,
    handleOpenQuestionPreview,
    handlePrevLockscreenQuestion,
    handleSelectRecentQuestion,
    handleUnlockLockscreen,
    hasLockscreenSlide,
    isLoadingPool,
    isLockscreenPoolModalOpen,
    isLockscreenQuizEnabled,
    lockscreenGradingLoading,
    lockscreenGradingResult,
    lockscreenHint,
    lockscreenHintLoading,
    lockscreenHistory,
    lockscreenHistoryIndex,
    lockscreenLoading,
    lockscreenPool,
    lockscreenQuestion,
    lockscreenScrollRef,
    lockscreenUserAnswer,
    recentLockscreenDropdownRef,
    recentLockscreenQuestions,
    saveLockscreenAnswerForQuestion,
    selectedPoolQuestion,
    setIsLockscreenPoolModalOpen,
    setIsLockscreenQuizEnabled,
    setLockscreenGradingResult,
    setLockscreenHint,
    setLockscreenLoading,
    setLockscreenUserAnswer,
    setSelectedPoolQuestion,
    setShowLockscreenHint,
    setShowLockscreenQuiz,
    setShowRecentLockscreenDropdown,
    showLockscreenHint,
    showLockscreenQuiz,
    showLockscreenQuizRef,
    showRecentLockscreenDropdown,
    triggerLockscreenQuiz
  };
}
