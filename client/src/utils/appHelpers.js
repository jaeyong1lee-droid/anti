// Pure helper utilities extracted from App.jsx (zero dependency on App)

export const MODEL_DISPLAY_NAMES = {
  'claude-hybrid': 'Claude Hybrid (추천)',
  'claude-sonnet-5-5': 'Claude 5.5 Sonnet',
  'claude-haiku-5-5': 'Claude 5.5 Haiku',
  'claude-opus-5-5': 'Claude 5.5 Opus',
  'gemini-3.5-flash-lite': '3.5 Lite',
  'gemini-3.8-flash': '3.8 Flash',
  'gemini-4-hydrogen': '4 Hydrogen',
  'gemini-helium': 'Helium',
  'gemini-4-neon': '4 Neon',
  'gemini-4-carbon': '4 Carbon'
};

export function getModelDisplayName(modelName) {
  if (!modelName) return '3.5 Lite';
  return MODEL_DISPLAY_NAMES[modelName] || modelName;
}

export const DEFAULT_STAGE_MODELS = {
  ppt: 'claude-hybrid',
  question: 'claude-hybrid',
  grading: 'gemini-3.5-flash-lite',
  tutor: 'gemini-3.5-flash-lite'
};

export const STAGE_META_LIST = [
  { key: 'ppt', label: 'PPT', desc: '시각 슬라이드 생성' },
  { key: 'question', label: '문제출제', desc: '예상문제·기출복습·재출제' },
  { key: 'grading', label: '문제채점', desc: '주관식·락스크린 채점' },
  { key: 'tutor', label: 'AI 튜터', desc: '질의응답·심층해설·힌트' }
];

export const ALL_SELECTABLE_MODELS = [
  'claude-hybrid',
  'claude-sonnet-5-5',
  'claude-haiku-5-5',
  'claude-opus-5-5',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-helium',
  'gemini-4-neon',
  'gemini-4-carbon'
];

export const SELECTABLE_MODEL_SET = new Set(ALL_SELECTABLE_MODELS);
export function sanitizeSelectableModel(modelName, fallback = 'gemini-3.5-flash-lite') {
  if (!modelName || typeof modelName !== 'string') return fallback;
  const norm = modelName.trim().toLowerCase();
  if (norm === 'gemini-3.89-flash') return 'gemini-3.8-flash';
  if (SELECTABLE_MODEL_SET.has(norm)) return norm;
  return fallback;
}


