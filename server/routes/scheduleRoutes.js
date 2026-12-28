import express from 'express';
import { dbQuery } from '../database.js';
import * as fileUtils from '../utils/fileUtils.js';

const router = express.Router();

// NOTE: /schedules/bonus/complete MUST be registered BEFORE /schedules/:id/complete
// POST /api/schedules/bonus/complete -> Complete a weakpoint bonus review
router.post('/schedules/bonus/complete', async (req, res) => {
  const { topicId, score, scheduleId, schedule_id } = req.body;
  const targetScheduleId = scheduleId || schedule_id;
  const today = fileUtils.getLocalDateString();
  const now = new Date().toISOString();

  if (!topicId) {
    return res.status(400).json({ error: '필수 인자 topicId가 누락되었습니다.' });
  }

  try {
    let finalScheduleId = targetScheduleId;
    if (!finalScheduleId) {
      const row = await dbQuery.get(
        `SELECT id FROM schedules WHERE topic_id = ? AND review_round = 99 AND planned_date = ? AND status = 'pending' LIMIT 1`,
        [topicId, today]
      );
      if (row) finalScheduleId = row.id;
    }

    if (!finalScheduleId) {
      const insertRes = await dbQuery.run(
        `INSERT INTO schedules (topic_id, review_round, planned_date, status, completed_at, score) 
         VALUES (?, 99, ?, 'completed', ?, ?)`,
        [topicId, today, now, score || 100]
      );
      finalScheduleId = insertRes.id;
    } else {
      await dbQuery.run(
        `UPDATE schedules SET status = 'completed', completed_at = ?, score = ? WHERE id = ?`,
        [now, score || 100, finalScheduleId]
      );
    }

    res.json({ success: true, scheduleId: finalScheduleId });
  } catch (err) {
    console.error('POST /api/schedules/bonus/complete error:', err);
    res.status(500).json({ error: err.message });
  }
});

async function scheduleNextReviewRound(topicId, currentRound, baseDate = new Date()) {
  const nextRound = currentRound + 1;
  const nextCheckSql = `SELECT * FROM schedules WHERE topic_id = ? AND review_round = ?`;
  const existingNextSchedule = await dbQuery.get(nextCheckSql, [topicId, nextRound]);
  
  let days = 0;
  if (currentRound === 1) days = 4;
  else if (currentRound === 2) days = 7;
  else if (currentRound === 3) days = 14;
  else if (currentRound === 4) days = 35;
  else if (currentRound === 5) days = 60;
  else if (currentRound >= 6) {
    days = 30 + Math.floor(Math.random() * 61); // 30 ~ 90 days
  }

  if (days > 0) {
    const nextPlannedDate = fileUtils.getLocalDateString(baseDate, days);
    if (!existingNextSchedule) {
      const insertSql = `
        INSERT INTO schedules (topic_id, review_round, planned_date, status)
        VALUES (?, ?, ?, 'pending')
      `;
      await dbQuery.run(insertSql, [topicId, nextRound, nextPlannedDate]);
      console.log(`[scheduleNextReviewRound] Auto-created review round ${nextRound} for topic ${topicId} planned on ${nextPlannedDate} (baseDate: ${baseDate})`);
    } else if (existingNextSchedule.status === 'pending') {
      const updateSql = `
        UPDATE schedules 
        SET planned_date = ? 
        WHERE id = ?
      `;
      await dbQuery.run(updateSql, [nextPlannedDate, existingNextSchedule.id]);
      console.log(`[scheduleNextReviewRound] Updated existing pending review round ${nextRound} for topic ${topicId} to planned on ${nextPlannedDate} (baseDate: ${baseDate})`);
    }
  }
}

