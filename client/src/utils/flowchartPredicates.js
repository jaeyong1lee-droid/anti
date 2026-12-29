/**
 * Lightweight pure flowchart predicates extracted from flowchartRenderer.jsx
 * so App.jsx does not eagerly pull ChartRenderer/ReadOnlyTable/DiagramSvgRenderer.
 */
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
