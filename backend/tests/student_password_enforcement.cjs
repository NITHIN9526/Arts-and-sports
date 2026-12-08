const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { prepareTestDatabase } = require('./helpers/pg_setup.cjs');

let server;
let closeDB;

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (closeDB) await closeDB();
});

test('all student accounts with temporary passwords must change them before accessing protected APIs', async () => {
  await prepareTestDatabase('student_password_enforcement');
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

  const adminLogin = await request('/auth/login', 'POST', { username: 'admin1', password: 'Admin@123' });
  assert.equal(adminLogin.status, 200, JSON.stringify(adminLogin.data));
  const adminToken = adminLogin.data.token;

  // Students created directly by an administrator receive a temporary password.
  const created = await request('/students', 'POST', {
    name: 'Password Test Student',
    prn: 'PRNPW1001',
    class_course: 'CHE',
    semester: 1,
  }, adminToken);
  assert.equal(created.status, 201, JSON.stringify(created.data));

  const directLogin = await request('/auth/login', 'POST', {
    username: created.data.username,
    password: '123',
  });
  assert.equal(directLogin.status, 200, JSON.stringify(directLogin.data));
  assert.equal(directLogin.data.user.mustChangePassword, 1);
  assert.equal((await request('/students/me', 'GET', undefined, directLogin.data.token)).status, 403);

  const directChange = await request('/auth/change-password', 'POST', {
    currentPassword: '123',
    newPassword: 'StudentFirstLogin@2026',
  }, directLogin.data.token);
  assert.equal(directChange.status, 200, JSON.stringify(directChange.data));
  assert.equal((await request('/students/me', 'GET', undefined, directLogin.data.token)).status, 200);

  // Self-registered students remain blocked until approved, then must change the temporary password.
  const registered = await request('/auth/register', 'POST', {
    name: 'Self Registered Student',
    prn: 'PRNPW1002',
    class_course: 'CHE',
    semester: 1,
  });
  assert.equal(registered.status, 201, JSON.stringify(registered.data));

  const { rows } = await pool.query('SELECT id FROM users WHERE username = $1', [registered.data.username]);
  assert.equal(rows.length, 1);
  const approval = await request(`/auth/student-approval-requests/${rows[0].id}`, 'PUT', { status: 'approved' }, adminToken);
  assert.equal(approval.status, 200, JSON.stringify(approval.data));

  const registeredLogin = await request('/auth/login', 'POST', { username: 'PRNPW1002', password: '123' });
  assert.equal(registeredLogin.status, 200, JSON.stringify(registeredLogin.data));
  assert.equal(registeredLogin.data.user.mustChangePassword, 1);
  assert.equal((await request('/students/me', 'GET', undefined, registeredLogin.data.token)).status, 403);

  const registeredChange = await request('/auth/change-password', 'POST', {
    currentPassword: '123',
    newPassword: 'StudentFirstLogin@2027',
  }, registeredLogin.data.token);
  assert.equal(registeredChange.status, 200, JSON.stringify(registeredChange.data));
  assert.equal((await request('/students/me', 'GET', undefined, registeredLogin.data.token)).status, 200);
});