// POST /api/schedules/:id/complete -> Complete a standard review round
router.post('/schedules/:id/complete', async (req, res) => {
  const scheduleId = req.params.id;
  const { referenceDate, topic_id, topicId, review_round, reviewRound } = req.body;
  const tId = topic_id || topicId;
  const rRound = review_round !== undefined ? review_round : reviewRound;

  try {
    let schedule = null;
    const parsedTId = tId ? parseInt(tId, 10) : null;
    const parsedRRound = rRound !== undefined ? parseInt(rRound, 10) : undefined;

    if (parsedTId && !isNaN(parsedTId) && parsedRRound !== undefined && !isNaN(parsedRRound)) {
      const checkSql = `SELECT * FROM schedules WHERE topic_id = ? AND review_round = ?`;
      schedule = await dbQuery.get(checkSql, [parsedTId, parsedRRound]);
    }
    if (!schedule && scheduleId && scheduleId !== '9999') {
      const checkSql = `SELECT * FROM schedules WHERE id = ?`;
      schedule = await dbQuery.get(checkSql, [scheduleId]);
    }

    if (!schedule) {
      return res.status(404).json({ error: '해당 복습 일정을 찾을 수 없습니다.' });
    }

    if (schedule.status === 'completed') {
      return res.status(400).json({ error: '이미 복습 완료된 일정입니다.' });
    }

    const nowTimestamp = new Date().toISOString();
    const updateSql = `
      UPDATE schedules 
      SET status = 'completed', completed_at = ? 
      WHERE id = ?
    `;
    await dbQuery.run(updateSql, [nowTimestamp, schedule.id]);

    // 이전 회차 중 미완료(pending) 건이 남아있는 경우 자동 완료 처리하여 '재복습중' 잔류 방지
    if (schedule.review_round && schedule.review_round !== 99) {
      await dbQuery.run(
        `UPDATE schedules SET status = 'completed', completed_at = ? WHERE topic_id = ? AND review_round < ? AND status = 'pending'`,
        [nowTimestamp, schedule.topic_id, schedule.review_round]
      );
    }

    // 복습 완료 시 다음 회차 자동 생성 (망각곡선 주기 기반)
    if (schedule.review_round !== 99) {
      // FIX: 망각곡선 주기는 실제 완료일자 기준
      const baseDate = new Date();
      await scheduleNextReviewRound(schedule.topic_id, schedule.review_round, baseDate);
    }

    res.json({
      message: `${schedule.review_round}회차 복습 완료 처리되었습니다.`,
      schedule_id: scheduleId,
      status: 'completed',
      completed_at: nowTimestamp
    });
  } catch (error) {
    console.error('Error completing review:', error);
    res.status(500).json({ error: '서버 오류로 복습 완료 처리에 실패했습니다.' });
  }
});

