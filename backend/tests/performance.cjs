const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');

process.env.DATABASE_PATH = ':memory:';
process.env.JWT_SECRET = 'test-only-secret-that-is-at-least-thirty-two-characters';

const { app } = require('../dist/index');
const { db } = require('../dist/db/database');
const { getCached, setCached, invalidateCachePrefix, clearCache } = require('../dist/lib/cache');

const server = app.listen(0, '127.0.0.1');
after(() => {
  server.close();
  db.close();
});

async function request(path, method = 'GET', body, token) {
  const start = performance.now();
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const elapsedMs = performance.now() - start;
  const text = await response.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return {
    status: response.status,
    data,
    headers: response.headers,
    bytes: Buffer.byteLength(text, 'utf8'),
    elapsedMs,
  };
}

async function login(username, password) {
  const r = await request('/auth/login', 'POST', { username, password });
  assert.equal(r.status, 200);
  return r.data.token;
}

test('database performance indexes and cache primitives', async () => {
  const idxRows = db.prepare(`
    SELECT name FROM sqlite_master
    WHERE type = 'index' AND name IN (
      'idx_events_active_status',
      'idx_event_regs_student_status',
      'idx_judge_assign_judge',
      'idx_cert_student',
      'idx_group_members_student'
    )
  `).all();
  assert.equal(idxRows.length, 5, 'All new SQLite performance indexes must exist');

  clearCache();
  setCached('demo:1', { ok: true }, 5000);
  setCached('other:1', { ok: true }, 5000);
  assert.deepEqual(getCached('demo:1'), { ok: true });
  invalidateCachePrefix('demo:');
  assert.equal(getCached('demo:1'), undefined);
  assert.deepEqual(getCached('other:1'), { ok: true });
  clearCache();
});

test('cache headers, automatic cache invalidation, optional pagination, and dataset latency', async () => {
  clearCache();
  const admin = await login('admin1', 'Admin@123');

  // Seed synthetic load: 200 students + 50 events + 300 registrations
  const depts = ['CHE', 'CE', 'ME', 'ELE', 'EEE', 'IE'];
  db.transaction(() => {
    const insUser = db.prepare(
      "INSERT INTO users (username, password_hash, role, approval_status, is_active) VALUES (?, 'x', 'student', 'approved', 1)"
    );
    const insStu = db.prepare(
      'INSERT INTO students (user_id, student_id, prn, name, chest_number, department_code, department_name, semester, gender) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const studentIds = [];
    for (let i = 1; i <= 200; i++) {
      const dept = depts[i % depts.length];
      const u = insUser.run(`perf_stu_${i}`);
      const st = insStu.run(
        u.lastInsertRowid,
        `STDPERF${i}`,
        `PRNPERF${1000 + i}`,
        `Perf Student ${i}`,
        `P${100 + i}`,
        dept,
        dept,
        (i % 6) + 1,
        i % 2 === 0 ? 'female' : 'male'
      );
      studentIds.push(Number(st.lastInsertRowid));
    }

    const catRow = db.prepare('SELECT id FROM categories WHERE is_active = 1 LIMIT 1').get();
    const insEv = db.prepare(
      "INSERT INTO events (name, category_id, date, time, venue, max_participants, group_size, status, is_active) VALUES (?, ?, '2026-12-10', '10:00', 'Main Arena', 100, 1, 'upcoming', 1)"
    );
    const eventIds = [];
    for (let i = 1; i <= 50; i++) {
      const ev = insEv.run(`Perf Event ${i}`, catRow.id);
      eventIds.push(Number(ev.lastInsertRowid));
    }

    const insReg = db.prepare(
      "INSERT OR IGNORE INTO event_registrations (student_id, event_id, status, approval_status) VALUES (?, ?, 'registered', 'approved')"
    );
    for (let i = 0; i < 300; i++) {
      insReg.run(studentIds[i % studentIds.length], eventIds[i % eventIds.length]);
    }
  })();

  // Categories caching & invalidation
  const catCold = await request('/categories', 'GET', undefined, admin);
  const catWarm = await request('/categories', 'GET', undefined, admin);
  assert.equal(catCold.status, 200);
  assert.match(catWarm.headers.get('cache-control') || '', /max-age=30/);
  assert.equal(catWarm.data.length, catCold.data.length);

  const createdCat = await request('/categories', 'POST', { name: 'Literary Perf Test', color: '#111111' }, admin);
  assert.equal(createdCat.status, 201);
  const catAfterMutation = await request('/categories', 'GET', undefined, admin);
  assert.equal(catAfterMutation.data.length, catCold.data.length + 1);

  // Sports reference caching
  const sportsRes = await request('/teams/sports', 'GET', undefined, admin);
  assert.equal(sportsRes.status, 200);
  assert.ok(Array.isArray(sportsRes.data.sports));
  assert.match(sportsRes.headers.get('cache-control') || '', /max-age=30/);

  // Department leaderboard filter & leaderboard caching + invalidation
  const deptsCold = await request('/points/departments', 'GET', undefined, admin);
  const deptsWarm = await request('/points/departments', 'GET', undefined, admin);
  assert.equal(deptsCold.status, 200);
  assert.equal(deptsWarm.status, 200);
  assert.match(deptsWarm.headers.get('cache-control') || '', /max-age=15/);
  assert.equal(deptsWarm.data.length, deptsCold.data.length);

  // Events pagination vs full list payload
  const eventsFull = await request('/events', 'GET', undefined, admin);
  const eventsPage = await request('/events?page=1&limit=10', 'GET', undefined, admin);
  assert.equal(eventsFull.status, 200);
  assert.equal(eventsPage.status, 200);
  assert.ok(Array.isArray(eventsFull.data));
  assert.equal(eventsPage.data.data.length, 10);
  assert.equal(eventsPage.data.total, eventsFull.data.length);
  assert.ok(eventsPage.bytes < eventsFull.bytes, 'Paginated payload should be smaller than full event payload');

  // Points & Reports optional pagination
  const pointsPage = await request('/points?page=2&limit=25', 'GET', undefined, admin);
  assert.equal(pointsPage.status, 200);
  assert.equal(pointsPage.data.page, 2);
  assert.equal(pointsPage.data.data.length, 25);

  const reportPerf = await request('/reports/student-performance?page=1&limit=20', 'GET', undefined, admin);
  assert.equal(reportPerf.status, 200);
  assert.equal(reportPerf.data.data.length, 20);
  assert.ok(reportPerf.data.total >= 200);

  // Dashboard consolidated queries
  const dashRes = await request('/dashboard', 'GET', undefined, admin);
  assert.equal(dashRes.status, 200);
  assert.ok(dashRes.data.totalStudents >= 200);
  assert.ok(dashRes.data.totalEvents >= 50);

  console.log('[PERF BENCHMARK]', JSON.stringify({
    eventsFullMs: Number(eventsFull.elapsedMs.toFixed(2)),
    eventsFullBytes: eventsFull.bytes,
    eventsPage10Ms: Number(eventsPage.elapsedMs.toFixed(2)),
    eventsPage10Bytes: eventsPage.bytes,
    deptsColdMs: Number(deptsCold.elapsedMs.toFixed(2)),
    deptsWarmMs: Number(deptsWarm.elapsedMs.toFixed(2)),
    categoriesColdMs: Number(catCold.elapsedMs.toFixed(2)),
    categoriesWarmMs: Number(catWarm.elapsedMs.toFixed(2)),
    reportsPage20Ms: Number(reportPerf.elapsedMs.toFixed(2)),
    dashboardMs: Number(dashRes.elapsedMs.toFixed(2)),
  }));
});
