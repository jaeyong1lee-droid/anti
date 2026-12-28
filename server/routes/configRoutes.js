import express from 'express';
import { dbQuery } from '../database.js';
import { saveSessionValue, globalPreferredModel, globalStageModels, globalAllowGradingFallback, updatePreferredModel, updateStageModels, updateAllowGradingFallback, migrateLegacyModel } from '../services/aiService.js';
import { healFormulaQuestionObject } from '../utils/latexUtils.js';
import { defaultAcronyms } from '../plugins/acronymsPlugin.js';
import { defaultOverviews } from '../plugins/overviewsPlugin.js';

const router = express.Router();

// Config In-Memory Cache (scoped strictly to GET /api/preferred-model) with 30s TTL
const CONFIG_CACHE_TTL_MS = 30000;
const configMemoryCache = new Map();
let configCacheUpdatedAt = 0;

function isConfigCacheFresh() {
  return (
    configCacheUpdatedAt > 0 &&
    Date.now() - configCacheUpdatedAt < CONFIG_CACHE_TTL_MS &&
    configMemoryCache.has('preferred_model') &&
    configMemoryCache.has('stage_preferred_models') &&
    configMemoryCache.has('grading_allow_fallback')
  );
}

// GET /api/preferred-model
router.get('/preferred-model', async (req, res) => {
  if (isConfigCacheFresh()) {
    return res.json({
      model: configMemoryCache.get('preferred_model'),
      stageModels: configMemoryCache.get('stage_preferred_models'),
      allowGradingFallback: Boolean(configMemoryCache.get('grading_allow_fallback'))
    });
  }
  try {
    const row = await dbQuery.get("SELECT value FROM app_session WHERE key = 'preferred_model'");
    if (row && row.value) {
      updatePreferredModel(row.value);
    }
    const stageRow = await dbQuery.get("SELECT value FROM app_session WHERE key = 'stage_preferred_models'");
    if (stageRow && stageRow.value) {
      try {
        updateStageModels(JSON.parse(stageRow.value));
      } catch (e) {
        console.warn('Failed to parse stage_preferred_models in GET /api/preferred-model:', e?.message || e);
      }
    }
    const fallbackRow = await dbQuery.get("SELECT value FROM app_session WHERE key = 'grading_allow_fallback'");
    if (fallbackRow && fallbackRow.value !== undefined && fallbackRow.value !== null) {
      updateAllowGradingFallback(String(fallbackRow.value).trim().toLowerCase() === 'true');
    }
    configMemoryCache.set('preferred_model', globalPreferredModel);
    configMemoryCache.set('stage_preferred_models', { ...globalStageModels });
    configMemoryCache.set('grading_allow_fallback', Boolean(globalAllowGradingFallback));
    configCacheUpdatedAt = Date.now();
  } catch (err) {
    console.warn("Failed to load preferred model from DB in GET /api/preferred-model:", err.message);
  }
  res.json({
    model: globalPreferredModel,
    stageModels: globalStageModels,
    allowGradingFallback: Boolean(globalAllowGradingFallback)
  });
});

// POST /api/preferred-model
router.post('/preferred-model', async (req, res) => {
  const { model, stage, stageModels, allowGradingFallback } = req.body || {};
  let handled = false;
  try {
    if (typeof allowGradingFallback === 'boolean') {
      const updatedFallback = updateAllowGradingFallback(allowGradingFallback);
      await saveSessionValue('grading_allow_fallback', String(updatedFallback));
      configMemoryCache.set('grading_allow_fallback', updatedFallback);
      configCacheUpdatedAt = Date.now();
      console.log(`[Setting Saved] Allow Grading Fallback updated to: ${updatedFallback}`);
      handled = true;
    }
    if (stageModels && typeof stageModels === 'object') {
      const updated = updateStageModels(stageModels);
      await saveSessionValue('stage_preferred_models', JSON.stringify(updated));
      await saveSessionValue('preferred_model', updated.tutor || globalPreferredModel);
      configMemoryCache.set('preferred_model', updated.tutor || globalPreferredModel);
      configMemoryCache.set('stage_preferred_models', { ...updated });
      configCacheUpdatedAt = Date.now();
      console.log('[Setting Saved] Stage Models updated to:', JSON.stringify(updated));
      return res.json({
        success: true,
        model: globalPreferredModel,
        stageModels: updated,
        allowGradingFallback: Boolean(globalAllowGradingFallback)
      });
    }
    const migratedSingleModel = migrateLegacyModel(model);
    if (typeof stage === 'string' && ['ppt', 'question', 'grading', 'tutor'].includes(stage) && migratedSingleModel) {
      const updated = updateStageModels({ [stage]: migratedSingleModel });
      await saveSessionValue('stage_preferred_models', JSON.stringify(updated));
      configMemoryCache.set('stage_preferred_models', { ...updated });
      if (stage === 'tutor') {
        await saveSessionValue('preferred_model', migratedSingleModel);
        configMemoryCache.set('preferred_model', migratedSingleModel);
      }
      configCacheUpdatedAt = Date.now();
      console.log(`[Setting Saved] Stage [${stage}] Model updated to: ${migratedSingleModel}`);
      return res.json({
        success: true,
        model: globalPreferredModel,
        stageModels: updated,
        allowGradingFallback: Boolean(globalAllowGradingFallback)
      });
    }
    if (migratedSingleModel) {
      updatePreferredModel(migratedSingleModel);
      await saveSessionValue('preferred_model', migratedSingleModel);
      configMemoryCache.set('preferred_model', migratedSingleModel);
      configMemoryCache.set('stage_preferred_models', { ...globalStageModels });
      configCacheUpdatedAt = Date.now();
      console.log(`[Setting Saved] Preferred Model updated to: ${migratedSingleModel}`);
      return res.json({
        success: true,
        model: migratedSingleModel,
        stageModels: globalStageModels,
        allowGradingFallback: Boolean(globalAllowGradingFallback)
      });
    }
    if (handled) {
      return res.json({
        success: true,
        model: globalPreferredModel,
        stageModels: globalStageModels,
        allowGradingFallback: Boolean(globalAllowGradingFallback)
      });
    }
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
  return res.status(400).json({ error: 'Invalid model' });
});

// POST /api/verify-pin
router.post('/verify-pin', (req, res) => {
  try {
    const { pin } = req.body;
    const correctPin = process.env.PIN_CODE || '7942';
    if (pin && pin.toString() === correctPin.toString()) {
      return res.json({ success: true });
    }
    return res.json({ success: false, error: '올바르지 않은 PIN 코드입니다.' });
  } catch (err) {
    console.error('Verify pin error:', err);
    res.status(500).json({ success: false, error: '서버 내부 오류가 발생했습니다.' });
  }
});

function registerSessionRoutes(targetRouter, spec) {
  const { path: routePath, dbKey, bodyKey, emptyFallback = () => null, transformOnRead, transformOnWrite } = spec;

  targetRouter.get(routePath, async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      const rows = await dbQuery.all('SELECT value FROM app_session WHERE key = ?', [dbKey]);
      if (rows.length > 0 && rows[0].value) {
        const parsed = JSON.parse(rows[0].value);
        if (transformOnRead && parsed && Array.isArray(parsed[bodyKey])) {
          parsed[bodyKey] = parsed[bodyKey].map((item) => transformOnRead(item));
        }
        res.json({ data: parsed });
      } else {
        res.json({ data: emptyFallback() });
      }
    } catch (err) {
      console.error(`GET /api${routePath} error:`, err);
      res.json({ data: emptyFallback() });
    }
  });

  targetRouter.post(routePath, async (req, res) => {
    try {
      const rawItems = req.body[bodyKey];
      const finalItems = transformOnWrite && Array.isArray(rawItems)
        ? rawItems.map(transformOnWrite)
        : rawItems;
      const value = JSON.stringify({ [bodyKey]: finalItems });
      await saveSessionValue(dbKey, value);
      res.json({ ok: true });
    } catch (err) {
      console.error(`POST /api${routePath} error:`, err);
      res.status(500).json({ error: err.message });
    }
  });
}