// POST /api/quiz/submit -> Submit quiz results and update schedule score
router.post('/quiz/submit', async (req, res) => {
  const { schedule_id, topic_id, review_round, reviewRound, total, correctCount, score, isPassed, isBonus, questions, selectedAnswers, revealedQuestions, tableAnswers, tableGradingResults, referenceDate, tutorAnswers, tutorInputText, chatHistory } = req.body;

  if (!schedule_id || !topic_id) {
    return res.status(400).json({ error: 'schedule_id와 topic_id는 필수입니다.' });
  }

  const isMixedReq = (typeof topic_id === 'string' && topic_id.startsWith('mixed_')) ||
                     (typeof schedule_id === 'string' && schedule_id.startsWith('mixed_'));

  const topicIdInt = parseInt(topic_id, 10);
  let scheduleIdInt = parseInt(schedule_id, 10);
  const rRound = review_round !== undefined ? review_round : reviewRound;

  if (!isMixedReq && (isNaN(topicIdInt) || isNaN(scheduleIdInt))) {
    return res.status(400).json({ error: '유효한 topic_id와 schedule_id가 아닙니다.' });
  }

  const now = new Date().toISOString();

  try {
    let targetScheduleId = isMixedReq ? schedule_id : scheduleIdInt;
    let schedule = null;

    if (isMixedReq) {
      targetScheduleId = schedule_id || `mixed_schedule_${referenceDate || 'default'}`;
      schedule = {
        id: targetScheduleId,
        topic_id: topic_id || String(targetScheduleId).replace('mixed_schedule_', 'mixed_'),
        review_round: 1,
        status: 'completed'
      };
    } else if (isBonus) {
      let existingBonus = null;
      if (scheduleIdInt && scheduleIdInt !== 9999) {
        existingBonus = await dbQuery.get('SELECT * FROM schedules WHERE id = ?', [scheduleIdInt]);
      }
      if (!existingBonus) {
        const today = fileUtils.getLocalDateString();
        existingBonus = await dbQuery.get(
          'SELECT id FROM schedules WHERE topic_id = ? AND review_round = 99 AND planned_date = ?',
          [topicIdInt, today]
        );
      }

      if (!existingBonus) {
        const today = fileUtils.getLocalDateString();
        await dbQuery.run(
          `INSERT INTO schedules (topic_id, review_round, planned_date, status) VALUES (?, 99, ?, 'pending')`,
          [topicIdInt, today]
        );
        const newlyCreated = await dbQuery.get(
          'SELECT id FROM schedules WHERE topic_id = ? AND review_round = 99 AND planned_date = ?',
          [topicIdInt, today]
        );
        targetScheduleId = newlyCreated.id;
      } else {
        targetScheduleId = existingBonus.id;
      }
    } else {
      // Prioritize standard lookup by topic_id and review_round (Absolute Standard Rule 3)
      if (topicIdInt && rRound !== undefined) {
        schedule = await dbQuery.get(
          `SELECT * FROM schedules WHERE topic_id = ? AND review_round = ?`,
          [topicIdInt, parseInt(rRound, 10)]
        );
        if (schedule) {
          targetScheduleId = schedule.id;
        }
      }

      if (!schedule && (scheduleIdInt === 9999 || !scheduleIdInt)) {
        const pendingSchedule = await dbQuery.get(
          `SELECT id FROM schedules WHERE topic_id = ? AND status = 'pending' ORDER BY review_round ASC LIMIT 1`,
          [topicIdInt]
        );
        if (pendingSchedule) {
          targetScheduleId = pendingSchedule.id;
        } else {
          const lastCompleted = await dbQuery.get(
            `SELECT id FROM schedules WHERE topic_id = ? AND (status = 'completed' OR status = 'failed') ORDER BY completed_at DESC LIMIT 1`,
            [topicIdInt]
          );
          if (lastCompleted) {
            targetScheduleId = lastCompleted.id;
          } else {
            const anySchedule = await dbQuery.get(
              `SELECT id FROM schedules WHERE topic_id = ? LIMIT 1`,
              [topicIdInt]
            );
            if (anySchedule) {
              targetScheduleId = anySchedule.id;
            }
          }
        }
      }
    }

    // 1. 해당 일정 존재 여부 확인
    if (!schedule) {
      schedule = await dbQuery.get('SELECT * FROM schedules WHERE id = ?', [targetScheduleId]);
    }
    if (!schedule) {
      return res.status(404).json({ error: '해당 복습 일정을 찾을 수 없습니다.' });
    }

    // 2. 성적 및 점수 갱신
    const scoreVal = score !== undefined ? score : null;
    const correctVal = correctCount !== undefined ? correctCount : null;
    const totalVal = total !== undefined ? total : null;

    const finalStatus = isPassed ? 'completed' : 'failed';
    if (!isMixedReq) {
      await dbQuery.run(
        `UPDATE schedules SET status = ?, completed_at = ?, score = ?, correct_count = ?, total_count = ? WHERE id = ?`,
        [finalStatus, now, scoreVal, correctVal, totalVal, targetScheduleId]
      );

      // 이전 회차 중 미완료(pending) 건이 남아있는 경우 자동 완료 처리하여 '재복습중' 잔류 방지
      if (schedule && schedule.review_round && schedule.review_round !== 99) {
        await dbQuery.run(
          `UPDATE schedules SET status = 'completed', completed_at = ? WHERE topic_id = ? AND review_round < ? AND status = 'pending'`,
          [now, schedule.topic_id, schedule.review_round]
        );
      }
    }

    // 복습 데이터 세션 보존 (완료된 복습을 다시 조회할 수 있도록 questions와 chatHistory를 포함하여 저장)
    if (questions && questions.length > 0) {
      const solvedSessionKey = `completed_review_schedule_${targetScheduleId}`;
      const solvedSessionValue = JSON.stringify({ 
        questions: questions || [],
        selectedAnswers: selectedAnswers || {}, 
        revealedQuestions: revealedQuestions || {},
        tableAnswers: tableAnswers || {},
        tableGradingResults: tableGradingResults || {},
        tutorAnswers: tutorAnswers || {},
        tutorInputText: tutorInputText || {},
        chatHistory: chatHistory || []
      });
      await dbQuery.run(
        `INSERT INTO app_session (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=CURRENT_TIMESTAMP`,
        [solvedSessionKey, solvedSessionValue]
      );

      // 보존 정책: 이전 세션 정리 (비핵심 retention 정리는 비동기 백그라운드 일괄 DELETE + 에러 로깅으로 응답 지연 차단)
      if (!isMixedReq) {
        Promise.resolve().then(async () => {
          const finishedSchedules = await dbQuery.all(
            `SELECT id FROM schedules 
             WHERE topic_id = ? AND (status = 'completed' OR status = 'failed') 
             ORDER BY completed_at DESC, id DESC`,
            [topicIdInt]
          );
          if (finishedSchedules.length > 2) {
            const oldKeys = finishedSchedules.slice(2).map(s => `completed_review_schedule_${s.id}`);
            const placeholders = oldKeys.map(() => '?').join(', ');
            await dbQuery.run(`DELETE FROM app_session WHERE key IN (${placeholders})`, oldKeys);
          }
        }).catch(policyErr => {
          console.error('[DB Session Policy Async Cleanup Error]:', policyErr.message);
        });
      }
    }

    // [Blocker-1 Fix]: 캐시 삭제 및 다음 회차 생성은 응답 반환 전 동기(Promise.all 병렬)로 완료하여 재조회 시 stale 캐시 레이스 원천 차단
    const postSubmitTasks = [
      dbQuery.run(
        "DELETE FROM app_session WHERE key = ? OR key LIKE ?",
        [`review_questions_topic_${topic_id}`, `review_questions_topic_${topic_id}_sess_%`]
      )
    ];
    if (!isMixedReq && targetScheduleId && targetScheduleId !== 9999 && targetScheduleId !== '9999') {
      postSubmitTasks.push(
        dbQuery.run(
          "DELETE FROM app_session WHERE key = ? OR key LIKE ?",
          [`review_questions_schedule_${targetScheduleId}`, `review_questions_schedule_${targetScheduleId}_sess_%`]
        )
      );
    }
    if (!isMixedReq && isPassed && !isBonus && schedule.review_round !== 99) {
      // FIX: 망각곡선 주기 복습 추천은 '참조일자(referenceDate)'가 아닌 실제 '복습 완료일자(Date.now())'를 기준으로 해야 함
      const baseDate = new Date();
      postSubmitTasks.push(scheduleNextReviewRound(topicIdInt, schedule.review_round, baseDate));
    }
    await Promise.all(postSubmitTasks);

    res.json({
      success: true,
      isPassed,
      status: isPassed ? 'completed' : 'failed',
      message: isPassed
        ? `${schedule.review_round}회차 퀴즈 통과! 복습 완료로 저장되었습니다.`
        : `${schedule.review_round}회차 퀴즈 미통과. 다음 복습 시 새 퀴즈가 제공됩니다.`
    });
  } catch (error) {
    console.error('[quiz/submit] Error:', error);
    res.status(500).json({ error: '서버 오류로 복습 완료 처리에 실패했습니다.' });
  }
});

