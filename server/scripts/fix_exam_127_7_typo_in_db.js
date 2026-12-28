/**
 * One-time isolated Neon PostgreSQL cleanup script for exam_127_7 ('펴면기점' -> '평면기점').
 * - Uses direct pg connection (NEVER imports server/database.js to avoid initDatabase side effects).
 * - Default mode is --dry-run (BEGIN READ ONLY).
 * - Explicit --apply mode backs up original rows to server/backups/, updates only targeted rows
 *   inside a transaction with optimistic concurrency (WHERE key=$1 AND value=$3, rowCount===1),
 *   and re-reads to confirm 0 remaining occurrences in transformed fields (userAnswer untouched).
 *
 * Usage:
 *   node server/scripts/fix_exam_127_7_typo_in_db.js --dry-run [--env-file <path>]
 *   node server/scripts/fix_exam_127_7_typo_in_db.js --apply [--env-file <path>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { sanitizeSlideDeckMath } from '../utils/slideMathSanitizer.js';

const { Client } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverDir = path.resolve(__dirname, '..');

const TARGET_KEYS = [
  'current_lockscreen_assignment',
  'lockscreen_recent_questions',
  'recent_lockscreen_slides'
];
const TARGET_EXAM_ID = 'exam_127_7';
const TYPO = '펴면기점';
const FIXED = '평면기점';

function getArgValue(flag) {
  const eqPrefix = `${flag}=`;
  const eqHit = process.argv.find((arg) => arg.startsWith(eqPrefix));
  if (eqHit) {
    const val = eqHit.slice(eqPrefix.length).trim();
    if (!val) throw new Error(`Missing path value for ${flag}=`);
    return val;
  }
  const idx = process.argv.indexOf(flag);
  if (idx !== -1) {
    if (idx + 1 >= process.argv.length || !process.argv[idx + 1].trim() || process.argv[idx + 1].startsWith('--')) {
      throw new Error(`Missing path value for ${flag}`);
    }
    return process.argv[idx + 1].trim();
  }
  return null;
}

function loadDatabaseUrl(envFile) {
  // Explicit --env-file takes precedence over shell env to avoid hitting the wrong DB
  if (envFile) {
    const fp = path.resolve(envFile);
    if (!fs.existsSync(fp)) return '';
    const content = fs.readFileSync(fp, 'utf8');
    const m = content.match(/^DATABASE_URL\s*=\s*(.+)$/m);
    return m && m[1] ? m[1].trim().replace(/^['"]|['"]$/g, '') : '';
  }
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim()) {
    return process.env.DATABASE_URL.trim();
  }
  const candidates = [
    path.join(serverDir, '.env'),
    path.join(serverDir, '..', '.env.local'),
    path.join(serverDir, '..', '.env.production.local'),
    path.join(serverDir, '..', '.env.production')
  ];
  for (const fp of candidates) {
    if (!fs.existsSync(fp)) continue;
    const content = fs.readFileSync(fp, 'utf8');
    const m = content.match(/^DATABASE_URL\s*=\s*(.+)$/m);
    if (m && m[1]) {
      return m[1].trim().replace(/^['"]|['"]$/g, '');
    }
  }
  return '';
}

function describeDbTarget(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.host}${parsed.pathname || ''}`;
  } catch (e) {
    console.warn('[DB URL parse warn]', e?.message || e);
    return '<unparsed>';
  }
}

function normalizePgUrl(rawUrl) {
  return rawUrl.replace(/([?&])channel_binding=[^&]*&?/g, '$1').replace(/[?&]$/, '');
}

function replaceTypoDeep(val, stats) {
  if (typeof val === 'string') {
    const count = (val.match(/펴면기점/g) || []).length;
    if (count > 0) {
      stats.replaced += count;
      return val.replaceAll(TYPO, FIXED);
    }
    return val;
  }
  if (Array.isArray(val)) {
    return val.map((item) => replaceTypoDeep(item, stats));
  }
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = replaceTypoDeep(v, stats);
    }
    return out;
  }
  return val;
}

function countTypoDeep(val) {
  if (typeof val === 'string') return (val.match(/펴면기점/g) || []).length;
  if (Array.isArray(val)) return val.reduce((sum, item) => sum + countTypoDeep(item), 0);
  if (val && typeof val === 'object') {
    return Object.values(val).reduce((sum, v) => sum + countTypoDeep(v), 0);
  }
  return 0;
}

function transformExamEntry(entry, stats) {
  if (!entry || typeof entry !== 'object') return entry;
  const isTarget = entry.id === TARGET_EXAM_ID || entry.question?.id === TARGET_EXAM_ID;
  if (!isTarget) return entry;

  const next = { ...entry };
  if (next.question && typeof next.question === 'object') {
    const nextQ = { ...next.question };
    if (typeof nextQ.question === 'string' && nextQ.question.includes(TYPO)) {
      stats.replaced += (nextQ.question.match(/펴면기점/g) || []).length;
      nextQ.question = nextQ.question.replaceAll(TYPO, FIXED);
    }
    if (typeof nextQ.fullTitle === 'string' && nextQ.fullTitle.includes(TYPO)) {
      stats.replaced += (nextQ.fullTitle.match(/펴면기점/g) || []).length;
      nextQ.fullTitle = nextQ.fullTitle.replaceAll(TYPO, FIXED);
    }
    next.question = nextQ;
  }
  if (next.gradingResult && typeof next.gradingResult === 'object') {
    next.gradingResult = replaceTypoDeep(next.gradingResult, stats);
  }
  if (typeof next.hint === 'string' && next.hint.includes(TYPO)) {
    stats.replaced += (next.hint.match(/펴면기점/g) || []).length;
    next.hint = next.hint.replaceAll(TYPO, FIXED);
  }
  // userAnswer is strictly preserved untouched
  return next;
}

function countTargetTypoInExamEntry(entry) {
  if (!entry || typeof entry !== 'object') return 0;
  const isTarget = entry.id === TARGET_EXAM_ID || entry.question?.id === TARGET_EXAM_ID;
  if (!isTarget) return 0;
  let total = 0;
  if (entry.question) {
    total += countTypoDeep(entry.question.question);
    total += countTypoDeep(entry.question.fullTitle);
  }
  if (entry.gradingResult) total += countTypoDeep(entry.gradingResult);
  if (typeof entry.hint === 'string') total += countTypoDeep(entry.hint);
  return total;
}

function transformKeyValue(key, rawValue) {
  const stats = { replaced: 0, mathSanitized: false, deduped: 0 };
  const parsed = JSON.parse(rawValue);
  let nextObj = parsed;

  if (key === 'current_lockscreen_assignment') {
    nextObj = transformExamEntry(parsed, stats);
  } else if (key === 'lockscreen_recent_questions' && Array.isArray(parsed)) {
    nextObj = parsed.map((item) => transformExamEntry(item, stats));
  } else if (key === 'recent_lockscreen_slides' && Array.isArray(parsed)) {
    const transformed = parsed.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const t = String(item.title || '');
      if (!t.includes(TYPO) && !t.includes('Origin of plane')) return item;
      const nextItem = { ...item };
      if (typeof nextItem.title === 'string' && nextItem.title.includes(TYPO)) {
        stats.replaced += (nextItem.title.match(/펴면기점/g) || []).length;
        nextItem.title = nextItem.title.replaceAll(TYPO, FIXED);
      }
      if (nextItem.slide_deck && typeof nextItem.slide_deck === 'object') {
        const typoFixedDeck = replaceTypoDeep(nextItem.slide_deck, stats);
        const beforeJson = JSON.stringify(typoFixedDeck);
        const sanitizedDeck = sanitizeSlideDeckMath(typoFixedDeck);
        if (JSON.stringify(sanitizedDeck) !== beforeJson) stats.mathSanitized = true;
        nextItem.slide_deck = sanitizedDeck;
      }
      return nextItem;
    });

    // Deduplicate identical titles keeping latest updatedAt
    const byTitle = new Map();
    for (const item of transformed) {
      const titleKey = String(item?.title || '').trim();
      if (!titleKey) continue;
      const existing = byTitle.get(titleKey);
      if (!existing) {
        byTitle.set(titleKey, item);
      } else {
        stats.deduped += 1;
        if ((item.updatedAt || 0) >= (existing.updatedAt || 0)) {
          byTitle.set(titleKey, item);
        }
      }
    }
    const keptSet = new Set(byTitle.values());
    nextObj = transformed.filter((item) => keptSet.has(item));
  }

  const nextValue = JSON.stringify(nextObj);
  return { nextValue, changed: nextValue !== rawValue, stats };
}

function countRemainingInTransformedFields(key, rawValue) {
  const parsed = JSON.parse(rawValue);
  if (key === 'current_lockscreen_assignment') {
    return countTargetTypoInExamEntry(parsed);
  }
  if (key === 'lockscreen_recent_questions' && Array.isArray(parsed)) {
    return parsed.reduce((sum, item) => sum + countTargetTypoInExamEntry(item), 0);
  }
  if (key === 'recent_lockscreen_slides' && Array.isArray(parsed)) {
    return parsed.reduce((sum, item) => {
      if (!item || typeof item !== 'object') return sum;
      return sum + countTypoDeep(item.title) + countTypoDeep(item.slide_deck);
    }, 0);
  }
  return 0;
}

async function main() {
  const applyMode = process.argv.includes('--apply');
  const envFile = getArgValue('--env-file');
  const rawDbUrl = loadDatabaseUrl(envFile);

  if (!rawDbUrl) {
    console.error('[FAIL] DATABASE_URL is not set. Pass --env-file <path> or set DATABASE_URL env var.');
    process.exit(1);
  }

  console.log(`[Target DB] ${describeDbTarget(rawDbUrl)} (credentials hidden)`);
  const client = new Client({
    connectionString: normalizePgUrl(rawDbUrl),
    ssl: { rejectUnauthorized: false }
  });

  await client.connect();
  try {
    await client.query(applyMode ? 'BEGIN' : 'BEGIN READ ONLY');
    const res = await client.query(
      'SELECT key, value FROM app_session WHERE key = ANY($1::text[]) ORDER BY key',
      [TARGET_KEYS]
    );

    console.log(`[Mode: ${applyMode ? 'APPLY' : 'DRY-RUN'}] Found ${res.rows.length}/${TARGET_KEYS.length} key(s).`);

    const targets = [];
    for (const row of res.rows) {
      const { nextValue, changed, stats } = transformKeyValue(row.key, row.value);
      const remainingBefore = countRemainingInTransformedFields(row.key, row.value);
      console.log(
        `  - ${row.key}: typo_before=${remainingBefore}, replace_count=${stats.replaced}, math_sanitized=${stats.mathSanitized}, deduped=${stats.deduped}, changed=${changed}`
      );
      if (changed) {
        targets.push({ key: row.key, originalValue: row.value, nextValue });
      }
    }

    if (!applyMode) {
      await client.query('ROLLBACK');
      console.log(`[DRY-RUN COMPLETE] ${targets.length} row(s) would be updated (no DB writes performed).`);
      return;
    }

    if (targets.length === 0) {
      await client.query('ROLLBACK');
      console.log('[APPLY SKIPPED] No rows require changes.');
      return;
    }

    const backupDir = path.join(serverDir, 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(backupDir, `app_session_exam_127_7_backup_${ts}.json`);
    fs.writeFileSync(
      backupPath,
      JSON.stringify(
        {
          created_at: new Date().toISOString(),
          target_exam_id: TARGET_EXAM_ID,
          rows: targets.map((t) => ({ key: t.key, value: t.originalValue }))
        },
        null,
        2
      ),
      'utf8'
    );
    console.log(`[BACKUP SAVED] ${backupPath}`);

    for (const target of targets) {
      const upd = await client.query(
        'UPDATE app_session SET value = $2, updated_at = CURRENT_TIMESTAMP WHERE key = $1 AND value = $3',
        [target.key, target.nextValue, target.originalValue]
      );
      if (upd.rowCount !== 1) {
        throw new Error(`Optimistic concurrency conflict on key='${target.key}' (rowCount=${upd.rowCount}). Rolling back.`);
      }
    }

    await client.query('COMMIT');

    const verifyRes = await client.query(
      'SELECT key, value FROM app_session WHERE key = ANY($1::text[]) ORDER BY key',
      [TARGET_KEYS]
    );
    let totalRemaining = 0;
    for (const row of verifyRes.rows) {
      const rem = countRemainingInTransformedFields(row.key, row.value);
      totalRemaining += rem;
      console.log(`[VERIFY] ${row.key}: remaining_in_target_fields=${rem}`);
    }
    if (totalRemaining !== 0) {
      throw new Error(`Post-apply verification failed: ${totalRemaining} typo occurrence(s) remain.`);
    }
    console.log(`[APPLY COMPLETE] Updated ${targets.length} row(s), 0 remaining occurrences (userAnswer untouched).`);
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rbErr) {
      console.warn('[ROLLBACK WARN]', rbErr?.message || rbErr);
    }
    console.error('[FAIL]', err?.message || err);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main();
