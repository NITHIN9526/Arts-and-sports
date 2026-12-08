const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { prepareTestDatabase } = require('./helpers/pg_setup.cjs');

let server;
let closeDB;

after(async () => {
  if (server) server.close();
  if (closeDB) await closeDB();
});

test('admin-only event registration approval workflow end-to-end', async () => {
  await prepareTestDatabase('reg_approval');
  const { app, dbReady } = require('../dist/index');
  const { pool, closeDB: close } = require('../dist/db/database');
  closeDB = close;

  await dbReady;
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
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

  const admin = await login('admin1', 'Admin@123');
  const superadmin = await login('superadmin', 'Admin@123');
  const judge = await login('judge1', 'Judge@123');

  // Seed judge contact details so requireJudge passes
  await pool.query("UPDATE judges SET email='judge1@example.test', phone='9000000001' WHERE user_id=(SELECT id FROM users WHERE username='judge1')");

  // Create a tutor user via admin API (default password: Tutor@123)
  const tutorRes = await request('/tutors', 'POST', { name: 'Tutor Test', username: 'tutor_test_che', department_code: 'CHE' }, admin);
  assert.equal(tutorRes.status, 201, JSON.stringify(tutorRes.data));
  const tutorLogin = await request('/auth/login', 'POST', { username: 'tutor_test_che', password: 'Tutor@123' });
  assert.equal(tutorLogin.status, 200, JSON.stringify(tutorLogin.data));
  assert.equal(tutorLogin.data.user.mustChangePassword, 1);
  const tutor = tutorLogin.data.token;
  const tutorPasswordChange = await request('/auth/change-password', 'POST', {
    currentPassword: 'Tutor@123',
    newPassword: 'TutorTest@12345',
  }, tutor);
  assert.equal(tutorPasswordChange.status, 200, JSON.stringify(tutorPasswordChange.data));

  // Find 3 distinct student users + their student IDs and PRNs
  const bcrypt = require('bcryptjs');
  const hash = bcrypt.hashSync('Student@123', 10);
  const { rows: studentRows } = await pool.query(
    `SELECT s.id AS student_id, s.prn, u.id AS user_id, u.username
     FROM students s
     JOIN users u ON u.id = s.user_id
     WHERE u.role = 'student' AND u.is_active = true
     ORDER BY s.id ASC
     LIMIT 4`
  );
  assert.ok(studentRows.length >= 3, 'Need at least 3 seeded students');
  await pool.query(`UPDATE users SET password_hash = $1 WHERE id = ANY($2::int[])`, [
    hash,
    studentRows.map((r) => r.user_id),
  ]);

  const stu1Token = await login(studentRows[0].username, 'Student@123');
  const stu2Token = await login(studentRows[1].username, 'Student@123');
  const stu3Token = await login(studentRows[2].username, 'Student@123');

  // Pick a category ID
  const { rows: catRows } = await pool.query('SELECT id FROM categories ORDER BY id ASC LIMIT 1');
  const categoryId = catRows[0].id;

  // Create an individual upcoming event with max_participants = 2
  const evCreate = await request(
    '/events',
    'POST',
    {
      name: 'Approval Workflow Test Solo',
      category_id: categoryId,
      group_size: 1,
      max_participants: 2,
      date: '2026-12-20',
      time: '10:00',
      venue: 'Auditorium',
      status: 'upcoming',
      first_place_points: 10,
      second_place_points: 7,
      third_place_points: 5,
      participation_points: 2,
    },
    admin
  );
  assert.equal(evCreate.status, 201, JSON.stringify(evCreate.data));
  const eventId = evCreate.data.id;

  // Assign judge1 to event
  const { rows: jRows } = await pool.query("SELECT id FROM judges WHERE user_id = (SELECT id FROM users WHERE username = 'judge1')");
  await pool.query('INSERT INTO judge_assignments (judge_id, event_id) VALUES ($1, $2)', [jRows[0].id, eventId]);

  // 1. Student 1 registers -> pending approval
  const reg1 = await request(`/registrations/event/${eventId}`, 'POST', {}, stu1Token);
  assert.equal(reg1.status, 201, JSON.stringify(reg1.data));
  assert.equal(reg1.data.approval_status, 'pending');

  // 2. Duplicate registration prevented with 409
  const dup1 = await request(`/registrations/event/${eventId}`, 'POST', {}, stu1Token);
  assert.equal(dup1.status, 409);

  // Student 2 also registers -> pending approval
  const reg2 = await request(`/registrations/event/${eventId}`, 'POST', {}, stu2Token);
  assert.equal(reg2.status, 201);

  // 3. Capacity check blocks student 3 when 2 active spots are held
  const capBlock = await request(`/registrations/event/${eventId}`, 'POST', {}, stu3Token);
  assert.equal(capBlock.status, 400);

  // 4. Role enforcement: Tutor, Judge, Student are blocked from admin registration approvals (403)
  assert.equal((await request('/registrations?approval_status=pending', 'GET', undefined, tutor)).status, 403);
  assert.equal(
    (await request(`/registrations/event/${eventId}/student/${studentRows[0].student_id}`, 'PUT', { approval_status: 'approved' }, tutor)).status,
    403
  );
  assert.equal(
    (await request(`/registrations/event/${eventId}/student/${studentRows[0].student_id}`, 'PUT', { approval_status: 'approved' }, judge)).status,
    403
  );
  assert.equal(
    (await request(`/registrations/event/${eventId}/student/${studentRows[0].student_id}`, 'PUT', { approval_status: 'approved' }, stu1Token)).status,
    403
  );

  // 5. Admin lists & filters pending approvals
  const pendingList = await request(`/registrations?approval_status=pending&event_id=${eventId}`, 'GET', undefined, admin);
  assert.equal(pendingList.status, 200);
  assert.equal(pendingList.data.data.length, 2);
  assert.ok(pendingList.data.pendingCount >= 2);

  // 6. Admin approves Student 1 -> approved + notification + repeated approval blocked (409)
  const app1 = await request(
    `/registrations/event/${eventId}/student/${studentRows[0].student_id}`,
    'PUT',
    { approval_status: 'approved' },
    admin
  );
  assert.equal(app1.status, 200, JSON.stringify(app1.data));
  assert.equal(app1.data.approval_status, 'approved');

  const repeatApp1 = await request(
    `/registrations/event/${eventId}/student/${studentRows[0].student_id}`,
    'PUT',
    { approval_status: 'rejected' },
    admin
  );
  assert.equal(repeatApp1.status, 409);

  // 7. Superadmin rejects Student 2 -> rejected + notification + repeated action blocked (409)
  const rej2 = await request(
    `/registrations/event/${eventId}/student/${studentRows[1].student_id}`,
    'PUT',
    { approval_status: 'rejected' },
    superadmin
  );
  assert.equal(rej2.status, 200, JSON.stringify(rej2.data));
  assert.equal(rej2.data.approval_status, 'rejected');

  const repeatRej2 = await request(
    `/registrations/event/${eventId}/student/${studentRows[1].student_id}`,
    'PUT',
    { approval_status: 'approved' },
    superadmin
  );
  assert.equal(repeatRej2.status, 409);

  // Check in-app notifications for both students
  const n1 = await request('/notifications', 'GET', undefined, stu1Token);
  assert.equal(n1.status, 200);
  const notifs1 = n1.data.data;
  assert.ok(
    notifs1.some((n) => n.type === 'registration_approved' && /approved/i.test(n.title)),
    `Missing approval notification for student 1: ${JSON.stringify(notifs1)}`
  );

  const n2 = await request('/notifications', 'GET', undefined, stu2Token);
  assert.equal(n2.status, 200);
  const notifs2 = n2.data.data;
  assert.ok(
    notifs2.some((n) => n.type === 'registration_rejected' && /rejected/i.test(n.title)),
    `Missing rejection notification for student 2: ${JSON.stringify(notifs2)}`
  );

  // 8. Rejected Student 2 cannot re-register or withdraw, AND frees spot so Student 3 can register!
  const reReg2 = await request(`/registrations/event/${eventId}`, 'POST', {}, stu2Token);
  assert.equal(reReg2.status, 409);
  const rejWithdraw2 = await request(`/registrations/event/${eventId}`, 'DELETE', undefined, stu2Token);
  assert.equal(rejWithdraw2.status, 400);

  // Dashboard count excludes rejected registration for Student 2
  const dash2 = await request('/dashboard', 'GET', undefined, stu2Token);
  assert.equal(dash2.status, 200);
  assert.equal(
    dash2.data.upcomingEvents.filter((e) => e.id === eventId && e.approval_status === 'rejected').length,
    1
  );

  // Spot freed because Student 2 was rejected -> Student 3 can now register!
  const reg3 = await request(`/registrations/event/${eventId}`, 'POST', {}, stu3Token);
  assert.equal(reg3.status, 201, JSON.stringify(reg3.data));

  // Admin approves Student 3
  const app3 = await request(
    `/registrations/event/${eventId}/student/${studentRows[2].student_id}`,
    'PUT',
    { approval_status: 'approved' },
    admin
  );
  assert.equal(app3.status, 200);

  // Event participant_count & Judge my/events count only include approved (2), NOT rejected!
  const stu1Events = await request('/events', 'GET', undefined, stu1Token);
  const targetEv = stu1Events.data.find((e) => e.id === eventId);
  assert.equal(targetEv.participant_count, 2);

  const judgeMyEvents = await request('/judges/my/events', 'GET', undefined, judge);
  assert.equal(judgeMyEvents.status, 200);
  assert.equal(judgeMyEvents.data.find((e) => e.id === eventId).participant_count, 2);

  // 9. Judge participant list excludes rejected student 2; scoring rejected student is rejected (400)
  await pool.query("UPDATE events SET status = 'completed' WHERE id = $1", [eventId]);
  const judgeParticipants = await request(`/scores/event/${eventId}/judge`, 'GET', undefined, judge);
  assert.equal(judgeParticipants.status, 200);
  assert.deepEqual(
    judgeParticipants.data.map((p) => p.student_id).sort((a, b) => a - b),
    [studentRows[0].student_id, studentRows[2].student_id].sort((a, b) => a - b)
  );
  assert.equal(
    (await request(`/scores/event/${eventId}/student/${studentRows[1].student_id}`, 'PUT', { score: 95 }, judge)).status,
    400
  );

  // Submit scores for approved students & finalize -> certificate only allowed for approved participants
  assert.equal(
    (
      await request(
        `/scores/event/${eventId}/judge`,
        'PUT',
        {
          scores: [
            { student_id: studentRows[0].student_id, score: 92, remarks: 'Great' },
            { student_id: studentRows[2].student_id, score: 85, remarks: 'Good' },
          ],
        },
        judge
      )
    ).status,
    200
  );
  assert.equal((await request(`/scores/event/${eventId}/submit`, 'POST', {}, judge)).status, 200);

  const finalized = await request(`/results/event/${eventId}/finalize`, 'POST', {}, admin);
  assert.equal(finalized.status, 200, JSON.stringify(finalized.data));
  assert.equal(finalized.data.length, 2);
  assert.ok(!finalized.data.some((r) => r.student_id === studentRows[1].student_id));

  assert.equal(
    (await request('/certificates', 'POST', { studentId: studentRows[1].student_id, eventId, certType: 'participation' }, admin)).status,
    400
  );
  assert.equal(
    (await request('/certificates', 'POST', { studentId: studentRows[0].student_id, eventId, certType: 'first' }, admin)).status,
    201
  );

  // 10. Withdrawal workflow + Group registration approval workflow remain intact
  const grpEvCreate = await request(
    '/events',
    'POST',
    {
      name: 'Approval Group Duet',
      category_id: categoryId,
      group_size: 2,
      max_participants: 4,
      date: '2026-12-22',
      time: '11:00',
      venue: 'Stage',
      status: 'upcoming',
    },
    admin
  );
  assert.equal(grpEvCreate.status, 201);
  const grpEvId = grpEvCreate.data.id;

  const grpCreate = await request(
    `/group-registrations/event/${grpEvId}`,
    'POST',
    { prns: [studentRows[1].prn], team_name: 'Team Approval' },
    stu1Token
  );
  assert.equal(grpCreate.status, 201, JSON.stringify(grpCreate.data));

  const myInvs = await request('/group-registrations/my-invitations', 'GET', undefined, stu2Token);
  assert.equal(myInvs.status, 200);
  const inv = myInvs.data.find((i) => i.event_id === grpEvId);
  assert.ok(inv, 'Student 2 should receive group invitation');

  const acceptInv = await request(`/group-registrations/${inv.group_id}/respond`, 'POST', { action: 'accept' }, stu2Token);
  assert.equal(acceptInv.status, 200);

  // Once accepted, both members are status='registered' and approval_status='pending'
  const grpPending = await request(`/registrations?event_id=${grpEvId}&approval_status=pending`, 'GET', undefined, admin);
  assert.equal(grpPending.data.data.length, 2);

  // Admin approves both members
  assert.equal(
    (await request(`/registrations/event/${grpEvId}/student/${studentRows[0].student_id}`, 'PUT', { approval_status: 'approved' }, admin)).status,
    200
  );
  assert.equal(
    (await request(`/registrations/event/${grpEvId}/student/${studentRows[1].student_id}`, 'PUT', { approval_status: 'approved' }, admin)).status,
    200
  );

  // Withdrawal request on an upcoming solo event works end-to-end
  const wEvCreate = await request(
    '/events',
    'POST',
    {
      name: 'Withdrawal Flow Solo',
      category_id: categoryId,
      group_size: 1,
      max_participants: 5,
      date: '2026-12-25',
      time: '09:00',
      venue: 'Field',
      status: 'upcoming',
    },
    admin
  );
  const wEvId = wEvCreate.data.id;
  assert.equal((await request(`/registrations/event/${wEvId}`, 'POST', {}, stu1Token)).status, 201);
  assert.equal((await request(`/registrations/event/${wEvId}`, 'DELETE', undefined, stu1Token)).status, 200);
  assert.equal(
    (await request(`/registrations/event/${wEvId}/student/${studentRows[0].student_id}`, 'PUT', { status: 'withdrawn' }, admin)).status,
    200
  );
  const nWithdraw = await request('/notifications', 'GET', undefined, stu1Token);
  const notifsW = nWithdraw.data.data;
  assert.ok(notifsW.some((n) => n.type === 'withdrawal_approved'));
});
