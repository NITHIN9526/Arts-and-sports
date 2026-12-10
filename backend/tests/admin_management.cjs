const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { prepareTestDatabase } = require('./helpers/pg_setup.cjs');

let server;
let closeDB;
let pool;

before(async () => {
  await prepareTestDatabase('admin_management');
  const { app, dbReady } = require('../dist/index');
  const db = require('../dist/db/database');
  closeDB = db.closeDB;
  pool = db.pool;
  await dbReady;
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
});

after(async () => {
  if (server) server.close();
  if (closeDB) await closeDB();
});

async function request(reqPath, { method = 'GET', body, token } = {}) {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api${reqPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: response.status, data };
}

async function login(username, password) {
  const res = await request('/auth/login', { method: 'POST', body: { username, password } });
  assert.equal(res.status, 200, `Login failed for ${username}: ${JSON.stringify(res.data)}`);
  return res.data;
}

function assertNoLeakedSecrets(payload, plainSecrets = []) {
  const serialized = JSON.stringify(payload);
  assert.equal(serialized.includes('password_hash'), false);
  assert.equal(serialized.includes('$2b$'), false);
  assert.equal(serialized.includes('$2a$'), false);
  for (const secret of plainSecrets) {
    assert.equal(serialized.includes(secret), false, `Response or log leaked plain-text password`);
  }
}

test('admin validation rejects password mismatch, weak passwords, duplicate usernames/emails, and role escalation', async () => {
  const sa = await login('superadmin', 'Admin@123');
  const customPw = 'ValidAdminPass#2026';

  const mismatch = await request('/admins', {
    method: 'POST',
    token: sa.token,
    body: {
      name: 'Mismatch Admin',
      username: 'mismatch_admin',
      passwordMode: 'custom',
      password: customPw,
      confirmPassword: 'DifferentAdminPass#2026',
    },
  });
  assert.equal(mismatch.status, 400);
  assert.match(mismatch.data.error, /match/i);

  const weakCases = ['short', 'alllowercase1234', 'ALLUPPERCASE1234', 'NoNumbersHereAtAll', 'Admin@123'];
  for (const weak of weakCases) {
    const res = await request('/admins', {
      method: 'POST',
      token: sa.token,
      body: {
        name: 'Weak Admin',
        username: 'weak_admin',
        passwordMode: 'custom',
        password: weak,
        confirmPassword: weak,
      },
    });
    assert.equal(res.status, 400, `Expected weak password "${weak}" to be rejected`);
  }

  const dupUsername = await request('/admins', {
    method: 'POST',
    token: sa.token,
    body: {
      name: 'Dup Admin',
      username: 'ADMIN1',
      passwordMode: 'custom',
      password: customPw,
      confirmPassword: customPw,
    },
  });
  assert.equal(dupUsername.status, 409);

  const escalate = await request('/admins', {
    method: 'POST',
    token: sa.token,
    body: {
      name: 'Escalated Admin',
      username: 'esc_admin',
      role: 'superadmin',
      passwordMode: 'custom',
      password: customPw,
      confirmPassword: customPw,
    },
  });
  assert.equal(escalate.status, 403);
});