const SESSION_SPECS = [
  {
    path: '/session/formula',
    dbKey: 'formula_questions',
    bodyKey: 'formulaQuestions',
    emptyFallback: () => null,
    transformOnRead: healFormulaQuestionObject,
    transformOnWrite: healFormulaQuestionObject
  },
  {
    path: '/session/tables',
    dbKey: 'formula_tables',
    bodyKey: 'formulaTables',
    emptyFallback: () => null
  },
  {
    path: '/session/acronyms',
    dbKey: 'formula_acronyms',
    bodyKey: 'formulaAcronyms',
    emptyFallback: () => ({ formulaAcronyms: defaultAcronyms })
  },
  {
    path: '/session/overviews',
    dbKey: 'formula_overviews',
    bodyKey: 'formulaOverviews',
    emptyFallback: () => ({ formulaOverviews: defaultOverviews })
  },
  {
    path: '/session/mixed-completed',
    dbKey: 'mixed_completed_dates',
    bodyKey: 'completedDates',
    emptyFallback: () => ({ completedDates: [] })
  }
];

for (const spec of SESSION_SPECS) {
  registerSessionRoutes(router, spec);
}

// GET /api/options/:key
router.get('/options/:key', async (req, res) => {
  try {
    const key = `option_${req.params.key}`;
    const row = await dbQuery.get('SELECT value FROM app_session WHERE key = ?', [key]);
    res.json({ value: row ? row.value : null });
  } catch (err) {
    console.error(`GET /api/options/${req.params.key} error:`, err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/options/:key
router.post('/options/:key', async (req, res) => {
  try {
    const key = `option_${req.params.key}`;
    const { value } = req.body;
    await dbQuery.run(
      `INSERT INTO app_session (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=CURRENT_TIMESTAMP`,
      [key, value]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(`POST /api/options/${req.params.key} error:`, err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/session/exam
router.get('/session/exam', async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const rows = await dbQuery.all('SELECT value FROM app_session WHERE key = ?', ['exam_session']);
    if (rows.length > 0 && rows[0].value) {
      const data = JSON.parse(rows[0].value);
      res.json({ data });
    } else {
      res.json({ data: null });
    }
  } catch (err) {
    console.error('GET /api/session/exam error:', err);
    res.json({ data: null });
  }
});

// POST /api/session/exam
router.post('/session/exam', async (req, res) => {
  try {
    const { examQuestions, examRevealed, examAnswers, examTopic, tableAnswers, tableGradingResults, tutorAnswers, tutorInputText, chatHistory, savedExamScroll } = req.body;
    const value = JSON.stringify({
      examQuestions,
      examRevealed,
      examAnswers,
      examTopic,
      tableAnswers: tableAnswers || {},
      tableGradingResults: tableGradingResults || {},
      tutorAnswers: tutorAnswers || {},
      tutorInputText: tutorInputText || {},
      chatHistory: chatHistory || [],
      savedExamScroll
    });
    await saveSessionValue('exam_session', value);
    res.json({ ok: true });
  } catch (err) {
    console.error('POST /api/session/exam error:', err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
