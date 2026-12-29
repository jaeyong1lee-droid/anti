// Pure HTML/Markdown/Overview/Acronym table parsers extracted from App.jsx

export const parseHtmlTable = (htmlStr) => {
  if (!htmlStr) return { headers: [], rows: [] };

  if (typeof htmlStr === 'object' && htmlStr !== null) {
    if (Array.isArray(htmlStr.headers) && Array.isArray(htmlStr.rows)) {
      return { headers: htmlStr.headers, rows: htmlStr.rows };
    }
    if (htmlStr.tableData && Array.isArray(htmlStr.tableData.headers) && Array.isArray(htmlStr.tableData.rows)) {
      return { headers: htmlStr.tableData.headers, rows: htmlStr.tableData.rows };
    }
  }

  const str = typeof htmlStr === 'string' ? htmlStr : String(htmlStr);

  if (str.trim().startsWith('{') || str.trim().startsWith('[')) {
    try {
      const parsedJson = JSON.parse(str);
      if (parsedJson && Array.isArray(parsedJson.headers) && Array.isArray(parsedJson.rows)) {
        return { headers: parsedJson.headers, rows: parsedJson.rows };
      }
      if (parsedJson && parsedJson.tableData && Array.isArray(parsedJson.tableData.headers) && Array.isArray(parsedJson.tableData.rows)) {
        return { headers: parsedJson.tableData.headers, rows: parsedJson.tableData.rows };
      }
    } catch (e) {
      console.warn('[parseHtmlTable] JSON parse failed:', e?.message || e);
    }
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(str, 'text/html');
  
  let ths = [];
  const thead = doc.querySelector('thead');
  if (thead) {
    ths = Array.from(thead.querySelectorAll('th, td')).map(el => el.textContent.trim());
  } else {
    const firstTr = doc.querySelector('tr');
    if (firstTr) {
      ths = Array.from(firstTr.querySelectorAll('th, td')).map(el => el.textContent.trim());
    }
  }
  
  const rows = [];
  const allTrs = Array.from(doc.querySelectorAll('tr'));
  const dataTrs = thead 
    ? allTrs.filter(tr => !tr.closest('thead')) 
    : allTrs.slice(1);

  for (const tr of dataTrs) {
    const tds = Array.from(tr.querySelectorAll('td, th')).map(el => el.textContent.trim());
    if (tds.length > 0) {
      rows.push(tds);
    }
  }

  if ((ths.length === 0 || rows.length === 0) && str.includes('|')) {
    const mdParsed = parseMarkdownTable(str);
    if (mdParsed && mdParsed.tableData && mdParsed.tableData.headers && mdParsed.tableData.rows && mdParsed.tableData.rows.length > 0) {
      return mdParsed.tableData;
    }
  }

  return { headers: ths, rows };
};

export const rebuildTableHtml = (headers, rows) => {
  let html = '<div class="w-full my-4 space-y-2 table-export-wrapper relative">';
  html += '<div class="flex items-center justify-between gap-4 border-b border-slate-800/60 pb-2">';
  html += '<span class="text-xs sm:text-sm font-extrabold text-slate-350 select-none flex items-center gap-1.5">';
  html += '📊 비교표';
  html += '</span>';
  html += '</div>';
  html += '<div class="w-full overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/40">';
  html += '<table class="w-full table-auto text-center border-collapse text-[13px] sm:text-[15px] min-w-full">';
  html += '<thead>';
  html += '<tr class="bg-slate-900/80 text-slate-350 border-b border-slate-800">';
  headers.forEach(h => {
    html += `<th class="p-1 sm:p-1.5 font-extrabold border-r border-slate-800 last:border-r-0">${h}</th>`;
  });
  html += '</tr>';
  html += '</thead>';
  html += '<tbody>';
  rows.forEach(row => {
    html += '<tr class="border-b border-slate-800 last:border-b-0 hover:bg-slate-900/20">';
    row.forEach(cell => {
      html += `<td class="p-1 sm:p-1.5 border-r border-slate-800 last:border-r-0 text-slate-350">${cell}</td>`;
    });
    html += '</tr>';
  });
  html += '</tbody>';
  html += '</table>';
  html += '</div>';
  html += '</div>';
  return html;
};

export const parseOverviewContent = (content, { fallbackToDefinition = true } = {}) => {
  const result = { definition: '', mechanism: '', comparison: '', significance: '', intuitive: '' };
  if (!content) return result;

  // [자가 복구 필터] 백엔드 치화 과정에서 뭉개져 사라진 행 간 개행 및 마크다운 테이블 개행 전면 복원
  let healedContent = typeof content === 'string' ? content : String(content || '');
  healedContent = healedContent.replace(/\|\s*(개요\(\d+~\d+자\)|개요|메커니즘|비교표|비교|장단점|의미|한계성|직관적의미|직관적)\s*\|/gi, '\n| $1 |');
  healedContent = healedContent.replace(/\|[ \t]*\|/g, '\n|');

  const lines = healedContent.split('\n');
  let currentKey = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed === '|') continue;
    
    // 테이블 양식의 데코레이션 행들은 파싱에서 제외 (최초 1회만 스킵)
    if ((trimmed.includes(':---') || (trimmed.startsWith('|') && trimmed.includes('구분') && trimmed.includes('내용'))) && !currentKey) {
      continue;
    }

    // 신규 섹션 키 감지 정규식 (뒤의 파이프가 유실된 경우도 매칭할 수 있도록 greedy 및 선택적 파이프 적용)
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
      const rawKey = rawKeyCandidate;
      let rawVal = sectionMatch[2].trim();
      
      // 맨 끝의 닫는 파이프(|)만 지능적으로 제거
      if (rawVal.endsWith('|')) {
        rawVal = rawVal.slice(0, -1).trim();
      }

      if (rawKey.includes('개요')) {
        currentKey = 'definition';
      } else if (rawKey.includes('메커니즘')) {
        currentKey = 'mechanism';
      } else if (rawKey.includes('직관적')) { // '직관적'을 '의미'보다 먼저 감사하여 '직관적의미' 오인 분류 차단
        currentKey = 'intuitive';
      } else if (rawKey.includes('비교') || rawKey.includes('비교표') || rawKey.includes('장단점')) {
        currentKey = 'comparison';
      } else if (rawKey.includes('의미') || rawKey.includes('한계성')) {
        currentKey = 'significance';
      }

      result[currentKey] = rawVal;
    } else {
      // 키 행이 아니라면, 현재 활성화된 섹션의 텍스트로 후속 라인을 그대로 보존하여 누적 (마크다운 표 줄바꿈 지원)
      if (currentKey) {
        result[currentKey] += '\n' + trimmed;
      }
    }
  }

  // 최종 문자 정제 및 트리밍
  for (const k in result) {
    result[k] = result[k].replace(/<br\s*\/?>/gi, '\n').trim();
    // 한 줄짜리 기존 줄글 데이터의 맨 뒤에 단독으로 남은 파이프(|) 제거
    if (result[k].endsWith('|') && !result[k].includes('\n')) {
      result[k] = result[k].slice(0, -1).trim();
    }
  }

  if (fallbackToDefinition && !result.definition && !result.mechanism && !result.comparison && !result.significance && !result.intuitive && content) {
    result.definition = typeof content === 'string' ? content.trim() : String(content).trim();
  }

  return result;
};

