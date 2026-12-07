const { test, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_PATH = ':memory:';
process.env.JWT_SECRET = 'test-only-secret-that-is-at-least-thirty-two-characters';

const { app } = require('../dist/index');
const { db } = require('../dist/db/database');

const server = app.listen(0, '127.0.0.1');
after(() => {
  server.close();
  db.close();
});

async function request(path, method = 'GET', body, token) {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}

async function login(username, password) {
  const r = await request('/auth/login', 'POST', { username, password });
  assert.equal(r.status, 200, `Login failed for ${username}: ${JSON.stringify(r.data)}`);
  return r.data.token;
}

test('student deletion preserves historical data, enforces RBAC/department boundaries, cleans sessions, and updates active list', async () => {
  // Confirm foreign key enforcement stays enabled
  const fkState = db.pragma('foreign_keys', { simple: true });
  assert.equal(fkState, 1);

  const admin = await login('admin1', 'Admin@123');
  const judgeToken = await login('judge1', 'Judge@123');

  // Create two tutors: CHE and CE
  assert.equal((await request('/tutors', 'POST', { name: 'Tutor CHE', username: 'tutor_del_che', department_code: 'CHE' }, admin)).status, 201);
  assert.equal((await request('/tutors', 'POST', { name: 'Tutor CE', username: 'tutor_del_ce', department_code: 'CE' }, admin)).status, 201);
  const tutorChe = await login('tutor_del_che', 'Tutor@123');
  const tutorCe = await login('tutor_del_ce', 'Tutor@123');

  // Create students in CHE and CE
  const s1Res = await request('/students', 'POST', {
    name: 'DEL TEST ONE', prn: 'PRNDEL1001', class_course: 'CHE', semester: 1, gender: 'male',
  }, admin);
  assert.equal(s1Res.status, 201);

  const s2Res = await request('/students', 'POST', {
    name: 'DEL TEST TWO', prn: 'PRNDEL1002', class_course: 'CE', semester: 2, gender: 'female',
  }, admin);
  assert.equal(s2Res.status, 201);

  const s3Res = await request('/students', 'POST', {
    name: 'DEL TEST THREE', prn: 'PRNDEL1003', class_course: 'CHE', semester: 1, gender: 'female',
  }, admin);
  assert.equal(s3Res.status, 201);

  const stu1Id = Number(s1Res.data.id);
  const stu2Id = Number(s2Res.data.id);
  const stu3Id = Number(s3Res.data.id);
  const stu1Token = await login(s1Res.data.username, '123');

  // Create an event, registration, score, finalized result, and certificate for Student 1
  const catId = db.prepare('SELECT id FROM categories WHERE is_active = 1 LIMIT 1').get().id;
  const evRes = await request('/events', 'POST', {
    name: 'Deletion Audit Event', category_id: catId, date: '2026-12-15', time: '10:00', venue: 'Auditorium', max_participants: 20,
    first_place_points: 10, participation_points: 2,
  }, admin);
  assert.equal(evRes.status, 201);
  const eventId = Number(evRes.data.id);

  const regRes = await request(`/registrations/event/${eventId}`, 'POST', undefined, stu1Token);
  assert.equal(regRes.status, 201);
  assert.equal((await request(`/registrations/event/${eventId}/student/${stu1Id}`, 'PUT', { approval_status: 'approved' }, admin)).status, 200);

  const judgeId = db.prepare('SELECT id FROM judges LIMIT 1').get().id;
  db.prepare('INSERT INTO judge_assignments (judge_id, event_id) VALUES (?, ?)').run(judgeId, eventId);
  db.prepare('INSERT INTO scores (event_id, student_id, judge_id, score, submitted) VALUES (?, ?, ?, 95, 1)').run(eventId, stu1Id, judgeId);
  db.prepare('INSERT INTO results (event_id, student_id, final_score, position, points_awarded, finalized) VALUES (?, ?, 95, 1, 12, 1)').run(eventId, stu1Id);
  db.prepare("UPDATE events SET results_finalized = 1, status = 'completed' WHERE id = ?").run(eventId);
  const certRes = await request('/certificates', 'POST', { studentId: stu1Id, eventId, certType: 'first' }, admin);
  assert.equal(certRes.status, 201);

  // 1. Invalid IDs & non-existent student
  assert.equal((await request('/students/not-a-number', 'DELETE', undefined, admin)).status, 400);
  assert.equal((await request('/students/0', 'DELETE', undefined, admin)).status, 400);
  assert.equal((await request('/students/999999', 'DELETE', undefined, admin)).status, 404);

  // 2. Unauthorized & role checks (unauthenticated, student, judge, cross-dept tutor)
  assert.equal((await request(`/students/${stu1Id}`, 'DELETE')).status, 401);
  assert.equal((await request(`/students/${stu2Id}`, 'DELETE', undefined, stu1Token)).status, 403);
  assert.equal((await request(`/students/${stu1Id}`, 'DELETE', undefined, stu1Token)).status, 403);
  assert.equal((await request(`/students/${stu1Id}`, 'DELETE', undefined, judgeToken)).status, 403);
  assert.equal((await request(`/students/${stu2Id}`, 'DELETE', undefined, tutorChe)).status, 403);

  // Verify Student 1 is initially in default active list
  const activeBefore = await request('/students?search=PRNDEL1001', 'GET', undefined, admin);
  assert.equal(activeBefore.status, 200);
  assert.equal(activeBefore.data.data.length, 1);

  // 3. Successful deactivation of Student 1 with full historical records
  const del1 = await request(`/students/${stu1Id}`, 'DELETE', undefined, admin);
  assert.equal(del1.status, 200);
  assert.equal(del1.data.success, true);
  assert.equal(del1.data.mode, 'deactivated');
  assert.equal(del1.data.prn, 'PRNDEL1001');
  assert.equal(del1.data.preservedRecords.eventRegistrations, 1);
  assert.equal(del1.data.preservedRecords.scores, 1);
  assert.equal(del1.data.preservedRecords.results, 1);
  assert.equal(del1.data.preservedRecords.certificates, 1);

  // Historical rows remain intact in DB
  assert.equal(db.prepare('SELECT COUNT(*) as c FROM event_registrations WHERE student_id = ?').get(stu1Id).c, 1);
  assert.equal(db.prepare('SELECT COUNT(*) as c FROM scores WHERE student_id = ?').get(stu1Id).c, 1);
  assert.equal(db.prepare('SELECT COUNT(*) as c FROM results WHERE student_id = ?').get(stu1Id).c, 1);
  assert.equal(db.prepare('SELECT COUNT(*) as c FROM certificates WHERE student_id = ?').get(stu1Id).c, 1);

  // Active sessions cleared and login rejected; old token fails
  const stu1User = db.prepare('SELECT user_id FROM students WHERE id = ?').get(stu1Id);
  assert.equal(db.prepare('SELECT COUNT(*) as c FROM sessions WHERE user_id = ?').get(stu1User.user_id).c, 0);
  assert.equal((await request('/students/me', 'GET', undefined, stu1Token)).status, 401);
  assert.equal((await request('/auth/login', 'POST', { username: s1Res.data.username, password: '123' })).status, 403);

  // Audit log recorded deactivation with name & PRN
  const audit = db.prepare("SELECT details FROM audit_logs WHERE action = 'DELETE' AND entity_type = 'students' AND entity_id = ? ORDER BY id DESC LIMIT 1").get(String(stu1Id));
  assert.ok(audit && audit.details.includes('PRNDEL1001'));

  // 4. Default active student list excludes deactivated student; inactive/all views still show it
  const activeAfter = await request('/students?search=PRNDEL1001', 'GET', undefined, admin);
  assert.equal(activeAfter.data.data.length, 0);
  const inactiveAfter = await request('/students?search=PRNDEL1001&status=inactive', 'GET', undefined, admin);
  assert.equal(inactiveAfter.data.data.length, 1);
  assert.equal(inactiveAfter.data.data[0].is_active, 0);
  const allAfter = await request('/students?search=PRNDEL1001&status=all', 'GET', undefined, admin);
  assert.equal(allAfter.data.data.length, 1);

  // 5. Repeated delete request returns clean 409 conflict without corrupting state
  const repeatDel = await request(`/students/${stu1Id}`, 'DELETE', undefined, admin);
  assert.equal(repeatDel.status, 409);
  assert.equal(repeatDel.data.alreadyInactive, true);

  // 6. Tutor can deactivate student within their own department (CHE)
  const tutorDel = await request(`/students/${stu3Id}`, 'DELETE', undefined, tutorChe);
  assert.equal(tutorDel.status, 200);
  assert.equal(tutorDel.data.success, true);

  // 7. Bulk delete handles mixed active/inactive, invalid IDs, and cross-dept tutor guards cleanly
  assert.equal((await request('/students/bulk-delete', 'POST', { studentIds: [stu2Id] }, tutorChe)).status, 403);
  assert.equal((await request('/students/bulk-delete', 'POST', { studentIds: [stu1Id] }, admin)).status, 409);
  const bulkCe = await request('/students/bulk-delete', 'POST', { studentIds: [stu2Id] }, tutorCe);
  assert.equal(bulkCe.status, 200);
  assert.equal(bulkCe.data.count, 1);
});