test('superadmin can create custom-password admin, enforce max 2 active admins, edit, deactivate, and reactivate', async () => {
  const sa = await login('superadmin', 'Admin@123');
  const customPw = 'CustomAdminPass#2026';

  // Seed starts with 2 active admins (admin1, admin2), so creating a 3rd active admin fails immediately
  const initialBlocked = await request('/admins', {
    method: 'POST',
    token: sa.token,
    body: {
      name: 'Blocked Third Admin',
      username: 'admin_blocked_3',
      passwordMode: 'custom',
      password: customPw,
      confirmPassword: customPw,
    },
  });
  assert.equal(initialBlocked.status, 400);
  assert.match(initialBlocked.data.error, /2 active admins/i);

  // Deactivate seeded admin2 to free 1 active slot
  const initialList = await request('/admins', { token: sa.token });
  assert.equal(initialList.status, 200);
  const seededAdmin2 = initialList.data.find((a) => a.username === 'admin2');
  assert.ok(seededAdmin2, 'Expected seeded admin2 to exist');
  assert.equal(
    (await request(`/admins/${seededAdmin2.id}/status`, { method: 'PATCH', token: sa.token, body: { is_active: false } })).status,
    200
  );

  // Now 1 active admin remains (admin1), so creating 1 custom-password admin succeeds
  const created = await request('/admins', {
    method: 'POST',
    token: sa.token,
    body: {
      name: 'Second Admin',
      username: 'admin_custom_2',
      email: 'admin2@college.edu',
      phone: '+91 9876543210',
      passwordMode: 'custom',
      password: customPw,
      confirmPassword: customPw,
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.temporary_password, undefined, 'Manual custom password must never be echoed');
  assert.equal(created.data.must_change_password, false);
  assertNoLeakedSecrets(created.data, [customPw]);

  const { rows: userRows } = await pool.query('SELECT password_hash, role, must_change_password FROM users WHERE id = $1', [created.data.user_id]);
  assert.equal(userRows[0].role, 'admin');
  assert.equal(userRows[0].must_change_password, false);
  assert.notEqual(userRows[0].password_hash, customPw);
  assert.equal(await bcrypt.compare(customPw, userRows[0].password_hash), true);

  // Audit log must not contain plaintext password
  const { rows: auditRows } = await pool.query(
    `SELECT details FROM audit_logs WHERE entity_type = 'admins' AND entity_id = $1 ORDER BY id DESC LIMIT 1`,
    [String(created.data.id)]
  );
  assert.ok(auditRows[0]);
  assert.equal(auditRows[0].details.includes(customPw), false);

  // Login works directly with custom password and no forced password change
  const customLogin = await login('admin_custom_2', customPw);
  assert.equal(customLogin.user.role, 'admin');
  assert.equal(customLogin.user.mustChangePassword, 0);

  // Attempting to create a 3rd active admin fails (max 2 active)
  const thirdAttempt = await request('/admins', {
    method: 'POST',
    token: sa.token,
    body: { name: 'Third Admin', username: 'admin_third', passwordMode: 'temporary' },
  });
  assert.equal(thirdAttempt.status, 400);
  assert.match(thirdAttempt.data.error, /2 active admins/i);

  // Unauthorized regular admin cannot create, edit, reset password, or toggle status of admins
  assert.equal(
    (await request('/admins', { method: 'POST', token: customLogin.token, body: { name: 'X', username: 'x_unauth', passwordMode: 'temporary' } })).status,
    403
  );
  assert.equal(
    (await request(`/admins/${created.data.id}`, { method: 'PUT', token: customLogin.token, body: { name: 'Edited' } })).status,
    403
  );
  assert.equal(
    (await request(`/admins/${created.data.id}/reset-password`, { method: 'POST', token: customLogin.token, body: { passwordMode: 'temporary' } })).status,
    403
  );
  assert.equal(
    (await request(`/admins/${created.data.id}/status`, { method: 'PATCH', token: customLogin.token, body: { is_active: false } })).status,
    403
  );

  // List returns created_at and email
  const listRes = await request('/admins', { token: sa.token });
  assert.equal(listRes.status, 200);
  const found = listRes.data.find((a) => a.id === created.data.id);
  assert.ok(found);
  assert.equal(found.email, 'admin2@college.edu');
  assert.ok(found.created_at);

  // Edit admin
  const editRes = await request(`/admins/${created.data.id}`, {
    method: 'PUT',
    token: sa.token,
    body: { name: 'Second Admin Updated', username: 'admin_custom_2b', email: 'admin2b@college.edu', phone: '9876500000' },
  });
  assert.equal(editRes.status, 200);

  // Duplicate email rejected on edit
  const createTempAfterDeactivate = await request(`/admins/${created.data.id}/status`, {
    method: 'PATCH',
    token: sa.token,
    body: { is_active: false },
  });
  assert.equal(createTempAfterDeactivate.status, 200);
  assert.equal(createTempAfterDeactivate.data.is_active, 0);

  // Session invalidated immediately upon deactivation
  assert.equal((await request('/events', { token: customLogin.token })).status, 401);

  // Deactivating freed a slot -> temporary-password admin can now be created
  const tempAdminRes = await request('/admins', {
    method: 'POST',
    token: sa.token,
    body: { name: 'Temp Admin', username: 'admin_temp_3', email: 'temp3@college.edu', passwordMode: 'temporary' },
  });
  assert.equal(tempAdminRes.status, 201, JSON.stringify(tempAdminRes.data));
  assert.ok(tempAdminRes.data.temporary_password);
  assert.equal(tempAdminRes.data.must_change_password, true);

  // Duplicate email rejected
  const dupEmailEdit = await request(`/admins/${created.data.id}`, {
    method: 'PUT',
    token: sa.token,
    body: { email: 'TEMP3@college.edu' },
  });
  assert.equal(dupEmailEdit.status, 409);

  // Cannot reactivate admin_custom_2b while 2 active admins already exist
  const reactivateBlocked = await request(`/admins/${created.data.id}/status`, {
    method: 'PATCH',
    token: sa.token,
    body: { is_active: true },
  });
  assert.equal(reactivateBlocked.status, 400);

  // Deactivate temp admin -> reactivate admin_custom_2b succeeds
  assert.equal(
    (await request(`/admins/${tempAdminRes.data.id}/status`, { method: 'PATCH', token: sa.token, body: { is_active: false } })).status,
    200
  );
  const reactivateOk = await request(`/admins/${created.data.id}/status`, {
    method: 'PATCH',
    token: sa.token,
    body: { is_active: true },
  });
  assert.equal(reactivateOk.status, 200);
  assert.equal(reactivateOk.data.is_active, 1);

  // Reset admin_custom_2b to temporary password and verify session invalidation + forced password change
  const sessionBeforeReset = await login('admin_custom_2b', customPw);
  const resetTemp = await request(`/admins/${created.data.id}/reset-password`, {
    method: 'POST',
    token: sa.token,
    body: { passwordMode: 'temporary' },
  });
  assert.equal(resetTemp.status, 200);
  assert.ok(resetTemp.data.temporary_password);
  assert.equal(resetTemp.data.must_change_password, true);
  assert.equal((await request('/events', { token: sessionBeforeReset.token })).status, 401);

  // Login with temporary password forces password change
  const tempLogin = await login('admin_custom_2b', resetTemp.data.temporary_password);
  assert.equal(tempLogin.user.mustChangePassword, 1);
  const blockedRes = await request('/events', { token: tempLogin.token });
  assert.equal(blockedRes.status, 403);
  assert.equal(blockedRes.data.code, 'MUST_CHANGE_PASSWORD');

  const changedPw = 'FinalStrongAdmin#2026';
  const changeRes = await request('/auth/change-password', {
    method: 'POST',
    token: tempLogin.token,
    body: { currentPassword: resetTemp.data.temporary_password, newPassword: changedPw },
  });
  assert.equal(changeRes.status, 200);
  assert.equal((await request('/events', { token: tempLogin.token })).status, 200);

  // Reset with custom password -> does not echo password, invalidates old session
  const nextCustomPw = 'NextCustomAdmin#2026';
  const resetCustom = await request(`/admins/${created.data.id}/reset-password`, {
    method: 'POST',
    token: sa.token,
    body: { passwordMode: 'custom', password: nextCustomPw, confirmPassword: nextCustomPw },
  });
  assert.equal(resetCustom.status, 200);
  assert.equal(resetCustom.data.temporary_password, undefined);
  assertNoLeakedSecrets(resetCustom.data, [nextCustomPw]);
  assert.equal((await request('/events', { token: tempLogin.token })).status, 401);
  const finalLogin = await login('admin_custom_2b', nextCustomPw);
  assert.equal(finalLogin.user.mustChangePassword, 0);

  // Deactivate all extra admins before concurrency test
  assert.equal((await request(`/admins/${created.data.id}`, { method: 'DELETE', token: sa.token })).status, 200);
});

test('concurrent admin creation respects maximum of 2 active admins', async () => {
  const sa = await login('superadmin', 'Admin@123');
  const existing = await request('/admins', { token: sa.token });
  assert.equal(existing.status, 200);
  const activeAdmins = existing.data.filter((a) => Number(a.is_active) === 1);
  for (const admin of activeAdmins.slice(1)) {
    assert.equal(
      (await request(`/admins/${admin.id}/status`, { method: 'PATCH', token: sa.token, body: { is_active: false } })).status,
      200
    );
  }
  const results = await Promise.all([
    request('/admins', { method: 'POST', token: sa.token, body: { name: 'Race Admin 1', username: 'race_admin_1', passwordMode: 'temporary' } }),
    request('/admins', { method: 'POST', token: sa.token, body: { name: 'Race Admin 2', username: 'race_admin_2', passwordMode: 'temporary' } }),
  ]);
  const statuses = results.map((r) => r.status).sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 400]);
});
