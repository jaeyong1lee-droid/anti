import express from 'express';
import { dbQuery, isPostgres } from '../database.js';
import { saveSessionValue } from '../services/aiService.js';
import { sanitizeMultipleChoiceAnswer } from '../utils/quizJsonUtils.js';
import { collectTopicSessionKeysToDelete, deleteKeysInChunks } from '../utils/sessionKeyUtils.js';

const router = express.Router();

// Throttled non-blocking TTL pruning for stale review sessions (>60 days old, key/updated_at index only)
const REVIEW_PRUNE_INTERVAL_MS = 6 * 60 * 60 * 1000;
let lastReviewPruneAt = 0;
let reviewPruneInFlight = null;

function maybePruneExpiredReviewSessions() {
  const now = Date.now();
  if (reviewPruneInFlight || (lastReviewPruneAt > 0 && now - lastReviewPruneAt < REVIEW_PRUNE_INTERVAL_MS)) {
    return;
  }
  lastReviewPruneAt = now;
  const cutoff = isPostgres ? `NOW() - INTERVAL '60 days'` : `datetime('now', '-60 days')`;
  reviewPruneInFlight = dbQuery
    .run(
      `DELETE FROM app_session
       WHERE (key LIKE 'review_questions_topic_%' OR key LIKE 'review_questions_schedule_%')
       AND updated_at < ${cutoff}`
    )
    .then((result) => {
      if (result && result.changes > 0) {
        console.log(`[Session Cleanup] Deleted ${result.changes} stale review session keys (>60 days old).`);
      }
    })
    .catch((err) => {
      console.warn('[Session Cleanup] Prune failed:', err?.message || err);
    })
    .finally(() => {
      reviewPruneInFlight = null;
    });
}

