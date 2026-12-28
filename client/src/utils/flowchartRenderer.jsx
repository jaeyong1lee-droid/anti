import React from 'react';
import { API_BASE } from './config';
import { parseQuestionTable } from './tableParsers';
import { getCorrectAnswerForInput } from './renderingHelpers';
import { parseChartJson } from './parseChartJson';
import { LatexRenderer } from '../components/LatexRenderer';
import { ReadOnlyTable } from '../components/ReadOnlyTable';
import ChartRenderer from '../components/ChartRenderer';
import DiagramSvgRenderer from '../components/DiagramSvgRenderer';

export const cleanAttachmentText = (str) => {
  if (typeof str !== 'string') return str;
  return str
    .replace(/\(?\s*첨부\s*\d+\s*\)?/gi, '')
    .replace(/\[\s*첨부\s*\d+\s*\]/gi, '')
    .trim();
};


export const isNATMFlowchart = (idx, q, isExam = false) => {
  const text = q?.question_text || q?.question || q?.content || '';
  const isNATMText = text.includes('NATM') && (text.includes('흐름도') || text.includes('플로우차트') || text.includes('┌──'));
  if (isNATMText) {
    return true;
  }
  if (isExam) {
    if (idx === 10 && (text.includes('┌──') || text.includes('▼') || text.includes('흐름도') || text.includes('플로우차트'))) return true;
  }
  return false;
};

export const isFlowchartQuestion = (idx, q, isExam = false) => {
  if (isNATMFlowchart(idx, q, isExam)) return true;
  const qText = q?.question || q?.question_text || '';
  const hasFlowchartSymbols = qText.includes('┌') || qText.includes('▼') || qText.includes('─') || qText.includes('│') || qText.includes('┃') || qText.includes('흐름도') || qText.includes('플로우차트');
  const hasLetters = /\(([A-F])\)/.test(qText);
  return hasFlowchartSymbols && hasLetters;
};


export const unwrapFlowchartBracketTitle = (text) => {
  if (typeof text !== 'string' || !text) return text;
  // [N단계 제목] 처럼 첫 줄(또는 전체)이 대괄호로 대칭 래핑된 경우에만 양쪽 대괄호를 함께 해제 (숫자·내용 보존)
  return text.replace(/^\[([^\[\]\n]+)\](\r?\n|$)/, '$1$2').trim();
};

