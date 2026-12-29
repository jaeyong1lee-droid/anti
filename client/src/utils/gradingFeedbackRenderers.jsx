import { getAnswerValue, getCorrectAnswerForInput, getGradingResult, getTableScoreColorTheme, isOverviewReview } from '../utils/renderingHelpers';
import { LatexRenderer } from '../components/LatexRenderer';
import React from 'react';
import { matchUserRowsToCorrectRows } from '../utils/tableParsers';

export const getSubjectiveStatusText = (ctx, idx) => {
  const { examTableAnswers, examTableGradingResults, gradeTableQuestion, gradingLoading, katexLoaded, showExam, tableAnswers, tableGradingResults } = ctx;
  const activeGradingResults = showExam ? examTableGradingResults : tableGradingResults;
  const score = activeGradingResults[`${idx}_INPUT`]?.score;
  if (score === undefined) return '채점 완료';
  if (score >= 9) return '✅ 정답 인정';
  if (score >= 8) return '⚠️ 부분 인정 (우수)';
  if (score >= 5) return '⚠️ 부분 인정 (보통)';
  return '❌ 오답 판정';
};


export const getTableAverageScore = (ctx, idx, q) => {
  const { examTableAnswers, examTableGradingResults, gradeTableQuestion, gradingLoading, katexLoaded, showExam, tableAnswers, tableGradingResults } = ctx;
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


export const getTableBannerTitleClasses = (ctx, idx, q) => {
  const { examTableAnswers, examTableGradingResults, gradeTableQuestion, gradingLoading, katexLoaded, showExam, tableAnswers, tableGradingResults } = ctx;
  const score = getTableAverageScore(ctx, idx, q);
  if (score === undefined) return 'text-slate-300';
  if (score >= 9) return 'text-emerald-400';
  if (score >= 8) return 'text-yellow-400';
  if (score >= 5) return 'text-orange-400';
  return 'text-rose-400';
};

export const getTableBannerStatusText = (ctx, idx, q) => {
  const { examTableAnswers, examTableGradingResults, gradeTableQuestion, gradingLoading, katexLoaded, showExam, tableAnswers, tableGradingResults } = ctx;
  const score = getTableAverageScore(ctx, idx, q);
  if (score === undefined) return '💡 모범 답안';
  if (score >= 9) return '✅ 채점 피드백 (정답인정)';
  if (score >= 8) return '⚠️ 채점 피드백 (우수)';
  if (score >= 5) return '⚠️ 채점 피드백 (보통)';
  return '❌ 감점 및 오답 사유 피드백';
};

export const renderDetailedTableFeedback = (ctx, idx, q, weight = 10) => {
  const { examTableAnswers, examTableGradingResults, gradeTableQuestion, gradingLoading, katexLoaded, showExam, tableAnswers, tableGradingResults } = ctx;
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

export const renderDetailedAcronymFeedback = (ctx, idx, q, weight = 10) => {
  const { examTableAnswers, examTableGradingResults, gradeTableQuestion, gradingLoading, katexLoaded, showExam, tableAnswers, tableGradingResults } = ctx;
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