// GET /api/session/review -> Get saved review session state
router.get('/session/review', async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const rawTopicId = req.query.topicId;
    let targetTopicId = String(rawTopicId || '');
    if (targetTopicId.startsWith('mixed_') && targetTopicId.includes('_sess_')) {
      targetTopicId = targetTopicId.split('_sess_')[0];
    }

    if (!rawTopicId) {
      return res.status(400).json({ error: 'topicId가 누락되었습니다.' });
    }

    if (targetTopicId && targetTopicId.startsWith('mixed_')) {
      let rawSid = String(req.query.sessionId || `sess_${targetTopicId}`);
      let cleanSid = rawSid;
      if (cleanSid.startsWith('sess_')) cleanSid = cleanSid.substring(5);

      const key = `review_questions_topic_${targetTopicId}_sess_${cleanSid}`;
      const legacyKey = `review_questions_topic_${targetTopicId}_sess_${rawSid}`;

      let row = await dbQuery.get('SELECT value FROM app_session WHERE key = ? OR key = ?', [key, legacyKey]);
      let actualKey = row ? (row.key || key) : key;

      if (!row) {
        const topicPattern = `review_questions_topic_${targetTopicId}%`;
        const topicSessionRow = await dbQuery.get(
          'SELECT key, value FROM app_session WHERE key LIKE ? AND key NOT LIKE ? ORDER BY updated_at DESC LIMIT 1',
          [topicPattern, '%_q']
        );
        if (topicSessionRow) {
          row = topicSessionRow;
          actualKey = topicSessionRow.key;
        }
      }

      if (row && row.value) {
        let data = JSON.parse(row.value);
        // Merge questions from separate _q key when using new split-storage format
        if (data && !Array.isArray(data) && (!data.questions || data.questions.length === 0)) {
          const qRow = await dbQuery.get('SELECT value FROM app_session WHERE key = ? OR key = ? OR key = ?', [
            `${actualKey}_q`,
            `${key}_q`,
            `${legacyKey}_q`
          ]);
          if (qRow && qRow.value) data.questions = JSON.parse(qRow.value);
        }
        if (Array.isArray(data.questions)) {
          
        }
        return res.json({ success: true, data });
      }
      return res.json({ success: true, data: null });
    }

    const rawSid = String(req.query.sessionId || '').trim();
    let cleanSid = rawSid;
    if (cleanSid.startsWith('sess_')) cleanSid = cleanSid.substring(5);

    const hasValidSchedule = req.query.scheduleId && String(req.query.scheduleId) !== '9999' && String(req.query.scheduleId) !== 'null';
    let row = null;
    let actualKey = null;

    if (hasValidSchedule) {
      const schedId = req.query.scheduleId;
      // 1. Exact canonical schedule key: review_questions_schedule_{schedId}
      row = await dbQuery.get('SELECT key, value FROM app_session WHERE key = ?', [`review_questions_schedule_${schedId}`]);
      if (row) actualKey = row.key;

      // 2. Exact match with cleanSid if provided: review_questions_schedule_{schedId}_sess_{cleanSid}
      if (!row && cleanSid) {
        row = await dbQuery.get('SELECT key, value FROM app_session WHERE key = ? OR key = ?', [
          `review_questions_schedule_${schedId}_sess_${cleanSid}`,
          `review_questions_schedule_${schedId}_sess_${rawSid}`
        ]);
        if (row) actualKey = row.key;
      }

      // 3. Fallback to topic canonical key if schedule row not present
      if (!row && targetTopicId) {
        row = await dbQuery.get('SELECT key, value FROM app_session WHERE key = ?', [`review_questions_topic_${targetTopicId}`]);
        if (row) actualKey = row.key;
      }

      // 4. Fallback to existing questions key (_q) to prevent redundant AI regeneration
      if (!row) {
        const qRow = await dbQuery.get('SELECT key, value FROM app_session WHERE key = ? OR key = ?', [
          `review_questions_schedule_${schedId}_q`,
          `review_questions_schedule_${schedId}_sess_${cleanSid}_q`
        ]);
        if (qRow && qRow.value) {
          row = {
            key: `review_questions_schedule_${schedId}`,
            value: JSON.stringify({
              sessionId: cleanSid ? `sess_${cleanSid}` : '',
              questions: JSON.parse(qRow.value),
              selectedAnswers: {},
              revealedQuestions: {},
              tableAnswers: {},
              tableGradingResults: {},
              tutorAnswers: {},
              tutorInputText: {},
              chatHistory: [],
              savedQuizScroll: 0
            })
          };
          actualKey = row.key;
        }
      }
    } else {
      // Free practice or no schedule
      if (cleanSid) {
        row = await dbQuery.get('SELECT key, value FROM app_session WHERE key = ? OR key = ?', [
          `review_questions_topic_${targetTopicId}_sess_${cleanSid}`,
          `review_questions_topic_${targetTopicId}_sess_${rawSid}`
        ]);
        if (row) actualKey = row.key;
      }
      if (!row) {
        row = await dbQuery.get('SELECT key, value FROM app_session WHERE key = ?', [`review_questions_topic_${targetTopicId}`]);
        if (row) actualKey = row.key;
      }
    }

    if (row && row.value) {
      let data = JSON.parse(row.value);
      if (data) {
        // Merge questions from separate _q key when using new split-storage format
        if (!Array.isArray(data) && (!data.questions || data.questions.length === 0)) {
          const questionsKey = `${actualKey}_q`;
          const qRow = await dbQuery.get('SELECT value FROM app_session WHERE key = ?', [questionsKey]);
          if (qRow && qRow.value) data.questions = JSON.parse(qRow.value);
        }
        // Backward compat: very old format stored just a bare questions array
        if (Array.isArray(data)) {
          data = {
            sessionId: cleanSid ? `sess_${cleanSid}` : '',
            questions: data,
            selectedAnswers: {},
            revealedQuestions: {},
            tableAnswers: {},
            tableGradingResults: {},
            tutorAnswers: {},
            tutorInputText: {},
            chatHistory: [],
            savedQuizScroll: 0
          };
        }

        // [삭제 완료]: 과거 AI 환각 방어용 땜질 코드(isQuestionMismatched 및 강제 삭제 로직)를 완전히 제거하여 과잉 방어(False Positive) 버그 원천 차단.
        
        if (Array.isArray(data.questions)) {
          data.questions = data.questions.map(q => sanitizeMultipleChoiceAnswer(q));
        }
      }
      res.json({ success: true, data });
    } else {
      res.json({ success: false, error: '세션 정보가 없습니다.' });
    }
  } catch (err) {
    console.error('GET /api/session/review error:', err);
    res.status(500).json({ error: err.message });
  }
});


