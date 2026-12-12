const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { prepareTestDatabase } = require('./helpers/pg_setup.cjs');

let server;
let closeDB;
const tempFiles = [];

after(async () => {
  if (server) server.close();
  if (closeDB) await closeDB();
  for (const f of tempFiles) {
    try {
      fs.rmSync(f, { recursive: true, force: true });
    } catch { /* ignore */ }
  }
});

test('duplicate PRN prevention, department management, concurrent users, and backup/restore', async () => {
  await prepareTestDatabase('pg_migration');
  const { app, dbReady } = require('../dist/index');
  const {
    pool,
    prisma,
    createDatabaseBackup,
    verifyBackupIntegrity,
    restoreDatabaseBackup,
    closeDB: close,
  } = require('../dist/db/database');
  closeDB = close;

  await dbReady;
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });

  async function request(reqPath, method = 'GET', body, token) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${reqPath}`, {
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
  const sa = await login('superadmin', 'Admin@123');

  // 1. Department management
  const deptListBefore = await request('/tutors/departments', 'GET', undefined, admin);
  assert.equal(deptListBefore.status, 200);
  assert.ok(deptListBefore.data.length >= 6);

  const newDeptRes = await request('/tutors/departments', 'POST', { code: 'TSTAI', name: 'TEST ARTIFICIAL INTELLIGENCE' }, admin);
  assert.equal(newDeptRes.status, 201);
  assert.equal(newDeptRes.data.code, 'TSTAI');
  assert.equal((await request('/tutors/departments', 'POST', { code: 'TSTAI', name: 'DUPLICATE' }, admin)).status, 409);

  // 2. Duplicate PRN prevention
  const createS1 = await request('/students', 'POST', {
    name: 'PRN GUARD ONE',
    prn: 'PRNGUARD01',
    class_course: 'TSTAI',
    semester: 1,
    gender: 'male',
  }, admin);
  assert.equal(createS1.status, 201);

  const dupCreate = await request('/students', 'POST', {
    name: 'PRN GUARD DUP',
    prn: 'PRNGUARD01',
    class_course: 'TSTAI',
    semester: 1,
  }, admin);
  assert.equal(dupCreate.status, 409);

  const dupReg = await request('/auth/register', 'POST', {
    name: 'Self Reg Dup',
    prn: 'prnguard01',
    semester: 1,
    class_course: 'TSTAI',
  });
  assert.equal(dupReg.status, 409);

  // 3. Concurrent users creating students & registering simultaneously (no sequence/chest collision)
  const concurrentAdminCreates = await Promise.all(
    Array.from({ length: 8 }, (_, i) =>
      request('/students', 'POST', {
        name: `CONCURRENT USER ${i + 1}`,
        prn: `PRNCONC${100 + i}`,
        class_course: 'CHE',
        semester: 2,
        gender: i % 2 === 0 ? 'male' : 'female',
      }, admin)
    )
  );
  for (const r of concurrentAdminCreates) {
    assert.equal(r.status, 201, `Concurrent creation failed: ${JSON.stringify(r.data)}`);
  }
  const chestSet = new Set(concurrentAdminCreates.map((r) => r.data.chest_number));
  assert.equal(chestSet.size, 8, 'Concurrent chest number generation must yield 8 unique chest numbers');

  const concurrentLogins = await Promise.all([
    login('admin1', 'Admin@123'),
    login('superadmin', 'Admin@123'),
    login('judge1', 'Judge@123'),
    login(concurrentAdminCreates[0].data.username, concurrentAdminCreates[0].data.temporary_password),
    login(concurrentAdminCreates[1].data.username, concurrentAdminCreates[1].data.temporary_password),
  ]);
  assert.equal(concurrentLogins.length, 5);

  // 4. Backup and Restore Integrity Test (pg_dump + pg_restore --list + pg_restore)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arts-sports-pg-'));
  tempFiles.push(tmpDir);
  const backupFile = path.join(tmpDir, 'test_backup.dump');

  const bkpRes = await request('/settings/backup', 'POST', {}, sa);
  assert.equal(bkpRes.status, 201, `Backup endpoint failed: ${JSON.stringify(bkpRes.data)}`);
  tempFiles.push(path.join(__dirname, '../data/backups', bkpRes.data.filename));

  await createDatabaseBackup(backupFile);
  const check = await verifyBackupIntegrity(backupFile);
  assert.equal(check.valid, true);
  assert.ok(check.entryCount > 0);

  // Mutate a setting, then restore from backup and verify original value comes back
  await prisma.systemSetting.update({
    where: { key: 'institution_name' },
    data: { value: 'TEMPORARY MUTATED ACADEMY' },
  });
  await restoreDatabaseBackup(backupFile);
  const restoredSetting = await prisma.systemSetting.findUnique({ where: { key: 'institution_name' } });
  assert.equal(restoredSetting.value, 'Springfield Academy');

  // 5. Security verification: frontend must never reference DB credentials or connection strings
  const frontendSrc = path.join(__dirname, '../../frontend/src');
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
        const content = fs.readFileSync(full, 'utf8');
        assert.ok(!content.includes('DATABASE_URL'), `Frontend must not reference DATABASE_URL (${full})`);
        assert.ok(!content.includes('PGPASSWORD'), `Frontend must not reference PGPASSWORD (${full})`);
        assert.ok(!/postgresql:\/\//i.test(content), `Frontend must not contain postgresql:// URLs (${full})`);
      }
    }
  };
  walk(frontendSrc);
});