// 공식 암기 팁 텍스트에서 연상법: 및 중복 수식($, $)을 필터링하여 순수 암기 문구만 노출하는 헬퍼 함수
export const cleanMemorizationTipText = (tip) => {
  if (!tip) return '';
  let clean = tip;
  
  // 1) 디스플레이 수식 블록 제거 로직 (사용자 요청으로 제거됨 - 수식 보존)
  // clean = clean.replace(/\$\$\s*[\s\S]*?\s*\$\$/g, '');
  
  // 2) "연상법:" 텍스트 및 그 뒤의 내용 전부 날림
  clean = clean.replace(/연상법\s*:\s*[\s\S]*?(\n|$)/gi, '');

  // 3) 중복된 암기 팁/직관적 의미/핵심 개념 헤더 문구 제거
  clean = clean.replace(/💡\s*\*\*암기\s*팁\*\*:\s*/gi, '');
  clean = clean.replace(/💡\s*암기\s*팁\s*:\s*/gi, '');
  clean = clean.replace(/💡\s*\*\*직관적\s*의미\*\*:\s*/gi, '');
  clean = clean.replace(/💡\s*직관적\s*의미\s*:\s*/gi, '');
  clean = clean.replace(/\*\*직관적\s*의미\*\*:\s*/gi, '');
  clean = clean.replace(/직관적\s*의미\s*:\s*/gi, '');
  clean = clean.replace(/💡\s*\*\*핵심\s*개념\*\*:\s*/gi, '');
  clean = clean.replace(/💡\s*핵심\s*개념\s*:\s*/gi, '');
  clean = clean.replace(/\*\*핵심\s*개념\*\*:\s*/gi, '');
  clean = clean.replace(/핵심\s*개념\s*:\s*/gi, '');
  
  // 4) 인라인 수식 기호($) 및 그 안의 식들은 LatexRenderer가 이쁘게 수학 폰트로 그리도록 그대로 보존(유지)합니다.
  
  // 5) 쓸데없는 개행 문자 및 트리밍 정리 (수식 앞뒤 찌꺼기로 남는 독립된 # 기호도 제거)
  clean = clean.replace(/^\s*#\s*$/gm, '').replace(/\n\s*\n+/g, '\n').trim();
  
  return clean;
};

export function normalizeMcText(text) {
  if (!text) return '';
  return text
    .replace(/^[①②③④⑤1-5][\s\.\)\:\s]*/, '')
    .replace(/\s+/g, '')
    .replace(/[.~,`'"'']/g, '')
    .toLowerCase();
}

export function getSanitizedMcAnswer(q) {
  if (!q) return '';
  if (!q.options || q.options.length === 0) return q.answer || '';

  const options = q.options;
  const exp = String(q.explanation || '');

  // 해설 본문에 명시적 보기 지칭(예: "(네 번째 보기)가 정답")이 있는 경우 최우선 정합성 일치
  if (exp) {
    const ordinalPatterns = [
      { idx: 0, regex: /(?:첫\s*번째\s*보기|1번\s*보기|①번?\s*보기)\s*\)*\s*(?:가|이)\s*정답/i },
      { idx: 1, regex: /(?:두\s*번째\s*보기|2번\s*보기|②번?\s*보기)\s*\)*\s*(?:가|이)\s*정답/i },
      { idx: 2, regex: /(?:세\s*번째\s*보기|3번\s*보기|③번?\s*보기)\s*\)*\s*(?:가|이)\s*정답/i },
      { idx: 3, regex: /(?:네\s*번째\s*보기|4번\s*보기|④번?\s*보기)\s*\)*\s*(?:가|이)\s*정답/i }
    ];
    for (const pat of ordinalPatterns) {
      if (pat.idx < options.length && pat.regex.test(exp)) {
        return options[pat.idx];
      }
    }
  }

  let currentAns = (q.answer !== undefined && q.answer !== null) ? String(q.answer).trim() : '';
  if (!currentAns && typeof q.correctIndex === 'number' && options[q.correctIndex]) {
    currentAns = String(options[q.correctIndex]).trim();
  }
  if (!currentAns) return '';

  // 1. 보기 중 정확히 일치하는 항목 확인
  let matchedIdx = options.findIndex(opt => String(opt).trim() === currentAns);
  if (matchedIdx === -1) {
    const normAns = normalizeMcText(currentAns);
    matchedIdx = options.findIndex(opt => normalizeMcText(opt) === normAns);
  }

  // answer와 correctIndex가 충돌할 때 해설 결론부에 등장하는 보기로 교정
  const cIdx = (typeof q.correctIndex === 'number' && q.correctIndex >= 0 && q.correctIndex < options.length) ? q.correctIndex : -1;
  if (cIdx !== -1 && matchedIdx !== -1 && cIdx !== matchedIdx && exp) {
    const expTail = normalizeMcText(exp.slice(Math.floor(exp.length * 0.4)));
    const normOptC = normalizeMcText(options[cIdx]);
    const normOptM = normalizeMcText(options[matchedIdx]);
    if (normOptC && normOptC.length >= 3 && expTail.includes(normOptC) && !(normOptM && expTail.includes(normOptM))) {
      return options[cIdx];
    }
  }

  if (matchedIdx !== -1) return options[matchedIdx];

  return currentAns || q.answer;
}

export const formatReviewDate = (completedAt, plannedDate) => {
  if (completedAt) {
    try {
      const d = new Date(completedAt);
      if (!isNaN(d.getTime())) {
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        return `${mm}.${dd}`;
      }
    } catch (e) {
      console.warn('formatReviewDate error:', e);
    }
  }
  if (plannedDate) {
    const match = plannedDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return `${match[2]}.${match[3]}`;
    }
  }
  return '';
};

export const getSeededRandom = (seedStr) => {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = seedStr.charCodeAt(i) + ((hash << 5) - hash);
  }
  return () => {
    const x = Math.sin(hash++) * 10000;
    return x - Math.floor(x);
  };
};

export const extractTitleFromHtml = (html) => {
  if (!html || typeof html !== 'string') return '';
  
  // 1) Try <title> tag
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch && titleMatch[1]) {
    const txt = titleMatch[1].replace(/<[^>]+>/g, '').trim();
    if (txt) return txt;
  }
  
  // 2) Try <h1> tag
  const h1Match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1Match && h1Match[1]) {
    const txt = h1Match[1].replace(/<[^>]+>/g, '').trim();
    if (txt) return txt;
  }

  // 3) Try <h2> tag
  const h2Match = html.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i);
  if (h2Match && h2Match[1]) {
    const txt = h2Match[1].replace(/<[^>]+>/g, '').trim();
    if (txt) return txt;
  }
  
  return '';
};

export const generateLocalConceptQuestion = (quizItem, targetFormula, allFormulas) => {
  const validFormulas = allFormulas.filter(f => f.title && f.formula && f.title !== targetFormula.title);
  
  // Pick random question type: 0 = identify formula by name, 1 = identify formula name by concept description
  const qType = validFormulas.length >= 3 ? Math.floor(Math.random() * 2) : 0;

  if (qType === 0) {
    const distractors = [];
    const pool = [...validFormulas];
    while (distractors.length < 3 && pool.length > 0) {
      const dIdx = Math.floor(Math.random() * pool.length);
      distractors.push(pool.splice(dIdx, 1)[0]);
    }

    const options = [targetFormula.formula, ...distractors.map(d => d.formula)];
    const shuffled = [...options];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const correctOptionIndex = shuffled.indexOf(targetFormula.formula);

    return {
      ...quizItem,
      loading: false,
      question: `다음 중 **${targetFormula.title}** 공식의 올바른 수식 표현을 고르시오.`,
      options: shuffled,
      correctOptionIndex,
      explanation: `**${targetFormula.title}**의 공식은 다음과 같습니다:\n\n${targetFormula.formula}\n\n개념: ${targetFormula.concept || '없음'}`,
      isAiGenerated: false
    };
  } else {
    const distractors = [];
    const pool = [...validFormulas];
    while (distractors.length < 3 && pool.length > 0) {
      const dIdx = Math.floor(Math.random() * pool.length);
      distractors.push(pool.splice(dIdx, 1)[0]);
    }

    const options = [targetFormula.title, ...distractors.map(d => d.title)];
    const shuffled = [...options];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const correctOptionIndex = shuffled.indexOf(targetFormula.title);

    return {
      ...quizItem,
      loading: false,
      question: `다음 설명에 가장 부합하는 공식의 명칭을 고르시오.\n\n> ${targetFormula.concept || '이 공식은 토목/지반공학적 원리를 나타내는 중요한 관계식입니다.'}`,
      options: shuffled,
      correctOptionIndex,
      explanation: `해당 설명은 **${targetFormula.title}** 공식에 관한 것입니다.\n\n공식: ${targetFormula.formula}`,
      isAiGenerated: false
    };
  }
};

export const getOrCreateSessionId = (topicId, scheduleId, reviewRound) => {
  const roundVal = reviewRound || '99';
  return `sess_topic_${topicId}_round_${roundVal}`;
};


export const LOCAL_DISTRACTOR_FORMULAS = [
  {
    title: '테르자기 1차 압밀방정식(Terzaghi 1D Consolidation, $C_v$)',
    formula: 'C_v = \\frac{k}{m_v \\gamma_w}',
    concept: '외부 점진/순간 하중 재하 시 시간이 경과함에 따라 과잉간극수압이 상하 배수층을 통해 소산되어 나가는 속도를 규정한 1차원 미분방정식'
  },
  {
    title: '테르자기 극한지지력(Terzaghi Ultimate Bearing Capacity, $q_{ult}$)',
    formula: 'q_{ult} = c N_c + q N_q + 0.5 \\gamma B N_{\\gamma}',
    concept: '기초 저면 아래 지반이 전단 파괴 없이 지탱할 수 있는 최대 하중 강도 식'
  },
  {
    title: '바톤 암반 Q분류(Barton Q-system, $Q$)',
    formula: 'Q = \\frac{RQD}{J_n} \\times \\frac{J_r}{J_a} \\times \\frac{J_w}{SRF}',
    concept: '암반의 공학적 특성을 6가지 독립된 변수를 통해 정량화하여 터널 1차 지보 설계를 설계하는 지수 공식'
  },
  {
    title: '연약지반 샌드매트 최소두께(Sand Mat Minimum Thickness, $H$)',
    formula: 'H = \\frac{q - q_a}{\\gamma \\tan\\theta}',
    concept: '표층 개량 및 연약지반 상부에 무거운 주행성 장비를 얹기 위한 하중 지지 소요 두께식'
  },
  {
    title: '락볼트 고착력 계산식(Rockbolt Bond Strength, $P$)',
    formula: 'P = \\pi d L \\tau_{allow}',
    concept: '인발 하중 재하 시 천공홀 배면의 마찰 부착 면적을 기반으로 볼트 탈락에 지탱하는 한계 고착력 식'
  },
  {
    title: '랭킹 주동토압계수(Rankine Active Earth Pressure Coefficient, $K_a$)',
    formula: 'K_a = \\tan^2(45^\\circ - \\phi/2)',
    concept: '지반이 인장 변형을 일으켜 한계 주동 소성 평형 상태에 도달할 때 가설 옹벽 배면에 수평으로 밀어내는 토압식'
  },
  {
    title: '보상기초 보상도(Compensated Foundation Safety Factor, $C$)',
    formula: 'C = \\frac{\\gamma D_f}{q}',
    concept: '구조물 자중을 굴착한 흙의 총 중량으로 완벽히 치환 상쇄하여 순 침하 하중을 Zero로 수렴시키는 평가 공식'
  }
];

export const generateRandomQuizQuestion = (allFormulas) => {
  if (!allFormulas || allFormulas.length < 1) return null;
  const validFormulas = allFormulas.filter(f => f.title && f.formula);
  if (validFormulas.length < 1) return null;
  
  const targetIndex = Math.floor(Math.random() * validFormulas.length);
  const target = validFormulas[targetIndex];

  const quizItemPlaceholder = {
    id: `quiz_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    formulaTitle: target.title,
    question: '',
    options: [],
    correctOptionIndex: 0,
    userAnswerIndex: null,
    isCorrect: false,
    dateAdded: new Date().toLocaleDateString('sv-SE')
  };

  // Combine validFormulas and LOCAL_DISTRACTOR_FORMULAS to ensure we have at least 4 formulas for distractors
  const pool = [...validFormulas];
  for (const item of LOCAL_DISTRACTOR_FORMULAS) {
    if (!pool.some(f => f.title === item.title)) {
      pool.push(item);
    }
  }

  return generateLocalConceptQuestion(quizItemPlaceholder, target, pool);
};

export const cleanOptionText = (text) => {
  if (typeof text !== 'string') return text;
  let cleaned = text.replace(/^(?:\d+\.(?!\d)\s*|\d+\)\s*|[①-④]\.?\s*)/g, '').trim();
  // 순수 공학 수식/기호/공식 문자열(한글 0건, $ 미포함, LaTeX 명령어 포함)인 경우에만 온전한 KaTeX 수식 블록($...$)으로 감싸기
  if (!cleaned.includes('$') && !/[가-힣]/.test(cleaned)) {
    const hasMathCommands = /\\(?:frac|sqrt|gamma|sigma|tau|alpha|beta|phi|theta|mu|nu|rho|Delta|omega|epsilon|tan|sin|cos|approx|le|ge|times|cdot)\b|[_\^]\{?[a-zA-Z0-9]+/;
    if (hasMathCommands.test(cleaned) && /^[a-zA-Z0-9_\\^=\s+\-*/(){},.:;'"\\]+$/.test(cleaned)) {
      return `$${cleaned}$`;
    }
  }
  return cleaned;
};

export const safeFetchJson = async (url, options) => {
  const res = await fetch(url, options);
  let data = {};
  const contentType = res.headers.get("content-type");
  if (contentType && contentType.includes("application/json")) {
    data = await res.json();
  } else {
    const errText = await res.text();
    throw new Error(errText || `서버 오류가 발생했습니다. (상태 코드: ${res.status})`);
  }
  if (!res.ok) throw new Error(data.error || '요청 처리에 실패했습니다.');
  return data;
};