// POST /api/schedules/:id/reset -> Reset completed review back to pending
router.post('/schedules/:id/reset', async (req, res) => {
  const scheduleId = req.params.id;
  const { topic_id, topicId, review_round, reviewRound } = req.body;
  const tId = topic_id || topicId;
  const rRound = review_round !== undefined ? review_round : reviewRound;

  try {
    let schedule = null;
    const parsedTId = tId ? parseInt(tId, 10) : null;
    const parsedRRound = rRound !== undefined ? parseInt(rRound, 10) : undefined;

    if (parsedTId && !isNaN(parsedTId) && parsedRRound !== undefined && !isNaN(parsedRRound)) {
      const checkSql = `SELECT * FROM schedules WHERE topic_id = ? AND review_round = ?`;
      schedule = await dbQuery.get(checkSql, [parsedTId, parsedRRound]);
    }
    if (!schedule && scheduleId && scheduleId !== '9999') {
      const checkSql = `SELECT * FROM schedules WHERE id = ?`;
      schedule = await dbQuery.get(checkSql, [scheduleId]);
    }

    if (!schedule) {
      return res.status(404).json({ error: '해당 복습 일정을 찾을 수 없습니다.' });
    }

    const newPlannedDate = schedule.planned_date;
    const targetStatus = schedule.status === 'practice' ? 'practice' : 'pending';

    const updateSql = `
      UPDATE schedules 
      SET status = ?, completed_at = NULL, score = NULL, correct_count = NULL, total_count = NULL
      WHERE id = ?
    `;
    await dbQuery.run(updateSql, [targetStatus, schedule.id]);

    const nextRound = schedule.review_round + 1;
    const deleteSql = `
      DELETE FROM schedules 
      WHERE topic_id = ? AND review_round = ? AND status = 'pending'
    `;
    await dbQuery.run(deleteSql, [schedule.topic_id, nextRound]);

    // 복습 취소 시, 기존 완료된 복습 세션 기록을 다시 활성 세션(Active Session)으로 복구하여 데이터 유실 방지
    try {
      const solvedSessionKey = `completed_review_schedule_${schedule.id}`;
      const completedSession = await dbQuery.get(
        'SELECT value FROM app_session WHERE key = ?',
        [solvedSessionKey]
      );
      if (completedSession && completedSession.value) {
        const data = JSON.parse(completedSession.value);
        const canonicalSid = `sess_topic_${schedule.topic_id}_round_${schedule.review_round}`;
        const activeStateKey = `review_questions_schedule_${schedule.id}`;
        const activeQuestionsKey = `${activeStateKey}_q`;

        const activeStateValue = JSON.stringify({
          sessionId: canonicalSid,
          selectedAnswers: data.selectedAnswers || {},
          revealedQuestions: data.revealedQuestions || {},
          tableAnswers: data.tableAnswers || {},
          tableGradingResults: data.tableGradingResults || {},
          tutorAnswers: data.tutorAnswers || {},
          tutorInputText: data.tutorInputText || {},
          chatHistory: data.chatHistory || []
        });

        await dbQuery.run(
          `INSERT INTO app_session (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=CURRENT_TIMESTAMP`,
          [activeStateKey, activeStateValue]
        );
        await dbQuery.run(
          `INSERT INTO app_session (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=CURRENT_TIMESTAMP`,
          [`${activeStateKey}_${canonicalSid}`, activeStateValue]
        );

        if (data.questions && data.questions.length > 0) {
          const qVal = JSON.stringify(data.questions);
          await dbQuery.run(
            `INSERT INTO app_session (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
             ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=CURRENT_TIMESTAMP`,
            [activeQuestionsKey, qVal]
          );
          await dbQuery.run(
            `INSERT INTO app_session (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
             ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=CURRENT_TIMESTAMP`,
            [`${activeStateKey}_${canonicalSid}_q`, qVal]
          );
        }

        // 복구 후 완료 상태용 세션 키는 깔끔하게 정리
        await dbQuery.run('DELETE FROM app_session WHERE key = ?', [solvedSessionKey]);
      }
    } catch (restoreErr) {
      console.warn('[Session Restore] Failed to restore active session from completed session:', restoreErr.message);
    }

    res.json({
      message: `${schedule.review_round}회차 복습이 리셋되었습니다.`,
      schedule_id: scheduleId,
      status: 'pending',
      planned_date: newPlannedDate,
      completed_at: null
    });
  } catch (error) {
    console.error('Error resetting review:', error);
    res.status(500).json({ error: '서버 오류로 복습 일정 리셋에 실패했습니다.' });
  }
});

