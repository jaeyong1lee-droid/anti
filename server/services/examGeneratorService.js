import { dbQuery } from '../database.js';
import { getTopicText } from './aiService.js';
import { healQuizQuestionObject } from '../utils/latexUtils.js';
import { fetchStandardGrounding } from './groundingService.js';
import { getKcscVerificationContext } from './kcscService.js';
import { getWikipediaKnowledge } from './wikipediaService.js';
import { verifyAndHealSingleQuestionGrounding } from './quoteVerifierService.js';
import * as fileUtils from '../utils/fileUtils.js';

export const LOCAL_FORMULA_DICTIONARY = [];

/**
 * Load extracted text for each topic in a batch (parallel, smart-truncated).
 */
export async function loadTopicsWithExtractedText(topics, pdfParse, ocrPlugin, maxChars = 10000) {
  const topicTextMap = {};
  const topicTexts = await Promise.all((topics || []).map(async (topic) => {
    let fileText = '';
    try {
      fileText = await getTopicText(topic, fileUtils, ocrPlugin, pdfParse);
    } catch (e) {
      console.warn(`[examGeneratorService] Failed extracting text for topic ${topic.id}:`, e?.message || e);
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
export async function loadCustomFormulasAndTheories(logLabel = 'exam') {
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
 * Fetch KCSC & Wikipedia grounding strings for an exam topic list.
 */
export async function fetchExamBatchGrounding(topicTitles, combinedText = '') {
  const kcscGrounding = await fetchStandardGrounding(
    () => getKcscVerificationContext(topicTitles, combinedText),
    { maxChars: 2500, label: 'KCSC' }
  );
  const wikiGrounding = await fetchStandardGrounding(
    () => getWikipediaKnowledge(topicTitles, combinedText),
    { maxChars: 2500, label: 'Wiki' }
  );
  return { kcscGrounding, wikiGrounding };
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

/**
 * Heal and verify grounding for a single exam question.
 */
export async function validateExamQuestion(question, topicTitle = '', topicKeywords = '', fileText = '', kcscGrounding = '', wikiGrounding = '') {
  if (!question || typeof question !== 'object') return question;
  return verifyAndHealSingleQuestionGrounding(healQuizQuestionObject(question), {
    topicTitle,
    topicKeywords,
    fileText,
    kcscGrounding,
    wikiGrounding
  });
}
