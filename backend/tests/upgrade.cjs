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

test('department sports teams, PRN invites, tournaments, event registrations, notifications, and analytics', async () => {
  const admin = await login('admin1', 'Admin@123');
  const sa = await login('superadmin', 'Admin@123');
  const judge1 = await login('judge1', 'Judge@123');

  // Complete judge1 profile for judge endpoints
  db.prepare("UPDATE judges SET email='judge1@example.test', phone='9000000001' WHERE user_id=(SELECT id FROM users WHERE username='judge1')").run();

  // Create department tutors for CHE and CE
  const tCheRes = await request('/tutors', 'POST', {
    name: 'CHE Tutor',
    username: 'tutor_che',
    department_code: 'CHE',
  }, admin);
  assert.equal(tCheRes.status, 201);
  const tutorChe = await login('tutor_che', 'Tutor@123');

  // Create deterministic students in CHE and CE via student manager API
  const createStu = async (name, prn, dept, sem = 1) => {
    const r = await request('/students', 'POST', {
      name,
      prn,
      class_course: dept,
      semester: sem,
      gender: 'male',
    }, admin);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    return r.data;
  };

  const s1 = await createStu('CHE Captain', 'PRNCHE001', 'CHE');
  const s2 = await createStu('CHE Player Two', 'PRNCHE002', 'CHE');
  const s3 = await createStu('CHE Player Three', 'PRNCHE003', 'CHE');
  const sCe1 = await createStu('CE Captain', 'PRNCE001', 'CE');
  const sCe2 = await createStu('CE Player Two', 'PRNCE002', 'CE');
  const sMe1 = await createStu('ME Captain', 'PRNME001', 'ME');

  const tokChe1 = await login(s1.username, '123');
  const tokChe2 = await login(s2.username, '123');
  const tokChe3 = await login(s3.username, '123');
  const tokCe1 = await login(sCe1.username, '123');
  const tokMe1 = await login(sMe1.username, '123');

  // 1. Sports Teams + Department + PRN validation
  const teamCheRes = await request('/teams', 'POST', {
    name: 'CHE United',
    sport: 'Football',
    max_members: 2,
    allow_member_leave: true,
  }, tokChe1);
  assert.equal(teamCheRes.status, 201, JSON.stringify(teamCheRes.data));
  const teamCheId = teamCheRes.data.id;
  assert.equal(teamCheRes.data.department_code, 'CHE');
  assert.equal(teamCheRes.data.member_count, 1);

  // Cross-department PRN lookup and invite must be blocked
  assert.equal((await request('/teams/lookup-prn/PRNCE001', 'GET', undefined, tokChe1)).status, 403);
  assert.equal((await request(`/teams/${teamCheId}/invite`, 'POST', { prn: 'PRNCE001' }, tokChe1)).status, 403);
  assert.equal((await request('/teams/lookup-prn/!!', 'GET', undefined, tokChe1)).status, 400);

  // Tutor cannot create a team for another department
  assert.equal((await request('/teams', 'POST', {
    name: 'CE Strikers',
    sport: 'Football',
    department_code: 'CE',
    captain_prn: 'PRNCE001',
  }, tutorChe)).status, 403);

  // Captain invites PRNCHE002
  const inv1 = await request(`/teams/${teamCheId}/invite`, 'POST', { prn: 'PRNCHE002' }, tokChe1);
  assert.equal(inv1.status, 201);

  // Duplicate pending invite is rejected
  assert.equal((await request(`/teams/${teamCheId}/invite`, 'POST', { prn: 'PRNCHE002' }, tokChe1)).status, 409);

  // Student 2 sees invitation and notification
  const myInv = await request('/teams/my-invitations', 'GET', undefined, tokChe2);
  assert.equal(myInv.status, 200);
  assert.equal(myInv.data.length, 1);
  const notifs2 = await request('/notifications', 'GET', undefined, tokChe2);
  assert.equal(notifs2.status, 200);
  assert.ok(notifs2.data.unreadCount >= 1);

  // Student 2 rejects first, then gets re-invited and accepts
  assert.equal((await request(`/teams/${teamCheId}/respond`, 'POST', { action: 'reject' }, tokChe2)).status, 200);
  assert.equal((await request('/teams/my', 'GET', undefined, tokChe2)).data.length, 0);
  assert.equal((await request(`/teams/${teamCheId}/invite`, 'POST', { prn: 'PRNCHE002' }, tokChe1)).status, 201);
  assert.equal((await request(`/teams/${teamCheId}/respond`, 'POST', { action: 'accept' }, tokChe2)).status, 200);
  assert.equal((await request('/teams/my', 'GET', undefined, tokChe2)).data.length, 1);

  // Team max_members (2) now reached -> 3rd player invite fails
  assert.equal((await request(`/teams/${teamCheId}/invite`, 'POST', { prn: 'PRNCHE003' }, tokChe1)).status, 409);

  // Duplicate active sport team membership prevented (student 2 cannot create another Football team)
  assert.equal((await request('/teams', 'POST', { name: 'CHE B', sport: 'Football' }, tokChe2)).status, 409);

  // Non-captain cannot remove members
  assert.equal((await request(`/teams/${teamCheId}/members/${s1.id}`, 'DELETE', undefined, tokChe2)).status, 403);

  // Captain cannot leave directly
  assert.equal((await request(`/teams/${teamCheId}/leave`, 'POST', undefined, tokChe1)).status, 400);

  // Member leaves when allowed; then re-invited & accepted; then captain disables leave and member leave is blocked
  assert.equal((await request(`/teams/${teamCheId}/leave`, 'POST', undefined, tokChe2)).status, 200);
  assert.equal((await request(`/teams/${teamCheId}/invite`, 'POST', { prn: 'PRNCHE002' }, tokChe1)).status, 201);
  assert.equal((await request(`/teams/${teamCheId}/respond`, 'POST', { action: 'accept' }, tokChe2)).status, 200);
  assert.equal((await request(`/teams/${teamCheId}`, 'PUT', { max_members: 5, allow_member_leave: false }, tokChe1)).status, 200);
  assert.equal((await request(`/teams/${teamCheId}/leave`, 'POST', undefined, tokChe2)).status, 403);

  // Invite student 3 and remove via captain permission
  assert.equal((await request(`/teams/${teamCheId}/invite`, 'POST', { prn: 'PRNCHE003' }, tokChe1)).status, 201);
  assert.equal((await request(`/teams/${teamCheId}/respond`, 'POST', { action: 'accept' }, tokChe3)).status, 200);
  assert.equal((await request(`/teams/${teamCheId}/members/${s3.id}`, 'DELETE', undefined, tokChe1)).status, 200);

  // Create CE and ME Football teams for tournaments
  const teamCe = (await request('/teams', 'POST', { name: 'CE Titans', sport: 'Football' }, tokCe1)).data;
  const teamMe = (await request('/teams', 'POST', { name: 'ME Wolves', sport: 'Football' }, tokMe1)).data;

  // 2. Tournament Management — Knockout (3 teams with BYE handling)
  const tourneyKo = await request('/tournaments', 'POST', {
    name: 'Inter-Dept Football Cup',
    sport: 'Football',
    format: 'knockout',
    venue: 'Main Ground',
    max_teams: 8,
  }, admin);
  assert.equal(tourneyKo.status, 201);
  const koId = tourneyKo.data.id;

  // Register 3 Football teams (captain, tutor, admin)
  assert.equal((await request(`/tournaments/${koId}/teams`, 'POST', { team_id: teamCheId }, tokChe1)).status, 201);
  assert.equal((await request(`/tournaments/${koId}/teams`, 'POST', { team_id: teamCe.id }, admin)).status, 201);
  assert.equal((await request(`/tournaments/${koId}/teams`, 'POST', { team_id: teamMe.id }, admin)).status, 201);

  // Duplicate team registration blocked
  assert.equal((await request(`/tournaments/${koId}/teams`, 'POST', { team_id: teamCheId }, admin)).status, 409);

  // Wrong sport team registration blocked
  const cricketTeam = (await request('/teams', 'POST', { name: 'CE XI', sport: 'Cricket' }, tokCe1)).data;
  assert.equal((await request(`/tournaments/${koId}/teams`, 'POST', { team_id: cricketTeam.id }, admin)).status, 400);

  // Generate knockout fixtures
  const koFixtures = await request(`/tournaments/${koId}/generate-fixtures`, 'POST', undefined, admin);
  assert.equal(koFixtures.status, 201, JSON.stringify(koFixtures.data));
  const koMatches = koFixtures.data.matches;
  assert.equal(koMatches.length, 3); // 2 semi-finals (1 BYE) + 1 final
  const playableSemi = koMatches.find(m => m.round_number === 1 && m.status === 'scheduled');
  assert.ok(playableSemi, 'Expected one scheduled semi-final');

  // Schedule match & assign judge1 as official
  const judge1Row = db.prepare("SELECT id FROM judges WHERE user_id = (SELECT id FROM users WHERE username = 'judge1')").get();
  const schedRes = await request(`/tournaments/${koId}/matches/${playableSemi.id}`, 'PUT', {
    match_date: '2026-12-10',
    match_time: '15:30',
    venue: 'Pitch A',
    official_id: judge1Row.id,
  }, admin);
  assert.equal(schedRes.status, 200);

  // Assigned judge enters semi-final result
  const semiRes = await request(`/tournaments/${koId}/matches/${playableSemi.id}/result`, 'POST', {
    score_a: 2,
    score_b: 1,
  }, judge1);
  assert.equal(semiRes.status, 200);
  const finalMatch = semiRes.data.matches.find(m => m.round_name === 'Final');
  assert.ok(finalMatch.team_a_id && finalMatch.team_b_id, 'Winner and BYE team should both populate Final');

  // Knockout draw without tie-breaker rejected; with tie-breaker succeeds and crowns winner
  assert.equal((await request(`/tournaments/${koId}/matches/${finalMatch.id}/result`, 'POST', { score_a: 1, score_b: 1 }, admin)).status, 400);
  const finalDone = await request(`/tournaments/${koId}/matches/${finalMatch.id}/result`, 'POST', {
    score_a: 1,
    score_b: 1,
    winner_team_id: finalMatch.team_a_id,
  }, admin);
  assert.equal(finalDone.status, 200);
  assert.equal(finalDone.data.status, 'completed');
  assert.equal(finalDone.data.winner_team_id, finalMatch.team_a_id);

  // League tournament test (3 teams -> 3 round-robin matches + standings)
  const tourneyLg = await request('/tournaments', 'POST', {
    name: 'Football League',
    sport: 'Football',
    format: 'league',
  }, admin);
  const lgId = tourneyLg.data.id;
  await request(`/tournaments/${lgId}/teams`, 'POST', { team_id: teamCheId }, admin);
  await request(`/tournaments/${lgId}/teams`, 'POST', { team_id: teamCe.id }, admin);
  await request(`/tournaments/${lgId}/teams`, 'POST', { team_id: teamMe.id }, admin);
  const lgFix = await request(`/tournaments/${lgId}/generate-fixtures`, 'POST', undefined, admin);
  assert.equal(lgFix.status, 201);
  assert.equal(lgFix.data.matches.length, 3);

  // Play all 3 league matches (1 draw, 2 wins)
  for (let i = 0; i < lgFix.data.matches.length; i++) {
    const m = lgFix.data.matches[i];
    const body = i === 0 ? { score_a: 1, score_b: 1 } : { score_a: 3, score_b: 0 };
    const r = await request(`/tournaments/${lgId}/matches/${m.id}/result`, 'POST', body, admin);
    assert.equal(r.status, 200);
    if (i === lgFix.data.matches.length - 1) {
      assert.equal(r.data.status, 'completed');
      assert.ok(r.data.winner_team_id);
      assert.ok(r.data.standings.some(st => st.points >= 3));
    }
  }

  // 3. Normal Event Registration & Approval Workflow (QR attendance removed)
  const evRes = await request('/events', 'POST', {
    name: 'Solo Vocal Test',
    category_id: 1,
    date: '2026-12-12',
    venue: 'Auditorium',
  }, admin);
  assert.equal(evRes.status, 201);
  const evId = evRes.data.id;

  assert.equal((await request(`/registrations/event/${evId}`, 'POST', {}, tokChe1)).status, 201);
  assert.equal((await request(`/registrations/event/${evId}/student/${s1.id}`, 'PUT', { approval_status: 'approved' }, admin)).status, 200);
  const myRegs = await request('/registrations/me', 'GET', undefined, tokChe1);
  assert.equal(myRegs.status, 200);
  assert.ok(myRegs.data.some(r => r.event_id === evId && r.approval_status === 'approved'));

  // Confirm QR attendance endpoints are removed
  assert.equal((await request('/attendance/my-passes', 'GET', undefined, tokChe1)).status, 404);
  assert.equal((await request('/attendance', 'GET', undefined, admin)).status, 404);

  // 4. Notifications broadcast & mark all read
  const annRes = await request('/notifications/announce', 'POST', {
    title: 'Schedule Reminder',
    message: 'Report 30 mins early.',
    target_role: 'student',
    department_code: 'CHE',
  }, admin);
  assert.equal(annRes.status, 201);
  assert.ok(annRes.data.recipients >= 3);
  assert.equal((await request('/notifications/read-all', 'PUT', undefined, tokChe1)).status, 200);
  const nAfter = await request('/notifications', 'GET', undefined, tokChe1);
  assert.equal(nAfter.data.unreadCount, 0);

  // 5. Dashboards & Reports Analytics
  const adminDash = await request('/dashboard', 'GET', undefined, admin);
  assert.equal(adminDash.status, 200);
  assert.ok(adminDash.data.totalTournaments >= 2);
  assert.equal(adminDash.data.attendanceStats, undefined);

  const studentDash = await request('/dashboard', 'GET', undefined, tokChe1);
  assert.equal(studentDash.status, 200);
  assert.ok(studentDash.data.myTeams.length >= 1);

  const tutorDash = await request('/dashboard', 'GET', undefined, tutorChe);
  assert.equal(tutorDash.status, 200);
  assert.equal(tutorDash.data.departmentCode, 'CHE');
  assert.equal(tutorDash.data.attendanceCount, undefined);

  const judgeDash = await request('/dashboard', 'GET', undefined, judge1);
  assert.equal(judgeDash.status, 200);
  assert.ok(typeof judgeDash.data.totalEvents === 'number');
  assert.ok(judgeDash.data.assignedMatches.length >= 1);

  for (const rep of ['department-participation', 'team-stats', 'tournament-results', 'student-performance', 'points']) {
    const r = await request(`/reports/${rep}`, 'GET', undefined, admin);
    assert.equal(r.status, 200, `Report ${rep} failed`);
    assert.ok(Array.isArray(r.data));
  }
  assert.equal((await request('/reports/attendance', 'GET', undefined, admin)).status, 404);

  // Superadmin settings & database permissions check (in-memory backup appropriately rejects :memory:)
  const bkp = await request('/settings/backup', 'POST', {}, sa);
  assert.equal(bkp.status, 500);
});

test('PDF and Excel export engines generate valid output', async () => {
  const ExcelJS = require('../../frontend/node_modules/exceljs');
  const { jsPDF } = require('../../frontend/node_modules/jspdf');

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Team Stats');
  ws.addRow(['Team', 'Sport', 'Wins']);
  ws.addRow(['CHE United', 'Football', 2]);
  const xlsxBuf = await wb.xlsx.writeBuffer();
  assert.ok(xlsxBuf.byteLength > 100);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.text('Sports & Arts Report', 14, 14);
  const pdfOut = doc.output('arraybuffer');
  assert.ok(pdfOut.byteLength > 200);
});
