const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');
const { prepareTestDatabase } = require('./helpers/pg_setup.cjs');

let server;
let closeDB;
let initDB;
let resetInitState;

before(async () => {
  await prepareTestDatabase('vercel_serverless');
  process.env.APP_ORIGINS = 'https://talent-x-smoky.vercel.app/,http://localhost:5173';
  const entry = require('../dist/index');
  const db = require('../dist/db/database');
  closeDB = db.closeDB;
  initDB = db.initDB;
  resetInitState = db.resetInitState;
  await entry.dbReady;
  await new Promise((resolve) => {
    server = entry.default.listen(0, '127.0.0.1', resolve);
  });
});

after(async () => {
  if (server) server.close();
  if (closeDB) await closeDB();
});

async function request(reqPath, { method = 'GET', body, headers = {} } = {}) {
  const response = await fetch(`http://127.0.0.1:${server.address().port}${reqPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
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
  return { status: response.status, headers: response.headers, data };
}

test('vercel deployment configuration files and serverless entry point are valid for CJS and ESM loaders', async () => {
  const vercelJson = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8')
  );
  assert.equal(vercelJson.framework, undefined);
  assert.equal(vercelJson.installCommand, 'npm install --include=dev');
  assert.equal(vercelJson.buildCommand, 'npm run vercel-build');
  assert.deepEqual(vercelJson.rewrites, [
    { source: '/(.*)', destination: '/api/index' },
  ]);
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'api', 'index.ts')), 'Vercel must expose the TypeScript serverless entry point');

  const distEntryPath = path.join(__dirname, '..', 'dist', 'index.js');
  const distExport = require(distEntryPath);
  assert.equal(typeof distExport.default, 'function', 'dist/index.js default export must be Express app function');

  const esmNamespace = await import(pathToFileURL(distEntryPath).href);
  assert.equal(typeof esmNamespace.default?.default, 'function', 'ESM import of dist/index.js must expose Express default function');

  assert.equal(
    fs.existsSync(path.join(__dirname, '..', 'api', 'index.js')),
    false,
    'Vercel compiles api/index.ts; no checked-in JavaScript duplicate should exist'
  );

  const pkg = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')
  );
  assert.equal(pkg.main, 'dist/index.js');
  assert.equal(pkg.scripts.dev, 'ts-node-dev --respawn --transpile-only src/index.ts');
  assert.equal(pkg.scripts.build, 'prisma generate && tsc');
  assert.equal(pkg.scripts['vercel-build'], 'npm run build && node scripts/migrate-deploy.js');
  assert.equal(pkg.scripts.postinstall, 'prisma generate');
});

test('express default export serves /, /health, /api/health, and auth routes without standalone listen dependency', async () => {
  const rootRes = await request('/');
  assert.equal(rootRes.status, 200);
  assert.equal(rootRes.data.status, 'ok');

  const healthRes = await request('/health');
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.data.status, 'ok');
  assert.equal(healthRes.data.database, 'connected');

  const apiHealthRes = await request('/api/health');
  assert.equal(apiHealthRes.status, 200);
  assert.equal(apiHealthRes.data.status, 'ok');
  assert.equal(apiHealthRes.data.database, 'connected');

  const loginRes = await request('/api/auth/login', {
    method: 'POST',
    body: { username: 'admin1', password: 'Admin@123' },
  });
  assert.equal(loginRes.status, 200);
  assert.ok(loginRes.data.token);

  const meRes = await request('/api/auth/me', {
    headers: { Authorization: `Bearer ${loginRes.data.token}` },
  });
  assert.equal(meRes.status, 200);
  assert.equal(meRes.data.username, 'admin1');
});

test('CORS allows configured frontend origin without trailing slash mismatch and rejects unauthorized origins', async () => {
  const allowedPreflight = await request('/api/auth/login', {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://talent-x-smoky.vercel.app',
      'Access-Control-Request-Method': 'POST',
    },
  });
  assert.equal(allowedPreflight.status, 204);
  assert.equal(
    allowedPreflight.headers.get('access-control-allow-origin'),
    'https://talent-x-smoky.vercel.app'
  );

  const disallowedRes = await request('/api/auth/login', {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://evil-origin.example',
      'Access-Control-Request-Method': 'POST',
    },
  });
  assert.equal(disallowedRes.status, 403);
  assert.equal(disallowedRes.headers.get('access-control-allow-origin'), null);
});

test('initDB caches promise across concurrent warm invocations and remains idempotent after reset', async () => {
  const p1 = initDB();
  const p2 = initDB();
  assert.equal(p1, p2);
  await Promise.all([p1, p2]);

  resetInitState();
  await Promise.all([initDB(), initDB()]);
});

test('module import and OPTIONS preflights do not invoke initDB, while /health and /api routes do', () => {
  const backendRoot = path.join(__dirname, '..');
  const script = `
    const assert = require('node:assert/strict');
    const http = require('node:http');
    const db = require('./dist/db/database');
    let initCalls = 0;
    const realInitDB = db.initDB;
    db.initDB = function spiedInitDB() {
      initCalls += 1;
      return realInitDB.apply(this, arguments);
    };

    (async () => {
      const { pathToFileURL } = require('node:url');
      const entry = require('./dist/index');
      assert.equal(initCalls, 0, 'Importing dist/index via CJS must not eagerly call initDB');

      const { dbReady } = entry;
      assert.equal(initCalls, 0, 'Destructuring dbReady must not eagerly call initDB');

      const esmNs = await import(pathToFileURL(require.resolve('./dist/index')).href);
      assert.equal(typeof esmNs.default?.default, 'function');
      assert.equal(initCalls, 0, 'Importing dist/index via ESM must not eagerly call initDB');

      const server = http.createServer(entry.default);
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const base = 'http://127.0.0.1:' + server.address().port;

      try {
        const optAllowed = await fetch(base + '/api/dashboard', {
          method: 'OPTIONS',
          headers: {
            Origin: 'https://talent-x-smoky.vercel.app',
            'Access-Control-Request-Method': 'GET',
          },
        });
        assert.equal(optAllowed.status, 204);
        assert.equal(initCalls, 0, 'Allowed OPTIONS preflight must not trigger initDB');

        const optDenied = await fetch(base + '/api/tutors/departments', {
          method: 'OPTIONS',
          headers: {
            Origin: 'https://evil-origin.example',
            'Access-Control-Request-Method': 'GET',
          },
        });
        assert.equal(optDenied.status, 403);
        assert.equal(initCalls, 0, 'Disallowed OPTIONS preflight must not trigger initDB');

        const rootRes = await fetch(base + '/');
        assert.equal(rootRes.status, 200);
        assert.equal(initCalls, 0, 'GET / must not trigger initDB');

        const healthRes = await fetch(base + '/health');
        assert.equal(healthRes.status, 200);
        assert.equal(initCalls, 1, 'GET /health must initialize the database');

        db.resetInitState();
        const apiHealthRes = await fetch(base + '/api/health');
        assert.equal(apiHealthRes.status, 200);
        assert.equal(initCalls, 2, 'GET /api/health must initialize the database');

        db.resetInitState();
        const apiRouteRes = await fetch(base + '/api/categories');
        assert.equal(apiRouteRes.status, 401);
        assert.equal(initCalls, 3, 'Protected /api routes must call initDB before route auth/handlers');
      } finally {
        server.close();
        await db.closeDB();
      }
    })().catch((err) => {
      console.error(err);
      process.exit(1);
    });
  `;

  execFileSync(process.execPath, ['-e', script], {
    cwd: backendRoot,
    env: {
      ...process.env,
      APP_ORIGINS: 'https://talent-x-smoky.vercel.app,http://localhost:5173',
    },
    stdio: 'pipe',
  });
});
