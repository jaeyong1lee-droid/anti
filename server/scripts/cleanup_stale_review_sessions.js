import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { dbQuery, isPostgres } from '../database.js';
import { healQuizQuestionObject } from '../utils/latexUtils.js';
import { sanitizeBlobToken } from '../utils/envUtils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });
sanitizeBlobToken();

async function main() {
  const cutoff = isPostgres ? `NOW() - INTERVAL '60 days'` : `datetime('now', '-60 days')`;
  const delResult = await dbQuery.run(
    `DELETE FROM app_session
     WHERE (key LIKE 'review_questions_topic_%' OR key LIKE 'review_questions_schedule_%')
     AND updated_at < ${cutoff}`
  );
  console.log(`[cleanup_stale_review_sessions] Deleted ${delResult?.changes ?? 0} stale review session key(s) (>60 days).`);

  const activeSessions = await dbQuery.all(
    `SELECT key, value FROM app_session
     WHERE key LIKE 'review_questions_%'
     AND (value LIKE '%특성 1%' OR value LIKE '%특성 2%' OR value LIKE '%A 입력%' OR value LIKE '%수치 계산%')`
  );
  let scrubbedCount = 0;
  for (const s of activeSessions) {
    if (!s.value) continue;
    try {
      let parsed = JSON.parse(s.value);
      let changed = false;
      if (Array.isArray(parsed)) {
        parsed = parsed.map((q) => healQuizQuestionObject(q));
        changed = true;
      } else if (parsed && Array.isArray(parsed.questions)) {
        parsed.questions = parsed.questions.map((q) => healQuizQuestionObject(q));
        changed = true;
      }
      if (changed) {
        await dbQuery.run(
          `UPDATE app_session SET value = ?, updated_at = CURRENT_TIMESTAMP WHERE key = ?`,
          [JSON.stringify(parsed), s.key]
        );
        scrubbedCount++;
      }
    } catch (err) {
      console.warn(`[cleanup_stale_review_sessions] Skip invalid JSON for key=${s.key}:`, err?.message || err);
    }
  }
  console.log(`[cleanup_stale_review_sessions] Healed ${scrubbedCount} session key(s).`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[cleanup_stale_review_sessions] Failed:', err.message);
    process.exit(1);
  });
