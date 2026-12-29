function stripOuterPipes(line) {
  let trimmed = String(line || '').trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);
  return trimmed;
}

function splitNaivePipes(inner) {
  const cells = [];
  let buf = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '\\' && i + 1 < inner.length && inner[i + 1] === '|') {
      buf += '\\|';
      i++;
      continue;
    }
    if (ch === '|') {
      cells.push(buf.trim());
      buf = '';
      continue;
    }
    buf += ch;
  }
  cells.push(buf.trim());
  return cells;
}

function hasClosingDollarOnLine(str, startIdx, isDouble) {
  const delimLen = isDouble ? 2 : 1;
  for (let j = startIdx + delimLen; j < str.length; j++) {
    if (str[j] === '\\') {
      j++;
      continue;
    }
    if (isDouble) {
      if (str[j] === '$' && str[j + 1] === '$') return j;
    } else if (str[j] === '$' && str[j + 1] !== '$') {
      return j;
    }
  }
  return -1;
}

/**
 * Split a Markdown table row without breaking LaTeX math pipes ($|M_R|$) or
 * merging currency/unclosed-$ cells (| X | $100 | $200 |).
 */
export function splitMarkdownRowSafe(line, expectedCols = null) {
  const inner = stripOuterPipes(line);
  const naiveCells = splitNaivePipes(inner);

  if (expectedCols !== null && expectedCols > 0 && naiveCells.length === expectedCols) {
    return naiveCells;
  }

  // Only mask pipes inside balanced $...$ / $$...$$ spans when naive split produced extra columns
  // (or when expectedCols is unknown).
  const cells = [];
  let buf = '';
  let inMath = false;
  let mathDouble = false;

  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '\\' && i + 1 < inner.length && (inner[i + 1] === '|' || inner[i + 1] === '$')) {
      buf += ch + inner[i + 1];
      i++;
      continue;
    }
    if (ch === '$') {
      const isDouble = inner[i + 1] === '$';
      if (!inMath) {
        const closeIdx = hasClosingDollarOnLine(inner, i, isDouble);
        if (closeIdx !== -1) {
          inMath = true;
          mathDouble = isDouble;
          buf += isDouble ? '$$' : '$';
          if (isDouble) i++;
          continue;
        }
      } else if (isDouble === mathDouble) {
        inMath = false;
        buf += isDouble ? '$$' : '$';
        if (isDouble) i++;
        continue;
      }
    }
    if (ch === '|' && !inMath) {
      cells.push(buf.trim());
      buf = '';
      continue;
    }
    buf += ch;
  }
  cells.push(buf.trim());

  // If math-protected split collapses below expectedCols (e.g. unclosed math across cells),
  // fall back to naiveCells so columns are never silently dropped.
  if (expectedCols !== null && expectedCols > 0 && cells.length < expectedCols && naiveCells.length >= expectedCols) {
    return naiveCells;
  }
  return cells;
}

function isSeparatorLine(line) {
  const trimmed = String(line || '').trim();
  return trimmed.includes('-') && trimmed.includes('|') && /^[\s|:\-]+$/.test(trimmed);
}

/**
 * Normalize <br> boundaries around Markdown tables without destroying intra-cell <br>
 * or standalone <br> cells (e.g. | x | <br> | 3 |).
 */
export function normalizeMarkdownBrBoundaries(rawStr) {
  let s = typeof rawStr === 'string' ? rawStr : String(rawStr || '');
  // Rule 1: text before table header: "지문<br>| 구분 |..." -> "지문\n| 구분 |..."
  s = s.replace(/(^|\n)([^|\n]+?)\s*<br\s*\/?>\s*(?=\|)/gi, '$1$2\n');
  // Rule 2: text after table end: "| A | 1 |<br>후속설명" -> "| A | 1 |\n후속설명"
  s = s.replace(/\|\s*<br\s*\/?>\s*([^|\n]+)(?=\n|$)/gi, '|\n$1');

  // Rule 3: inline row-boundary "|<br>|" (used in formula_overviews comparisons)
  // Guard standalone <br> cells (| x | <br> | 3 |) by checking separator/column counts per line.
  const outLines = [];
  for (const line of s.split('\n')) {
    if (!/\|\s*(?:<br\s*\/?>\s*)+(?=\|)/i.test(line)) {
      outLines.push(line);
      continue;
    }
    const candidateRows = line.split(/\|\s*(?:<br\s*\/?>\s*)+(?=\|)/i);
    const hasSepRow = candidateRows.some((r) => isSeparatorLine(r.endsWith('|') ? r : `${r}|`));
    const hasMultiColRows =
      candidateRows.length >= 2 &&
      candidateRows.every((r) => (r.match(/\|/g) || []).length >= 2);

    if (hasSepRow || hasMultiColRows) {
      outLines.push(line.replace(/\|\s*(?:<br\s*\/?>\s*)+(?=\|)/gi, '|\n'));
    } else {
      outLines.push(line);
    }
  }
  return outLines.join('\n');
}