export const cleanFlowchartCorrectAnswer = (correctAnswer, letter) => {
  if (typeof correctAnswer !== 'string' || !correctAnswer) return correctAnswer;

  // 1) "success", "ok" 등 API 상태 찌꺼기 문자열 필터링
  const lower = correctAnswer.trim().toLowerCase();
  if (lower === 'success' || lower === 'ok' || lower === 'true' || lower === 'false') {
    return '';
  }

  const upperLetter = letter ? String(letter).trim().toUpperCase() : '';

  // 1-1) JSON 객체/문자열 형태의 다중 정답({ "A": "...", "B": "..." })에서 해당 letter만 정밀 추출
  if (upperLetter && (correctAnswer.includes(`"${upperLetter}"`) || correctAnswer.includes(`'${upperLetter}'`) || correctAnswer.trim().startsWith('{'))) {
    try {
      let jsonClean = correctAnswer.trim().replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```$/, '').trim();
      const firstBrace = jsonClean.indexOf('{');
      const lastBrace = jsonClean.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
        jsonClean = jsonClean.substring(firstBrace, lastBrace + 1);
        const parsed = JSON.parse(jsonClean);
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            const cleanK = k.replace(/[\(\)\[\]_'"\s]/g, '').toUpperCase();
            if (cleanK === upperLetter && typeof v === 'string' && v.trim().length > 0) {
              return unwrapFlowchartBracketTitle(cleanAttachmentText(v.trim()));
            }
          }
        }
      }
    } catch (e) {
      // JSON 파싱 실패 시 아래 정규식으로 진행
    }

    // JSON Regex fallback: "A": "..." or 'A': '...'
    const jsonKeyRegex = new RegExp(`['"]\\s*\\(?\\s*${upperLetter}\\s*\\)?\\s*['"]\\s*:\\s*['"]([\\s\\S]*?)['"]\\s*(?:,\\s*['"]|\\})`);
    const jsonMatch = correctAnswer.match(jsonKeyRegex);
    if (jsonMatch && jsonMatch[1]) {
      return unwrapFlowchartBracketTitle(cleanAttachmentText(jsonMatch[1].trim()));
    }
  }

  // 2) 대문자 (A) ..., (B) ..., [C] ... 형태의 다중 정답 블록에서 해당 letter 구간만 추출
  //    (소문자 수식 변수 (i), (u), (k) 나 [2단계...] 숫자에서 절대 잘리지 않도록 대문자 A-F 및 줄 경계만 매칭)
  if (upperLetter) {
    const startMarker = `(?:^|\\n)\\s*(?:\\(|\\[)\\s*${upperLetter}\\s*(?:\\)|\\])\\s*[:\\-]?\\s*`;
    const nextMarker = `(?=\\n\\s*(?:\\(|\\[)\\s*[A-F]\\s*(?:\\)|\\])|$)`;
    const letterPattern = new RegExp(`${startMarker}([\\s\\S]*?)${nextMarker}`);
    const match = correctAnswer.match(letterPattern);
    if (match && match[1]) {
      let clean = match[1].trim();
      clean = clean.replace(/^[:,\-\s]+/, '').replace(/(\\[nr]|[,;\-\s])+$/, '').trim();
      clean = clean.replace(/^(?:#+\s+|[\-*+]\s+)/, '').trim();
      if (clean.length > 0) {
        return unwrapFlowchartBracketTitle(cleanAttachmentText(clean));
      }
    }
  }

  // 3) 줄바꿈 단위로 해당 대문자 letter 마커가 줄 앞에 있는 경우 해당 줄 이후(다음 [A-F] 마커 전까지) 보존
  if (upperLetter) {
    const rawLines = correctAnswer.split('\n');
    const markerRegex = new RegExp(`^\\s*(?:\\(|\\[)\\s*${upperLetter}\\s*(?:\\)|\\])\\s*[:\\-]?\\s*`);
    const nextUpperRegex = /^\s*(?:\(|\[)\s*[A-F]\s*(?:\)|\])/;
    const startIdx = rawLines.findIndex(line => markerRegex.test(line));
    if (startIdx !== -1) {
      const collected = [];
      collected.push(rawLines[startIdx].replace(markerRegex, ''));
      for (let i = startIdx + 1; i < rawLines.length; i++) {
        if (nextUpperRegex.test(rawLines[i])) break;
        collected.push(rawLines[i]);
      }
      let clean = collected.join('\n').trim();
      clean = clean.replace(/^[:,\-\s]+/, '').replace(/(\\[nr]|[,;\-\s])+$/, '').trim();
      clean = clean.replace(/^(?:#+\s+|[\-*+]\s+)/, '').trim();
      if (clean.length > 0) {
        return unwrapFlowchartBracketTitle(cleanAttachmentText(clean));
      }
    }
  }

  // 4) 단독 정답인 경우 (숫자·단계번호·수식·상세 해설·직관적 의미를 잘라내지 않고 온전히 보존)
  let clean = correctAnswer.replace(/^(?:#+\s+|[\-*+]\s+)/, '').replace(/(\\[nr]|[,;\-\s])+$/, '').trim();
  return unwrapFlowchartBracketTitle(cleanAttachmentText(clean));
};


export const renderMobileFlowchart = (flowchartText, katexLoaded, questionKey, questionIdx, tableAnswers, setTableAnswers, revealed, tableGradingResults, q, gradeSingleTableCell, cellGradingLoading, onSubmit, renderCardTutorChat, isExam = false, setRevealedQuestions = null) => {
  const text = typeof flowchartText === 'string' ? flowchartText : '';
  const lines = text.split('\n');
  const items = [];
  let currentBoxes = null;

  const flushBoxes = () => {
    if (currentBoxes && currentBoxes.length > 0) {
      const validBoxes = currentBoxes.filter(b => b.content.length > 0);
      if (validBoxes.length === 1) {
        items.push(validBoxes[0]);
      } else if (validBoxes.length > 1) {
        items.push({ type: 'branch', boxes: validBoxes });
      }
      currentBoxes = null;
    }
  };

  for (let line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // 가로 테두리선 기호 패스
    if (trimmed.startsWith('┌') || trimmed.startsWith('└') || trimmed.startsWith('─') || trimmed.includes('───') || trimmed.includes('━━━')) {
      flushBoxes();
      continue;
    }

    // 본문 줄 (세로선 │, ┃ 또는 | 포함)
    if (line.includes('│') || line.includes('┃') || line.includes('|')) {
      const rawParts = line.split(/[│┃|]/);
      let cols = [];
      if (rawParts.length > 2) {
        cols = rawParts.slice(1, rawParts.length - 1).map(c => c.trim());
      } else if (rawParts.length === 2) {
        cols = [rawParts[0].trim(), rawParts[1].trim()].filter(Boolean);
      } else {
        cols = [line.trim()];
      }

      if (!currentBoxes) {
        currentBoxes = [];
      }
      while (currentBoxes.length < cols.length) {
        currentBoxes.push({ type: 'box', content: [] });
      }
      cols.forEach((colContent, colIdx) => {
        if (colContent && currentBoxes[colIdx]) {
          currentBoxes[colIdx].content.push(colContent);
        }
      });
    } else {
      // 연결 화살표 또는 분기 기호
      flushBoxes();
      if (trimmed === '│' || trimmed === '┃' || trimmed === '|' || trimmed === '▼' || trimmed === '↓') {
        items.push({ type: 'arrow', text: '▼' });
      } else if (trimmed.includes('┌') || trimmed.includes('┴') || trimmed.includes('┐')) {
        items.push({ type: 'arrow', text: '▼ (분기)' });
      }
    }
  }
  flushBoxes();

  // 중복되는 연속 화살표 제거 및 정돈
  // 중복되는 연속 화살표 제거, 누락된 화살표 자동 삽입 및 정돈
  const cleanItems = [];
  items.forEach(item => {
    if (item.type === 'arrow') {
      if (cleanItems.length === 0 || cleanItems[cleanItems.length - 1].type !== 'arrow') {
        cleanItems.push(item);
      }
    } else {
      if (cleanItems.length > 0 && cleanItems[cleanItems.length - 1].type !== 'arrow') {
        cleanItems.push({ type: 'arrow', text: '▼' });
      }
      cleanItems.push(item);
    }
  });


  // Extract real valid letters strictly from question schema (tableData or answers)
  const validLetters = (() => {
    const letters = new Set();
    if (q && q.tableData && Array.isArray(q.tableData.rows)) {
      q.tableData.rows.forEach(r => {
        const m = String(r[0] || '').match(/\(([A-F])\)/i);
        if (m) letters.add(m[1].toUpperCase());
      });
    }
    if (letters.size === 0 && q && q.answers) {
      Object.keys(q.answers).forEach(k => {
        const m = k.match(/INPUT_(\d+)/i);
        if (m) {
          const num = parseInt(m[1], 10);
          if (num >= 1 && num <= 26) {
            letters.add(String.fromCharCode(64 + num));
          }
        }
      });
    }
    return letters.size > 0 ? Array.from(letters) : ['A', 'B', 'C', 'D'];
  })();

  const renderLineContent = (rawContent) => {
    const content = rawContent;
    const letterMatch = content.match(/\(([A-F])\)/);
    const letter = letterMatch ? letterMatch[1].toUpperCase() : null;

    if (letter && validLetters.includes(letter) && tableAnswers && setTableAnswers) {
      const letterIdx = letter.charCodeAt(0) - 65;
      const inputId = `INPUT_${letterIdx + 1}`;
      const inputKey = `${questionIdx}_${inputId}`;
      const val = tableAnswers[inputKey] || '';

      const gradingResult = tableGradingResults?.[inputKey];
      const isModified = gradingResult && gradingResult.gradedAnswer !== undefined && val.trim() !== gradingResult.gradedAnswer.trim();
      const isGraded = !isModified && (revealed || (gradingResult !== undefined));
      const isCorrect = isGraded && gradingResult ? gradingResult.isCorrect : false;

      const handleChange = (e) => {
        setTableAnswers(prev => ({
          ...prev,
          [inputKey]: e.target.value
        }));
      };

      const handleKeyDown = async (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (isGraded) {
            if (gradeSingleTableCell && !cellGradingLoading?.[inputKey]) {
              await gradeSingleTableCell(questionIdx, q, inputId, true);
            }
          } else {
            const boxContainer = e.target.closest('.border-indigo-500\\/30') || e.target.closest('.shadow-md') || e.target.closest('.rounded-xl') || e.target.parentElement;
            const boxInputs = boxContainer ? Array.from(boxContainer.querySelectorAll('input[type="text"]')) : [e.target];
            const currentIdxInBox = boxInputs.indexOf(e.target);

            if (currentIdxInBox !== -1 && currentIdxInBox < boxInputs.length - 1) {
              boxInputs[currentIdxInBox + 1].focus();
            } else {
              for (const inputEl of boxInputs) {
                const targetInputId = inputEl.getAttribute('data-input-id') || inputId;
                const targetKey = `${questionIdx}_${targetInputId}`;
                if (gradeSingleTableCell && !cellGradingLoading?.[targetKey]) {
                  await gradeSingleTableCell(questionIdx, q, targetInputId, isGraded);
                }
              }
              if (typeof setRevealedQuestions === 'function') {
                setRevealedQuestions(prev => ({ ...prev, [questionIdx]: true }));
              }
            }
          }
        }
      };

      const parts = content.split(`(${letter})`);
      const rightText = parts[1] || '';

      const isGradedSingle = tableGradingResults?.[inputKey] !== undefined;

      return (
        <div className="flex items-center gap-1.5 flex-wrap my-0.5 select-text w-full h-auto whitespace-pre-wrap break-all flowchart-text-force">
          <span>{parts[0]}</span>
          <div className="flex items-center gap-1.5 flex-grow flex-1 min-w-[170px] relative">
            <input
              type="text"
              value={val}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              placeholder={`(${letter}) 입력`}
              data-input-id={inputId}
              className={`px-2 py-0.5 rounded border bg-slate-950 text-white text-[13px] sm:text-[14px] flowchart-text-force focus:outline-none focus:ring-1 focus:ring-indigo-500 w-full font-bold ${
                isGradedSingle
                  ? isCorrect
                    ? 'border-emerald-500 text-emerald-300 font-bold bg-emerald-950/20'
                    : 'border-rose-500 text-rose-300 font-bold bg-rose-950/20'
                  : 'border-indigo-500/50'
              }`}
            />
          </div>
          <span>{rightText}</span>
        </div>
      );
    }

    return (
      <div className="w-full h-auto whitespace-pre-wrap break-all flowchart-text-force">
        <LatexRenderer text={content} katexLoaded={katexLoaded} enableAddFormula={true} questionKey={questionKey} forceInline={true} />
      </div>
    );
  };

  const renderSingleBox = (box, boxKeyIdx) => {
    const title = box.content[0] || '';
    const bodyLines = box.content.slice(1);

    // 1) 이 상자 내부에 존재하는 모든 빈칸 수집 (실제 문제의 validLetters에 속한 알파벳만 수집)
    const boxInputs = [];
    box.content.forEach(line => {
      const match = line.match(/\(([A-F])\)/);
      if (match) {
        const letter = match[1].toUpperCase();
        if (validLetters.includes(letter)) {
          const letterIdx = letter.charCodeAt(0) - 65;
          const inputId = `INPUT_${letterIdx + 1}`;
          const inputKey = `${questionIdx}_${inputId}`;
          boxInputs.push({ letter, inputId, inputKey });
        }
      }
    });

    const isAllGraded = boxInputs.length > 0 && boxInputs.every(bi => {
      const res = tableGradingResults?.[bi.inputKey];
      const curVal = (tableAnswers?.[bi.inputKey] || '').trim();
      const isStale = res && res.gradedAnswer !== undefined && res.gradedAnswer.trim() !== curVal;
      return (revealed || (res !== undefined)) && !isStale;
    });
    const isAllCorrect = boxInputs.length > 0 && boxInputs.every(bi => tableGradingResults?.[bi.inputKey]?.isCorrect || (tableGradingResults?.[bi.inputKey]?.score >= 8));
    const isAnyPartial = boxInputs.length > 0 && boxInputs.every(bi => tableGradingResults?.[bi.inputKey]?.isCorrect || (tableGradingResults?.[bi.inputKey]?.score >= 5));
    const isAnyError = boxInputs.some(bi => {
      const r = tableGradingResults?.[bi.inputKey];
      return r && (r.isError || r.score === null);
    });
    const isAnyLoading = boxInputs.some(bi => cellGradingLoading?.[bi.inputKey]);

    const handleBoxSubmit = async (e) => {
      e.stopPropagation();
      if (isAnyLoading) return;
      
      // 상자 안의 모든 빈칸 순차적 제출 (이미 채점된 상자라면 재평가 모드로 실행)
      for (const bi of boxInputs) {
        if (gradeSingleTableCell && !cellGradingLoading?.[bi.inputKey]) {
          await gradeSingleTableCell(questionIdx, q, bi.inputId, isAllGraded);
        }
      }

      // 채점 완료 후 전체 피드백 및 정답 목록(isRevd)이 노출되도록 활성화
      if (typeof setRevealedQuestions === 'function') {
        setRevealedQuestions(prev => ({ ...prev, [questionIdx]: true }));
      }
    };

    const isInputBox = boxInputs.length > 0;
    
    // Parse step/box number
    const boxNumMatch = title.match(/\[(\d+|\*)\]/);
    const boxNum = boxNumMatch ? boxNumMatch[1] : null;
    
    let intuitiveText = null;
    if (q.flowchartIntuitive) {
      intuitiveText = q.flowchartIntuitive[boxNum] || q.flowchartIntuitive[String(boxNum)];
    }
    if (!intuitiveText) {
      const cleanTitle = title.replace(/\[.*?\]/g, '').trim();
      intuitiveText = cleanTitle ? `${cleanTitle} 단계의 핵심 절차 및 요구조건을 검토합니다.` : '공학적 표준 절차에 따라 안전성과 경제성을 충족하는지 검토하는 단계입니다.';
    }

    const hasBoxNumber = !!boxNumMatch || /\[[\d\*\s가-힣a-zA-Z\-]+\]/.test(title) || boxInputs.length > 0;

    if (!hasBoxNumber) {
      return (
        <div key={boxKeyIdx} className="w-full h-auto font-mono whitespace-pre bg-slate-950/70 border border-slate-800/80 p-3 rounded-xl overflow-x-auto text-left leading-relaxed my-2 select-text font-mono text-[12.5px] sm:text-[13.5px] shadow-sm">
          <div className="font-bold flowchart-text-force text-slate-200 mb-0.5 w-full h-auto whitespace-pre font-mono">
            {renderLineContent(title)}
          </div>
          {bodyLines.map((bl, bIdx) => (
            <div key={bIdx} className="flowchart-text-force text-slate-300 my-0.5 w-full h-auto whitespace-pre font-mono">
              {renderLineContent(bl)}
            </div>
          ))}
        </div>
      );
    }

    if (!isInputBox) {
      return (
        <div key={boxKeyIdx} className="w-full h-auto min-h-fit border border-amber-400/70 bg-slate-900/80 p-3 rounded-xl text-left leading-relaxed shadow-md flex items-center justify-between gap-3 select-text shadow-[0_0_12px_rgba(251,191,36,0.12)]">
          <div className="w-full flex flex-col md:flex-row gap-4 items-stretch">
            {/* 왼쪽: 본문 영역 */}
            <div className="flex-1 flex flex-col gap-0.5 min-w-0 md:pr-4 md:border-r border-slate-800/60">
              <div className="font-bold text-[13px] sm:text-[14px] text-amber-400 mb-0.5 w-full h-auto whitespace-pre-wrap break-all">
                {renderLineContent(title)}
              </div>
              {bodyLines.map((bl, bIdx) => (
                <div key={bIdx} className="text-[13px] sm:text-[14px] text-slate-200 pl-1.5 border-l border-slate-700/50 my-0.5 w-full h-auto whitespace-pre-wrap break-all">
                  {renderLineContent(bl)}
                </div>
              ))}
            </div>
            {/* 오른쪽: 아주 쉬운 직관적 의미 영역 */}
            <div className="flex-1 flex items-center justify-start bg-amber-500/5 rounded-lg p-2.5 border border-amber-500/10 min-w-0">
              <span className="leading-relaxed select-text font-semibold break-words text-[13px] sm:text-[15px] text-amber-300/90">
                <LatexRenderer text={intuitiveText} katexLoaded={katexLoaded} forceInline={true} />
              </span>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div key={boxKeyIdx} className="w-full h-auto min-h-fit border border-amber-400/70 bg-slate-900/80 p-3 rounded-xl text-left leading-relaxed shadow-md flex items-center justify-between gap-3 select-text shadow-[0_0_12px_rgba(251,191,36,0.12)]">
        {/* 왼쪽: 본문 및 입력 필드 영역 */}
        <div className="flex-grow flex flex-col gap-0.5 min-w-0">
          <div className="font-bold text-[13px] sm:text-[14px] text-indigo-400 mb-0.5 w-full h-auto whitespace-pre-wrap break-all">
            {renderLineContent(title)}
          </div>
          {bodyLines.map((bl, bIdx) => (
            <div key={bIdx} className="text-[13px] sm:text-[14px] text-slate-200 pl-1.5 border-l border-slate-700/50 my-0.5 w-full h-auto whitespace-pre-wrap break-all">
              {renderLineContent(bl)}
            </div>
          ))}
        </div>

        {/* 오른쪽: 상자 전용 통합 제출 버튼 */}
        {boxInputs.length > 0 && (
          <button
            type="button"
            onClick={handleBoxSubmit}
            disabled={isAnyLoading}
            className={`px-3 py-1.5 text-[11px] font-black rounded border transition-all duration-200 select-none cursor-pointer outline-none focus:outline-none flex items-center justify-center shrink-0 min-w-[50px] shadow-none ${
              isAllGraded
                ? isAnyError
                  ? 'border-amber-500/40 text-amber-400 bg-transparent hover:scale-105'
                  : isAllCorrect
                    ? 'border-emerald-500/30 text-emerald-400 bg-transparent hover:scale-105'
                    : isAnyPartial
                      ? 'border-orange-500/30 text-orange-400 bg-transparent hover:scale-105'
                      : 'border-rose-500/30 text-rose-400 bg-transparent hover:scale-105'
                : 'border-slate-700 bg-transparent text-white hover:bg-slate-800/40 hover:border-slate-600 active:scale-95'
            }`}
            title={isAllGraded ? "클릭하여 이 상자 내 모든 빈칸 재평가" : "이 상자의 모든 빈칸 채점 제출"}
          >
            {isAnyLoading ? (
              <svg className="animate-spin h-3.5 w-3.5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            ) : (
              isAllGraded ? (isAnyError ? '⚠' : (isAllCorrect ? '✓' : (isAnyPartial ? '△' : '✗'))) : '제출'
            )}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="w-full flex flex-col items-center gap-2 select-text my-3">
      {cleanItems.map((item, idx) => {
        if (item.type === 'box') {
          return renderSingleBox(item, idx);
        } else if (item.type === 'branch') {
          return (
            <div key={idx} className="w-full flex flex-col sm:flex-row gap-3 items-stretch justify-center">
              {item.boxes.map((box, bIdx) => (
                <div key={bIdx} className="flex-1 w-full flex">
                  {renderSingleBox(box, `${idx}_${bIdx}`)}
                </div>
              ))}
            </div>
          );
        } else {
          return (
            <div key={idx} className="text-slate-500 text-xs my-0.5 select-none font-bold">
              {item.text || '▼'}
            </div>
          );
        }
      })}

      {/* 📝 각 동적 상자 칸 채점 피드백 누적 출력 영역 */}
      {(() => {
        const feedbackList = [];

        if (tableGradingResults) {
          Object.keys(tableGradingResults).forEach(key => {
            const parts = key.split('_');
            if (parts.length === 3 && parts[0] === String(questionIdx) && parts[1] === 'INPUT') {
              const letterIdx = parseInt(parts[2]) - 1;
              const inputId = `INPUT_${letterIdx + 1}`;
              const letter = String.fromCharCode(65 + letterIdx);
              const result = tableGradingResults[key];
              if (result) {
                const canonicalAns = cleanFlowchartCorrectAnswer(getCorrectAnswerForInput(q, inputId), letter);
                const reevalAns = cleanFlowchartCorrectAnswer(result?.suggestedModelAnswer || result?.correctAnswer, letter);
                let cleanedAns = (reevalAns && !/^(success|ok|true|false)$/i.test(reevalAns.trim()))
                  ? reevalAns
                  : (canonicalAns || '');
                feedbackList.push({
                  ...result,
                  letter,
                  userVal: tableAnswers?.[key] || '',
                  correctAnswer: cleanedAns
                });
              }
            }
          });
        }
        feedbackList.sort((a, b) => a.letter.localeCompare(b.letter));

        if (feedbackList.length === 0) return null;

        return (
          <div className="w-full mt-4 p-0 space-y-3 text-left animate-fade-in select-text">
            <div className="text-[12px] font-black text-indigo-400 flex items-center gap-1.5 border-b border-slate-800/60 pb-1.5 mb-2">
              <span>📝 개별 상자 채점 피드백</span>
              <span className="text-[10px] text-slate-500 font-medium">({feedbackList.length}개 완료)</span>
            </div>
            <div className="space-y-1">
              {feedbackList.map((item, fIdx) => (
                <div 
                  key={fIdx} 
                  className="py-3 px-0 border-b border-slate-800/50 leading-relaxed text-[14px] sm:text-[16px] text-slate-200"
                >
                  <div className="font-extrabold flex items-center justify-between gap-2 mb-1">
                    <span className="flex items-center gap-1.5">
                      <span className={`w-5 h-5 flex items-center justify-center rounded-full text-[11px] font-black ${
                        item.isCorrect || item.score >= 9 ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30' :
                        item.score >= 8 ? 'bg-yellow-950 text-yellow-400 border border-yellow-500/30' :
                        item.score >= 5 ? 'bg-orange-950 text-orange-400 border border-orange-500/30' :
                        'bg-rose-950 text-rose-400 border border-rose-500/30'
                      }`}>
                        {item.letter}
                      </span>
                      <span>입력값: "{item.userVal || '빈칸'}"</span>
                    </span>
                    <span className={`text-[12px] sm:text-[14px] font-black ${
                      (item.isError || item.score === null || item.score === undefined) ? 'text-amber-400' :
                      item.isCorrect || item.score >= 9 ? 'text-emerald-400' :
                      item.score >= 8 ? 'text-yellow-400' :
                      item.score >= 5 ? 'text-orange-400' :
                      'text-rose-400'
                    }`}>
                      {(item.isError || item.score === null || item.score === undefined)
                        ? '⚠️ 채점 지연 (재채점 필요)'
                        : `${
                            item.isCorrect || item.score >= 9 ? '✅ 정답 인정' :
                            item.score >= 8 ? '⚠️ 부분 인정 (우수)' :
                            item.score >= 5 ? '⚠️ 부분 인정 (보통)' :
                            '❌ 오답'
                          } (점수: ${item.score}점)`}
                    </span>
                  </div>
                  {item.reason && (
                    <div className="text-[14px] sm:text-[16px] text-slate-300 mt-1.5 leading-relaxed pl-6">
                      <LatexRenderer text={item.reason} katexLoaded={katexLoaded} isMarkdown={true} highlightBold={true} />
                    </div>
                  )}
                  {(item.correctAnswer || item.suggestedModelAnswer) && (
                    <div className="text-[14px] sm:text-[16px] text-slate-400 mt-1.5 pt-1.5 border-t border-slate-800/30 pl-6">
                      <span className="font-extrabold text-slate-400">💡 모범 정답: </span>
                      <div className="text-slate-350 font-bold mt-1 text-[14px] sm:text-[16px] leading-relaxed">
                        <LatexRenderer text={item.correctAnswer || item.suggestedModelAnswer} katexLoaded={katexLoaded} isMarkdown={true} highlightBold={true} />
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* 💬 흐름도 하단 전용 AI 튜터 질문 대화창 */}
      {renderCardTutorChat && !isNATMFlowchart(questionIdx, q, isExam) && (
        <div className="w-full mt-1.5 pt-1.5 border-t border-slate-800/40 text-left">
          {renderCardTutorChat(questionKey, q)}
        </div>
      )}
    </div>
  );
};


export const renderResponsiveContent = (text, katexLoaded, questionKey, isMarkdown, questionIdx, tableAnswers, setTableAnswers, revealed, tableGradingResults, q, gradeSingleTableCell, cellGradingLoading, onSubmit, renderCardTutorChat, isExam = false) => {
  const flowchartRegex = /```(?:flowchart|step|sequence|[a-zA-Z0-9_-]*)?\n([\s\S]*?(?:┌|└|│|▼)[\s\S]*?\[[\d\*\s가-힣a-zA-Z\-\(\)]+\][\s\S]*?)```/gi;
  const hasFlowchart = flowchartRegex.test(text);
  flowchartRegex.lastIndex = 0;

  if (!hasFlowchart) {
    return <LatexRenderer text={text} katexLoaded={katexLoaded} isMarkdown={isMarkdown} enableAddFormula={true} questionKey={questionKey} />;
  }

  const parts = [];
  let lastIndex = 0;
  let match;
  while ((match = flowchartRegex.exec(text)) !== null) {
    const beforeText = text.substring(lastIndex, match.index);
    const flowchartText = match[1];
    parts.push({ type: 'text', content: beforeText });
    parts.push({ type: 'flowchart', content: flowchartText });
    lastIndex = flowchartRegex.lastIndex;
  }
  const afterText = text.substring(lastIndex);
  if (afterText) {
    parts.push({ type: 'text', content: afterText });
  }

  return (
    <div className="w-full space-y-2 select-text text-left">
      {parts.map((part, pIdx) => {
        if (part.type === 'text') {
          return <LatexRenderer key={pIdx} text={part.content} katexLoaded={katexLoaded} isMarkdown={isMarkdown} enableAddFormula={true} questionKey={questionKey} />;
        } else {
          return (
            <div key={pIdx} className="w-full max-w-none">
              {renderMobileFlowchart(part.content, katexLoaded, questionKey, questionIdx, tableAnswers, setTableAnswers, revealed, tableGradingResults, q, gradeSingleTableCell, cellGradingLoading, onSubmit, renderCardTutorChat, isExam)}
            </div>
          );
        }
      })}
    </div>
  );
};

export const renderQuestionContent = (
  q, 
  topicTitle, 
  katexLoaded, 
  topicId = null, 
  pdfName = null, 
  topicCategory = null, 
  pdfjsLoaded = false, 
  showImage = false, 
  totalCount = 0, 
  questionKey = "", 
  questionIdx = null,
  tableAnswers = null,
  setTableAnswers = null,
  revealed = false,
  tableGradingResults = null,
  gradeSingleTableCell = null,
  cellGradingLoading = null,
  onSubmit = null,
  renderCardTutorChat = null,
  isExam = false
) => {
  const { questionText, tableData, referenceTableData } = parseQuestionTable(q, topicTitle);
  const isFlowchart = questionText.includes('┌──') || questionText.includes('▼') || questionText.includes('```') || questionText.includes('흐름도') || questionText.includes('플로우차트');
  let cleanQuestionText = isFlowchart 
    ? questionText.replace(/\r/g, '')
    : questionText.replace(/\r/g, '').replace(/[ \t]+/g, ' ');
  
  let chartData = null;
  if (cleanQuestionText.includes('```chart')) {
    const chartMatch = cleanQuestionText.match(/```chart\s*(\{[\s\S]*?\})\s*```/);
    if (chartMatch) {
      try {
        chartData = parseChartJson(chartMatch[1]);
        cleanQuestionText = cleanQuestionText.replace(chartMatch[0], '').trim();
      } catch (e) {
        console.warn("Chart JSON parse error:", e);
      }
    }
  }

  const conditionMatch = cleanQuestionText.match(/\[\s*조건\s*\]/);
 
  const resolvedCategory = q.category || topicCategory;
  const resolvedPdfName = q.pdf_name || pdfName || '';
  const resolvedTopicId = q.topic_id || topicId;
 
  const isImageTopic = resolvedCategory === '계산';
 
  const renderDiagramSvgElement = () => {
    if (!q.diagram_svg) return null;
    return (
      <div className="relative group mb-4 overflow-hidden border border-slate-700/50 rounded-xl bg-[#0f172a] shadow-lg w-full">
        <div className="px-2 py-1.5 bg-slate-800/80 border-b border-slate-700 flex items-center justify-between">
          <span className="text-[10px] font-semibold text-emerald-400 font-mono tracking-wider flex items-center gap-1.5">
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
            DIAGRAM
          </span>
        </div>
        <DiagramSvgRenderer svgStr={q.diagram_svg} />
      </div>
    );
  };

  const renderImageElement = () => {
    const imgs = q.imageSrcs || (q.imageSrc ? [q.imageSrc] : []);
    if (imgs.length > 0) {
      return (
        <div className="mt-3 flex flex-col items-center w-full gap-3">
          <div className="text-[11px] text-indigo-400 font-extrabold mb-1 select-none flex items-center gap-1.5 w-full justify-start">
            <span>🖼️ 첨부된 문제 그래프/그림</span>
          </div>
          {imgs.map((src, index) => {
            const cleanSrc = typeof src === 'string' ? src.replace(/\s+/g, '').replace(/\$/g, '').trim() : src;
            const fullSrc = (typeof cleanSrc === 'string' && cleanSrc.startsWith('/'))
              ? `${API_BASE.endsWith('/') ? API_BASE.slice(0, -1) : API_BASE}${cleanSrc}`
              : cleanSrc;
            return (
              <div key={index} className="w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-950/40 p-2 flex items-center justify-center max-h-[340px]">
                <img src={fullSrc} className="max-h-[320px] object-contain rounded-lg max-w-full" alt={`첨부 그림 ${index + 1}`} />
              </div>
            );
          })}
        </div>
      );
    }
 
    const isImageQuestion = q.mixedType === 'image' || q.subtype === '그림' || q.type === '주관식 (그림)';
    if (!isImageQuestion) {
      if (resolvedCategory !== '계산' || !resolvedTopicId || !showImage) {
        return null;
      }
    } else {
      if (!resolvedTopicId) return null;
    }
 
    return (
      <div className="mt-3 flex flex-col items-center w-full">
        <div className="text-[11px] text-indigo-400 font-extrabold mb-1 select-none flex items-center gap-1.5 w-full justify-start">
          <span>🖼️ 첨부된 문제 그래프/그림</span>
        </div>
        <div className="w-full overflow-hidden rounded-xl border border-slate-700 bg-white shadow-inner min-h-[180px]">
          <iframe 
            src={`${API_BASE}/api/topics/${resolvedTopicId}/pdf?part=screenshot`} 
            className="w-full border-0 block"
            style={{ minHeight: '350px', height: '350px', backgroundColor: '#ffffff' }}
            sandbox="allow-scripts allow-same-origin"
            onLoad={(e) => {
              const iframe = e.target;
              try {
                const doc = iframe.contentWindow?.document;
                if (doc && doc.body) {
                  setTimeout(() => {
                    const height = Math.max(
                      doc.body.scrollHeight,
                      doc.documentElement.scrollHeight,
                      doc.body.offsetHeight,
                      doc.documentElement.offsetHeight
                    );
                    if (height > 50) {
                      iframe.style.height = (height + 25) + 'px';
                    }
                  }, 400);
                }
              } catch (err) {
                console.warn("Iframe load dynamic resize failed:", err);
              }
            }}
          />
        </div>
      </div>
    );
  };
  
  if (conditionMatch) {
    const splitIdx = conditionMatch.index;
    let mainText = cleanQuestionText.substring(0, splitIdx).trim();
    let conditionText = cleanQuestionText.substring(splitIdx + conditionMatch[0].length).trim();
    
    if (conditionText.startsWith('-') || conditionText.startsWith(':')) {
      conditionText = conditionText.substring(1).trim();
    }
    
    mainText = mainText.replace(/(몇\s*%\s*감소하는가\??)/g, '$1\n');
    
    const rawBullets = conditionText.split(/\s*-\s+(?=[가-힣\\])/).map(b => b.trim()).filter(Boolean);
    const conditions = [];
    
    rawBullets.forEach(bullet => {
      if (bullet.includes(',')) {
        const segments = bullet.split(',').map(s => s.trim()).filter(Boolean);
        const areAllShort = segments.every(s => s.length <= 35);
        if (areAllShort) {
          conditions.push(...segments);
          return;
        }
      }
      conditions.push(bullet);
    });
    
    return (
      <div className={`w-full ${chartData ? 'flex flex-col md:flex-row gap-6 items-start' : 'space-y-3'}`}>
        {chartData && (
          <div className="w-full md:w-[50%] lg:w-[55%] flex-shrink-0 flex items-center justify-center">
            <ChartRenderer data={chartData} />
          </div>
        )}
        <div className={`w-full ${chartData ? 'md:flex-1 space-y-3' : 'space-y-3'}`}>
          {renderDiagramSvgElement()}
        {!(resolvedCategory === '계산' && showImage) && (
          <div className="text-[14px] sm:text-[16px] font-bold text-white leading-relaxed text-left w-full whitespace-pre-line">
            {renderResponsiveContent(mainText, katexLoaded, questionKey, false, questionIdx, tableAnswers, setTableAnswers, revealed, tableGradingResults, q, gradeSingleTableCell, cellGradingLoading, onSubmit, renderCardTutorChat, isExam)}
          </div>
        )}
        {renderImageElement()}
        {conditions.length > 0 && (
          <div className="bg-slate-900/30 border border-slate-800/80 rounded-xl p-2.5 sm:p-4 my-2.5 text-left w-full">
            <div className="text-indigo-400 font-extrabold text-[12px] sm:text-xs mb-2.5 flex items-center gap-1.5 select-none">
              <span>📋 평가 조건</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[13px] sm:text-[14px] text-slate-200">
              {conditions.map((cond, cIdx) => (
                <div 
                  key={cIdx} 
                  className={`p-1.5 sm:p-2.5 rounded-xl bg-slate-950/30 border border-slate-800/50 flex items-start gap-2.5 leading-relaxed ${
                    cond.length > 45 ? 'sm:col-span-2' : ''
                  }`}
                >
                  <span className="text-indigo-400/80 mt-0.5 select-none font-bold">·</span>
                  <div className="flex-grow select-text">
                    <LatexRenderer text={cond} katexLoaded={katexLoaded} enableAddFormula={true} questionKey={questionKey} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {referenceTableData && !showImage && q.type !== '주관식 (표채우기)' && q.subtype !== '표채우기' && !q.tableData && !q.comparisonTableData && q.type !== '주관식 (앞글자)' && (
          <div className="my-3 overflow-x-auto w-full">
            <div className="text-[12px] text-indigo-400 font-extrabold mb-1.5 flex items-center gap-1.5 select-none">📋 [시험 결과 데이터 표]</div>
            <ReadOnlyTable tableData={referenceTableData} katexLoaded={katexLoaded} questionIdx={questionIdx} />
          </div>
        )}
        {tableData && !showImage && q.type !== '주관식 (표채우기)' && q.subtype !== '표채우기' && !q.tableData && !q.comparisonTableData && q.type !== '주관식 (앞글자)' && (
          <ReadOnlyTable tableData={tableData} katexLoaded={katexLoaded} questionIdx={questionIdx} />
        )}
        </div>
      </div>
    );
  }
  
  return (
    <div className={`w-full ${chartData ? 'flex flex-col md:flex-row gap-6 items-start' : ''}`}>
      {chartData && (
        <div className="w-full md:w-[50%] lg:w-[55%] flex-shrink-0 flex items-center justify-center">
          <ChartRenderer data={chartData} />
        </div>
      )}
      <div className={`w-full ${chartData ? 'md:flex-1 space-y-3' : ''}`}>
        {renderDiagramSvgElement()}
      {!(resolvedCategory === '계산' && showImage) && (
        <div className="text-[14px] sm:text-[16px] font-bold text-white leading-relaxed text-left w-full whitespace-pre-line">
          {renderResponsiveContent(cleanQuestionText, katexLoaded, questionKey, true, questionIdx, tableAnswers, setTableAnswers, revealed, tableGradingResults, q, gradeSingleTableCell, cellGradingLoading, onSubmit, renderCardTutorChat, isExam)}
        </div>
      )}
      {renderImageElement()}
      {referenceTableData && !showImage && q.type !== '주관식 (표채우기)' && q.subtype !== '표채우기' && !q.tableData && !q.comparisonTableData && q.type !== '주관식 (앞글자)' && (
        <div className="my-3 overflow-x-auto w-full">
          <div className="text-[12px] text-indigo-400 font-extrabold mb-1.5 flex items-center gap-1.5 select-none">📋 [시험 결과 데이터 표]</div>
          <ReadOnlyTable tableData={referenceTableData} katexLoaded={katexLoaded} questionIdx={questionIdx} />
        </div>
      )}
      {tableData && !showImage && q.type !== '주관식 (표채우기)' && q.subtype !== '표채우기' && !q.tableData && !q.comparisonTableData && q.type !== '주관식 (앞글자)' && (
        <ReadOnlyTable tableData={tableData} katexLoaded={katexLoaded} questionIdx={questionIdx} />
      )}
      </div>
    </div>
  );
};
