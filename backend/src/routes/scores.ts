import express from 'express';
import { db } from '../db/database';
import { authenticateToken, requireAdmin, requireJudge } from '../middleware/auth';
import { participants, assignedJudge, completeScores } from '../lib/competition';
import { logAction } from '../middleware/audit';
const router = express.Router();
router.use(authenticateToken);
router.get('/event/:eventId/judge', requireJudge, (req: any,res) => {
  const judge = assignedJudge(req.user.id,req.params.eventId);
  if (!judge) return res.status(403).json({error:'Not assigned to this event'});
  res.json(participants(req.params.eventId).map(p => ({...p,...(db.prepare('SELECT score, remarks, submitted FROM scores WHERE event_id = ? AND student_id = ? AND judge_id = ?').get(req.params.eventId,p.student_id,judge.id) as any)})));
});
function save(req: any,res: any, rows: any) {
  const eventId = req.params.eventId;
  const judge = assignedJudge(req.user.id,eventId);
  if (!judge) return res.status(403).json({error:'Not assigned to this event'});
  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId) as any;
  if (!event || event.results_finalized || event.status === 'cancelled') return res.status(409).json({error:'Event is closed'});
  if (db.prepare('SELECT 1 FROM scores WHERE event_id = ? AND judge_id = ? AND submitted = 1').get(eventId,judge.id)) return res.status(409).json({error:'Submitted scores are locked'});
  if (!Array.isArray(rows) || !rows.length || new Set(rows.map((r:any)=>r.student_id)).size !== rows.length) return res.status(400).json({error:'Supply unique participant scores'});
  const eligible = new Set(participants(eventId).map(p=>p.student_id));
  for(const row of rows) {
    if (!eligible.has(row.student_id) || (row.score !== null && (typeof row.score !== 'number' || !Number.isFinite(row.score) || row.score < 0 || row.score > 100)) || (row.remarks != null && (typeof row.remarks !== 'string' || row.remarks.length > 2000))) return res.status(400).json({error:'Invalid participant, score (0–100), or remarks'});
  }
  db.transaction(()=>{for(const row of rows) db.prepare(`INSERT INTO scores(event_id,student_id,judge_id,score,remarks,submitted) VALUES(?,?,?,?,?,0) ON CONFLICT(event_id,student_id,judge_id) DO UPDATE SET score=excluded.score, remarks=excluded.remarks`).run(eventId,row.student_id,judge.id,row.score,row.remarks || '');})();
  res.json({success:true});
}
router.put('/event/:eventId/judge',requireJudge,(req:any,res)=>save(req,res,req.body.scores));
router.put('/event/:eventId/student/:studentId',requireJudge,(req:any,res)=>save(req,res,[{...req.body,student_id:Number(req.params.studentId)}]));
router.post('/event/:eventId/submit', requireJudge,(req:any,res)=>{
  const judge=assignedJudge(req.user.id,req.params.eventId);
  if(!judge) return res.status(403).json({error:'Not assigned to this event'});
  const event=db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.eventId) as any;
  if(event.results_finalized || event.status === 'cancelled') return res.status(409).json({error:'Event is closed'});
  if(!completeScores(req.params.eventId,judge.id)) return res.status(400).json({error:'Save a valid score for every eligible participant first'});
  db.prepare('UPDATE scores SET submitted=1, submitted_at=CURRENT_TIMESTAMP WHERE event_id=? AND judge_id=?').run(req.params.eventId,judge.id);
  logAction(req.user.id,'SUBMIT','scores',req.params.eventId,'Judge submitted scores');
  res.json({success:true});
});
router.get('/event/:eventId/judge-status',requireAdmin,(req:any,res)=>{
  const people=participants(req.params.eventId);
  const judges=db.prepare('SELECT j.id,j.name FROM judges j JOIN judge_assignments a ON a.judge_id=j.id WHERE a.event_id=?').all(req.params.eventId) as any[];
  res.json(judges.map(j=>{const n=people.filter(p=>db.prepare('SELECT 1 FROM scores WHERE event_id=? AND judge_id=? AND student_id=? AND submitted=1 AND score BETWEEN 0 AND 100').get(req.params.eventId,j.id,p.student_id)).length;return {judge_name:j.name,submitted_count:n,total_participants:people.length,is_all_submitted:people.length>0 && n===people.length};}));
});
router.get('/event/:eventId',(req:any,res)=>{
  if(!['admin','superadmin','judge'].includes(req.user.role)) return res.status(403).json({error:'Forbidden'});
  if(req.user.role==='judge' && !assignedJudge(req.user.id,req.params.eventId)) return res.status(403).json({error:'Not assigned'});
  res.json(participants(req.params.eventId).map(p=>{const scores=db.prepare('SELECT s.judge_id,j.name as judge_name,s.score,s.submitted FROM scores s JOIN judges j ON j.id=s.judge_id JOIN judge_assignments a ON a.judge_id=s.judge_id AND a.event_id=s.event_id WHERE s.event_id=? AND s.student_id=?').all(req.params.eventId,p.student_id) as any[];const submitted=scores.filter(s=>s.submitted && s.score!==null);return {...p,judge_scores:scores,avg_score:submitted.length?submitted.reduce((n,s)=>n+s.score,0)/submitted.length:null};}));
});
export default router;
