import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';

const router = express.Router();

router.get('/event/:eventId', authenticateToken, (req: any, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'superadmin' && req.user.role !== 'judge') {
    return res.status(403).json({ error: 'Forbidden' });
  }

  try {
    if (req.user.role === 'judge') {
      const judge = db.prepare('SELECT id FROM judges WHERE user_id = ?').get(req.user.id) as { id: number };
      const assign = db.prepare('SELECT 1 FROM judge_assignments WHERE judge_id = ? AND event_id = ?').get(judge?.id, req.params.eventId);
      if (!assign) return res.status(403).json({ error: 'Not assigned to this event' });
    }

    const participants = db.prepare(`
      SELECT s.id as student_id, s.name as student_name, s.chest_number
      FROM event_registrations er
      JOIN students s ON er.student_id = s.id
      WHERE er.event_id = ?
    `).all(req.params.eventId) as any[];

    const scores = db.prepare(`
      SELECT s.student_id, s.judge_id, j.name as judge_name, s.score, s.submitted
      FROM scores s
      JOIN judges j ON s.judge_id = j.id
      WHERE s.event_id = ?
    `).all(req.params.eventId) as any[];

    const result = participants.map(p => {
      const studentScores = scores.filter(s => s.student_id === p.student_id);
      const judge_scores = studentScores.map(s => ({
        judge_id: s.judge_id,
        judge_name: s.judge_name,
        score: s.score,
        submitted: !!s.submitted
      }));
      const submittedScores = judge_scores.filter(s => s.submitted && s.score != null);
      const avg_score = submittedScores.length ? submittedScores.reduce((a, b) => a + b.score, 0) / submittedScores.length : null;

      return {
        ...p,
        judge_scores,
        avg_score
      };
    });

    res.json(result);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.put('/event/:eventId/student/:studentId', authenticateToken, (req: any, res) => {
  if (req.user.role !== 'judge') return res.status(403).json({ error: 'Only judges can submit scores' });
  const { score, remarks } = req.body;

  try {
    const judge = db.prepare('SELECT id FROM judges WHERE user_id = ?').get(req.user.id) as { id: number };
    const assign = db.prepare('SELECT 1 FROM judge_assignments WHERE judge_id = ? AND event_id = ?').get(judge?.id, req.params.eventId);
    if (!assign) return res.status(403).json({ error: 'Not assigned to this event' });

    const event = db.prepare('SELECT results_finalized FROM events WHERE id = ?').get(req.params.eventId) as { results_finalized: number };
    if (event?.results_finalized) return res.status(400).json({ error: 'Results already finalized' });

    db.prepare(`
      INSERT INTO scores (event_id, student_id, judge_id, score, remarks, submitted)
      VALUES (?, ?, ?, ?, ?, 0)
      ON CONFLICT(event_id, student_id, judge_id) DO UPDATE SET score = excluded.score, remarks = excluded.remarks
    `).run(req.params.eventId, req.params.studentId, judge.id, score, remarks);
    
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/event/:eventId/submit', authenticateToken, (req: any, res) => {
  if (req.user.role !== 'judge') return res.status(403).json({ error: 'Only judges can submit scores' });

  try {
    const judge = db.prepare('SELECT id FROM judges WHERE user_id = ?').get(req.user.id) as { id: number };
    const assign = db.prepare('SELECT 1 FROM judge_assignments WHERE judge_id = ? AND event_id = ?').get(judge?.id, req.params.eventId);
    if (!assign) return res.status(403).json({ error: 'Not assigned to this event' });
    
    db.prepare('UPDATE scores SET submitted = 1, submitted_at = CURRENT_TIMESTAMP WHERE event_id = ? AND judge_id = ?')
      .run(req.params.eventId, judge.id);
    
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/event/:eventId/judge-status', authenticateToken, requireAdmin, (req: any, res) => {
  try {
    const totalParticipants = (db.prepare('SELECT COUNT(*) as c FROM event_registrations WHERE event_id = ?').get(req.params.eventId) as any).c;

    const judges = db.prepare(`
      SELECT j.id, j.name,
        (SELECT COUNT(*) FROM scores s WHERE s.event_id = ja.event_id AND s.judge_id = j.id AND s.submitted = 1) as submitted_count
      FROM judge_assignments ja
      JOIN judges j ON ja.judge_id = j.id
      WHERE ja.event_id = ?
    `).all(req.params.eventId) as any[];

    const result = judges.map(j => ({
      judge_name: j.name,
      submitted_count: j.submitted_count,
      total_participants: totalParticipants,
      is_all_submitted: j.submitted_count === totalParticipants && totalParticipants > 0
    }));

    res.json(result);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
