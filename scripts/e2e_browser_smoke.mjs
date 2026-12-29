/**
 * Zero-dependency real headless Chrome/Edge CDP click E2E smoke suite.
 * Serves production client/dist against an isolated stateful in-memory mock API server.
 * NEVER touches real SQLite/Neon databases or external networks.
 *
 * Usage:
 *   node scripts/e2e_browser_smoke.mjs [--strict]
 */
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const distDir = path.join(repoRoot, 'client', 'dist');
const strictMode = process.argv.includes('--strict');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

function findBrowserBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const bin of candidates) {
    if (fs.existsSync(bin)) return bin;
  }
  return null;
}

function getKstYymmdd() {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const yy = String(kst.getUTCFullYear()).slice(-2);
  const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(kst.getUTCDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

function getKstIsoDate() {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

function makeTallQuestions(prefix, count = 10) {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}_q_${i + 1}`,
    type: '객관식',
    question: `[${prefix} 문제 ${i + 1}] 토질역학 및 기초공학의 핵심 설계 원칙을 검토할 때, 다음 설명 중 가장 타당한 공학적 판단을 선택하시오. `.repeat(5),
    options: [
      `① 유효응력 원리에 따라 과잉간극수압이 소산되며 전단강도가 증가한다. (항목 ${i + 1}-A)`,
      `② 압밀 침하량은 배수거리의 제곱에 반비례하여 시간이 단축된다. (항목 ${i + 1}-B)`,
      `③ 사면안정 해석 시 안전율은 활동모멘트 대비 저항모멘트 비로 산정한다. (항목 ${i + 1}-C)`,
      `④ 말뚝 지지력은 선단지지력과 주면마찰력의 합으로 평가한다. (항목 ${i + 1}-D)`,
    ],
    answer: '1',
    explanation: `상세 해설 ${i + 1}: 실제 설계 기준(KDS)에 근거하여 유효응력, 압밀도, 배수조건을 단계별로 검토하여야 합니다. `.repeat(4),
  }));
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { resolve({}); }
    });
  });
}

function createMockServer() {
  const today = getKstIsoDate();
  const state = {
    topics: [
      { id: 1, title: '토질역학 압밀 침하', category: '일반', created_at: today, schedules: [{ id: 101, review_round: 1, planned_date: today, status: 'pending' }] },
      { id: 2, title: '기초공학 말뚝 지지력', category: '계산', created_at: today, schedules: [{ id: 102, review_round: 1, planned_date: today, status: 'completed' }] },
      { id: 3, title: '사면안정 해석 기법', category: '일반', created_at: today, schedules: [{ id: 103, review_round: 1, planned_date: today, status: 'pending' }] },
    ],
    engineeringStandards: [
      { id: 'eng_1', title: '유효응력 기본 기준', content: '총응력에서 간극수압을 뺀 값을 유효응력으로 정의한다.' },
    ],
    gradingStandards: [
      { id: 'grd_1', title: '단위 누락 감점 기준', content: '계산 답안에서 최종 단위를 누락하면 부분 감점한다.' },
    ],
    gradingStandardsForce500: false,
    engineeringPostCount: 0,
    lastEngineeringPost: null,
    gradingPostCount: 0,
    options: {
      lockscreen_quiz_enabled: 'false',
      right_sidebar_width: null,
      realtime_chat_history: '[]',
    },
    reviewSession: {
      questions: makeTallQuestions('복습', 10),
      selectedAnswers: {},
      revealedQuestions: {},
      savedQuizScroll: 0,
      topic_id: 1,
      schedule_id: 101,
    },
    reviewPostLog: [],
    examSession: {
      examQuestions: makeTallQuestions('종합평가', 10),
      examTopic: { title: '전체 토픽 통합 종합평가' },
      examAnswers: {},
      examRevealed: {},
      savedExamScroll: 0,
    },
    examDeleteCount: 0,
    unmatchedApiCalls: [],
  };

  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = parsedUrl.pathname;
    const method = (req.method || 'GET').toUpperCase();

    const sendJson = (status, payload) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(payload));
    };

    if (pathname.startsWith('/api/')) {
      // Boot & health
      if (method === 'GET' && pathname === '/api/health-db') return sendJson(200, { success: true });
      if (method === 'GET' && pathname === '/api/topics') return sendJson(200, state.topics);
      if (method === 'GET' && pathname === '/api/dashboard') {
        return sendJson(200, {
          reviews: [
            {
              schedule_id: 101,
              topic_id: 1,
              title: '토질역학 압밀 침하',
              review_round: 1,
              planned_date: today,
              status: 'pending',
              category: '일반',
            },
          ],
          completedTopicIds: [2],
        });
      }
      if (method === 'GET' && pathname === '/api/question-feedback/all') {
        return sendJson(200, { success: true, feedback: [] });
      }
      if (method === 'GET' && pathname === '/api/preferred-model') {
        return sendJson(200, { model: 'gemini-3.8-flash', stageModels: {}, allowGradingFallback: true });
      }
      if (pathname.startsWith('/api/options/')) {
        const key = decodeURIComponent(pathname.slice('/api/options/'.length));
        if (method === 'GET') {
          return sendJson(200, { value: Object.prototype.hasOwnProperty.call(state.options, key) ? state.options[key] : null });
        }
        if (method === 'POST') {
          const body = await readJsonBody(req);
          state.options[key] = body.value;
          return sendJson(200, { success: true });
        }
      }

      // Formula / memorization sessions
      if (method === 'GET' && pathname === '/api/session/last-active-review') {
        return sendJson(200, { success: true, lastActive: null });
      }
      if (method === 'GET' && pathname === '/api/session/mixed-completed') {
        return sendJson(200, { success: true, data: { completedDates: [] } });
      }
      if (method === 'GET' && pathname === '/api/session/overviews') {
        return sendJson(200, {
          success: true,
          data: {
            formulaOverviews: [
              {
                id: 'mock_ov_1',
                title: '압밀 침하 개요',
                content: '| 구분 | 내용 |\n|---|---|\n| 개요 | 포화 점성토의 과잉간극수압 소산에 따른 체적 감소 현상 |',
              },
            ],
          },
        });
      }
      if (method === 'GET' && pathname === '/api/session/tables') {
        return sendJson(200, { success: true, data: { formulaTables: [] } });
      }
      if (method === 'GET' && pathname === '/api/session/acronyms') {
        return sendJson(200, { success: true, data: { formulaAcronyms: [] } });
      }
      if (method === 'GET' && pathname === '/api/session/images') {
        return sendJson(200, { success: true, data: { formulaImages: [] } });
      }
      if (method === 'GET' && pathname === '/api/session/formula') {
        return sendJson(200, { success: true, data: { formulaQuestions: [] } });
      }
      if (method === 'GET' && pathname === '/api/session/answersheet') {
        return sendJson(200, { success: true, data: { answersheetQuestions: [] } });
      }
      if (method === 'GET' && /^\/api\/topics\/[^/]+\/slides$/.test(pathname)) {
        return sendJson(200, { success: true, slides: [] });
      }

      // Review session (merge fields so omitted `questions` never wipes mock questions)
      if (pathname === '/api/session/review') {
        if (method === 'GET') {
          return sendJson(200, { success: true, data: state.reviewSession });
        }
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const incoming = body.data && typeof body.data === 'object' ? body.data : body;
          const merged = Object.assign({}, state.reviewSession);
          for (const [k, v] of Object.entries(incoming)) {
            if (v !== undefined && (k !== 'questions' || (Array.isArray(v) && v.length > 0))) {
              merged[k] = v;
            }
          }
          state.reviewSession = merged;
          const incomingScroll = Object.prototype.hasOwnProperty.call(incoming, 'savedQuizScroll') ? incoming.savedQuizScroll : body.savedQuizScroll;
          state.reviewPostLog.push({ savedQuizScroll: incomingScroll, keys: Object.keys(incoming) });
          return sendJson(200, { success: true, data: state.reviewSession });
        }
      }

      // Exam session
      if (pathname === '/api/session/exam') {
        if (method === 'GET') {
          return sendJson(200, state.examSession ? { success: true, data: state.examSession } : { success: true, data: null });
        }
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const incoming = body.data && typeof body.data === 'object' ? body.data : body;
          state.examSession = Object.assign({}, state.examSession || {}, incoming);
          return sendJson(200, { success: true, data: state.examSession });
        }
        if (method === 'DELETE') {
          state.examDeleteCount++;
          state.examSession = null;
          return sendJson(200, { success: true });
        }
      }

      // Standards endpoints
      if (pathname === '/api/engineering-standards') {
        if (method === 'GET') return sendJson(200, { standards: state.engineeringStandards });
        if (method === 'POST') {
          const body = await readJsonBody(req);
          state.engineeringPostCount++;
          state.lastEngineeringPost = body;
          if (Array.isArray(body.standards)) state.engineeringStandards = body.standards;
          return sendJson(200, { success: true, standards: state.engineeringStandards });
        }
      }
      if (pathname === '/api/grading-standards') {
        if (method === 'GET') {
          if (state.gradingStandardsForce500) {
            return sendJson(500, { error: 'Mock intentional 500 failure for E2E-4' });
          }
          return sendJson(200, { standards: state.gradingStandards });
        }
        if (method === 'POST') {
          state.gradingPostCount++;
          const body = await readJsonBody(req);
          if (Array.isArray(body.standards)) state.gradingStandards = body.standards;
          return sendJson(200, { success: true, standards: state.gradingStandards });
        }
      }

      // Lockscreen endpoints
      if (method === 'GET' && pathname === '/api/lockscreen/random') {
        return sendJson(200, {
          success: true,
          question: {
            id: 'mock_ls_1',
            question: '압밀도 U=50%일 때 시간계수 Tv와 압밀침하 원리를 설명하시오.',
            topic: '압밀 침하',
            subject: '토질역학',
          },
          assignment: { lockscreen_id: `LOCK${getKstYymmdd()}_01` },
        });
      }
      if (method === 'GET' && pathname === '/api/lockscreen/recent') {
        return sendJson(200, { success: true, recent: [] });
      }
      if (method === 'GET' && pathname === '/api/lockscreen/pool') {
        return sendJson(200, { success: true, pool: [] });
      }
      if (method === 'POST' && (pathname === '/api/lockscreen/prewarm' || pathname === '/api/lockscreen/active')) {
        return sendJson(200, { success: true });
      }

      // Fail-loud unmatched API tracker
      state.unmatchedApiCalls.push(`${method} ${pathname}`);
      return sendJson(404, { error: `Unmocked API endpoint: ${method} ${pathname}` });
    }

    // Serve static files from client/dist
    let filePath = path.join(distDir, pathname === '/' ? 'index.html' : decodeURIComponent(pathname));
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distDir, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  return { server, state };
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }
  async open() {
    await new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
    });
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const cb of this.listeners.get(msg.method)) cb(msg.params || {});
      }
    };
  }
  on(method, cb) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(cb);
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try { this.ws.close(); } catch { /* ignore */ }
  }
}

async function launchBrowser(browserBin, userDataDir) {
  const proc = spawn(
    browserBin,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--remote-debugging-port=0',
      '--window-size=1440,900',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  try {
    const wsUrl = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for Chrome DevTools WS endpoint')), 15000);
      let stderrBuf = '';
      proc.stderr.on('data', (chunk) => {
        stderrBuf += chunk.toString();
        const match = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (match) {
          clearTimeout(timer);
          resolve(match[1]);
        }
      });
      proc.on('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Browser exited early with code ${code}: ${stderrBuf.slice(-300)}`));
      });
    });

    // Get first page target WS URL
    const port = new URL(wsUrl).port;
    const targetsRes = await fetch(`http://127.0.0.1:${port}/json/list`);
    const targets = await targetsRes.json();
    const pageTarget = targets.find((t) => t.type === 'page');
    if (!pageTarget) throw new Error('No CDP page target found');
    return { proc, browserWsUrl: wsUrl, pageWsUrl: pageTarget.webSocketDebuggerUrl };
  } catch (err) {
    if (proc.exitCode === null) {
      if (process.platform === 'win32') {
        try { execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* ignore */ }
      } else {
        try { proc.kill('SIGKILL'); } catch { /* ignore */ }
      }
    }
    throw err;
  }
}

