// Slide-only LaTeX normalization helper (isolated SSOT; keeps protected LatexRenderer/latexUtils untouched)

const PH_PREFIX = '\uE000SLM_';
const PH_SUFFIX = '\uE001';

const NON_UNIT_MATH_COMMANDS = [
  'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'zeta', 'eta',
  'theta', 'vartheta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'pi',
  'varpi', 'rho', 'varrho', 'sigma', 'varsigma', 'tau', 'upsilon', 'phi',
  'varphi', 'chi', 'psi', 'omega', 'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi',
  'Pi', 'Sigma', 'Upsilon', 'Phi', 'Psi', 'Omega',
  'frac', 'dfrac', 'tfrac', 'sqrt', 'cdot', 'times', 'div', 'pm', 'mp',
  'lt', 'gt', 'le', 'ge', 'leq', 'geq', 'neq', 'ne', 'approx', 'sim', 'equiv',
  'propto', 'infty', 'partial', 'nabla', 'sum', 'int', 'prod',
  'tan', 'sin', 'cos', 'cot', 'sec', 'csc', 'log', 'ln', 'exp', 'lim', 'max', 'min',
  'bar', 'hat', 'vec', 'tilde', 'dot', 'ddot', 'overline', 'underline',
  'mathbf', 'boldsymbol', 'mathbb', 'mathcal', 'circ', 'degree', 'angle',
  'triangle', 'perp', 'parallel', 'rightarrow', 'leftarrow', 'Rightarrow',
  'Leftarrow', 'leftrightarrow'
];

const MATH_FUNC_NAMES = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'log', 'ln', 'exp', 'lim', 'max', 'min', 'avg'
]);