// POST /api/session/review -> Save review session state
router.post('/session/review', async (req, res) => {
  try {
    const { topicId, sessionId, questions, selectedAnswers, revealedQuestions, tableAnswers, tableGradingResults, tutorAnswers, tutorInputText, chatHistory, savedQuizScroll } = req.body;
    let targetTopicId = String(topicId || '');
    if (targetTopicId.startsWith('mixed_') && targetTopicId.includes('_sess_')) {
      targetTopicId = targetTopicId.split('_sess_')[0];
    }

    if (!topicId) {
      return res.status(400).json({ error: '필수 인자가 누락되었습니다.' });
    }

    if (targetTopicId && targetTopicId.startsWith('mixed_')) {
      let rawSid = String(sessionId || `sess_${targetTopicId}`);
      let cleanSid = rawSid;
      if (cleanSid.startsWith('sess_')) cleanSid = cleanSid.substring(5);

      const key = `review_questions_topic_${targetTopicId}_sess_${cleanSid}`;
      const questionsKey = `${key}_q`;

      // Merge with existing state for missing fields
      let existingData = {};
      try {
        const existingRow = await dbQuery.get('SELECT value FROM app_session WHERE key = ? OR key = ?', [
          key,
          `review_questions_topic_${targetTopicId}_sess_${rawSid}`
        ]);
        if (existingRow && existingRow.value) existingData = JSON.parse(existingRow.value);
      } catch (e) {
        console.warn('[POST /session/review] existing session parse warning:', e?.message || e);
      }

      // Save questions separately — saveSessionValue skips write if unchanged (same-value optimization)
      if (questions && Array.isArray(questions) && questions.length > 0) {
                await saveSessionValue(questionsKey, JSON.stringify(questions));
      }

      const mergeStateField = (inc, ext) => {
        if (inc === undefined || inc === null) return ext || {};
        if (typeof inc === 'object' && !Array.isArray(inc)) {
          const incObj = inc || {};
          const extObj = ext || {};
          const incKeys = Object.keys(incObj);
          const extKeys = Object.keys(extObj);
          if (incKeys.length === 0 && extKeys.length > 0) return extObj;
          const merged = { ...extObj, ...incObj };
          for (const k of extKeys) {
            if (extObj[k] !== undefined && extObj[k] !== '' && (incObj[k] === undefined || incObj[k] === '')) {
              merged[k] = extObj[k];
            }
          }
          return merged;
        }
        return inc !== undefined ? inc : ext;
      };

      // Save lightweight state object (no questions array — reduces autosave payload by ~80%)
      const value = JSON.stringify({
        sessionId: sessionId || existingData.sessionId || '',
        selectedAnswers: mergeStateField(selectedAnswers, existingData.selectedAnswers),
        revealedQuestions: mergeStateField(revealedQuestions, existingData.revealedQuestions),
        tableAnswers: mergeStateField(tableAnswers, existingData.tableAnswers),
        tableGradingResults: mergeStateField(tableGradingResults, existingData.tableGradingResults),
        tutorAnswers: mergeStateField(tutorAnswers, existingData.tutorAnswers),
        tutorInputText: mergeStateField(tutorInputText, existingData.tutorInputText),
        chatHistory: chatHistory !== undefined ? chatHistory : (existingData.chatHistory || []),
        savedQuizScroll: savedQuizScroll !== undefined ? savedQuizScroll : (existingData.savedQuizScroll || 0)
      });
      await saveSessionValue(key, value);
      return res.json({ success: true, message: 'Mixed session stored.' });
    }

    const rawSid = String(sessionId || '').trim();
    let cleanSid = rawSid;
    if (cleanSid.startsWith('sess_')) cleanSid = cleanSid.substring(5);

    const hasValidSchedule = req.body.scheduleId && String(req.body.scheduleId) !== '9999' && String(req.body.scheduleId) !== 'null';
    
    // Canonical key
    const key = hasValidSchedule
      ? `review_questions_schedule_${req.body.scheduleId}`
      : (cleanSid ? `review_questions_topic_${targetTopicId}_sess_${cleanSid}` : `review_questions_topic_${targetTopicId}`);
    const questionsKey = `${key}_q`;

    // Merge with existing state for missing fields
    let existingData2 = {};
    try {
      let existingRow2 = await dbQuery.get('SELECT value FROM app_session WHERE key = ?', [key]);
      if (!existingRow2 && hasValidSchedule && cleanSid) {
        existingRow2 = await dbQuery.get('SELECT value FROM app_session WHERE key = ?', [`review_questions_schedule_${req.body.scheduleId}_sess_${cleanSid}`]);
      }
      if (existingRow2 && existingRow2.value) existingData2 = JSON.parse(existingRow2.value);
    } catch (e) {
        console.warn('[POST /session/review] existing session parse warning:', e?.message || e);
      }

    // Save questions separately — saveSessionValue skips write if unchanged (same-value optimization)
    // This is the key optimization: questions (~40-100KB) are only written when they actually change
    if (questions && Array.isArray(questions) && questions.length > 0) {
      await saveSessionValue(questionsKey, JSON.stringify(questions));
      if (hasValidSchedule && cleanSid) {
        await saveSessionValue(`review_questions_schedule_${req.body.scheduleId}_sess_${cleanSid}_q`, JSON.stringify(questions));
      }
    }

    const mergeStateField2 = (inc, ext) => {
      if (inc === undefined || inc === null) return ext || {};
      if (typeof inc === 'object' && !Array.isArray(inc)) {
        const incObj = inc || {};
        const extObj = ext || {};
        const incKeys = Object.keys(incObj);
        const extKeys = Object.keys(extObj);
        if (incKeys.length === 0 && extKeys.length > 0) return extObj;
        const merged = { ...extObj, ...incObj };
        for (const k of extKeys) {
          if (extObj[k] !== undefined && extObj[k] !== '' && (incObj[k] === undefined || incObj[k] === '')) {
            merged[k] = extObj[k];
          }
        }
        return merged;
      }
      return inc !== undefined ? inc : ext;
    };

    // Save lightweight state object (no questions array — reduces autosave payload by ~80%)
    const value = JSON.stringify({
      sessionId: cleanSid ? `sess_${cleanSid}` : (existingData2.sessionId || ''),
      selectedAnswers: mergeStateField2(selectedAnswers, existingData2.selectedAnswers),
      revealedQuestions: mergeStateField2(revealedQuestions, existingData2.revealedQuestions),
      tableAnswers: mergeStateField2(tableAnswers, existingData2.tableAnswers),
      tableGradingResults: mergeStateField2(tableGradingResults, existingData2.tableGradingResults),
      tutorAnswers: mergeStateField2(tutorAnswers, existingData2.tutorAnswers),
      tutorInputText: mergeStateField2(tutorInputText, existingData2.tutorInputText),
      chatHistory: chatHistory !== undefined ? chatHistory : (existingData2.chatHistory || []),
      savedQuizScroll: savedQuizScroll !== undefined ? savedQuizScroll : (existingData2.savedQuizScroll || 0)
    });

    await saveSessionValue(key, value);
    if (hasValidSchedule && cleanSid) {
      await saveSessionValue(`review_questions_schedule_${req.body.scheduleId}_sess_${cleanSid}`, value);
    }
    maybePruneExpiredReviewSessions();
    res.json({ success: true, ok: true });
  } catch (err) {
    console.error('POST /api/session/review error:', err);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/session/review/topic/:id -> Delete a review session
router.delete('/session/review/topic/:id', async (req, res) => {
  try {
    const topicId = req.params.id;
    const targetTopicId = String(topicId || '');

    if (targetTopicId && targetTopicId.startsWith('mixed_')) {
      const candidates = await dbQuery.all(
        "SELECT key FROM app_session WHERE key LIKE 'review_questions_topic_%'"
      );
      const prefix = `review_questions_topic_${targetTopicId}`;
      const mixedKeys = (candidates || [])
        .map((r) => r?.key)
        .filter((k) => k && (k === prefix || k.startsWith(`${prefix}_`)));
      await deleteKeysInChunks(dbQuery, mixedKeys);
      return res.json({ ok: true });
    }

    const keysToDelete = await collectTopicSessionKeysToDelete(dbQuery, targetTopicId);
    await deleteKeysInChunks(dbQuery, keysToDelete);

    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/session/review/topic error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/session/completed-review/:scheduleId -> Get completed review state
// POST /api/session/completed-review/:scheduleId -> Update completed review state after re-evaluation
router.post('/session/completed-review/:scheduleId', async (req, res) => {
  const scheduleId = req.params.scheduleId;
  const { questions, tableGradingResults } = req.body;
  try {
    const key = `completed_review_schedule_${scheduleId}`;
    const row = await dbQuery.get('SELECT value FROM app_session WHERE key = ?', [key]);
    if (row && row.value) {
      const data = JSON.parse(row.value);
      if (questions && Array.isArray(questions)) {
        data.questions = questions;
      }
      if (tableGradingResults) {
        data.tableGradingResults = { ...(data.tableGradingResults || {}), ...tableGradingResults };
      }
      await saveSessionValue(key, JSON.stringify(data));
      res.json({ success: true });
    } else {
      res.status(404).json({ success: false, error: '세션을 찾을 수 없습니다.' });
    }
  } catch (err) {
    console.error('POST /api/session/completed-review error:', err);
    res.status(500).json({ error: err.message });
  }
});

router.get('/session/completed-review/:scheduleId', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  const scheduleId = req.params.scheduleId;
  try {
    const row = await dbQuery.get(
      'SELECT value FROM app_session WHERE key = ?',
      [`completed_review_schedule_${scheduleId}`]
    );
    if (row && row.value) {
      const data = JSON.parse(row.value);
      if (data && Array.isArray(data.questions)) {
        
      }
      res.json({ success: true, data });
    } else {
      res.json({ success: false, error: '해당 복습의 저장된 풀이 기록이 없습니다.' });
    }
  } catch (err) {
    console.error('GET /api/session/completed-review error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/session/last-active-review -> Get last active review session metadata
router.get('/session/last-active-review', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  try {
    const rows = await dbQuery.all(
      `SELECT key FROM app_session 
       WHERE (key LIKE 'review_questions_schedule_%' 
          OR key LIKE 'review_questions_topic_%' 
          OR key LIKE 'completed_review_schedule_%')
         AND key NOT LIKE '%_q'
       ORDER BY updated_at DESC LIMIT 20`
    );

    for (const row of rows) {
      const key = row.key;
      if (key.startsWith('completed_review_schedule_') || key.startsWith('review_questions_schedule_')) {
        const isCompleted = key.startsWith('completed_review_schedule_');
        const rawSchedId = key.replace(isCompleted ? 'completed_review_schedule_' : 'review_questions_schedule_', '');
        
        if (rawSchedId.startsWith('mixed_')) {
          return res.json({
            success: true,
            lastActive: {
              topicId: rawSchedId.includes('_sess_') ? rawSchedId.split('_sess_')[0] : (rawSchedId.startsWith('mixed_schedule_') ? `mixed_${rawSchedId.replace('mixed_schedule_', '')}` : rawSchedId),
              title: '오늘의 필수 믹스복습 (11제 1세트)',
              keywords: '',
              pdfName: 'mixed.html',
              mode: isCompleted ? 'completed' : 'ai',
              scheduleId: rawSchedId,
              reviewRound: 'MIX',
              isReadOnly: isCompleted,
              isBonus: false,
              category: '믹스'
            }
          });
        }

        const scheduleId = parseInt(rawSchedId, 10);
        if (!isNaN(scheduleId) && scheduleId > 0) {
          const sched = await dbQuery.get(
            `SELECT s.id, s.topic_id, s.review_round, t.title, t.keywords, t.pdf_name, t.category 
             FROM schedules s 
             JOIN topics t ON s.topic_id = t.id 
             WHERE s.id = ?`,
            [scheduleId]
          );
          if (sched) {
            return res.json({
              success: true,
              lastActive: {
                topicId: sched.topic_id,
                title: sched.title,
                keywords: sched.keywords || '',
                pdfName: sched.pdf_name || '',
                mode: isCompleted ? 'completed' : 'ai',
                scheduleId: sched.id,
                reviewRound: sched.review_round,
                isReadOnly: isCompleted,
                isBonus: sched.review_round === 99,
                category: sched.category || '일반'
              }
            });
          }
        }
      } else if (key.startsWith('review_questions_topic_')) {
        let topicIdRaw = key.replace('review_questions_topic_', '');
        if (topicIdRaw.includes('_sess_')) {
          topicIdRaw = topicIdRaw.split('_sess_')[0];
        }
        if (topicIdRaw.startsWith('mixed_')) {
          return res.json({
            success: true,
            lastActive: {
              topicId: topicIdRaw,
              title: '오늘의 필수 믹스복습 (11제 1세트)',
              keywords: '',
              pdfName: 'mixed.html',
              mode: 'ai',
              scheduleId: `mixed_schedule_${topicIdRaw.replace('mixed_', '')}`,
              reviewRound: 'MIX',
              isReadOnly: false,
              isBonus: false,
              category: '믹스'
            }
          });
        }
        const topicId = parseInt(topicIdRaw, 10);
        if (!isNaN(topicId) && topicId > 0) {
          const topicObj = await dbQuery.get(`SELECT id, title, keywords, pdf_name, category FROM topics WHERE id = ?`, [topicId]);
          if (topicObj) {
            const sched = await dbQuery.get(`SELECT id, review_round FROM schedules WHERE topic_id = ? AND status = 'pending' LIMIT 1`, [topicId]);
            return res.json({
              success: true,
              lastActive: {
                topicId: topicObj.id,
                title: topicObj.title,
                keywords: topicObj.keywords || '',
                pdfName: topicObj.pdf_name || '',
                mode: 'ai',
                scheduleId: sched ? sched.id : null,
                reviewRound: sched ? sched.review_round : null,
                isReadOnly: false,
                isBonus: sched ? sched.review_round === 99 : false,
                category: topicObj.category || '일반'
              }
            });
          }
        }
      }
    }
    return res.json({ success: true, lastActive: null });
  } catch (err) {
    console.error('GET /api/session/last-active-review error:', err);
    return res.status(500).json({ error: err.message });
  }
});

export default router;