const MULTI_CHAR_HTML_TAGS = [
  'html','head','body','title','meta','link','base','style','script','noscript','iframe','object','embed','canvas','form','input','textarea','select','option','button','label','details','summary',
  'table','thead','tbody','tfoot','tr','th','td','caption','colgroup','col',
  'div','span','section','article','header','footer','nav','main','aside','pre','code','blockquote','center','br','hr','ul','ol','li','dl','dt','dd',
  'em','strong','small','sub','sup','font','mark','del','ins','kbd','strike','h[1-6]','img','figure','figcaption',
  'svg','path','polyline','line','polygon','rect','circle','ellipse','foreignObject','text','tspan','defs','marker','clipPath','pattern','image','use','symbol','linearGradient','radialGradient','stop'
].join('|');
const SINGLE_CHAR_HTML_TAGS = 'a|b|g|i|p|s|u';
const DOCTYPE_RE = /<!doctype(?=[\s>])[^<>]*>/gi;
const MULTI_HTML_TAG_RE = new RegExp(`</?(?:${MULTI_CHAR_HTML_TAGS})(?=[\\s/>])(?:"[^"]*"|'[^']*'|[^<>"'])*>`, 'gi');
const SINGLE_HTML_TAG_RE = new RegExp(
  `</(?:${SINGLE_CHAR_HTML_TAGS})\\s*>|<(?:${SINGLE_CHAR_HTML_TAGS})(?:\\s*\\/?>|\\s+(?:(?:class|style|id|href|target|rel|title|name|dir|lang|transform|fill|stroke|opacity|(?:data|aria)-[\\w-]+)(?=[\\s=>/])|[\\w:-]+\\s*=)(?:"[^"]*"|'[^']*'|[^<>"'])*>)`,
  'gi'
);

function stripHtmlCommentsLinear(str) {
  if (!str.includes('<!--')) return str;
  let out = '';
  let cursor = 0;
  while (cursor < str.length) {
    const start = str.indexOf('<!--', cursor);
    if (start === -1) {
      out += str.slice(cursor);
      break;
    }
    out += str.slice(cursor, start);
    const end = str.indexOf('-->', start + 4);
    if (end === -1) {
      out += str.slice(start);
      break;
    }
    cursor = end + 3;
  }
  return out;
}

export function stripKnownHtmlTags(cell) {
  let s = String(cell || '');
  for (let pass = 0; pass < 8; pass++) {
    const next = stripHtmlCommentsLinear(s.replace(/<br\s*\/?>/gi, '\n'))
      .replace(DOCTYPE_RE, '')
      .replace(MULTI_HTML_TAG_RE, '')
      .replace(SINGLE_HTML_TAG_RE, '');
    if (next === s) break;
    s = next;
  }
  return s.trim();
}

function cleanCellHtml(cell) {
  return stripKnownHtmlTags(cell);
}

function parseMarkdownTableFromLines(lines) {
  for (let i = 0; i < lines.length - 1; i++) {
    const line = lines[i].trim();
    if (!line.includes('|')) continue;
    const nextLine = lines[i + 1].trim();
    if (!isSeparatorLine(nextLine)) continue;

    const sepCells = splitNaivePipes(stripOuterPipes(nextLine));
    const expectedCols = sepCells.length;
    const headers = splitMarkdownRowSafe(lines[i], expectedCols).map(cleanCellHtml);
    const rows = [];

    for (let j = i + 2; j < lines.length; j++) {
      const rowLine = lines[j].trim();
      if (rowLine.includes('|')) {
        const parsedCells = splitMarkdownRowSafe(rowLine, expectedCols).map(cleanCellHtml);
        if (parsedCells.length > 0 && !parsedCells.every((c) => !c || c.includes('---'))) {
          rows.push(parsedCells);
        }
      } else if (rowLine !== '' && !rowLine.startsWith('<')) {
        break;
      }
    }

    if (headers.length > 0 && rows.length > 0) {
      return { headers, rows };
    }
  }
  return null;
}

export function parseMarkdownTableServer(questionText) {
  if (!questionText) return null;
  const rawStr = typeof questionText === 'string' ? questionText : String(questionText);
  const normalized = normalizeMarkdownBrBoundaries(rawStr);
  const initial = parseMarkdownTableFromLines(normalized.split('\n'));
  const hasBadRow = initial && initial.rows.some((r) => r.length > initial.headers.length);
  if ((!initial || hasBadRow) && /<br\s*\/?>/i.test(rawStr)) {
    const legacy = parseMarkdownTableFromLines(rawStr.replace(/<br\s*\/?>/gi, '\n').split('\n'));
    const initialShortRows = initial ? initial.rows.filter((r) => r.length < initial.headers.length).length : 0;
    const legacyShortRows = legacy ? legacy.rows.filter((r) => r.length < legacy.headers.length).length : 0;
    if (
      legacy &&
      legacy.rows.length >= (initial ? initial.rows.length : 0) &&
      legacy.rows.every((r) => r.length <= legacy.headers.length) &&
      (!initial || legacyShortRows <= initialShortRows)
    ) {
      return legacy;
    }
  }
  return initial;
}

