const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { PassThrough } = require('stream');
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
  assert.equal(vercelJson.buildCommand, 'npm run build');
  assert.equal(vercelJson.rewrites, undefined);

  const distEntryPath = path.join(__dirname, '..', 'dist', 'index.js');
  const distExport = require(distEntryPath);
  assert.equal(typeof distExport.default, 'function', 'dist/index.js default export must be Express app function');

  const esmNamespace = await import(pathToFileURL(distEntryPath).href);
  assert.equal(typeof esmNamespace.default?.default, 'function', 'ESM import of dist/index.js must expose Express default function');

  assert.equal(
    fs.existsSync(path.join(__dirname, '..', 'api', 'index.js')),
    false,
    'Duplicate backend/api/index.js wrapper should not exist when framework is Express'
  );

  const pkg = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')
  );
  assert.equal(pkg.main, 'dist/index.js');
  assert.equal(pkg.scripts.dev, 'ts-node-dev --respawn --transpile-only src/index.ts');
  assert.equal(pkg.scripts.build, 'prisma generate && tsc');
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
