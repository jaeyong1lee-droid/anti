const TOPIC_KEY_RE = /^review_questions_topic_(\d+)(?:_|$)/;
const SCHEDULE_KEY_RE = /^(?:review_questions_schedule|completed_review_schedule)_(\d+)(?:_|$)/;
const REVIEW_SCHED_KEY_RE = /^review_questions_schedule_(\d+)(?:_|$)/;

/**
 * Delete an array of app_session keys in chunked IN (...) batches.
 */
export async function deleteKeysInChunks(dbQueryRef, keys, chunkSize = 500) {
  const unique = [...new Set((keys || []).filter(Boolean))];
  let totalDeleted = 0;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');
    const res = await dbQueryRef.run(
      `DELETE FROM app_session WHERE key IN (${placeholders})`,
      chunk
    );
    totalDeleted += Number(res?.changes || 0);
  }
  return totalDeleted;
}

/**
 * Collect all app_session keys belonging to a topic for DELETE /session/review/topic/:id.
 * Uses key-only PK index scans + strict JS numeric regex (immune to SQL LIKE '_' wildcard
 * matching e.g. topic_11 vs topic_110 or schedule_55 vs schedule_550).
 * Only fetches values for orphaned review_questions_schedule_<sid> keys whose sid no
 * longer exists in schedules.
 */
export async function collectTopicSessionKeysToDelete(dbQueryRef, topicId, schedIdsInput = null) {
  const targetTopicStr = String(topicId ?? '').trim();
  const targetTopicNum = Number(targetTopicStr);
  const hasNumericTopic = /^\d+$/.test(targetTopicStr) && Number.isFinite(targetTopicNum);

  let schedIds = schedIdsInput instanceof Set ? new Set(schedIdsInput) : new Set();
  if (schedIdsInput === null && hasNumericTopic) {
    const schedules = await dbQueryRef.all(
      'SELECT id FROM schedules WHERE topic_id = ?',
      [targetTopicNum]
    );
    if (Array.isArray(schedules)) {
      schedIds = new Set(schedules.map((s) => Number(s.id)));
    }
  }

  const existingScheduleRows = await dbQueryRef.all('SELECT id FROM schedules');
  const existingScheduleIds = new Set(
    Array.isArray(existingScheduleRows) ? existingScheduleRows.map((s) => Number(s.id)) : []
  );

  const candidateRows = await dbQueryRef.all(
    `SELECT key FROM app_session
     WHERE key LIKE 'review_questions_topic_%'
        OR key LIKE 'review_questions_schedule_%'
        OR key LIKE 'completed_review_schedule_%'`
  );

  const keysToDelete = [];
  const orphanScheduleKeys = [];

  for (const row of candidateRows || []) {
    const k = row?.key;
    if (!k) continue;

    // 1. Strict topic ID match (topic_11 matches _11, _11_q, _11_sess_*, NOT _110)
    const topicMatch = k.match(TOPIC_KEY_RE);
    if (topicMatch && hasNumericTopic && Number(topicMatch[1]) === targetTopicNum) {
      keysToDelete.push(k);
      continue;
    }

    // 2. Strict schedule ID match for review_questions_schedule_* and completed_review_schedule_*
    const schedMatch = k.match(SCHEDULE_KEY_RE);
    if (schedMatch) {
      const sid = Number(schedMatch[1]);
      if (schedIds.has(sid)) {
        keysToDelete.push(k);
        continue;
      }
      // 3. Only inspect values of truly orphaned review_questions_schedule_<sid> keys
      if (REVIEW_SCHED_KEY_RE.test(k) && !existingScheduleIds.has(sid)) {
        orphanScheduleKeys.push(k);
      }
    }
  }

  if (orphanScheduleKeys.length > 0) {
    for (let i = 0; i < orphanScheduleKeys.length; i += 500) {
      const chunk = orphanScheduleKeys.slice(i, i + 500);
      const placeholders = chunk.map(() => '?').join(',');
      const orphanRows = await dbQueryRef.all(
        `SELECT key, value FROM app_session WHERE key IN (${placeholders})`,
        chunk
      );
      for (const r of orphanRows || []) {
        if (!r?.value) continue;
        try {
          const parsedVal = JSON.parse(r.value);
          if (parsedVal && String(parsedVal.topicId ?? '') === targetTopicStr) {
            keysToDelete.push(r.key);
          }
        } catch (err) {
          console.warn(`[sessionKeyUtils] Skip invalid JSON for orphan key=${r.key}:`, err?.message || err);
        }
      }
    }
  }

  return [...new Set(keysToDelete)];
}

/**
 * Delete only review_questions_topic_<topicId>(?:_|$) cache keys (e.g. calc topic regeneration).
 * Strictly preserves completed_review_schedule_* and neighboring numeric IDs (topic_110).
 */
export async function deleteTopicOnlyCacheKeys(dbQueryRef, topicId) {
  const targetTopicStr = String(topicId ?? '').trim();
  const targetTopicNum = Number(targetTopicStr);
  const hasNumericTopic = /^\d+$/.test(targetTopicStr) && Number.isFinite(targetTopicNum);
  if (!hasNumericTopic) return 0;

  const candidateRows = await dbQueryRef.all(
    `SELECT key FROM app_session WHERE key LIKE 'review_questions_topic_%'`
  );
  const toDelete = [];
  for (const row of candidateRows || []) {
    const k = row?.key;
    if (!k) continue;
    const m = k.match(TOPIC_KEY_RE);
    if (m && Number(m[1]) === targetTopicNum) {
      toDelete.push(k);
    }
  }
  return deleteKeysInChunks(dbQueryRef, toDelete);
}