// PUT /api/schedules/:id/score -> Manually update schedule score
router.put('/schedules/:id/score', async (req, res) => {
  const scheduleId = Number(req.params.id) || req.params.id;
  const { score, topic_id, topicId, review_round, reviewRound } = req.body;
  const tId = topic_id || topicId;
  const rRound = review_round !== undefined ? review_round : reviewRound;

  if (score === undefined || score === null || isNaN(Number(score)) || Number(score) < 0 || Number(score) > 100) {
    return res.status(400).json({ error: '점수는 0에서 100 사이의 숫자여야 합니다.' });
  }

  try {
    let schedule = null;
    const parsedTId = tId ? parseInt(tId, 10) : null;
    const parsedRRound = rRound !== undefined ? parseInt(rRound, 10) : undefined;

    if (parsedTId && !isNaN(parsedTId) && parsedRRound !== undefined && !isNaN(parsedRRound)) {
      const checkSql = `SELECT * FROM schedules WHERE topic_id = ? AND review_round = ?`;
      schedule = await dbQuery.get(checkSql, [parsedTId, parsedRRound]);
    }
    if (!schedule && scheduleId && scheduleId !== 9999) {
      const checkSql = `SELECT * FROM schedules WHERE id = ?`;
      schedule = await dbQuery.get(checkSql, [scheduleId]);
    }

    if (!schedule) {
      return res.status(404).json({ error: '해당 복습 일정을 찾을 수 없습니다.' });
    }

    if (schedule.status !== 'completed' && schedule.status !== 'failed') {
      return res.status(400).json({ error: '완료 또는 실패 상태의 일정만 점수 변경이 가능합니다.' });
    }

    const targetScore = Math.round(Number(score) * 10) / 10;
    const newStatus = targetScore >= 60 ? 'completed' : 'failed';

    const updateSql = `
      UPDATE schedules 
      SET score = ?, status = ?
      WHERE id = ?
    `;
    await dbQuery.run(updateSql, [targetScore, newStatus, schedule.id]);

    res.json({
      success: true,
      message: `${schedule.review_round}회차 복습 점수가 ${targetScore}점으로 변경되었습니다.`,
      score: targetScore,
      status: newStatus
    });
  } catch (error) {
    console.error('Error updating manual score:', error);
    res.status(500).json({ error: '서버 오류로 성적 업데이트에 실패했습니다.' });
  }
});

export default router;