export const parseAcronymContent = (content) => {
  const lines = (content || '').split('\n');
  const rows = [];
  let acronym = '';
  let sentence = '';
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('두문자:')) {
      acronym = trimmed.replace('두문자:', '').trim();
    } else if (line.trim().startsWith('연상문장:')) {
      sentence = line.replace(/^\s*연상문장:\s*/, '');
    } else if (trimmed.includes('|')) {
      const parts = trimmed.split('|').map(p => p.trim());
      if (parts.length >= 4) {
        const col1 = parts[1]; // 두문자
        const col2 = parts[2]; // 암기단어
        const col3 = parts[3]; // 설명
        if (!col1 || col1 === '두문자' || col1 === '두' || col1.includes('---')) continue;
        rows.push({ acronym: col1, word: col2, description: col3 });
      }
    }
  }
  return { acronym, sentence, rows };
};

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

export function splitMarkdownRowSafe(line, expectedCols = null) {
  const inner = stripOuterPipes(line);
  const naiveCells = splitNaivePipes(inner);
  if (expectedCols !== null && expectedCols > 0 && naiveCells.length === expectedCols) {
    return naiveCells;
  }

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
        if (hasClosingDollarOnLine(inner, i, isDouble) !== -1) {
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
  if (expectedCols !== null && expectedCols > 0 && cells.length < expectedCols && naiveCells.length >= expectedCols) {
    return naiveCells;
  }
  return cells;
}

function isMdSeparatorLine(line) {
  const t = String(line || '').trim();
  return t.includes('-') && t.includes('|') && /^[\s|:\-]+$/.test(t);
}

export function normalizeMarkdownBrBoundaries(rawStr) {
  let s = typeof rawStr === 'string' ? rawStr : String(rawStr || '');
  s = s.replace(/(^|\n)([^|\n]+?)\s*<br\s*\/?>\s*(?=\|)/gi, '$1$2\n');
  s = s.replace(/\|\s*<br\s*\/?>\s*([^|\n]+)(?=\n|$)/gi, '|\n$1');
  const outLines = [];
  for (const line of s.split('\n')) {
    if (!/\|\s*(?:<br\s*\/?>\s*)+(?=\|)/i.test(line)) {
      outLines.push(line);
      continue;
    }
    const candidateRows = line.split(/\|\s*(?:<br\s*\/?>\s*)+(?=\|)/i);
    const hasSepRow = candidateRows.some((r) => isMdSeparatorLine(r.endsWith('|') ? r : `${r}|`));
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

function parseMarkdownTableFromLines(lines) {
  for (let i = 0; i < lines.length - 1; i++) {
    const line = lines[i].trim();
    if (line.includes('|')) {
      const nextLine = lines[i + 1].trim();
      const isSeparator = isMdSeparatorLine(nextLine);
      if (isSeparator) {
        const expectedCols = splitNaivePipes(stripOuterPipes(nextLine)).length;
        const parseRow = (l) => splitMarkdownRowSafe(l, expectedCols).map((cell) => stripKnownHtmlTags(cell));

        const headers = parseRow(lines[i]);
        const dataRows = [];
        let j = i + 2;
        while (j < lines.length) {
          const rowLine = lines[j].trim();
          if (rowLine.includes('|')) {
            const parsedCells = parseRow(rowLine);
            if (parsedCells.length > 0 && !parsedCells.every(c => !c || c.includes('---'))) {
              dataRows.push(parsedCells);
            }
          } else if (rowLine !== '' && !rowLine.startsWith('<')) {
            break;
          }
          j++;
        }

        if (headers.length > 0 && dataRows.length > 0) {
          const hasBulletsInCol0 = dataRows.some(r => String(r[0] || '').startsWith('•') || String(r[0] || '').startsWith('-'));

          let finalRows = dataRows;
          if (hasBulletsInCol0) {
            const consolidated = [];
            let curSection = null;
            let curCol1Bullets = [];
            let curCol2Bullets = [];

            const flushSection = () => {
              if (curSection) {
                const col1Text = curCol1Bullets.join('\n');
                const col2Text = curCol2Bullets.join('\n');
                consolidated.push([curSection, col1Text, col2Text]);
              }
              curSection = null;
              curCol1Bullets = [];
              curCol2Bullets = [];
            };

            for (const r of dataRows) {
              const cleanHtmlStr = (s) => stripKnownHtmlTags(String(s || '').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&'));
              const col0 = cleanHtmlStr(r[0]);
              const col1 = String(r[1] || '').trim();
              const col2 = String(r[2] || '').trim();

              if (col0.startsWith('•') || col0.startsWith('-')) {
                if (curCol1Bullets.length === 0) {
                  curCol1Bullets.push(col0);
                } else if (curCol2Bullets.length === 0 && headers.length >= 3) {
                  curCol2Bullets.push(col0);
                } else {
                  curCol1Bullets.push(col0);
                }
              } else {
                flushSection();
                if (col1 || col2) {
                  consolidated.push([col0, col1, col2]);
                } else {
                  curSection = col0;
                }
              }
            }
            flushSection();
            if (consolidated.length > 0) {
              finalRows = consolidated;
            }
          }

          const originalTableText = lines.slice(i, j).join('\n');
          return {
            tableData: { headers, rows: finalRows },
            originalTableText
          };
        }
      }
    }
  }
  return null;
}

export function parseMarkdownTable(questionText) {
  if (!questionText) return null;
  const cleanStr = typeof questionText === 'string' ? questionText : String(questionText);
  const normalizedStr = normalizeMarkdownBrBoundaries(cleanStr);
  const initial = parseMarkdownTableFromLines(normalizedStr.split('\n'));
  const hasBadRow = initial && initial.tableData.rows.some((r) => r.length > initial.tableData.headers.length);
  if ((!initial || hasBadRow) && /<br\s*\/?>/i.test(cleanStr)) {
    const legacy = parseMarkdownTableFromLines(cleanStr.replace(/<br\s*\/?>/gi, '\n').split('\n'));
    const initialShortRows = initial ? initial.tableData.rows.filter((r) => r.length < initial.tableData.headers.length).length : 0;
    const legacyShortRows = legacy ? legacy.tableData.rows.filter((r) => r.length < legacy.tableData.headers.length).length : 0;
    if (
      legacy &&
      legacy.tableData.rows.length >= (initial ? initial.tableData.rows.length : 0) &&
      legacy.tableData.rows.every((r) => r.length <= legacy.tableData.headers.length) &&
      (!initial || legacyShortRows <= initialShortRows)
    ) {
      return legacy;
    }
  }
  return initial;
}

export function rebuildMarkdownTable(headers, rows, separator = '\n') {
  if (!headers || !rows) return '';
  const headerLine = '| ' + headers.join(' | ') + ' |';
  const sepLine = '| ' + headers.map(() => '---').join(' | ') + ' |';
  const rowLines = rows.map(r => '| ' + r.join(' | ') + ' |');
  return [headerLine, sepLine, ...rowLines].join(separator);
}


// Single-line markdown table normalizer
export function normalizeSingleLineTable(text) {
  if (!text) return text;
  
  // A separator cell is optionally starting/ending with colon, containing at least 2 dashes
  const separatorRowRegex = /\|\s*:?-{2,}:?\s*\|(\s*:?-{2,}:?\s*\|)+/g;
  
  const match = separatorRowRegex.exec(text);
  if (!match) return text; // No table separator row found

  const separatorIndex = match.index;
  const separatorText = match[0];
  
  const colCount = (separatorText.match(/\|/g) || []).length - 1;
  if (colCount < 1) return text;

  const pipeIndices = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '|') {
      pipeIndices.push(i);
    }
  }

  let separatorStartPipeIdx = -1;
  for (let i = 0; i < pipeIndices.length; i++) {
    if (pipeIndices[i] === separatorIndex) {
      separatorStartPipeIdx = i;
      break;
    }
  }
  if (separatorStartPipeIdx === -1) return text;

  const headerStartPipeIdx = separatorStartPipeIdx - (colCount + 1);
  if (headerStartPipeIdx < 0) return text;

  const startCharIdx = pipeIndices[headerStartPipeIdx];
  const pipesPerRow = colCount + 1;
  let currentPipeIdx = headerStartPipeIdx;
  
  let newTableLines = [];
  while (currentPipeIdx < pipeIndices.length) {
    const rowStartCharIdx = pipeIndices[currentPipeIdx];
    const rowEndPipeIdx = currentPipeIdx + colCount;
    if (rowEndPipeIdx >= pipeIndices.length) break;
    const rowEndCharIdx = pipeIndices[rowEndPipeIdx];
    
    const rowText = text.substring(rowStartCharIdx, rowEndCharIdx + 1).trim();
    newTableLines.push(rowText);
    
    currentPipeIdx += pipesPerRow;
  }

  if (newTableLines.length >= 2) {
    const endCharIdx = pipeIndices[currentPipeIdx - pipesPerRow + colCount] + 1;
    const originalTableText = text.substring(startCharIdx, endCharIdx);
    const reconstructedTableText = '\n' + newTableLines.join('\n') + '\n';
    
    return text.substring(0, startCharIdx) + reconstructedTableText + text.substring(endCharIdx);
  }

  return text;
}

// ── 질문 내 표 파싱 유틸리티 ──────────────────
export function parseQuestionTable(q, topicTitle) {
  if (!q) return { questionText: '', tableData: null, referenceTableData: null };
  let questionText = q.question || '';
  if (typeof questionText !== 'string') {
    questionText = String(questionText);
  }
  questionText = normalizeSingleLineTable(questionText);
  let tableData = q.tableData || null;
  let referenceTableData = null;

  let parsedTableData = null;
  let hasParsedTable = false;

  if (questionText.toLowerCase().includes('<table') || questionText.toLowerCase().replace(/\s+/g, '').includes('<table')) {
    let cleaned = questionText
      .replace(/<\s*table[^>]*>/gi, '<table>')
      .replace(/<\s*\/+\s*table[^>]*>/gi, '</table>')
      .replace(/<\s*tr[^>]*>/gi, '<tr>')
      .replace(/<\s*\/+\s*tr[^>]*>/gi, '</tr>')
      .replace(/<\s*th[^>]*>/gi, '<th>')
      .replace(/<\s*\/+\s*th[^>]*>/gi, '</th>')
      .replace(/<\s*td[^>]*>/gi, '<td>')
      .replace(/<\s*\/+\s*td[^>]*>/gi, '</td>');

    const tableRegex = /<table>([\s\S]*?)<\/table>/i;
    const match = cleaned.match(tableRegex);
    if (match) {
      const tableContent = match[1];
      const trRegex = /<tr>([\s\S]*?)<\/tr>/gi;
      let trMatch;
      const headers = [];
      const rows = [];
      
      while ((trMatch = trRegex.exec(tableContent)) !== null) {
        const rowContent = trMatch[1];
        const thRegex = /<th>([\s\S]*?)<\/th>/gi;
        let thMatch;
        const ths = [];
        while ((thMatch = thRegex.exec(rowContent)) !== null) {
          ths.push(thMatch[1].trim());
        }
        if (ths.length > 0) {
          headers.push(...ths);
          continue;
        }
        
        const tdRegex = /<td>([\s\S]*?)<\/td>/gi;
        let tdMatch;
        const tds = [];
        while ((tdMatch = tdRegex.exec(rowContent)) !== null) {
          tds.push(tdMatch[1].trim());
        }
        if (tds.length > 0) {
          rows.push(tds);
        }
      }

      if (rows.length > 0) {
        parsedTableData = {
          headers: headers.length > 0 ? headers : rows[0],
          rows: headers.length > 0 ? rows : rows.slice(1)
        };
        hasParsedTable = true;
        
        const tableStartIdx = questionText.toLowerCase().search(/<\s*table/i);
        const tableEndIdx = questionText.toLowerCase().search(/<\s*\/+\s*table/i);
        if (tableStartIdx !== -1 && tableEndIdx !== -1) {
          const endBracketIdx = questionText.indexOf('>', tableEndIdx);
          if (endBracketIdx !== -1) {
            const originalTableHtml = questionText.substring(tableStartIdx, endBracketIdx + 1);
            questionText = questionText.replace(originalTableHtml, '').trim();
          }
        }
      }
    }
  }

  if (!hasParsedTable) {
    const mdParsed = parseMarkdownTable(questionText);
    if (mdParsed) {
      parsedTableData = mdParsed.tableData;
      hasParsedTable = true;
      questionText = questionText.replace(mdParsed.originalTableText, '').trim();
    }
  }

  if (hasParsedTable) {
    if (tableData) {
      referenceTableData = parsedTableData;
    } else {
      tableData = parsedTableData;
    }
  }

  return { questionText, tableData, referenceTableData };
}

export const matchUserRowsToCorrectRows = (userLetters, correctRows) => {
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