async function cleanupBrowser(proc, browserWsUrl, userDataDir) {
  if (browserWsUrl) {
    try {
      const bc = new CdpClient(browserWsUrl);
      await bc.open();
      await bc.send('Browser.close').catch(() => {});
      bc.close();
    } catch { /* fallback below */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  if (proc && proc.exitCode === null) {
    if (process.platform === 'win32') {
      try { execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* ignore */ }
    } else {
      try { proc.kill('SIGKILL'); } catch { /* ignore */ }
    }
  }
  if (userDataDir) {
    let removed = false;
    for (let i = 0; i < 5; i++) {
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
        removed = true;
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    if (!removed) console.warn(`[WARN] Could not remove temp browser profile dir: ${userDataDir}`);
  }
}

async function run() {
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(`client/dist/index.html not found at ${distDir}. Run client build first.`);
  }
  const browserBin = findBrowserBinary();
  if (!browserBin) {
    const msg = 'No Chrome/Edge binary found for headless E2E smoke.';
    if (strictMode) throw new Error(msg);
    console.log(`[SKIP] ${msg}`);
    return;
  }

  const { server, state } = createMockServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anti-e2e-'));

  let browserProc = null;
  let browserWsUrl = null;
  let page = null;

  const pageErrors = [];
  const consoleErrors = [];
  const networkErrors = [];
  const forbiddenLocalRequests = [];
  const dialogs = [];
  let allowGrading500Errors = false;

  try {
    const launched = await launchBrowser(browserBin, userDataDir);
    browserProc = launched.proc;
    browserWsUrl = launched.browserWsUrl;
    page = new CdpClient(launched.pageWsUrl);
    await page.open();

    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Log.enable');
    await page.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });

    // Intercept non-loopback CDN requests offline with 200 empty body; block & record any other loopback port
    page.on('Fetch.requestPaused', async (params) => {
      const url = params.request?.url || '';
      const isInline = url.startsWith('data:') || url.startsWith('blob:');
      let sameOrigin = false;
      let otherLoopback = false;
      if (!isInline) {
        try {
          const u = new URL(url);
          sameOrigin = u.origin === baseUrl;
          otherLoopback = !sameOrigin && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
        } catch { /* treat unparseable as external */ }
      }
      if (isInline || sameOrigin) {
        await page.send('Fetch.continueRequest', { requestId: params.requestId }).catch(() => {});
      } else {
        if (otherLoopback) forbiddenLocalRequests.push(url);
        await page.send('Fetch.fulfillRequest', {
          requestId: params.requestId,
          responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: url.endsWith('.css') ? 'text/css' : 'application/javascript' }],
          body: '',
        }).catch(() => {});
      }
    });

    page.on('Page.javascriptDialogOpening', async (params) => {
      dialogs.push(params.message || '');
      await page.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    });

    page.on('Runtime.exceptionThrown', (params) => {
      const desc = params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || 'Unknown exception';
      pageErrors.push(desc);
    });

    page.on('Runtime.consoleAPICalled', (params) => {
      if (params.type === 'error') {
        const txt = (params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (allowGrading500Errors && (txt.includes('채점 기준') || txt.includes('grading-standards') || txt.includes('500'))) {
          return;
        }
        consoleErrors.push(txt);
      }
    });

    page.on('Log.entryAdded', (params) => {
      const entry = params.entry || {};
      if (entry.level === 'error') {
        const txt = `${entry.source || ''}: ${entry.text || ''} (${entry.url || ''})`;
        if (allowGrading500Errors && (txt.includes('/api/grading-standards') || txt.includes('500'))) {
          return;
        }
        networkErrors.push(txt);
      }
    });

    // Pre-seed PIN, disable auto-lockscreen on boot, and force inline FloatingMemorization on desktop
    await page.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `
        if (!sessionStorage.getItem('__anti_e2e_seeded__')) {
          sessionStorage.setItem('__anti_e2e_seeded__', '1');
          sessionStorage.setItem('pin_verified', 'true');
          localStorage.setItem('anti_lockscreen_quiz_enabled', 'false');
          localStorage.setItem('anti_use_popout_memo', 'false');
        }
      `,
    });

    // Browser helper primitives injected into evaluation expressions
    const evalJs = async (expression) => {
      const res = await page.send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (res.exceptionDetails) {
        throw new Error(`Eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
      }
      return res.result?.value;
    };

    const waitFor = async (label, expr, timeoutMs = 10000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const ok = await evalJs(expr);
        if (ok) return ok;
        await new Promise((r) => setTimeout(r, 80));
      }
      throw new Error(`Timeout waiting for: ${label}`);
    };

    const clickVisibleByText = async (selector, text) => {
      const clicked = await evalJs(`(() => {
        const isVis = (el) => {
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden' || st.pointerEvents === 'none') return false;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.right > 0;
        };
        const els = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
        const match = els.find(el => isVis(el) && (el.innerText || el.textContent || '').includes(${JSON.stringify(text)}));
        if (!match) return false;
        match.click();
        return true;
      })()`);
      assert.equal(clicked, true, `Could not find visible ${selector} containing "${text}"`);
    };

    const setReactField = async (selector, value, isTextarea = false) => {
      const ok = await evalJs(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return false;
        const proto = ${isTextarea ? 'HTMLTextAreaElement.prototype' : 'HTMLInputElement.prototype'};
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        setter.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      })()`);
      assert.equal(ok, true, `Could not set value on ${selector}`);
    };

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    const waitForNode = async (label, pred, timeoutMs = 10000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (await pred()) return;
        await sleep(50);
      }
      throw new Error(`Timeout waiting for: ${label}`);
    };

    // Set desktop viewport
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.send('Page.navigate', { url: `${baseUrl}/` });

    // E2E-1: Cold boot & Dashboard render
    await waitFor('dashboard banner & review card', `
      document.body &&
      document.body.innerText.includes('오늘 복습 대상 토픽') &&
      document.body.innerText.includes('토질역학 압밀 침하')
    `);
    assert.equal(await evalJs(`document.body.innerText.includes('/*')`), false, 'Stray JSX comment text leaked into Dashboard DOM');
    console.log('[PASS] E2E-1: Cold boot & initial dashboard render');

    // E2E-2: Dashboard -> AllTopicsView lazy switch + search
    await clickVisibleByText('button', '복습토픽');
    await waitFor('lazy AllTopicsView rows (3)', `document.querySelectorAll('table tbody tr').length === 3`);
    assert.equal(await evalJs(`document.body.innerText.includes('/*')`), false, 'Stray JSX comment text leaked into AllTopics DOM');
    await setReactField('input[placeholder="토픽 제목 또는 키워드 검색..."]', '말뚝', false);
    await clickVisibleByText('button', '검색');
    await waitFor('filtered AllTopicsView row (1)', `
      document.querySelectorAll('table tbody tr').length === 1 &&
      document.querySelector('table tbody tr').innerText.includes('기초공학 말뚝 지지력')
    `);
    console.log('[PASS] E2E-2: Lazy AllTopicsView switch & search filter');

    // E2E-3: Standards Manager (기준) open + add + save + close
    await clickVisibleByText('button', '기준');
    await waitFor('engineering standards modal', `document.body.innerText.includes('공학 기준 통합 관리') && document.body.innerText.includes('유효응력 기본 기준')`);
    await clickVisibleByText('button', '신규 기준 추가 ➕');
    await waitFor('standards add dialog', `document.body.innerText.includes('신규 공학 기준 추가')`);
    await setReactField('input[placeholder*="MIT 응력"]', 'E2E 테스트 공학 기준', false);
    await setReactField('textarea[placeholder*="침투 및 파이핑"]', 'E2E 저장 검증용 세부 내용입니다.', true);
    await clickVisibleByText('button', '기준 저장 💾');
    await waitFor('new standard persisted & rendered', `document.body.innerText.includes('E2E 테스트 공학 기준')`);
    assert.equal(state.engineeringPostCount, 1, 'Expected exactly 1 POST /api/engineering-standards');
    assert.ok(
      state.lastEngineeringPost?.standards?.some((s) => s.id === 'eng_1') &&
      state.lastEngineeringPost?.standards?.some((s) => s.title === 'E2E 테스트 공학 기준'),
      'POST /api/engineering-standards must preserve existing eng_1 and include the new item'
    );
    await clickVisibleByText('button', '닫기');
    await waitFor('engineering modal closed', `!document.body.innerText.includes('공학 기준 통합 관리')`);
    console.log('[PASS] E2E-3: StandardsManagerModal (기준) open, add, save, close');

    // E2E-4: Standards load failure guard (채점 HTTP 500 + Retry)
    state.gradingStandardsForce500 = true;
    allowGrading500Errors = true;
    await clickVisibleByText('button', '채점');
    await waitFor('grading error retry UI', `document.body.innerText.includes('다시 불러오기')`);
    const addDisabled = await evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => (b.innerText || '').includes('신규 채점 기준 추가'));
      if (!btn) return null;
      btn.click();
      return btn.disabled;
    })()`);
    assert.equal(addDisabled, true, 'Add button must be disabled when grading standards load fails');
    await sleep(100);
    assert.equal(state.gradingPostCount, 0, 'Must never POST grading standards on failed load');
    state.gradingStandardsForce500 = false;
    await clickVisibleByText('button', '다시 불러오기');
    await waitFor('grading standards loaded after retry', `document.body.innerText.includes('단위 누락 감점 기준')`);
    allowGrading500Errors = false;
    await clickVisibleByText('button', '닫기');
    await waitFor('grading modal closed', `!document.body.innerText.includes('채점 기준 통합 관리')`);
    console.log('[PASS] E2E-4: StandardsManagerModal (채점) HTTP 500 guard & retry');

    // E2E-5: ReviewModal open + scroll persistence + FloatingSideNav save-exit + re-open restore
    await clickVisibleByText('button', '오늘의 복습');
    await waitFor('dashboard restored', `document.body.innerText.includes('토질역학 압밀 침하')`);
    const clickedReview = await evalJs(`(() => {
      const cards = Array.from(document.querySelectorAll('.glass-panel'));
      const target = cards.find(c => (c.innerText || '').includes('토질역학 압밀 침하') && !(c.innerText || '').includes('믹스복습') && c.querySelector('button'));
      if (!target) return false;
      const btn = Array.from(target.querySelectorAll('button')).find(b => (b.innerText || '').includes('복습하기'));
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    assert.equal(clickedReview, true, 'Could not click 복습하기 button for mocked topic');
    await waitFor('ReviewModal tall scroll container', `(() => {
      const els = Array.from(document.querySelectorAll('div')).filter(el => {
        const st = getComputedStyle(el);
        return (st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 200 && el.innerText.includes('[복습 문제 1]');
      });
      return els.length > 0;
    })()`);
    const scrolledVal = await evalJs(`(() => {
      const els = Array.from(document.querySelectorAll('div')).filter(el => {
        const st = getComputedStyle(el);
        return (st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 200 && el.innerText.includes('[복습 문제 1]');
      }).sort((a, b) => a.scrollHeight - b.scrollHeight);
      const target = els[0];
      target.scrollTo({ top: 260, behavior: 'instant' });
      return target.scrollTop;
    })()`);
    assert.ok(scrolledVal >= 240, `Expected ReviewModal scrollTop >= 240, got ${scrolledVal}`);
    await sleep(480); // > 350ms debounced localStorage scroll saver
    const postCountBefore = state.reviewPostLog.length;
    await clickVisibleByText('button[title="오늘의 복습"]', '오늘의 복습');
    await waitForNode('POST /api/session/review received', () => state.reviewPostLog.length > postCountBefore);
    const savedScrollSent = state.reviewPostLog[state.reviewPostLog.length - 1].savedQuizScroll;
    assert.ok(savedScrollSent >= 200, `Expected incoming savedQuizScroll >= 200, got ${savedScrollSent}`);
    await waitFor('dashboard restored after ReviewModal exit', `!document.body.innerText.includes('[복습 문제 1]') && document.body.innerText.includes('토질역학 압밀 침하')`);

    // Re-open same review and verify scroll restoration
    await evalJs(`(() => {
      const cards = Array.from(document.querySelectorAll('.glass-panel'));
      const target = cards.find(c => (c.innerText || '').includes('토질역학 압밀 침하') && !(c.innerText || '').includes('믹스복습') && c.querySelector('button'));
      const btn = Array.from(target.querySelectorAll('button')).find(b => (b.innerText || '').includes('복습하기'));
      btn.click();
    })()`);
    await waitFor('ReviewModal scrollTop restored >= 180', `(() => {
      const els = Array.from(document.querySelectorAll('div')).filter(el => {
        const st = getComputedStyle(el);
        return (st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 200 && el.innerText.includes('[복습 문제 1]');
      }).sort((a, b) => a.scrollHeight - b.scrollHeight);
      return els[0] && els[0].scrollTop >= 180;
    })()`, 8000);
    console.log(`[PASS] E2E-5: ReviewModal scroll save (${savedScrollSent}px) & re-open restore`);

    // E2E-6: ComprehensiveExamModal open + scroll + confirm exit reset
    await clickVisibleByText('button', '종합평가');
    await waitFor('ComprehensiveExamModal tall container', `(() => {
      const els = Array.from(document.querySelectorAll('div')).filter(el => {
        const st = getComputedStyle(el);
        return (st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 200 && el.innerText.includes('[종합평가 문제 1]');
      });
      return els.length > 0;
    })()`);
    await evalJs(`(() => {
      const els = Array.from(document.querySelectorAll('div')).filter(el => {
        const st = getComputedStyle(el);
        return (st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 200 && el.innerText.includes('[종합평가 문제 1]');
      }).sort((a, b) => a.scrollHeight - b.scrollHeight);
      els[0].scrollTo({ top: 220, behavior: 'instant' });
    })()`);
    await clickVisibleByText('button', '종료');
    await waitFor('ComprehensiveExamModal closed', `!document.body.innerText.includes('[종합평가 문제 1]')`);
    assert.ok(dialogs.some((d) => d.includes('종합평가를 종료하시겠습니까')), `Expected confirm dialog, got: ${JSON.stringify(dialogs)}`);
    assert.equal(state.examDeleteCount, 1, 'Expected DELETE /api/session/exam to fire once');
    console.log('[PASS] E2E-6: ComprehensiveExamModal scroll & confirm exit reset');

    // E2E-7: FloatingMemorization cold-open anti-memorization-select-id priority + LockscreenOverlays lazy open
    await clickVisibleByText('button[title="오늘의 복습"]', '오늘의 복습');
    await waitFor('dashboard ready for E2E-7', `document.body.innerText.includes('토질역학 압밀 침하')`);
    // Open ReviewModal so isFloatingOverlayVisible === true while memorization is closed/unmounted
    await evalJs(`(() => {
      const cards = Array.from(document.querySelectorAll('.glass-panel'));
      const target = cards.find(c => (c.innerText || '').includes('토질역학 압밀 침하') && !(c.innerText || '').includes('믹스복습') && c.querySelector('button'));
      const btn = Array.from(target.querySelectorAll('button')).find(b => (b.innerText || '').includes('복습하기'));
      btn.click();
    })()`);
    await waitFor('ReviewModal open for memo overlay', `document.body.innerText.includes('[복습 문제 1]')`);
    await evalJs(`window.dispatchEvent(new CustomEvent('anti-memorization-select-id', { detail: { id: 'mock_ov_1' } }));`);
    await evalJs(`(() => {
      const btn = document.querySelector('button[title="암기 자료 플로팅 창 토글"]');
      if (!btn) throw new Error('Floating memorization toggle button not found');
      btn.click();
    })()`);
    await waitFor('inline FloatingMemorization search === mock_ov_1', `(() => {
      const popup = document.querySelector('.floating-memorization-popup');
      if (!popup) return false;
      const input = popup.querySelector('input[placeholder="팝업 검색..."]');
      return input && input.value === 'mock_ov_1' && popup.innerText.includes('압밀 침하 개요');
    })()`, 10000);
    // Close memorization, return to dashboard, and open lazy LockscreenOverlays
    await evalJs(`document.querySelector('button[title="암기 자료 플로팅 창 토글"]')?.click();`);
    await clickVisibleByText('button[title="오늘의 복습"]', '오늘의 복습');
    await waitFor('header lockscreen button visible', `Array.from(document.querySelectorAll('button')).some(b => (b.innerText || '').includes('락스크린') && getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().width > 0)`);
    await clickVisibleByText('button', '🔒 락스크린');
    await waitFor('lazy LockscreenOverlays rendered mock question', `document.body.innerText.includes('압밀도 U=50%')`);
    const closedLs = await evalJs(`(() => {
      const btn = document.querySelector('#lockscreen-header button[title="닫기"]');
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    assert.equal(closedLs, true, 'Lockscreen close button #lockscreen-header button[title="닫기"] not found');
    await waitFor('LockscreenOverlays closed', `!document.querySelector('#lockscreen-header')`);
    console.log('[PASS] E2E-7: FloatingMemorization select-id priority & lazy LockscreenOverlays open/close');

    // Final error hygiene assertions
    assert.deepEqual(forbiddenLocalRequests, [], `Forbidden non-test loopback requests detected: ${forbiddenLocalRequests.join(', ')}`);
    assert.deepEqual(state.unmatchedApiCalls, [], `Unmocked API calls detected: ${state.unmatchedApiCalls.join(', ')}`);
    assert.deepEqual(pageErrors, [], `Uncaught page errors: ${pageErrors.join(' | ')}`);
    assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join(' | ')}`);
    assert.deepEqual(networkErrors, [], `Unexpected network/log errors: ${networkErrors.join(' | ')}`);
    console.log('[PASS] ALL 7 REAL-BROWSER E2E SCENARIOS PASSED (0 page errors, 0 console errors, 0 unmatched APIs)');
  } finally {
    page?.close();
    await cleanupBrowser(browserProc, browserWsUrl, userDataDir);
    server.close();
  }
}

run().catch((err) => {
  console.error('[FAIL] e2e_browser_smoke:', err);
  process.exit(1);
});
