import { db } from '../db/database';
export function participants(eventId: any): any[] {
  return db.prepare(`SELECT st.id as student_id, st.name as student_name, st.chest_number
    FROM event_registrations er JOIN students st ON st.id = er.student_id
    JOIN users u ON u.id = st.user_id
    WHERE er.event_id = ? AND er.status IN ('registered','confirmed') AND er.approval_status = 'approved' AND u.is_active = 1
    AND (er.group_reg_id IS NULL OR EXISTS (SELECT 1 FROM group_registrations g WHERE g.id = er.group_reg_id AND g.status = 'complete'))`).all(eventId);
}
export function assignedJudge(userId: number, eventId: any): any {
  return db.prepare(`SELECT j.id FROM judges j JOIN judge_assignments a ON a.judge_id = j.id
    WHERE j.user_id = ? AND a.event_id = ? AND j.is_active = 1`).get(userId, eventId);
}
export function rankScores(rows: any[]): any[] {
  const sorted = [...rows].sort((a,b) => b.avg_score-a.avg_score || a.student_id-b.student_id);
  let position = 0;
  return sorted.map((row,i) => { if (i === 0 || row.avg_score !== sorted[i-1].avg_score) position = i+1; return {...row, position}; });
}
export function completeScores(eventId: any, judgeId?: number): boolean {
  const people = participants(eventId);
  const judges: any[] = judgeId ? [{id: judgeId}] : db.prepare('SELECT judge_id as id FROM judge_assignments WHERE event_id = ?').all(eventId);
  return people.length > 0 && judges.length > 0 && judges.every(j => people.every(p => {
    const s = db.prepare('SELECT score, submitted FROM scores WHERE event_id = ? AND judge_id = ? AND student_id = ?').get(eventId,j.id,p.student_id) as any;
    return s && typeof s.score === 'number' && Number.isFinite(s.score) && s.score >= 0 && s.score <= 100 && (judgeId !== undefined || s.submitted === 1);
  }));
}