const NON_UNIT_CMD_PATTERN = new RegExp(`\\\\(?:${NON_UNIT_MATH_COMMANDS.join('|')})(?![a-zA-Z])`);
const ANY_LATEX_CMD_PATTERN = new RegExp(`\\\\(?:${NON_UNIT_MATH_COMMANDS.join('|')}|text|mathrm)(?![a-zA-Z])`);
const COMBINED_UNIT_PATTERN = /\\(?:text|mathrm)\{[^{}]*\}\s*(?:[\^_]|\/\s*\\(?:text|mathrm)\{)/;
const KOREAN_RE = /[\uAC00-\uD7A3\u3131-\u318E]/;
const PLACEHOLDER_RE = /\uE000SLM_\d+\uE001/g;
const STANDALONE_UNIT_RE = /\\(?:text|mathrm)\{([^{}]*)\}/g;

function normalizeWrappedMath(expr) {
  let out = expr.trim();
  out = out.replace(/<([a-zA-Z])/g, '\\lt $1');
  out = out.replace(/(?<!\\)%/g, '\\%');
  return out;
}

function stripTextCommands(str) {
  return str.replace(/\\(?:text|mathrm)\{[^{}]*\}/g, '');
}

function stripBraceAndTextGroups(str) {
  let out = stripTextCommands(str);
  let prev;
  do {
    prev = out;
    out = out.replace(/\{[^{}]*\}/g, '');
  } while (out !== prev);
  return out;
}

function isStandaloneCurrency(rawInner, charAfterClose) {
  if (!/^[\d,.\s~]+$/.test(rawInner)) return false;
  if (typeof charAfterClose === 'string' && /^\d/.test(charAfterClose)) return true;
  if (/[,~]\s*$/.test(rawInner)) return true;
  return false;
}

function hasMathSignal(candidate) {
  if (!candidate) return false;
  if (ANY_LATEX_CMD_PATTERN.test(candidate)) {
    if (NON_UNIT_CMD_PATTERN.test(candidate)) return true;
    if (COMBINED_UNIT_PATTERN.test(candidate)) return true;
    if (/[_=^]/.test(candidate)) return true;
    return false;
  }
  return /[_=^]/.test(candidate);
}

function trimUnclosedMathCandidate(raw) {
  let s = raw.replace(/\s+$/, '');
  while (s.length > 0 && /[,.;:]$/.test(s)) {
    s = s.slice(0, -1).replace(/\s+$/, '');
  }
  return s;
}

function scanUnclosedMathEnd(s, startIdx) {
  let j = startIdx;
  while (j < s.length && (s[j] === ' ' || s[j] === '\t')) j++;
  if (j >= s.length) return -1;
  const first = s[j];
  if (!/[a-zA-Z0-9\\(]/.test(first)) return -1;
  const exprStart = j;

  let paren = 0;
  let brace = 0;
  let bracket = 0;

  while (j < s.length) {
    const ch = s[j];
    if (ch === '\n' || ch === '\r' || ch === '`' || ch === '\uE000' || ch === '$') break;
    if (ch === '*' && s[j + 1] === '*') break;
    if (KOREAN_RE.test(ch)) break;

    if (ch === '\\') {
      const cmdMatch = s.slice(j).match(/^\\(?:text|mathrm)\{[^{}]*\}/);
      if (cmdMatch) {
        j += cmdMatch[0].length;
        continue;
      }
      j += 1;
      if (j < s.length) j += 1;
      continue;
    }

    if (ch === '(') paren++;
    else if (ch === ')') {
      if (paren === 0) break;
      paren--;
    } else if (ch === '{') brace++;
    else if (ch === '}') {
      if (brace === 0) break;
      brace--;
    } else if (ch === '[') bracket++;
    else if (ch === ']') {
      if (bracket === 0) break;
      bracket--;
    }
    j++;
  }

  let end = j;
  while (end > exprStart && /[\s,.;:]/.test(s[end - 1])) end--;
  if (end <= exprStart) return -1;
  const candidate = s.slice(exprStart, end);
  if (!hasMathSignal(candidate)) return -1;
  return { exprStart, end };
}

function getLineStartBulletEnd(linePrefix) {
  const m = linePrefix.match(/^[ \t]*(?:[-*+•◦▪▫]|\d+[.)])[ \t]+/);
  return m ? m[0].length : 0;
}

function findBareMathTriggers(text) {
  const triggers = [];
  const combinedRe = new RegExp(
    `\\\\(?:text|mathrm)\\{[^{}]*\\}\\s*(?:[\\^_]|\\/\\s*\\\\(?:text|mathrm)\\{[^{}]*\\})|\\\\(?:${NON_UNIT_MATH_COMMANDS.join('|')})(?![a-zA-Z])`,
    'g'
  );
  let m;
  while ((m = combinedRe.exec(text)) !== null) {
    triggers.push({ start: m.index, end: m.index + m[0].length });
  }
  return triggers;
}

function isPlainProseWord(word) {
  if (word.length < 2) return false;
  if (MATH_FUNC_NAMES.has(word.toLowerCase())) return false;
  return /^[a-zA-Z]+$/.test(word);
}

function isAllowedMathChar(ch) {
  return /[a-zA-Z0-9\\_{}()[\]^'+\-*/=<>.,% \t]/.test(ch);
}

function expandBareMathSpan(text, trigger) {
  const lineStart = text.lastIndexOf('\n', trigger.start - 1) + 1;
  const lineEndRaw = text.indexOf('\n', trigger.end);
  const lineEnd = lineEndRaw === -1 ? text.length : lineEndRaw;
  const bulletLimit = lineStart + getLineStartBulletEnd(text.slice(lineStart, trigger.start));

  // Left expansion (keep balanced \text{...}/\mathrm{...}/{...} atomic so LHS like \text{안전율} = \frac{a}{b} stays intact)
  let left = trigger.start;
  while (left > bulletLimit) {
    const ch = text[left - 1];
    if (ch === '\uE001' || ch === '\uE000' || ch === ';' || ch === ':' || ch === '`') break;
    if (ch === '$' || ch === '\n' || ch === '\r') break;
    if (ch === '}' ) {
      // Find matching '{' inside the same line
      let depth = 1;
      let p = left - 2;
      while (p >= bulletLimit && depth > 0) {
        if (text[p] === '}') depth++;
        else if (text[p] === '{') depth--;
        p--;
      }
      if (depth !== 0) break;
      let groupStart = p + 1;
      const beforeGroup = text.slice(bulletLimit, groupStart);
      const cmdPrefix = beforeGroup.match(/\\(?:text|mathrm|mathbf|bar|hat|vec|tilde|overline|underline|frac|dfrac|tfrac|sqrt)$/);
      if (cmdPrefix) groupStart -= cmdPrefix[0].length;
      left = groupStart;
      continue;
    }
    if (KOREAN_RE.test(ch)) break;
    if (ch === '*' && left - 2 >= bulletLimit && text[left - 2] === '*') break;
    if (!isAllowedMathChar(ch)) break;

    if (/[a-zA-Z]/.test(ch)) {
      let wStart = left - 1;
      while (wStart > bulletLimit && /[a-zA-Z]/.test(text[wStart - 1])) wStart--;
      const precededByBackslash = wStart > lineStart && text[wStart - 1] === '\\';
      const word = text.slice(wStart, left);
      if (!precededByBackslash && isPlainProseWord(word)) break;
      left = precededByBackslash ? wStart - 1 : wStart;
      continue;
    }
    left--;
  }

  // Right expansion (track brace depth so subscripts/superscripts like \tau_{xy}, \sigma_{avg}, q_{ut} never stop as prose words)
  let right = trigger.end;
  let braceDepth = 0;
  for (let k = trigger.start; k < trigger.end; k++) {
    if (text[k] === '{') braceDepth++;
    else if (text[k] === '}') braceDepth = Math.max(0, braceDepth - 1);
  }
  while (right < lineEnd) {
    const ch = text[right];
    if (ch === '\uE000' || ch === '\uE001' || ch === ';' || ch === ':' || ch === '`') break;
    if (ch === '$' || ch === '\n' || ch === '\r') break;
    if (braceDepth === 0 && KOREAN_RE.test(ch)) break;
    if (ch === '*' && text[right + 1] === '*') break;

    if (ch === '\\') {
      const cmdMatch = text.slice(right).match(/^\\(?:[a-zA-Z]+|%)/);
      if (cmdMatch) {
        right += cmdMatch[0].length;
        continue;
      }
      break;
    }
    if (ch === '{') {
      braceDepth++;
      right++;
      continue;
    }
    if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      right++;
      continue;
    }
    if (!isAllowedMathChar(ch)) {
      if (braceDepth > 0 && KOREAN_RE.test(ch)) {
        right++;
        continue;
      }
      break;
    }

    if (/[a-zA-Z]/.test(ch)) {
      let wEnd = right;
      while (wEnd < lineEnd && /[a-zA-Z]/.test(text[wEnd])) wEnd++;
      const word = text.slice(right, wEnd);
      if (braceDepth === 0 && isPlainProseWord(word)) break;
      right = wEnd;
      continue;
    }
    right++;
  }

  // Trim leading/trailing spaces & trailing punctuation (,.;:)
  while (left < right && (text[left] === ' ' || text[left] === '\t' || text[left] === ',' || text[left] === '.')) left++;
  while (right > left && (text[right - 1] === ' ' || text[right - 1] === '\t' || /[,.;:]/.test(text[right - 1]))) right--;

  // Trim leading/trailing binary operators that shouldn't dangle unless unary minus/plus before trigger
  while (left < right && text[left] === '=' ) left++;
  while (right > left && /[+\-*/=<>]$/.test(text[right - 1])) {
    right--;
    while (right > left && (text[right - 1] === ' ' || text[right - 1] === '\t')) right--;
  }

  // Balance outer unmatched parentheses/brackets (keep balanced pairs like (\sigma_x, \tau_{xy}))
  let p = 0;
  let b = 0;
  let c = 0;
  const sub = text.slice(left, right);
  for (let i = 0; i < sub.length; i++) {
    const ch = sub[i];
    if (ch === '(') p++;
    else if (ch === ')') p--;
    else if (ch === '[') b++;
    else if (ch === ']') b--;
    else if (ch === '{') c++;
    else if (ch === '}') c--;
  }
  while (p > 0 && text[left] === '(') { left++; p--; }
  while (p < 0 && text[right - 1] === ')') { right--; p++; }
  while (b > 0 && text[left] === '[') { left++; b--; }
  while (b < 0 && text[right - 1] === ']') { right--; b++; }
  while (c > 0 && text[left] === '{') { left++; c--; }
  while (c < 0 && text[right - 1] === '}') { right--; c++; }

  // Final whitespace trim after balancing
  while (left < right && (text[left] === ' ' || text[left] === '\t')) left++;
  while (right > left && (text[right - 1] === ' ' || text[right - 1] === '\t')) right--;

  return { left, right };
}

function absorbAdjacentOrphanDollars(text, left, right) {
  let newLeft = left;
  let newRight = right;
  // Left orphan $: only absorb if immediately preceded by unmasked '$' (not part of a placeholder or closed pair)
  let scanL = newLeft;
  while (scanL > 0 && (text[scanL - 1] === ' ' || text[scanL - 1] === '\t')) scanL--;
  if (scanL > 0 && text[scanL - 1] === '$' && (scanL - 2 < 0 || text[scanL - 2] !== '\uE001')) {
    // Verify it isn't preceded by another placeholder closing a `$...$` pair (which would already be masked anyway)
    newLeft = scanL - 1;
  }
  // Right orphan $: only absorb if immediately followed by unmasked '$'
  let scanR = newRight;
  while (scanR < text.length && (text[scanR] === ' ' || text[scanR] === '\t')) scanR++;
  if (scanR < text.length && text[scanR] === '$') {
    newRight = scanR + 1;
  }
  return { absorbLeft: newLeft, absorbRight: newRight };
}

export function sanitizeSlideMathText(text) {
  if (typeof text !== 'string' || !text) return text;
  if (!text.includes('\\') && !text.includes('$')) return text;

  const placeholders = [];
  const protect = (val) => {
    const ph = `${PH_PREFIX}${placeholders.length}${PH_SUFFIX}`;
    placeholders.push(val);
    return ph;
  };

  // Step 1a: Protect URLs, data URIs, display math ($$...$$), \(...\), \[...\]
  let s = text
    .replace(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g, (m) => protect(m))
    .replace(/https?:\/\/[^\s<>)\]"']+/g, (m) => protect(m))
    .replace(/\$\$[\s\S]*?\$\$/g, (m) => protect(m))
    .replace(/\\\([\s\S]*?\\\)/g, (m) => protect(m))
    .replace(/\\\[[\s\S]*?\\\]/g, (m) => protect(m));

  // Step 1b: Single-pass index scanner for single-$ pairs & unclosed $ recovery
  let out = '';
  let i = 0;
  while (i < s.length) {
    if (s[i] !== '$') {
      out += s[i];
      i++;
      continue;
    }

    const lineEndRaw = s.indexOf('\n', i + 1);
    const lineEnd = lineEndRaw === -1 ? s.length : lineEndRaw;
    const closeIdx = s.indexOf('$', i + 1);
    const hasSameLineClose = closeIdx !== -1 && closeIdx < lineEnd;

    if (hasSameLineClose) {
      const inner = s.slice(i + 1, closeIdx);
      const charAfterClose = s[closeIdx + 1];
      if (isStandaloneCurrency(inner, charAfterClose)) {
        out += '$';
        i += 1;
        continue;
      }
      const innerWithoutGroups = stripBraceAndTextGroups(inner);
      const innerHasKorean = KOREAN_RE.test(innerWithoutGroups);
      const innerHasPlaceholder = inner.includes(PH_PREFIX);
      const remainingDollarsOnLine = (s.slice(i, lineEnd).match(/\$/g) || []).length;
      const eqParts = innerWithoutGroups.trim().split('=');
      const isBalancedLineKoreanMath =
        innerHasKorean &&
        remainingDollarsOnLine % 2 === 0 &&
        eqParts.length === 2 &&
        /^[가-힣A-Za-z0-9_']+$/.test(eqParts[0].trim()) &&
        !KOREAN_RE.test(eqParts[1]) &&
        /[\\_=^]/.test(inner);
      if (inner.trim().length > 0 && !innerHasPlaceholder && (!innerHasKorean || isBalancedLineKoreanMath)) {
        out += protect(s.slice(i, closeIdx + 1));
        i = closeIdx + 1;
        continue;
      }
    }

    // No valid closed pair -> attempt unclosed-$ recovery without consuming subsequent '$'
    const recovered = scanUnclosedMathEnd(s, i + 1);
    if (recovered && recovered !== -1) {
      const expr = trimUnclosedMathCandidate(s.slice(recovered.exprStart, recovered.end));
      if (expr && hasMathSignal(expr)) {
        out += protect(`$${normalizeWrappedMath(expr)}$`);
        i = recovered.end;
        continue;
      }
    }

    out += '$';
    i += 1;
  }
  s = out;

  // Step 3: Continuous bare LaTeX scanner (handles parens, post-paren ^/_/div, LHS, combined units, orphan $)
  let safety = 0;
  while (safety < 64) {
    safety++;
    const triggers = findBareMathTriggers(s);
    if (triggers.length === 0) break;

    const trigger = triggers[0];
    const { left, right } = expandBareMathSpan(s, trigger);
    if (right <= left) break;
    const rawExpr = s.slice(left, right);
    const wrapped = protect(`$${normalizeWrappedMath(rawExpr)}$`);
    const { absorbLeft, absorbRight } = absorbAdjacentOrphanDollars(s, left, right);
    s = s.slice(0, absorbLeft) + wrapped + s.slice(absorbRight);
  }

  // Step 4: Unwrap standalone bare \text{...} / \mathrm{...} outside protected placeholders
  s = s.replace(STANDALONE_UNIT_RE, (_, inner) => inner.trim());
  // Tidy horizontal whitespace immediately inside parentheses outside protected math
  s = s.replace(/\([ \t]+/g, '(').replace(/[ \t]+\)/g, ')');
  s = s.replace(/[ \t]{2,}/g, ' ');

  // Step 5: Restore placeholders iteratively (handles nested protection if any)
  let restorePasses = 0;
  while (s.includes(PH_PREFIX) && restorePasses < 8) {
    restorePasses++;
    s = s.replace(PLACEHOLDER_RE, (match) => {
      const idx = parseInt(match.slice(PH_PREFIX.length, -PH_SUFFIX.length), 10);
      return Number.isInteger(idx) && placeholders[idx] !== undefined ? placeholders[idx] : match;
    });
  }

  return s;
}

function sanitizeCard(card) {
  if (!card || typeof card !== 'object') return card;
  const next = { ...card };
  for (const key of ['label', 'title', 'content', 'desc', 'value']) {
    if (typeof next[key] === 'string') {
      next[key] = sanitizeSlideMathText(next[key]);
    }
  }
  return next;
}

function sanitizeTableRow(row) {
  if (Array.isArray(row)) {
    return row.map((cell) => (typeof cell === 'string' ? sanitizeSlideMathText(cell) : cell));
  }
  if (row && typeof row === 'object') {
    const next = { ...row };
    for (const [k, v] of Object.entries(next)) {
      if (typeof v === 'string') next[k] = sanitizeSlideMathText(v);
    }
    return next;
  }
  return row;
}

function sanitizeTable(table) {
  if (!table || typeof table !== 'object') return table;
  const next = { ...table };
  if (Array.isArray(next.headers)) {
    next.headers = next.headers.map((h) => (typeof h === 'string' ? sanitizeSlideMathText(h) : h));
  }
  if (Array.isArray(next.columns)) {
    next.columns = next.columns.map((c) => (typeof c === 'string' ? sanitizeSlideMathText(c) : c));
  }
  if (Array.isArray(next.rows)) {
    next.rows = next.rows.map(sanitizeTableRow);
  }
  if (Array.isArray(next.data)) {
    next.data = next.data.map(sanitizeTableRow);
  }
  return next;
}

function sanitizeChartObject(chart) {
  if (!chart || typeof chart !== 'object' || Array.isArray(chart)) return chart;
  const next = { ...chart };
  for (const key of ['title', 'description', 'xAxisLabel', 'yAxisLabel']) {
    if (typeof next[key] === 'string') {
      next[key] = sanitizeSlideMathText(next[key]);
    }
  }
  if (Array.isArray(next.lines)) {
    next.lines = next.lines.map((line) => (
      line && typeof line === 'object' && typeof line.name === 'string'
        ? { ...line, name: sanitizeSlideMathText(line.name) }
        : line
    ));
  }
  if (Array.isArray(next.series)) {
    next.series = next.series.map((ser) => (
      ser && typeof ser === 'object' && typeof ser.name === 'string'
        ? { ...ser, name: sanitizeSlideMathText(ser.name) }
        : ser
    ));
  }
  if (Array.isArray(next.datasets)) {
    next.datasets = next.datasets.map((ds) => (
      ds && typeof ds === 'object' && typeof ds.label === 'string'
        ? { ...ds, label: sanitizeSlideMathText(ds.label) }
        : ds
    ));
  }
  if (next.options?.plugins?.title && typeof next.options.plugins.title.text === 'string') {
    next.options = {
      ...next.options,
      plugins: {
        ...next.options.plugins,
        title: {
          ...next.options.plugins.title,
          text: sanitizeSlideMathText(next.options.plugins.title.text)
        }
      }
    };
  }
  return next;
}

function sanitizeVisualComponent(vc) {
  if (!vc || typeof vc !== 'object') return vc;
  if (Array.isArray(vc)) return vc.map(sanitizeCard);

  let next = { ...vc };
  for (const cardKey of ['cards', 'summary_cards', 'items']) {
    if (Array.isArray(next[cardKey])) {
      next[cardKey] = next[cardKey].map(sanitizeCard);
    }
  }
  if (next.table && typeof next.table === 'object') {
    next.table = sanitizeTable(next.table);
  }
  if (next.matrix && typeof next.matrix === 'object') {
    next.matrix = sanitizeTable(next.matrix);
  }
  if (next.chart && typeof next.chart === 'object') {
    next.chart = sanitizeChartObject(next.chart);
  }
  if (next.chart_data && typeof next.chart_data === 'object') {
    next.chart_data = sanitizeChartObject(next.chart_data);
  }
  if (next.type === 'chart' || Array.isArray(next.data)) {
    next = sanitizeChartObject(next);
  }
  return next;
}

export function sanitizeSlideDeckMath(deck) {
  if (!deck || deck.type === 'jpg_deck' || !Array.isArray(deck.slides)) return deck;
  const next = { ...deck };
  if (typeof next.deck_title === 'string') {
    next.deck_title = sanitizeSlideMathText(next.deck_title);
  }
  next.slides = next.slides.map((slide) => {
    if (!slide || typeof slide !== 'object') return slide;
    const nextSlide = { ...slide };
    for (const key of ['category_tag', 'title', 'key_takeaway', 'story_analogy', 'engineer_note']) {
      if (typeof nextSlide[key] === 'string') {
        nextSlide[key] = sanitizeSlideMathText(nextSlide[key]);
      }
    }
    if (Array.isArray(nextSlide.bullet_points)) {
      nextSlide.bullet_points = nextSlide.bullet_points.map((bp) => {
        if (!bp || typeof bp !== 'object') return bp;
        const nextBp = { ...bp };
        for (const key of ['title', 'desc', 'badge']) {
          if (typeof nextBp[key] === 'string') {
            nextBp[key] = sanitizeSlideMathText(nextBp[key]);
          }
        }
        return nextBp;
      });
    }
    if (nextSlide.visual_component) {
      nextSlide.visual_component = sanitizeVisualComponent(nextSlide.visual_component);
    }
    return nextSlide;
  });
  return next;
}