export function parseAnyTableServer(tableStr) {
  if (!tableStr || typeof tableStr !== 'string') return null;

  if (tableStr.includes('<table') || tableStr.includes('<tr')) {
    const headers = [];
    const rows = [];

    const thMatches = tableStr.match(/<th[^>]*>(.*?)<\/th\s*>/gis);
    if (thMatches) {
      thMatches.forEach((th) => {
        headers.push(cleanCellHtml(th));
      });
    }

    const trMatches = tableStr.match(/<tr[^>]*>(.*?)<\/tr\s*>/gis);
    if (trMatches) {
      trMatches.forEach((tr, rIdx) => {
        if (rIdx === 0 && thMatches && thMatches.length > 0) return;

        const rowCells = [];
        const tdMatches = tr.match(/<td[^>]*>(.*?)<\/td\s*>/gis);
        if (tdMatches) {
          tdMatches.forEach((td) => {
            rowCells.push(cleanCellHtml(td));
          });
          if (rowCells.length > 0) {
            rows.push(rowCells);
          }
        }
      });
    }

    if (headers.length > 0 && rows.length > 0) {
      return { headers, rows };
    }
  }

  return parseMarkdownTableServer(tableStr);
}

/**
 * Parse overview text into { definition, mechanism } (preserving existing server
 * contract without activating the dormant comparison branch in gradingRoutes).
 */
export function parseOverviewContentServer(content) {
  const result = { definition: '', mechanism: '' };
  if (!content || typeof content !== 'string') return result;

  let healed = content;
  healed = healed.replace(/\|\s*(개요\(\d+~\d+자\)|개요|메커니즘|비교표|비교|장단점|의미|한계성|직관적의미|직관적)\s*\|/gi, '\n| $1 |');
  healed = healed.replace(/\|[ \t]*\|/g, '\n|');

  const lines = healed.split('\n');
  let currentKey = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed === '|') continue;
    if ((trimmed.includes(':---') || (trimmed.startsWith('|') && trimmed.includes('구분') && trimmed.includes('내용'))) && !currentKey) {
      continue;
    }

    const sectionMatch = trimmed.match(/^\|\s*([^|]+)\s*\|?\s*([\s\S]*)$/);
    const plain = sectionMatch ? sectionMatch[1].trim() : '';
    const norm = plain.replace(/\*/g, '').replace(/\s+/g, ' ').trim();
    const isTwoCol = sectionMatch ? splitMarkdownRowSafe(trimmed).length <= 2 : false;
    const rawKeyCandidate = (norm === plain || isTwoCol) ? norm : plain;
    const isTopLevelKey =
      rawKeyCandidate === '개요' ||
      rawKeyCandidate.startsWith('개요(') ||
      rawKeyCandidate === '메커니즘' ||
      rawKeyCandidate === '비교표' ||
      rawKeyCandidate === '비교' ||
      rawKeyCandidate === '장단점' ||
      rawKeyCandidate === '공학적 의미/한계성' ||
      rawKeyCandidate === '공학적 의미 및 한계성' ||
      rawKeyCandidate === '의미/한계성' ||
      rawKeyCandidate === '직관적의미' ||
      rawKeyCandidate === '직관적' ||
      (isTwoCol && (rawKeyCandidate === '공학적 의미' || rawKeyCandidate === '직관적 의미'));

    if (sectionMatch && isTopLevelKey) {
      let rawVal = sectionMatch[2].trim();
      if (rawVal.endsWith('|')) rawVal = rawVal.slice(0, -1).trim();

      if (rawKeyCandidate.includes('개요')) {
        currentKey = 'definition';
        result.definition = rawVal;
      } else if (rawKeyCandidate.includes('메커니즘')) {
        currentKey = 'mechanism';
        result.mechanism = rawVal;
      } else {
        // Stop accumulating into definition/mechanism when entering other sections
        currentKey = null;
      }
    } else if (currentKey) {
      result[currentKey] += '\n' + trimmed;
    }
  }

  for (const k of ['definition', 'mechanism']) {
    result[k] = result[k].replace(/<br\s*\/?>/gi, '\n').trim();
    if (result[k].endsWith('|') && !result[k].includes('\n')) {
      result[k] = result[k].slice(0, -1).trim();
    }
  }

  if (!result.definition && !result.mechanism && content.trim()) {
    result.definition = content.trim();
  }

  return result;
}
