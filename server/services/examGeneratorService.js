import { dbQuery } from '../database.js';
import { getKcscVerificationContext } from './kcscService.js';
import { getWikipediaKnowledge } from './wikipediaService.js';
import * as fileUtils from '../utils/fileUtils.js';

export const LOCAL_FORMULA_DICTIONARY = [];

/**
 * Load extracted text for each topic in a batch (parallel, smart-truncated).
 */
export async function loadTopicsWithExtractedText(topics, pdfParse, maxChars = 10000) {
  const topicTextMap = {};
  const topicTexts = await Promise.all((topics || []).map(async (topic) => {
    let fileText = '';
    if (topic.extracted_text) {
      fileText = topic.extracted_text;
    } else if (topic.pdf_data) {
      const isHtml = topic.pdf_name && (
        topic.pdf_name.toLowerCase().endsWith('.html') ||
        topic.pdf_name.toLowerCase().endsWith('.htm') ||
        fileUtils.isBufferHtml(topic.pdf_data)
      );
      try {
        if (isHtml) {
          fileText = fileUtils.htmlToPlainText(fileUtils.decodeHtmlBuffer(topic.pdf_data));
        } else {
          const parsed = await pdfParse(topic.pdf_data);
          fileText = parsed.text || '';
        }
      } catch (e) {
        console.warn(`Topic ${topic.id} parse error:`, e.message);
      }
      fileText = fileUtils.mergeVerticalText(fileText);
    }
    fileText = fileUtils.smartTruncate(fileText, maxChars);
    topicTextMap[topic.id] = fileText;
    return `<Topic id="${topic.id}" title="${topic.title}" keywords="${topic.keywords || '없음'}">\n${fileText || '소스 없음'}\n</Topic>`;
  }));
  return { topicTextMap, topicTexts, combinedText: topicTexts.join('\n\n---\n\n') };
}

/**
 * Load custom formulas and theories from app_session for comprehensive exam prompts.
 */
export async function loadCustomFormulasAndTheories(logLabel = 'comprehensive exam') {
  let customFormulas = [];
  try {
    const formulaRows = await dbQuery.all('SELECT value FROM app_session WHERE key = ?', ['formula_questions']);
    if (formulaRows.length > 0 && formulaRows[0].value) {
      const parsed = JSON.parse(formulaRows[0].value);
      if (Array.isArray(parsed.formulaQuestions)) {
        customFormulas = parsed.formulaQuestions.filter((q) => q && !q.isNewEmptyCard && (q.title || q.formula));
      }
    }
  } catch (dbErr) {
    console.warn(`Error reading formula sessions for ${logLabel}:`, dbErr);
  }

  if (customFormulas.length === 0) {
    customFormulas = LOCAL_FORMULA_DICTIONARY.map((d) => ({
      title: d.title,
      formula: d.formula || d.structure || '',
      concept: d.concept || ''
    }));
  }

  let customTheories = [];
  try {
    const theoryRows = await dbQuery.all('SELECT value FROM app_session WHERE key = ?', ['theory_questions']);
    if (theoryRows.length > 0 && theoryRows[0].value) {
      const parsed = JSON.parse(theoryRows[0].value);
      if (Array.isArray(parsed.theoryQuestions)) {
        customTheories = parsed.theoryQuestions.filter((q) => q && !q.isNewEmptyCard && (q.title || q.formula));
      }
    }
  } catch (dbErr) {
    console.warn(`Error reading theory sessions for ${logLabel}:`, dbErr);
  }

  return { customFormulas, customTheories };
}

/**
 * Fetch Wikipedia & KCSC grounding strings for a single exam batch query.
 */
export async function fetchExamBatchGrounding(batchQuery, logLabel = 'batch') {
  let wikiGrounding = '';
  let kcscGrounding = '';
  try {
    const [wRes, kRes] = await Promise.allSettled([
      getWikipediaKnowledge(batchQuery, 3500),
      getKcscVerificationContext(batchQuery)
    ]);
    if (wRes.status === 'fulfilled') wikiGrounding = wRes.value || '';
    if (kRes.status === 'fulfilled') kcscGrounding = kRes.value || '';
  } catch (gErr) {
    console.warn(`[${logLabel}] Grounding lookup warning:`, gErr.message);
  }
  return { wikiGrounding, kcscGrounding };
}

/**
 * Map generated questions to their originating topic_id by matching title/question text.
 */
export function mapExamQuestionsToTopicIds(questions, topics) {
  const fallbackId = topics && topics.length > 0 ? topics[0].id : null;
  return (questions || []).map((q) => {
    const qText = (q.question || '') + ' ' + (q.title || '');
    const matched = (topics || []).find((t) => t.title && qText.includes(t.title));
    return {
      ...q,
      topic_id: q.topic_id || (matched ? matched.id : fallbackId)
    };
  });
}
