import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Ensure strict DB & cloud isolation BEFORE dynamically importing server modules
process.env.DATABASE_URL = '';
process.env.VERCEL = '1';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverDir = path.resolve(__dirname, '..');
const baselinePath = path.join(__dirname, 'route_snapshot_baseline.json');

function extractStackRoutes(stack, prefix, outSet) {
  if (!Array.isArray(stack)) return;
  for (const layer of stack) {
    if (layer.route) {
      const routePaths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
      const methods = Object.keys(layer.route.methods || {}).filter((m) => layer.route.methods[m]);
      for (const rp of routePaths) {
        const joined = `${prefix}${rp === '/' ? '' : rp}`.replace(/\/{2,}/g, '/') || '/';
        for (const method of methods) {
          outSet.add(`${method.toUpperCase()} ${joined}`);
        }
      }
    } else if (layer.name === 'router' && layer.handle && Array.isArray(layer.handle.stack)) {
      extractStackRoutes(layer.handle.stack, prefix, outSet);
    }
  }
}

async function collectMountedRoutes() {
  const indexPath = path.join(serverDir, 'index.js');
  const indexSrc = fs.readFileSync(indexPath, 'utf8');

  const routeSet = new Set();

  // Direct app.<method>(...) definitions in server/index.js (excluding catch-all '*')
  const directRegex = /app\.(get|post|put|delete|patch)\(\s*['"]([^'"]+)['"]/g;
  let match;
  while ((match = directRegex.exec(indexSrc)) !== null) {
    const method = match[1].toUpperCase();
    const routePath = match[2];
    if (routePath === '*') continue;
    routeSet.add(`${method} ${routePath}`);
  }

  // Router imports & app.use mounts
  const importMap = new Map();
  const importRegex = /import\s+([A-Za-z0-9_$]+)\s+from\s+['"](\.\/routes\/[^'"]+)['"]\s*;/g;
  while ((match = importRegex.exec(indexSrc)) !== null) {
    importMap.set(match[1], match[2]);
  }

  const mountRegex = /app\.use\(\s*['"]([^'"]+)['"]\s*,\s*([A-Za-z0-9_$]+)\s*\)/g;
  const mounts = [];
  while ((match = mountRegex.exec(indexSrc)) !== null) {
    const prefix = match[1];
    const varName = match[2];
    if (importMap.has(varName)) {
      mounts.push({ prefix, varName, relPath: importMap.get(varName) });
    }
  }

  assert.ok(mounts.length >= 7, `Expected at least 7 mounted routers in server/index.js, got ${mounts.length}`);

  for (const { prefix, relPath } of mounts) {
    const absPath = path.resolve(serverDir, relPath);
    const mod = await import(pathToFileURL(absPath).href);
    const router = mod.default;
    assert.ok(router && Array.isArray(router.stack), `Router ${relPath} did not export a valid Express router`);
    extractStackRoutes(router.stack, prefix, routeSet);
  }

  return [...routeSet].sort();
}

async function verifyAiServiceContractAndUnitTests() {
  const aiServiceUrl = pathToFileURL(path.join(serverDir, 'services', 'aiService.js')).href;
  const ai = await import(aiServiceUrl);

  const expectedTypes = {
    DEFAULT_STAGE_MODELS: 'object',
    ALLOWED_GEMINI_MODELS: 'object',
    ALLOWED_CLAUDE_MODELS: 'object',
    migrateLegacyModel: 'function',
    globalStageModels: 'object',
    globalPreferredModel: 'string',
    globalAllowGradingFallback: 'boolean',
    MAX_CONCURRENT_LLM: 'number',
    MAX_SEMAPHORE_QUEUE: 'number',
    MAX_QUEUE_WAIT_MS: 'number',
    updateAllowGradingFallback: 'function',
    inferStageFromScenario: 'function',
    resolveStageModel: 'function',
    updateStageModels: 'function',
    loadPreferredModel: 'function',
    updatePreferredModel: 'function',
    saveSessionValue: 'function',
    normalizeGeminiModel: 'function',
    updateProgress: 'function',
    reportLlmProgress: 'function',
    startBackendProgressTimer: 'function',
    stopBackendProgressTimer: 'function',
    normalizeClaudeModel: 'function',
    acquireLlmSlot: 'function',
    releaseLlmSlot: 'function',
    withLlmConcurrencySlot: 'function',
    callLLMWithFailover: 'function',
    analyzeStandardsBeforeTask: 'function',
    getTopicText: 'function',
    searchSourceDocumentWithGeminiLite: 'function',
    getMatchingTopicContent: 'function',
    selectRelevantExcerpt: 'function'
  };

  for (const [key, expectedType] of Object.entries(expectedTypes)) {
    assert.ok(key in ai, `Missing aiService export: ${key}`);
    assert.equal(typeof ai[key], expectedType, `aiService.${key} typeof mismatch`);
  }
  assert.ok('globalAnthropicApiKey' in ai, 'Missing aiService export: globalAnthropicApiKey');
  assert.ok(
    ai.globalAnthropicApiKey === null || typeof ai.globalAnthropicApiKey === 'string',
    'aiService.globalAnthropicApiKey must be null or string'
  );

  // Unit tests: inferStageFromScenario
  assert.equal(ai.inferStageFromScenario('slides'), 'ppt');
  assert.equal(ai.inferStageFromScenario('question'), 'question');
  assert.equal(ai.inferStageFromScenario('validation'), 'question');
  assert.equal(ai.inferStageFromScenario('generation'), 'question');
  assert.equal(ai.inferStageFromScenario('grading'), 'grading');
  assert.equal(ai.inferStageFromScenario('tutor'), 'tutor');
  assert.equal(ai.inferStageFromScenario('other'), 'tutor');
  assert.equal(ai.inferStageFromScenario('tutor', { stage: 'grading' }), 'grading');

  // Unit tests: resolveStageModel & updateStageModels
  const origStages = { ...ai.globalStageModels };
  const origPreferred = ai.globalPreferredModel;
  const origFallback = ai.globalAllowGradingFallback;
  try {
    ai.updateStageModels({ tutor: 'gemini-3.8-flash', ignored: 'bad-model' });
    assert.equal(ai.resolveStageModel('tutor'), 'gemini-3.8-flash');
    ai.updateStageModels({ tutor: 'gemini-helium', grading: 'gemini-4-neon', question: 'gemini-4-carbon' });
    assert.equal(ai.resolveStageModel('tutor'), 'gemini-helium');
    assert.equal(ai.resolveStageModel('grading'), 'gemini-4-neon');
    assert.equal(ai.resolveStageModel('question'), 'gemini-4-carbon');
    ai.updateStageModels({ tutor: 'gemini-3.7-flash', grading: 'gemini-3.1-flash-lite', question: 'gemini-3.89-flash' });
    assert.equal(ai.resolveStageModel('tutor'), 'gemini-3.5-flash-lite');
    assert.equal(ai.resolveStageModel('grading'), 'gemini-3.5-flash-lite');
    assert.equal(ai.resolveStageModel('question'), 'gemini-3.8-flash');
    assert.equal(ai.resolveStageModel('tutor', { preferredModel: 'gemini-3.6-flash' }), 'gemini-3.5-flash-lite');
    assert.equal(ai.resolveStageModel('tutor', { preferredModel: 'claude-haiku-5-5' }), 'claude-haiku-5-5');
    assert.equal(ai.resolveStageModel('grading', { stageModels: { grading: 'claude-sonnet-5-5' } }), 'claude-sonnet-5-5');
    assert.equal(ai.updateAllowGradingFallback(true), true);
    assert.equal(ai.updateAllowGradingFallback(false), false);
  } finally {
    ai.updateStageModels(origStages);
    ai.updatePreferredModel(origPreferred);
    ai.updateAllowGradingFallback(origFallback);
  }

  // Unit tests: model normalization & legacy migration
  for (const activeModel of [
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-4-hydrogen',
    'gemini-helium',
    'gemini-4-neon',
    'gemini-4-carbon'
  ]) {
    assert.equal(ai.normalizeGeminiModel(activeModel), activeModel);
  }
  assert.equal(ai.normalizeGeminiModel('  GEMINI-3.8-FLASH  '), 'gemini-3.8-flash');
  assert.equal(ai.normalizeGeminiModel('  GEMINI-HELIUM  '), 'gemini-helium');
  assert.equal(ai.normalizeGeminiModel('  GEMINI-4-NEON  '), 'gemini-4-neon');
  assert.equal(ai.normalizeGeminiModel('  GEMINI-4-CARBON  '), 'gemini-4-carbon');
  assert.equal(ai.normalizeGeminiModel('gemini-3.89-flash'), 'gemini-3.8-flash');
  for (const deletedModel of [
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.1-flash-lite',
    'gemini-3.0-flash',
    'gemini-2.5-flash'
  ]) {
    assert.equal(ai.normalizeGeminiModel(deletedModel), 'gemini-3.5-flash-lite');
  }
  assert.equal(ai.normalizeGeminiModel('claude-sonnet-5-5'), 'gemini-3.5-flash-lite');
  assert.equal(ai.normalizeGeminiModel(''), 'gemini-3.5-flash-lite');

  assert.equal(ai.migrateLegacyModel('gemini-helium'), 'gemini-helium');
  assert.equal(ai.migrateLegacyModel('gemini-4-neon'), 'gemini-4-neon');
  assert.equal(ai.migrateLegacyModel('gemini-4-carbon'), 'gemini-4-carbon');
  assert.equal(ai.migrateLegacyModel('gemini-3.89-flash'), 'gemini-3.8-flash');
  assert.equal(ai.migrateLegacyModel('gemini-3.1-flash-lite'), 'gemini-3.5-flash-lite');
  assert.equal(ai.migrateLegacyModel('claude-hybrid'), 'claude-hybrid');
  assert.equal(ai.migrateLegacyModel('claude-bogus'), null);
  assert.equal(ai.migrateLegacyModel('invalid-model'), null);

  assert.equal(ai.normalizeClaudeModel('claude-hybrid', 'tutor'), 'claude-sonnet-5-5');
  assert.equal(ai.normalizeClaudeModel('claude-hybrid', 'tutor', { hybridRole: 'fast' }), 'claude-haiku-5-5');
  assert.equal(ai.normalizeClaudeModel('claude-hybrid', 'slides'), 'claude-haiku-5-5');
  assert.equal(ai.normalizeClaudeModel('claude-haiku-5-5'), 'claude-haiku-5-5');
  assert.equal(ai.normalizeClaudeModel('claude-bogus'), 'claude-sonnet-5-5');

  // Unit tests: selectRelevantExcerpt
  const shortDoc = '짧은 정의 문단입니다.';
  assert.equal(ai.selectRelevantExcerpt(shortDoc, '정의', 100), shortDoc);

  const paragraphs = [
    '개요: Terzaghi 압밀 이론은 1차원 연직 배수 조건을 가정한다. ' + '가나다라 '.repeat(25),
    '무관한 문단 A: 아스팔트 포장 재료의 마모 시험 기준. ' + '마바사아 '.repeat(45),
    '핵심 문단 B: 유효응력 원리와 과잉간극수압 소산 과정 및 시간계수 Tv 산정 공식. ' + '자차카타 '.repeat(45),
    '무관한 문단 C: 터널 숏크리트 배합 설계 및 강도 관리. ' + '파하거너 '.repeat(45)
  ].join('\n\n');
  const excerpt = ai.selectRelevantExcerpt(paragraphs, '과잉간극수압 시간계수 Tv', 500);
  assert.ok(excerpt.length <= 500, `Excerpt exceeded maxChars: ${excerpt.length}`);
  assert.ok(excerpt.includes('Terzaghi 압밀 이론'), 'Excerpt should keep first paragraph');
  assert.ok(excerpt.includes('시간계수 Tv'), 'Excerpt should include relevant matched chunk');
  assert.ok(excerpt.includes('[…중략…]'), 'Excerpt should mark non-contiguous gaps');

  // Unit tests: progress tracker
  global.progressTracker = global.progressTracker || new Map();
  const pid = `smoke_pid_${Date.now()}`;
  try {
    ai.updateProgress(pid, 1, 'step1', 40);
    ai.updateProgress(pid, 1, 'step1-backwards', 25);
    assert.equal(global.progressTracker.get(pid).percentage, 40, 'Monotonic guard failed within step 1');

    ai.reportLlmProgress({ progressId: pid }, 'validation', 'gemini-3.5-flash-lite');
    const afterReport = global.progressTracker.get(pid);
    assert.equal(afterReport.step, 2);
    assert.ok(afterReport.percentage >= 50);

    const timer = ai.startBackendProgressTimer(pid, 2, 'working', 88, 5000, 3);
    assert.ok(timer !== null);
    ai.stopBackendProgressTimer(pid, 100, 'done', true, timer);
    assert.equal(global.progressTracker.get(pid).percentage, 100);
    assert.equal(global.progressTracker.get(pid).message, 'done');
  } finally {
    global.progressTracker.delete(pid);
  }

  // Unit tests: concurrency semaphore slot acquisition/release & error safety
  const results = await Promise.all([1, 2, 3, 4].map((n) => ai.withLlmConcurrencySlot(Date.now() + 5000, async () => n * 2)));
  assert.deepEqual(results, [2, 4, 6, 8]);
  await assert.rejects(
    ai.withLlmConcurrencySlot(Date.now() + 5000, async () => {
      throw new Error('simulated failure');
    }),
    /simulated failure/
  );
  const afterErr = await ai.withLlmConcurrencySlot(Date.now() + 5000, async () => 'ok');
  assert.equal(afterErr, 'ok');
}

async function verifyStandardsSyncOptionB() {
  const indexSrc = fs.readFileSync(path.join(serverDir, 'index.js'), 'utf8');
  assert.ok(!indexSrc.includes('DB WIPE IN PROGRESS'), 'Startup wipe log must remain removed from server/index.js');
  assert.ok(
    !indexSrc.includes("DELETE FROM app_session WHERE key IN ('engineering_standards'"),
    'Startup standards DELETE must remain removed from server/index.js'
  );

  const syncMod = await import(pathToFileURL(path.join(serverDir, 'services', 'standardsSyncService.js')).href);

  const makeMockDb = (initialRows = {}) => {
    const store = new Map(Object.entries(initialRows));
    return {
      store,
      db: {
        async get(sql, [key]) {
          return store.get(key) || null;
        }
      },
      async saveSession(key, value) {
        store.set(key, { value, updated_at: new Date().toISOString() });
      }
    };
  };

  const fileV1 = [
    { id: 'def_1', title: '기본1', content: '파일V1', updatedAt: '2026-01-01T00:00:00Z' },
    { id: 'def_2', title: '기본2', content: '파일V1_2', updatedAt: '2026-01-01T00:00:00Z' }
  ];
  const fileV1Reloaded = [
    { id: 'def_1', title: '기본1', content: '파일V1', updatedAt: new Date(Date.now() + 99999).toISOString() },
    { id: 'def_2', title: '기본2', content: '파일V1_2', updatedAt: new Date(Date.now() + 99999).toISOString() }
  ];
  const fileV2Updated = [{ id: 'def_1', title: '기본1', content: '파일V2_업데이트' }];
  const uiEditedDb = [
    { id: 'def_1', title: '기본1', content: 'UI에서수정함', updatedAt: '2026-11-24T10:00:00Z' },
    { id: 'def_2', title: '기본2', content: '파일V1_2', updatedAt: '2026-11-24T10:00:00Z' },
    { id: 'user_custom_1', title: '사용자지침', content: '유저추가내용', updatedAt: '2026-11-24T10:00:00Z' }
  ];

  // 1. Canonical hash ignores updatedAt
  assert.equal(syncMod.computeStandardsHash(fileV1), syncMod.computeStandardsHash(fileV1Reloaded));

  // 2. Vercel first-boot migration (no _file_hash yet) preserves existing DB UI edits and writes baseline hash
  {
    const m = makeMockDb({ engineering_standards: { value: JSON.stringify(uiEditedDb), updated_at: '2026-11-24T10:00:00Z' } });
    let live = null;
    const merged = await syncMod.syncStandardWithDb(
      { fileName: 'engineeringStandards.js', dbKey: 'engineering_standards', defaultFileList: fileV1, updateLive: (x) => { live = x; } },
      { db: m.db, saveSession: m.saveSession, isVercel: true }
    );
    assert.equal(merged.find((x) => x.id === 'def_1').content, 'UI에서수정함');
    assert.equal(merged.find((x) => x.id === 'user_custom_1').content, '유저추가내용');
    assert.equal(m.store.get('engineering_standards_file_hash').value, syncMod.computeStandardsHash(fileV1));
    assert.deepEqual(live, merged);
  }

  // 3. Vercel cold start / unrelated redeploy (matching hash) preserves UI edits
  {
    const m = makeMockDb({
      engineering_standards: { value: JSON.stringify(uiEditedDb), updated_at: '2026-11-24T10:00:00Z' },
      engineering_standards_file_hash: { value: syncMod.computeStandardsHash(fileV1), updated_at: '2026-11-24T10:00:00Z' }
    });
    const merged = await syncMod.syncStandardWithDb(
      { fileName: 'engineeringStandards.js', dbKey: 'engineering_standards', defaultFileList: fileV1Reloaded, updateLive: () => {} },
      { db: m.db, saveSession: m.saveSession, isVercel: true }
    );
    assert.equal(merged.find((x) => x.id === 'def_1').content, 'UI에서수정함');
    assert.equal(merged.find((x) => x.id === 'user_custom_1').content, '유저추가내용');
  }

  // 4. Vercel standard .js updated deploy (hash differs): merges file changes, keeps user_*, keeps deleted defaults deleted
  {
    const m = makeMockDb({
      engineering_standards: { value: JSON.stringify(uiEditedDb), updated_at: '2026-11-24T10:00:00Z' },
      engineering_standards_file_hash: { value: syncMod.computeStandardsHash(fileV1), updated_at: '2026-11-24T10:00:00Z' }
    });
    const merged = await syncMod.syncStandardWithDb(
      { fileName: 'engineeringStandards.js', dbKey: 'engineering_standards', defaultFileList: fileV2Updated, updateLive: () => {} },
      { db: m.db, saveSession: m.saveSession, isVercel: true }
    );
    assert.equal(merged.find((x) => x.id === 'def_1').content, '파일V2_업데이트');
    assert.equal(merged.some((x) => x.id === 'def_2'), false);
    assert.equal(merged.some((x) => x.id === 'user_custom_1'), true);
    assert.equal(m.store.get('engineering_standards_file_hash').value, syncMod.computeStandardsHash(fileV2Updated));
  }

  // 5. Local SQLite UTC timestamp parsing & mtime guard
  {
    const dbUtcStr = '2026-11-24 21:00:00';
    const expectedUtcMs = Date.parse('2026-11-24T21:00:00Z');
    assert.equal(syncMod.parseDbTimestampMs(dbUtcStr), expectedUtcMs);
    const m = makeMockDb({ engineering_standards: { value: JSON.stringify(uiEditedDb), updated_at: dbUtcStr } });
    assert.equal(
      await syncMod.checkIsFileNewer('engineeringStandards.js', 'engineering_standards', fileV1, {
        db: m.db,
        isVercel: false,
        fsModule: { existsSync: () => true, statSync: () => ({ mtime: new Date(expectedUtcMs + 400) }) },
        serverDirOverride: '.'
      }),
      false
    );
    assert.equal(
      await syncMod.checkIsFileNewer('engineeringStandards.js', 'engineering_standards', fileV1, {
        db: m.db,
        isVercel: false,
        fsModule: { existsSync: () => true, statSync: () => ({ mtime: new Date(expectedUtcMs + 5000) }) },
        serverDirOverride: '.'
      }),
      true
    );
  }

  // 6. stampUpdatedStandards preserves timestamps on unchanged items
  {
    const prev = [
      { id: 'a', title: 'A', content: 'C1', updatedAt: 'T_A' },
      { id: 'b', title: 'B', content: 'C2', updatedAt: 'T_B' }
    ];
    const next = [
      { id: 'a', title: 'A', content: 'C1', updatedAt: 'T_A' },
      { id: 'b', title: 'B', content: 'C2_EDITED', updatedAt: 'T_B' }
    ];
    const stamped = syncMod.stampUpdatedStandards(next, prev);
    assert.equal(stamped[0].updatedAt, 'T_A');
    assert.notEqual(stamped[1].updatedAt, 'T_B');
  }

  // 7. Empty DB initializes cleanly from fileList and records hash baseline
  {
    const m = makeMockDb({});
    const merged = await syncMod.syncStandardWithDb(
      { fileName: 'engineeringStandards.js', dbKey: 'engineering_standards', defaultFileList: fileV1, updateLive: () => {} },
      { db: m.db, saveSession: m.saveSession, isVercel: true }
    );
    assert.deepEqual(merged, fileV1);
    assert.equal(m.store.get('engineering_standards_file_hash').value, syncMod.computeStandardsHash(fileV1));
  }
}

async function verifyGroundingService5Sites() {
  const { fetchStandardGrounding } = await import(
    pathToFileURL(path.join(serverDir, 'services', 'groundingService.js')).href
  );
  assert.equal(typeof fetchStandardGrounding, 'function');

  // Default / hint maxChars=3500
  const calls = [];
  const res3500 = await fetchStandardGrounding(
    '압밀침하',
    { topicId: 12, category: '지반', maxChars: 3500, logTag: 'hint' },
    {
      getTopic: async (q, id, max) => {
        calls.push({ q, id, max });
        return 'TOPIC_TXT';
      },
      getKcsc: async (q, cat) => {
        calls.push({ q, cat });
        return 'KCSC_TXT';
      },
      getWiki: async (q) => {
        calls.push({ q });
        return 'WIKI_TXT';
      }
    }
  );
  assert.equal(calls[0].id, 12);
  assert.equal(calls[0].max, 3500);
  assert.equal(calls[1].cat, '지반');
  assert.equal(res3500.topicGrounding, 'TOPIC_TXT');
  assert.equal(res3500.kcscGrounding, 'KCSC_TXT');
  assert.equal(res3500.wikiGrounding, 'WIKI_TXT');
  assert.equal(res3500.groundingBlock, 'TOPIC_TXT\n\nKCSC_TXT\n\nWIKI_TXT');

  // skipTopic=true (#16 /api/search-source when documentText provided) + partial rejection resilience
  let topicCalled = false;
  const resSkip = await fetchStandardGrounding(
    '전단강도',
    { topicId: 5, category: '', skipTopic: true, logTag: 'search-source' },
    {
      getTopic: async () => {
        topicCalled = true;
        return 'SHOULD_NOT_RUN';
      },
      getKcsc: async () => {
        throw new Error('kcsc down');
      },
      getWiki: async () => 'WIKI_ONLY'
    }
  );
  assert.equal(topicCalled, false);
  assert.equal(resSkip.topicGrounding, '');
  assert.equal(resSkip.kcscGrounding, '');
  assert.equal(resSkip.wikiGrounding, 'WIKI_ONLY');
  assert.equal(resSkip.groundingBlock, 'WIKI_ONLY');
}

async function verifyTutorFailoverAndPromptOptimization() {
  // 1. vercel.json maxDuration check (Track B)
  const vercelCfg = JSON.parse(fs.readFileSync(path.resolve(serverDir, '..', 'vercel.json'), 'utf8'));
  const nodeBuild = (vercelCfg.builds || []).find((b) => String(b.src).includes('server/index.js'));
  assert.ok(nodeBuild && nodeBuild.config && nodeBuild.config.maxDuration === 120, 'vercel.json server/index.js maxDuration must be 120');

  // 2. Static checks for Track A (conditional visual prompts + isolated wiki AI refine)
  const wikiSrc = fs.readFileSync(path.join(serverDir, 'services', 'wikipediaService.js'), 'utf8');
  assert.ok(wikiSrc.includes("allowFallback: false") && wikiSrc.includes("timeoutBudgetMs: 4000"), 'wikipediaService AI refine must block fallback and cap timeout at 4000ms');

  const chatSrc = fs.readFileSync(path.join(serverDir, 'routes', 'chatRoutes.js'), 'utf8');
  assert.ok(chatSrc.includes('VISUAL_DIAGRAM_REQUEST_REGEX'), 'chatRoutes must define VISUAL_DIAGRAM_REQUEST_REGEX');
  assert.ok(chatSrc.includes('skipChartPrompt: !needsVisualPrompt'), 'chatRoutes must gate CHART_DIAGRAM_PROMPT with skipChartPrompt');

  // 3. End-to-end mocked failover + prompt gating checks (zero real network/LLM calls)
  const ai = await import(pathToFileURL(path.join(serverDir, 'services', 'aiService.js')).href);
  const origFetch = globalThis.fetch;
  const origEnv = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_API_KEY_SECONDARY: process.env.GEMINI_API_KEY_SECONDARY,
    GEMINI_API_KEY_TERTIARY: process.env.GEMINI_API_KEY_TERTIARY,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY
  };

  const getHeader = (headers, name) => {
    if (!headers) return '';
    if (typeof headers.get === 'function') return headers.get(name) || '';
    const found = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
    return found ? String(headers[found]) : '';
  };

  try {
    process.env.GEMINI_API_KEY = 'mock-gem-key-1-aaaaaaaaaaaa';
    process.env.GEMINI_API_KEY_SECONDARY = 'mock-gem-key-2-bbbbbbbbbbbb';
    delete process.env.GEMINI_API_KEY_TERTIARY;
    process.env.ANTHROPIC_API_KEY = 'sk-ant-mock-key-cccccccccccc';

    // Scenario A: Hydrogen K1 503 + Hydrogen K2 Abort/Timeout -> 3.5-lite K1 503 -> 3.5-lite K2 OK (no Claude)
    {
      const calls = [];
      globalThis.fetch = async (url, init = {}) => {
        const u = String(url);
        if (u.includes('anthropic.com')) {
          calls.push({ provider: 'claude', url: u });
          throw new Error('Claude must not be called when 3.5-lite Key #2 succeeds');
        }
        const apiKey = getHeader(init.headers, 'x-goog-api-key');
        const bodyObj = init.body ? JSON.parse(init.body) : {};
        const modelMatch = u.match(/models\/([^/:?]+)/);
        const modelName = modelMatch ? modelMatch[1] : 'unknown';
        calls.push({ provider: 'gemini', modelName, apiKey, bodyObj });

        if (modelName === 'gemini-4-hydrogen' && apiKey === process.env.GEMINI_API_KEY) {
          return new Response(JSON.stringify({ error: { code: 503, message: '503 high demand' } }), {
            status: 503,
            statusText: 'Service Unavailable',
            headers: { 'content-type': 'application/json' }
          });
        }
        if (modelName === 'gemini-4-hydrogen' && apiKey === process.env.GEMINI_API_KEY_SECONDARY) {
          const abortErr = new Error('This operation was aborted');
          abortErr.name = 'AbortError';
          throw abortErr;
        }
        if (modelName === 'gemini-3.5-flash-lite' && apiKey === process.env.GEMINI_API_KEY) {
          return new Response(JSON.stringify({ error: { code: 503, message: '503 overloaded' } }), {
            status: 503,
            statusText: 'Service Unavailable',
            headers: { 'content-type': 'application/json' }
          });
        }
        if (modelName === 'gemini-3.5-flash-lite' && apiKey === process.env.GEMINI_API_KEY_SECONDARY) {
          return new Response(JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'RESCUED_BY_LITE_KEY2' }] } }]
          }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        throw new Error(`Unexpected fetch call: ${modelName}`);
      };

      const metaOut = {};
      const answer = await ai.callLLMWithFailover('SYS_BASE', '질문 테스트', null, 'tutor', {
        preferredModel: 'gemini-4-hydrogen',
        disableCooldown: true,
        skipChartPrompt: true,
        metaOut
      });
      assert.equal(answer, 'RESCUED_BY_LITE_KEY2');
      assert.equal(metaOut.modelUsed, 'gemini-3.5-flash-lite');
      assert.equal(metaOut.keyLabel, 'Key #2');
      assert.equal(calls.filter((c) => c.provider === 'claude').length, 0, 'Claude must NOT be called');
      assert.deepEqual(
        calls.map((c) => `${c.modelName}:${c.apiKey === process.env.GEMINI_API_KEY ? 'K1' : 'K2'}`),
        ['gemini-4-hydrogen:K1', 'gemini-4-hydrogen:K2', 'gemini-3.5-flash-lite:K1', 'gemini-3.5-flash-lite:K2']
      );
      const sentSys = JSON.stringify(calls[0].bodyObj.systemInstruction || '');
      assert.ok(!sentSys.includes('인터랙티브 차트그래프 작도 지침'), 'skipChartPrompt:true must omit CHART_DIAGRAM_PROMPT');
    }

    // Scenario B: Hydrogen K1 503 + K2 Abort + 3.5-lite K1 & K2 both 503 -> falls back cleanly to Claude Haiku
    {
      const calls = [];
      globalThis.fetch = async (url, init = {}) => {
        const u = String(url);
        if (u.includes('anthropic.com')) {
          const bodyObj = init.body ? JSON.parse(init.body) : {};
          calls.push({ provider: 'claude', modelName: bodyObj.model });
          return new Response(JSON.stringify({
            content: [{ type: 'text', text: 'RESCUED_BY_CLAUDE' }]
          }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        const apiKey = getHeader(init.headers, 'x-goog-api-key');
        const bodyObj = init.body ? JSON.parse(init.body) : {};
        const modelMatch = u.match(/models\/([^/:?]+)/);
        const modelName = modelMatch ? modelMatch[1] : 'unknown';
        calls.push({ provider: 'gemini', modelName, apiKey, bodyObj });
        if (modelName === 'gemini-4-hydrogen' && apiKey === process.env.GEMINI_API_KEY_SECONDARY) {
          const abortErr = new Error('This operation was aborted');
          abortErr.name = 'AbortError';
          throw abortErr;
        }
        return new Response(JSON.stringify({ error: { code: 503, message: '503 high demand' } }), {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'content-type': 'application/json' }
        });
      };

      const metaOut = {};
      const answer = await ai.callLLMWithFailover('SYS_BASE', '그래프 그려줘', null, 'tutor', {
        preferredModel: 'gemini-4-hydrogen',
        disableCooldown: true,
        skipChartPrompt: false,
        metaOut
      });
      assert.equal(answer, 'RESCUED_BY_CLAUDE');
      assert.equal(metaOut.provider, 'claude');
      assert.equal(metaOut.modelUsed, 'claude-haiku-5-5');
      const sentSys = JSON.stringify(calls[0].bodyObj.systemInstruction || '');
      assert.ok(sentSys.includes('인터랙티브 차트그래프 작도 지침'), 'skipChartPrompt:false must include CHART_DIAGRAM_PROMPT');
    }

    // Scenario C: allowFallback=false (Wikipedia refine) blocks both secondary Gemini model and Claude
    {
      const calls = [];
      globalThis.fetch = async (url, init = {}) => {
        const u = String(url);
        if (u.includes('anthropic.com')) {
          calls.push({ provider: 'claude' });
          throw new Error('Claude must not be called when allowFallback=false');
        }
        const modelMatch = u.match(/models\/([^/:?]+)/);
        calls.push({ provider: 'gemini', modelName: modelMatch ? modelMatch[1] : 'unknown' });
        return new Response(JSON.stringify({ error: { code: 503, message: '503 high demand' } }), {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'content-type': 'application/json' }
        });
      };

      await assert.rejects(
        ai.callLLMWithFailover('SYS_REFINE', 'test query', null, 'general', {
          preferredModel: 'gemini-3.5-flash-lite',
          allowFallback: false,
          timeoutBudgetMs: 4000,
          disableCooldown: true
        })
      );
      assert.equal(calls.filter((c) => c.provider === 'claude').length, 0, 'allowFallback:false must never call Claude');
    }
  } finally {
    globalThis.fetch = origFetch;
    for (const [k, v] of Object.entries(origEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

function extractMathSegments(text) {
  const segments = [];
  let s = String(text || '');
  s = s.replace(/\$\$([\s\S]*?)\$\$/g, (_, m) => {
    segments.push({ display: true, math: m.trim() });
    return ' ';
  });
  s = s.replace(/\$([^\$\n]+?)\$/g, (_, m) => {
    segments.push({ display: false, math: m.trim() });
    return ' ';
  });
  return { segments, outside: s };
}

async function verifySlideMathSanitizerAndExamDataset() {
  const katex = (await import(pathToFileURL(path.join(serverDir, 'node_modules', 'katex', 'dist', 'katex.mjs')).href)).default;
  const { defaultPastExamQuestions } = await import(pathToFileURL(path.join(serverDir, 'data', 'pastExamQuestions.js')).href);
  const { canonicalizeExamQuestion } = await import(pathToFileURL(path.join(serverDir, 'services', 'pastExamService.js')).href);
  const { sanitizeSlideMathText } = await import(pathToFileURL(path.join(serverDir, 'utils', 'slideMathSanitizer.js')).href);
  const { LATEX_PROMPT_INSTRUCTIONS } = await import(pathToFileURL(path.join(serverDir, 'utils', 'latexUtils.js')).href);
  const { normalizeSlideDeck } = await import(pathToFileURL(path.join(serverDir, 'routes', 'topicRoutes.js')).href);

  // 1. Exam dataset typo regression & canonicalizeExamQuestion
  const exam1277 = defaultPastExamQuestions.find((q) => q.id === 'exam_127_7');
  assert.ok(exam1277, 'exam_127_7 must exist in defaultPastExamQuestions');
  assert.ok(exam1277.question.includes('평면기점'), 'exam_127_7.question must use 평면기점');
  assert.ok(exam1277.fullTitle.includes('평면기점'), 'exam_127_7.fullTitle must use 평면기점');
  const typoCount = defaultPastExamQuestions.filter((q) => JSON.stringify(q).includes('펴면기점')).length;
  assert.equal(typoCount, 0, 'defaultPastExamQuestions must contain 0 occurrences of 펴면기점');

  const healedExam = canonicalizeExamQuestion({
    id: 'exam_127_7',
    lockscreen_id: 'LOCK261228_1',
    question: 'Mohr 원상의 펴면기점 (Origin of plane)',
    fullTitle: '[제127회 제1교시 7번] Mohr 원상의 펴면기점 (Origin of plane)'
  });
  assert.equal(healedExam.question, 'Mohr 원상의 평면기점 (Origin of plane)');
  assert.equal(healedExam.lockscreen_id, 'LOCK261228_1');

  // 1b. exam_128_5 symbol regression ($\bar{u}$ -> $r_u$) & LATEX_PROMPT_INSTRUCTIONS item 10 scope
  const exam1285 = defaultPastExamQuestions.find((q) => q.id === 'exam_128_5');
  assert.ok(exam1285, 'exam_128_5 must exist in defaultPastExamQuestions');
  assert.ok(exam1285.question.includes('($r_u$)'), 'exam_128_5.question must use ($r_u$)');
  assert.ok(exam1285.fullTitle.includes('($r_u$)'), 'exam_128_5.fullTitle must use ($r_u$)');
  assert.ok(!exam1285.question.includes('\\bar{u}'), 'exam_128_5.question must not contain \\bar{u}');
  assert.ok(!exam1285.fullTitle.includes('\\bar{u}'), 'exam_128_5.fullTitle must not contain \\bar{u}');

  const healed1285 = canonicalizeExamQuestion({
    id: 'exam_128_5',
    question: '흙댐에서의 간극수압비 ($B$) 와 사면안정해석에서의 간극수압비 ($\\bar{u}$)',
    fullTitle: '[제128회 제1교시 5번] 흙댐에서의 간극수압비 ($B$) 와 사면안정해석에서의 간극수압비 ($\\bar{u}$)'
  });
  assert.ok(healed1285.question.includes('($r_u$)'), 'canonicalizeExamQuestion must heal exam_128_5.question to ($r_u$)');
  assert.ok(healed1285.fullTitle.includes('($r_u$)'), 'canonicalizeExamQuestion must heal exam_128_5.fullTitle to ($r_u$)');

  assert.ok(
    LATEX_PROMPT_INSTRUCTIONS.includes('오직 $...$ 또는 $$...$$ 수식 블록 내부에서만'),
    'LATEX_PROMPT_INSTRUCTIONS item 10 must scope \\text{} to math mode only'
  );
  assert.ok(
    !LATEX_PROMPT_INSTRUCTIONS.includes('(\\text{ MPa}'),
    'LATEX_PROMPT_INSTRUCTIONS item 10 must wrap unit examples in $...$'
  );

  // 2. Live 6 Neon slide defects + multi-domain edge cases
  const transformVectors = [
    {
      name: 'live-1: bare paren coords x',
      input: '(\\sigma_x, \\tau_{xy}) 점에서 x축 방향과 나란한 평행선을 그어 원과 만나는 점을 탐색',
      check: (out) => out.includes('$(\\sigma_x, \\tau_{xy})$')
    },
    {
      name: 'live-2: bare paren coords y',
      input: '(\\sigma_y, -\\tau_{xy}) 점에서 y축 방향과 나란한 평행선을 그어 동일한 평면기점 도출',
      check: (out) => out.includes('$(\\sigma_y, -\\tau_{xy})$')
    },
    {
      name: 'live-3: bare text mm/day',
      input: '동상 속도 $v = \\frac{\\Delta H}{t}$ 는 단위 시간당 동상량으로, 단위는 \\text{ mm/day} 로 표기하여 시험 기간에 따른 거동 속도를 비교합니다.',
      check: (out) => !out.includes('\\text{ mm/day}') && out.includes('mm/day')
    },
    {
      name: 'live-4: bare text kPa in parens',
      input: '팽윤 변형률 $\\varepsilon_{s} = \\frac{\\Delta H}{H_{0}} \\times 100$ 과 팽윤압 $p_{s}$ (\\text{ kPa})를 측정합니다.',
      check: (out) => !out.includes('\\text{ kPa}') && out.includes('(kPa)')
    },
    {
      name: 'live-5: bare text kPa in table cell',
      input: '활동도 $A$, 팽윤압 $p_{s}$ (\\text{ kPa})',
      check: (out) => !out.includes('\\text{ kPa}') && out.includes('(kPa)')
    },
    {
      name: 'live-6: unclosed $ formula',
      input: '$R_t = \\frac{q_{ut} - q_{ur}}{q_u - q_{ur}} \\times 100\\%',
      check: (out) => out === '$R_t = \\frac{q_{ut} - q_{ur}}{q_u - q_{ur}} \\times 100\\%$'
    },
    {
      name: 'unclosed $ before valid $q_u$',
      input: '$R_t = \\frac{a}{b} 로 정의하며 $q_u$ 는 강도이다',
      check: (out) => out.includes('$R_t = \\frac{a}{b}$') && out.includes('$q_u$')
    },
    {
      name: 'unclosed $ K_0 before valid fraction',
      input: '응력비 $K_0 는 $\\sigma_h / \\sigma_v$ 로 정의',
      check: (out) => out.includes('$K_0$') && out.includes('$\\sigma_h / \\sigma_v$')
    },
    {
      name: 'paren followed by exponent and division',
      input: '(\\sigma_x - \\sigma_y)^2 + (\\sigma_1 - \\sigma_3)/2',
      check: (out) => out === '$(\\sigma_x - \\sigma_y)^2 + (\\sigma_1 - \\sigma_3)/2$'
    },
    {
      name: 'subscript LHS K_0',
      input: "K_0 = 1 - \\sin\\phi'",
      check: (out) => out === "$K_0 = 1 - \\sin\\phi'$"
    },
    {
      name: 'prime LHS tau_f',
      input: "\\tau_f = c' + \\sigma' \\tan\\phi'",
      check: (out) => out === "$\\tau_f = c' + \\sigma' \\tan\\phi'$"
    },
    {
      name: 'combined unit exponent',
      input: '하중 \\text{ kN/m}^2 및 \\text{ cm}^2/\\text{s}',
      check: (out) => out.includes('$\\text{ kN/m}^2$') && out.includes('$\\text{ cm}^2/\\text{s}$')
    },
    {
      name: 'relational operator lt',
      input: '(k_v \\lt k_h)',
      check: (out) => out === '$(k_v \\lt k_h)$'
    },
    {
      name: 'markdown bold wrapping unclosed $ with unescaped %',
      input: '**$R_t = \\frac{a}{b} \\times 100%**',
      check: (out) => out === '**$R_t = \\frac{a}{b} \\times 100\\%$**'
    },
    {
      name: 'markdown bold around bare sigma',
      input: "**\\sigma_v' 증가**",
      check: (out) => out === "**$\\sigma_v'$ 증가**"
    },
    {
      name: 'bullet prefix before bare sigma',
      input: '- \\sigma_x: 수평응력',
      check: (out) => out === '- $\\sigma_x$: 수평응력'
    },
    {
      name: 'leading space orphan $',
      input: '$ \\sigma_x = 3 로',
      check: (out) => out === '$\\sigma_x = 3$ 로'
    },
    {
      name: 'trailing orphan $',
      input: '\\sigma_x = 3$ 로',
      check: (out) => out === '$\\sigma_x = 3$ 로'
    },
    {
      name: 'number unclosed $',
      input: "$1 - \\sin\\phi' 로",
      check: (out) => out === "$1 - \\sin\\phi'$ 로"
    },
    {
      name: 'closed numeric math + bare latex',
      input: '$30$ \\sigma_x 증가',
      check: (out) => out === '$30$ $\\sigma_x$ 증가'
    },
    {
      name: 'bare korean subscript formula',
      input: '\\sigma_{수직} = 3',
      check: (out) => out === '$\\sigma_{수직} = 3$'
    },
    {
      name: 'bare korean fraction',
      input: '\\frac{하중}{면적}',
      check: (out) => out === '$\\frac{하중}{면적}$'
    },
    {
      name: 'bare text LHS equation',
      input: '\\text{안전율} = \\frac{a}{b}',
      check: (out) => out === '$\\text{안전율} = \\frac{a}{b}$'
    },
    {
      name: 'bare mathrm LHS equation',
      input: '\\mathrm{OCR} = \\frac{a}{b}',
      check: (out) => out === '$\\mathrm{OCR} = \\frac{a}{b}$'
    },
    {
      name: 'two unclosed $ separated by comma',
      input: '$q_u는 극한,$\\gamma_t는 단위중량',
      check: (out) => out === '$q_u$는 극한,$\\gamma_t$는 단위중량'
    },
    {
      name: 'two unclosed $ inside markdown bold',
      input: '**$q_u**는 극한 **$q_a**는 허용',
      check: (out) => out === '**$q_u$**는 극한 **$q_a$**는 허용'
    },
    {
      name: 'two unclosed $ inside parens',
      input: '($q_u는 극한지지력)/($F_s는 안전율)',
      check: (out) => out === '($q_u$는 극한지지력)/($F_s$는 안전율)'
    }
  ];

  const invariantVectors = [
    '$0.5 \\text{ MPa}$',
    '$30 \\sim 50 \\text{ kPa}$',
    "$1 - \\sin\\phi'$",
    '$0.5$ kPa, $\\phi = 30$ 적용',
    '$25$ kN/m³, $\\phi$ 적용',
    '| $30$ | $\\phi$ |',
    '$\\sigma_{수직}$',
    '$F_s = \\frac{저항력}{활동력}$',
    '$q_{허용} = \\frac{q_u}{F_s}$',
    '$안전율 = \\frac{\\tau_f}{\\tau}$',
    '$안전율 = \\frac{\\tau_f}{\\tau}$ 그리고 $q_u$',
    '$F_s = 저항력 / 활동력$',
    '$안전율(F_s) = \\frac{a}{b}$',
    '$허용 지지력 = \\frac{q_u}{3}$',
    '$안전율 \\ge 1.5$',
    '(Origin of plane)',
    'https://example.com/a\\b'
  ];

  // Currency vectors checked strictly for input === output (excluded from odd-$ / KaTeX checks)
  const currencyVectors = [
    '$100 ~ $200',
    '$100, $200, $300'
  ];

  for (const vec of transformVectors) {
    const out = sanitizeSlideMathText(vec.input);
    assert.ok(vec.check(out), `[${vec.name}] unexpected output: ${JSON.stringify(out)}`);
    assert.equal(sanitizeSlideMathText(out), out, `[${vec.name}] not idempotent: ${JSON.stringify(out)} -> ${JSON.stringify(sanitizeSlideMathText(out))}`);
    const { segments, outside } = extractMathSegments(out);
    assert.ok(!/\\[a-zA-Z]+/.test(outside), `[${vec.name}] bare LaTeX remains outside math: ${JSON.stringify(outside)}`);
    assert.equal((outside.match(/\$/g) || []).length, 0, `[${vec.name}] unclosed $ remains: ${JSON.stringify(outside)}`);
    for (const seg of segments) {
      katex.renderToString(seg.math, { displayMode: seg.display, throwOnError: true, strict: 'ignore' });
    }
  }

  for (const input of invariantVectors) {
    const out = sanitizeSlideMathText(input);
    assert.equal(out, input, `[invariant] mutated: ${JSON.stringify(input)} -> ${JSON.stringify(out)}`);
    assert.equal(sanitizeSlideMathText(out), out, `[invariant] not idempotent: ${JSON.stringify(input)}`);
    const { segments, outside } = extractMathSegments(out);
    assert.equal((outside.match(/\$/g) || []).length, 0, `[invariant] unclosed $ remains: ${JSON.stringify(outside)}`);
    for (const seg of segments) {
      if (!seg.math.startsWith('http')) {
        katex.renderToString(seg.math, { displayMode: seg.display, throwOnError: true, strict: 'ignore' });
      }
    }
  }

  for (const input of currencyVectors) {
    assert.equal(sanitizeSlideMathText(input), input, `[currency] mutated: ${JSON.stringify(input)}`);
  }

  // 3. normalizeSlideDeck regression, chart 4 formats, table aliases, immutability, jpg_deck, idempotence
  const jpgDeck = {
    type: 'jpg_deck',
    total_slides: 0,
    slides: [{ slide_no: 1, imgUrl: 'data:image/jpeg;base64,ABC\\sigma_x' }]
  };
  const normJpg = normalizeSlideDeck(jpgDeck);
  assert.equal(normJpg.total_slides, 1);
  assert.equal(normJpg.slides[0].imgUrl, 'data:image/jpeg;base64,ABC\\sigma_x');

  const complexDeck = {
    deck_title: '(\\sigma_x, \\tau_{xy}) 해석',
    slides: [
      {
        category_tag: '직관적 설명',
        title: '위키피디아 테스트',
        visual_component: [
          { label: '카드', desc: '단위 (\\text{ kPa})' }
        ]
      },
      {
        category_tag: '본론',
        title: '차트1',
        visual_component: {
          svg: '<svg><text>\\sigma_x</text></svg>',
          summary_cards: [{ title: 'T', content: "K_0 = 1 - \\sin\\phi'" }],
          chart: {
            title: '(\\sigma_1, \\sigma_3) 곡선',
            lines: [{ name: '\\tau_{max}', dataKey: 'y1', stroke: '#38bdf8' }],
            data: [{ x: '0', y1: 10 }]
          },
          chart_data: {
            description: '응력 \\sigma_x 분포',
            series: [{ name: '\\sigma_y' }],
            datasets: [{ label: '\\tau_{xy}' }],
            options: { plugins: { title: { text: '하중 \\text{ kN/m}^2' } } }
          }
        }
      },
      {
        title: '표 별칭',
        visual_component: {
          table: {
            columns: ['항목', '(\\sigma_x, \\tau_{xy})'],
            data: [{ a: 'A', b: '팽윤압 (\\text{ kPa})' }]
          }
        }
      },
      {
        title: '직접 차트',
        visual_component: {
          type: 'chart',
          title: '직접 \\sigma_n',
          data: [{ x: 1, y: 2 }]
        }
      }
    ]
  };
  const d1 = normalizeSlideDeck(complexDeck);
  const d2 = normalizeSlideDeck(JSON.parse(JSON.stringify(d1)));
  assert.deepEqual(d2, d1, 'normalizeSlideDeck must be idempotent');
  assert.equal(d1.total_slides, 4);
  assert.equal(d1.slides[0].slide_no, 0);
  assert.equal(d1.slides[0].visual_component.type, 'summary_cards');
  assert.equal(d1.slides[0].visual_component.cards[0].desc, '단위 (kPa)');
  assert.equal(d1.slides[1].visual_component.svg, '<svg><text>\\sigma_x</text></svg>');
  assert.equal(d1.slides[1].visual_component.cards[0].content, "$K_0 = 1 - \\sin\\phi'$");
  assert.equal(d1.slides[1].visual_component.chart.lines[0].dataKey, 'y1');
  assert.equal(d1.slides[1].visual_component.chart.lines[0].stroke, '#38bdf8');
  assert.equal(d1.slides[1].visual_component.chart.lines[0].name, '$\\tau_{max}$');
  assert.deepEqual(d1.slides[1].visual_component.chart.data, [{ x: '0', y1: 10 }]);
  assert.equal(d1.slides[1].visual_component.chart_data.datasets[0].label, '$\\tau_{xy}$');
  assert.equal(d1.slides[1].visual_component.chart_data.series[0].name, '$\\sigma_y$');
  assert.equal(d1.slides[1].visual_component.chart_data.options.plugins.title.text, '하중 $\\text{ kN/m}^2$');
  assert.equal(d1.slides[2].visual_component.table.columns[1], '$(\\sigma_x, \\tau_{xy})$');
  assert.equal(d1.slides[2].visual_component.table.data[0].b, '팽윤압 (kPa)');
  assert.equal(d1.slides[3].visual_component.title, '직접 $\\sigma_n$');
  assert.deepEqual(d1.slides[3].visual_component.data, [{ x: 1, y: 2 }]);
}

async function verifyAllServerModulesLoad() {
  const dirs = ['routes', 'services', 'plugins'];
  let loaded = 0;
  for (const dir of dirs) {
    const absDir = path.join(serverDir, dir);
    const files = fs.readdirSync(absDir).filter((f) => f.endsWith('.js')).sort();
    for (const file of files) {
      await import(pathToFileURL(path.join(absDir, file)).href);
      loaded++;
    }
  }
  return loaded;
}

async function main() {
  const writeBaseline = process.argv.includes('--write-baseline');
  const routes = await collectMountedRoutes();

  if (writeBaseline) {
    fs.writeFileSync(baselinePath, JSON.stringify(routes, null, 2) + '\n', 'utf8');
    console.log(`[Baseline Written] ${routes.length} routes saved to ${path.relative(serverDir, baselinePath)}`);
  } else {
    assert.ok(fs.existsSync(baselinePath), `Baseline snapshot missing at ${baselinePath}`);
    const expectedRoutes = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    const missing = expectedRoutes.filter((r) => !routes.includes(r));
    const added = routes.filter((r) => !expectedRoutes.includes(r));
    assert.equal(missing.length, 0, `Missing routes vs baseline: ${JSON.stringify(missing)}`);
    assert.equal(added.length, 0, `Unexpected added routes vs baseline: ${JSON.stringify(added)}`);
    assert.deepEqual(routes, expectedRoutes);
    console.log(`[PASS] Route Snapshot Parity: ${routes.length}/${expectedRoutes.length} routes exact match`);
  }

  await verifyAiServiceContractAndUnitTests();
  console.log('[PASS] aiService Export Contract (30 exports) & Pure Unit Tests');

  await verifyStandardsSyncOptionB();
  console.log('[PASS] standardsSyncService Option B Sync & Startup Wipe Removal (7 scenarios)');

  await verifyGroundingService5Sites();
  console.log('[PASS] groundingService 5-Site Helper Contract (skipTopic, maxChars, fallback)');

  await verifyTutorFailoverAndPromptOptimization();
  console.log('[PASS] Tutor Budget/Failover (Key #2 503 rescue, Claude fallback, allowFallback:false) & Chart Gating');

  await verifySlideMathSanitizerAndExamDataset();
  console.log('[PASS] Slide Math Sanitizer (27 transform + 17 invariant + 2 currency + KaTeX + normalizeSlideDeck) & exam_127_7 & exam_128_5 & latexUtils #10');

  const moduleCount = await verifyAllServerModulesLoad();
  console.log(`[PASS] Server Module ESM Load Check: ${moduleCount} modules loaded cleanly (DB isolated)`);

  await verifyPhase1Hardening();
  console.log('[PASS] Phase 1 Hardening (parseBatchQuestions 5 cases + createSingleFlightInit lock & retry)');

  await verifyPhase2Modularization();
  console.log('[PASS] Phase 2 Modularization (route order, :memory: SQLite DELETE/config/exam, 13 table/overview cases)');

  process.exit(0);
}

async function withInMemorySqlite(fn) {
  const sqlite3Mod = await import('sqlite3');
  const sqlite3 = sqlite3Mod.default;
  const { dbQuery } = await import(pathToFileURL(path.join(serverDir, 'database.js')).href);
  const memDb = new sqlite3.Database(':memory:');
  const origRun = dbQuery.run;
  const origGet = dbQuery.get;
  const origAll = dbQuery.all;

  dbQuery.run = (sql, params = []) =>
    new Promise((resolve, reject) => {
      memDb.run(sql, params, function (err) {
        if (err) reject(err);
        else resolve({ id: this.lastID, changes: this.changes });
      });
    });
  dbQuery.get = (sql, params = []) =>
    new Promise((resolve, reject) => {
      memDb.get(sql, params, (err, row) => {
        if (err) reject(err);
        else resolve(row || null);
      });
    });
  dbQuery.all = (sql, params = []) =>
    new Promise((resolve, reject) => {
      memDb.all(sql, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });

  try {
    await dbQuery.run(`CREATE TABLE schedules (id INTEGER PRIMARY KEY, topic_id INTEGER NOT NULL, review_round INTEGER, planned_date TEXT, status TEXT)`);
    await dbQuery.run(`CREATE TABLE app_session (key TEXT PRIMARY KEY, value TEXT, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    return await fn(dbQuery);
  } finally {
    dbQuery.run = origRun;
    dbQuery.get = origGet;
    dbQuery.all = origAll;
    await new Promise((resolve) => memDb.close(() => resolve()));
  }
}

async function invokeRouterHandler(router, method, routePath, reqOverrides = {}) {
  const layer = router.stack.find(
    (l) => l.route && l.route.path === routePath && l.route.methods[method.toLowerCase()]
  );
  assert.ok(layer, `Handler not found: ${method} ${routePath}`);
  const handler = layer.route.stack[layer.route.stack.length - 1].handle;
  let statusCode = 200;
  let jsonBody = null;
  const req = { params: {}, query: {}, body: {}, ...reqOverrides };
  const res = {
    setHeader() {},
    status(code) { statusCode = code; return this; },
    json(body) { jsonBody = body; return this; },
    send(body) { jsonBody = body; return this; }
  };
  await handler(req, res);
  return { statusCode, body: jsonBody };
}

async function verifyPhase1Hardening() {
  const { parseBatchQuestions } = await import(pathToFileURL(path.join(serverDir, 'utils', 'quizJsonUtils.js')).href);
  const { createSingleFlightInit } = await import(pathToFileURL(path.join(serverDir, 'database.js')).href);
  const { sanitizeBlobToken } = await import(pathToFileURL(path.join(serverDir, 'utils', 'envUtils.js')).href);

  // 1. parseBatchQuestions 5 cases
  assert.equal(parseBatchQuestions('[{"question":"Q1"}]', 'raw', 'm1')[0].modelUsed, 'm1');
  assert.equal(parseBatchQuestions('```json\n[{"question":"Q2"}]\n```', 'fenced').length, 1);
  assert.equal(parseBatchQuestions('[{"question":"Q3",},]', 'trailing').length, 1);
  assert.equal(parseBatchQuestions('{"questions":[{"question":"Q4"}]}', 'wrapper').length, 1);
  assert.deepEqual(parseBatchQuestions('not valid json {{{', 'malformed'), []);

  // 2. createSingleFlightInit: concurrent calls execute once, failure resets lock for retry
  let calls = 0;
  const initOk = createSingleFlightInit(async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 15));
  });
  await Promise.all([initOk(), initOk()]);
  assert.equal(calls, 1, 'Concurrent single-flight calls must run executor exactly once');
  await initOk();
  assert.equal(calls, 1, 'Completed single-flight init must stay cached');

  let failCalls = 0;
  const initFailThenOk = createSingleFlightInit(async () => {
    failCalls++;
    await new Promise((r) => setTimeout(r, 10));
    if (failCalls === 1) throw new Error('transient DB failure');
  });
  await assert.rejects(() => initFailThenOk(), /transient DB failure/);
  await initFailThenOk();
  assert.equal(failCalls, 2, 'Failed single-flight init must reset lock and succeed on retry');

  // 3. sanitizeBlobToken strips prefix/quotes cleanly
  const prevTok = process.env.BLOB_READ_WRITE_TOKEN;
  try {
    process.env.BLOB_READ_WRITE_TOKEN = 'BLOB_READ_WRITE_TOKEN="vercel_blob_rw_abc123"';
    sanitizeBlobToken();
    assert.equal(process.env.BLOB_READ_WRITE_TOKEN, 'vercel_blob_rw_abc123');
  } finally {
    if (prevTok === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = prevTok;
  }
}

async function verifyPhase2Modularization() {
  // 1. scheduleRoutes stack order assertion (bonus MUST precede :id)
  const scheduleRouter = (await import(pathToFileURL(path.join(serverDir, 'routes', 'scheduleRoutes.js')).href)).default;
  const idxBonus = scheduleRouter.stack.findIndex(
    (l) => l.route && l.route.path === '/schedules/bonus/complete' && l.route.methods.post
  );
  const idxParam = scheduleRouter.stack.findIndex(
    (l) => l.route && l.route.path === '/schedules/:id/complete' && l.route.methods.post
  );
  assert.ok(idxBonus >= 0 && idxParam >= 0 && idxBonus < idxParam,
    `POST /schedules/bonus/complete (${idxBonus}) must precede POST /schedules/:id/complete (${idxParam})`);

  // 2. Real :memory: SQLite tests (DELETE parity, calc topic cache, configRoutes 6 pairs, examGeneratorService)
  const { collectTopicSessionKeysToDelete, deleteKeysInChunks, deleteTopicOnlyCacheKeys } =
    await import(pathToFileURL(path.join(serverDir, 'utils', 'sessionKeyUtils.js')).href);
  const configRouter = (await import(pathToFileURL(path.join(serverDir, 'routes', 'configRoutes.js')).href)).default;
  const { mapExamQuestionsToTopicIds, loadCustomFormulasAndTheories } =
    await import(pathToFileURL(path.join(serverDir, 'services', 'examGeneratorService.js')).href);

  await withInMemorySqlite(async (dbQuery) => {
    await dbQuery.run(`INSERT INTO schedules (id, topic_id, review_round, planned_date, status) VALUES (55, 11, 1, '2026-12-01', 'pending')`);
    await dbQuery.run(`INSERT INTO schedules (id, topic_id, review_round, planned_date, status) VALUES (550, 110, 1, '2026-12-01', 'pending')`);

    const seedKeys = [
      'review_questions_topic_11',
      'review_questions_topic_11_q',
      'review_questions_topic_11_sess_abc',
      'review_questions_schedule_55',
      'review_questions_schedule_55_q',
      'completed_review_schedule_55',
      'review_questions_topic_110',
      'review_questions_topic_1105_q',
      'review_questions_schedule_550',
      'review_questions_schedule_550_q',
      'completed_review_schedule_550',
      'completed_review_schedule_mixed_schedule_2026-12-29',
      'review_questions_topic_mixed_2026-12-29_sess_x'
    ];
    for (const k of seedKeys) {
      await dbQuery.run(`INSERT INTO app_session (key, value) VALUES (?, ?)`, [k, '[]']);
    }

    // 2a. deleteTopicOnlyCacheKeys must NOT delete completed_review_schedule_55 or topic_110
    await deleteTopicOnlyCacheKeys(dbQuery, 11);
    const afterTopicOnly = new Set((await dbQuery.all('SELECT key FROM app_session')).map((r) => r.key));
    assert.ok(!afterTopicOnly.has('review_questions_topic_11'));
    assert.ok(!afterTopicOnly.has('review_questions_topic_11_q'));
    assert.ok(!afterTopicOnly.has('review_questions_topic_11_sess_abc'));
    assert.ok(afterTopicOnly.has('completed_review_schedule_55'), 'deleteTopicOnlyCacheKeys must preserve completed_review_schedule_55');
    assert.ok(afterTopicOnly.has('review_questions_topic_110'), 'must preserve topic_110');

    // Re-seed deleted topic keys & test full collectTopicSessionKeysToDelete
    for (const k of ['review_questions_topic_11', 'review_questions_topic_11_q', 'review_questions_topic_11_sess_abc']) {
      await dbQuery.run(`INSERT INTO app_session (key, value) VALUES (?, ?)`, [k, '[]']);
    }
    // Add an orphaned schedule key whose payload references topicId 11 (numeric!)
    await dbQuery.run(`INSERT INTO app_session (key, value) VALUES (?, ?)`, ['review_questions_schedule_999', JSON.stringify({ topicId: 11 })]);

    const toDel = await collectTopicSessionKeysToDelete(dbQuery, 11);
    await deleteKeysInChunks(dbQuery, toDel);
    const remaining = new Set((await dbQuery.all('SELECT key FROM app_session')).map((r) => r.key));
    for (const mustDel of [
      'review_questions_topic_11', 'review_questions_topic_11_q', 'review_questions_topic_11_sess_abc',
      'review_questions_schedule_55', 'review_questions_schedule_55_q', 'completed_review_schedule_55',
      'review_questions_schedule_999'
    ]) {
      assert.ok(!remaining.has(mustDel), `Expected deleted: ${mustDel}`);
    }
    for (const mustKeep of [
      'review_questions_topic_110', 'review_questions_topic_1105_q',
      'review_questions_schedule_550', 'review_questions_schedule_550_q', 'completed_review_schedule_550',
      'completed_review_schedule_mixed_schedule_2026-12-29', 'review_questions_topic_mixed_2026-12-29_sess_x'
    ]) {
      assert.ok(remaining.has(mustKeep), `Expected preserved: ${mustKeep}`);
    }

    // 2b. configRoutes 6 pairs empty DB fallback + POST /session/exam 10-field roundtrip
    assert.deepEqual((await invokeRouterHandler(configRouter, 'get', '/session/formula')).body, { data: null });
    assert.deepEqual((await invokeRouterHandler(configRouter, 'get', '/session/tables')).body, { data: null });
    assert.ok(Array.isArray((await invokeRouterHandler(configRouter, 'get', '/session/acronyms')).body.data.formulaAcronyms));
    assert.ok(Array.isArray((await invokeRouterHandler(configRouter, 'get', '/session/overviews')).body.data.formulaOverviews));
    assert.deepEqual((await invokeRouterHandler(configRouter, 'get', '/session/mixed-completed')).body, { data: { completedDates: [] } });
    assert.deepEqual((await invokeRouterHandler(configRouter, 'get', '/session/exam')).body, { data: null });

    const examPayload = {
      examQuestions: [{ question: 'Q1' }],
      examRevealed: { 0: true },
      examAnswers: { 0: 'A1' },
      examTopic: '종합평가',
      tableAnswers: { t: 1 },
      tableGradingResults: { g: 1 },
      tutorAnswers: { tu: 1 },
      tutorInputText: { ti: 'x' },
      chatHistory: [{ role: 'user', text: 'hi' }],
      savedExamScroll: 120
    };
    await invokeRouterHandler(configRouter, 'post', '/session/exam', { body: examPayload });
    const roundtrip = (await invokeRouterHandler(configRouter, 'get', '/session/exam')).body.data;
    assert.deepEqual(roundtrip, examPayload, 'POST /session/exam must roundtrip all 10 fields');

    // 2c. examGeneratorService helpers
    const mapped = mapExamQuestionsToTopicIds([{ question: '액상화 평가' }], [{ id: 7, title: '액상화' }]);
    assert.equal(mapped[0].topic_id, 7);
    const { customFormulas } = await loadCustomFormulasAndTheories('smoke');
    assert.ok(Array.isArray(customFormulas));
  });

  // 3. Table & Overview parser parity (16 geotechnical & security cases)
  const { splitMarkdownRowSafe, parseMarkdownTableServer, parseAnyTableServer, parseOverviewContentServer, stripKnownHtmlTags: serverStripHtml } =
    await import(pathToFileURL(path.join(serverDir, 'utils', 'tableOverviewParser.js')).href);
  const { parseMarkdownTable: clientParseMd, parseOverviewContent: clientParseOverview, stripKnownHtmlTags: clientStripHtml } =
    await import(pathToFileURL(path.resolve(serverDir, '..', 'client', 'src', 'utils', 'tableParsers.js')).href);
  const { canMutateStandards, resolvePostMutationSync } =
    await import(pathToFileURL(path.resolve(serverDir, '..', 'client', 'src', 'utils', 'standardsGuard.js')).href);

  // Case 1: Liquefaction overview
  const ov1 = parseOverviewContentServer("| 구분 | 내용 |\n|---|---|\n| 개요 | 포화 사질토 액상화 |\n| 메커니즘 | 과잉간극수압 상승 |");
  assert.equal(ov1.definition, '포화 사질토 액상화');
  assert.equal(ov1.mechanism, '과잉간극수압 상승');
  assert.deepEqual(Object.keys(ov1).sort(), ['definition', 'mechanism'], 'parseOverviewContentServer must keep {definition, mechanism} schema');

  // Case 2: NATM multiline overview
  const ov2 = parseOverviewContentServer("| 구분 | 내용 |\n|:---|:---|\n| 개요 | 원지반 지보 |\n- 숏크리트+록볼트\n| 메커니즘 | 1) 아칭효과\n2) 평형 |");
  assert.ok(ov2.definition.includes('숏크리트+록볼트'));
  assert.ok(ov2.mechanism.includes('2) 평형'));

  // Case 3: Plain-text consolidation overview fallback
  const ov3 = parseOverviewContentServer('포화 점성토 압밀침하 서술형');
  assert.equal(ov3.definition, '포화 점성토 압밀침하 서술형');

  // Case 4: Standard Markdown table
  const t4 = parseMarkdownTableServer("| 공법 | 원리 | 지반 |\n|---|---|---|\n| PBD | 배수 | 점성토 |");
  assert.equal(t4.headers.length, 3);
  assert.deepEqual(t4.rows, [['PBD', '배수', '점성토']]);

  // Case 5: Slope stability LaTeX abs pipe $|M_R|$
  const t5 = parseMarkdownTableServer("| 해석법 | 힘 | 모멘트 | 비고 |\n|---|---|---|---|\n| Bishop | $F_v=0$ | $\\sum |M_R| / \\sum |M_D|$ | 원호 |");
  assert.equal(t5.rows[0].length, 4);
  assert.equal(clientParseMd("| 해석법 | 힘 | 모멘트 | 비고 |\n|---|---|---|---|\n| Bishop | $F_v=0$ | $\\sum |M_R| / \\sum |M_D|$ | 원호 |").tableData.rows[0].length, 4);

  // Case 6: Unpaired dollar sign
  assert.deepEqual(splitMarkdownRowSafe('| 비용 $100 | 비고 |', 2), ['비용 $100', '비고']);

  // Case 7: Multiple currency cells
  assert.deepEqual(splitMarkdownRowSafe('| X | $100 | $200 |', 3), ['X', '$100', '$200']);

  // Case 8: Unclosed math across cells
  assert.deepEqual(splitMarkdownRowSafe('| a | $\\sigma_v 증가 | $\\tau$ |', 3), ['a', '$\\sigma_v 증가', '$\\tau$']);

  // Case 9: GFM 2-dash separator :--:
  const t9 = parseMarkdownTableServer('| 구분 | Qp | Qs |\n| :--: | :--: | :--: |\n| 타입 | N비례 | αcu |');
  assert.equal(t9.headers.length, 3);

  // Case 10: Inline |<br>| overview comparison table
  const t10Input = '| 구분 | 석회 | 시멘트 |<br>| --- | --- | --- |<br>| 반응 | 포졸란 | 수화 |';
  assert.equal(parseMarkdownTableServer(t10Input).rows.length, 1);
  assert.equal(clientParseMd(t10Input).tableData.rows.length, 1);

  // Case 11: Intra-cell <br> preserved as \n
  const t11Input = '| 시험 | 비고 |\n|---|---|\n| 일축인장시험<br>(True Tension) | 암반 |';
  assert.equal(parseMarkdownTableServer(t11Input).rows[0][0], '일축인장시험\n(True Tension)');
  assert.equal(clientParseMd(t11Input).tableData.rows[0][0], '일축인장시험\n(True Tension)');

  // Case 12: Surrounding text with <br> before and after table
  const t12Input = '지문<br>| 구분 | 값 |<br>|---|---|<br>| A | 1 |<br>후속설명';
  const t12 = parseMarkdownTableServer(t12Input);
  assert.deepEqual(t12.headers, ['구분', '값']);
  assert.deepEqual(t12.rows, [['A', '1']]);

  // Case 13: Standalone <br> cell
  const t13Input = '| a | b | c |\n|---|---|---|\n| x | <br> | 3 |';
  const t13 = parseMarkdownTableServer(t13Input);
  assert.equal(t13.rows.length, 1);
  assert.equal(t13.rows[0].length, 3);

  // Case 14: Inequalities preserved while known HTML tags are stripped (server + client parity)
  const t14Input = '| 항목 | 기준 |\n|---|---|\n| N치 | 10 < N 이고 M > 30 |\n| 태그 | <b>강도</b> <span class="x" data-k="1">기준</span> |\n| 범위 | $q_a < q_u$ 및 $FS > 1.5$ |';
  const t14 = parseMarkdownTableServer(t14Input);
  assert.equal(t14.rows[0][1], '10 < N 이고 M > 30');
  assert.equal(t14.rows[1][1], '강도 기준');
  assert.equal(t14.rows[2][1], '$q_a < q_u$ 및 $FS > 1.5$');
  const t14Client = clientParseMd(t14Input).tableData;
  assert.equal(t14Client.rows[0][1], '10 < N 이고 M > 30');
  assert.equal(t14Client.rows[1][1], '강도 기준');
  assert.equal(t14Client.rows[2][1], '$q_a < q_u$ 및 $FS > 1.5$');

  // Case 15: parseAnyTableServer strips <th>/<td> wrappers while keeping inequalities
  const t15Html = '<table><thead><tr><th>항목</th><th class="x">기준</th></tr></thead><tbody><tr><td>N치</td><td>10 < N 이고 M > 30</td></tr><tr><td>강도</td><td><b>10</b> MPa</td></tr></tbody></table>';
  const t15 = parseAnyTableServer(t15Html);
  assert.deepEqual(t15.headers, ['항목', '기준']);
  assert.deepEqual(t15.rows, [['N치', '10 < N 이고 M > 30'], ['강도', '10 MPa']]);

  // Case 16: ReDoS guard on hostile unclosed HTML tag strings (must finish << 200ms)
  const redosStart = Date.now();
  for (const hostile of [
    `| a | <b${' a = '.repeat(8000)}! |`,
    `| a | <b${' a="x"'.repeat(8000)}! |`,
    `| a | <b${' a='.repeat(8000)}! |`,
    '<!--'.repeat(50000),
    '<!--' + 'a'.repeat(200000),
    `<g${' class='.repeat(8000)}!`,
    `<div ${'<div '.repeat(8000)}!`,
    '<!doctype ' + 'a'.repeat(50000),
    '<!doctype' + ' '.repeat(50000),
    '<!doctype ' + ' '.repeat(50000),
    `<a ${'href=x '.repeat(8000)}!`,
    `<b ${'class '.repeat(8000)}!`,
  ]) {
    serverStripHtml(hostile);
    clientStripHtml(hostile);
  }
  const redosElapsed = Date.now() - redosStart;
  assert.ok(redosElapsed < 200, `ReDoS guard failed: took ${redosElapsed}ms`);

  // Case 17: Wave 2 Phase 5-E — LatexRenderer:717 whitelist superset, reassembly, br, details, inequalities
  const lrSrc = fs.readFileSync(path.resolve(serverDir, '..', 'client', 'src', 'components', 'LatexRenderer.jsx'), 'utf8');
  const wlMatch = lrSrc.match(/const hasHtml = \/\\?<\/?\(([^)]+)\)/) || lrSrc.match(/const hasHtml = \/<\\?\/\?\(([^)]+)\)/);
  assert.ok(wlMatch, 'Could not locate LatexRenderer hasHtml whitelist');
  const wlTags = wlMatch[1].split('|').map((t) => (t === 'h[1-6]' ? 'h1' : t));
  for (const tag of wlTags) {
    const sample = tag === 'br' ? '증가<br>침하' : `<${tag} class="x">값</${tag}>`;
    const outS = serverStripHtml(sample);
    const outC = clientStripHtml(sample);
    assert.equal(outS, tag === 'br' ? '증가\n침하' : '값', `server failed to strip <${tag}>`);
    assert.equal(outC, tag === 'br' ? '증가\n침하' : '값', `client failed to strip <${tag}>`);
  }
  for (const [inp, exp] of [
    ['<im<b>g src=x onerror=alert(1)>', ''],
    ['<scr<b>ipt>alert(1)</scr</b>ipt>', 'alert(1)'],
    ['증가<br>침하', '증가\n침하'],
    ['<details>x</details>', 'x'],
    ['<summary>s</summary><label>l</label>', 'sl'],
    ['10 < N 이고 M > 30', '10 < N 이고 M > 30'],
    ['a<b and c>d', 'a<b and c>d'],
    ['0<i or i>10', '0<i or i>10'],
    ['<!-- hidden -->표시', '표시'],
  ]) {
    assert.equal(serverStripHtml(inp), exp, `server strip mismatch for ${inp}`);
    assert.equal(clientStripHtml(inp), exp, `client strip mismatch for ${inp}`);
  }

  // Case 18: Overview parser column-count guard (bold **개요**, multi-col **메커니즘**/공학적 의미, trailing 2-col 공학적 의미)
  const ovComplex = [
    '| 구분 | 내용 |',
    '|---|---|',
    '| **개요** | 정의A |',
    '| 메커니즘 | 실제메커니즘 |',
    '| 비교표 | 항목 | A | B |',
    '| **메커니즘** | a1 | b1 |',
    '| 공학적 의미 | a2 | b2 |',
    '| 공학적 의미 | $\\sum |M_R|$ |',
  ].join('\n');
  const ovSrv = parseOverviewContentServer(ovComplex);
  const ovCli = clientParseOverview(ovComplex);
  assert.equal(ovSrv.definition, '정의A');
  assert.equal(ovSrv.mechanism, '실제메커니즘');
  assert.equal(ovCli.definition, '정의A');
  assert.equal(ovCli.mechanism, '실제메커니즘');
  assert.ok(ovCli.comparison.includes('| **메커니즘** | a1 | b1 |'), '3-col **메커니즘** row must stay in comparison');
  assert.ok(ovCli.comparison.includes('| 공학적 의미 | a2 | b2 |'), '3-col 공학적 의미 row must stay in comparison');
  assert.equal(ovCli.significance, '$\\sum |M_R|$', 'trailing 2-col 공학적 의미 with abs pipe must populate significance');

  // Case 19: Missing closing pipe with <br> triggers strictly-better legacy retry (server + client)
  const brMissingPipe = '| 구분 | 장점 | 단점<br>|---|---|---<br>| A | 빠른 | 비쌈';
  const brSrv = parseMarkdownTableServer(brMissingPipe);
  const brCli = clientParseMd(brMissingPipe);
  assert.ok(brSrv && brSrv.rows.length === 1 && brSrv.rows[0].length <= brSrv.headers.length);
  assert.ok(brCli && brCli.tableData.rows.length === 1 && brCli.tableData.rows[0].length <= brCli.tableData.headers.length);
  const brNoWorseShort = '| H1 | H2 |\n|---|---|\n| A | x<br>y |\n| B | p<br>q | r |';
  const brShortSrv = parseMarkdownTableServer(brNoWorseShort);
  const brShortCli = clientParseMd(brNoWorseShort);
  assert.equal(brShortSrv.rows.length, 2, 'server <br> retry must not split valid row into shorter row');
  assert.equal(brShortCli.tableData.rows.length, 2, 'client <br> retry must not split valid row into shorter row');

  // Case 20: standardsGuard pure mutation guard + App.jsx MidConfirmModals mount guard covers all 6 managers
  assert.equal(canMutateStandards({ hasLoaded: false, loadedUrl: '/api/a', targetUrl: '/api/a' }), false);
  assert.equal(canMutateStandards({ hasLoaded: true, loadedUrl: '/api/a', targetUrl: '/api/b' }), false);
  assert.equal(canMutateStandards({ hasLoaded: true, loadedUrl: null, targetUrl: '/api/a' }), false);
  assert.equal(canMutateStandards({ hasLoaded: true, loadedUrl: '/api/a', targetUrl: '/api/a' }), true);
  const appSrc = fs.readFileSync(path.resolve(serverDir, '..', 'client', 'src', 'App.jsx'), 'utf8');
  const midCondMatch = appSrc.match(/\{\(([^}]*?showHintModal[^}]*?)\)\s*&&\s*\(\s*<ChunkErrorBoundary[\s\S]{0,600}?<MidConfirmModals/);
  assert.ok(midCondMatch, 'MidConfirmModals outer mount condition not found in App.jsx');
  const midCondExpr = midCondMatch[1];
  for (const mgr of ['engineeringStandardsMgr', 'gradingStandardsMgr', 'generationStandardsMgr', 'lockscreenStandardsMgr', 'otherStandardsMgr', 'topicInstructionsMgr']) {
    assert.ok(midCondExpr.includes(mgr), `App.jsx MidConfirmModals mount condition missing ${mgr}`);
  }
  assert.ok(/\.some\(\s*m\s*=>\s*m\.showManage\s*\|\|\s*m\.showEdit\s*\)/.test(midCondExpr), 'App.jsx MidConfirmModals mount condition must check showManage || showEdit');

  // Case 21: Wave 3 Phase 8 — parseOverviewContent fallbackToDefinition, dedup check, resolvePostMutationSync, LockscreenOverlays lazy mount
  assert.equal(clientParseOverview('평문 텍스트').definition, '평문 텍스트');
  assert.equal(clientParseOverview('평문 텍스트', { fallbackToDefinition: false }).definition, '');
  const ovPlainMulti = '| 구분 | 내용 |\n|---|---|\n| **메커니즘** | a1 | b1 |\n| 개요 | 정상개요 |';
  assert.equal(clientParseOverview(ovPlainMulti, { fallbackToDefinition: false }).definition, '정상개요');
  const fmSrc = fs.readFileSync(path.resolve(serverDir, '..', 'client', 'src', 'components', 'FloatingMemorization.jsx'), 'utf8');
  const iqmSrc = fs.readFileSync(path.resolve(serverDir, '..', 'client', 'src', 'components', 'InteractiveQuizModal.jsx'), 'utf8');
  assert.ok(!/const\s+parseOverviewContent\s*=/.test(fmSrc), 'FloatingMemorization must not keep duplicate parseOverviewContent');
  assert.ok(!/const\s+parseOverviewContent\s*=/.test(iqmSrc), 'InteractiveQuizModal must not keep duplicate parseOverviewContent');
  assert.ok(fmSrc.includes("from '../utils/tableParsers'"), 'FloatingMemorization must import parseOverviewContent from tableParsers');
  assert.ok(iqmSrc.includes("from '../utils/tableParsers'"), 'InteractiveQuizModal must import parseOverviewContent from tableParsers');
  assert.equal(resolvePostMutationSync({ postToken: 5, currentToken: 5, activeUrl: '/api/a', postUrl: '/api/a' }), 'apply');
  assert.equal(resolvePostMutationSync({ postToken: 5, currentToken: 6, activeUrl: '/api/a', postUrl: '/api/a' }), 'refresh');
  assert.equal(resolvePostMutationSync({ postToken: 5, currentToken: 6, activeUrl: '/api/b', postUrl: '/api/a' }), 'ignore');
  assert.equal(resolvePostMutationSync({ postToken: 5, currentToken: 6, activeUrl: null, postUrl: '/api/a' }), 'ignore');
  const lsCondMatch = appSrc.match(/\{\(([^}]*?showLockscreenQuiz[^}]*?)\)\s*&&\s*\(\s*<ChunkErrorBoundary[\s\S]{0,600}?<LockscreenOverlays/);
  assert.ok(lsCondMatch, 'LockscreenOverlays outer mount condition not found in App.jsx');
  for (const flag of ['showLockscreenQuiz', 'isLockscreenPoolModalOpen', 'selectedPoolQuestion']) {
    assert.ok(lsCondMatch[1].includes(flag), `App.jsx LockscreenOverlays mount condition missing ${flag}`);
  }
  assert.ok(appSrc.includes('LOCKSCREEN_FALLBACK'), 'App.jsx must use high-z-index LOCKSCREEN_FALLBACK');
}

main().catch((err) => {
  console.error('[FAIL] core_modularization_smoke:', err);
  process.exit(1);
});
