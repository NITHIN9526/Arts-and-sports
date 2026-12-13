# Backend Audit Report

## Scope and verification boundary

Audited the uploaded `backend/` snapshot: TypeScript source, Express routes and middleware, Prisma schema/migrations, Vercel entry point/configuration, scripts, package metadata, and tests. No production/Neon connection was used. The uploaded `.env` was inspected only for variable names; its values were not printed or copied into this worktree.

The ZIP did not contain Git metadata, so `fix/backend-audit` is a local standalone Git history rooted at an import of the supplied backend snapshot. It is not based on the remote repository's `main` commit. No push was made.

## Findings by severity

### Critical

- **None confirmed in the source-only audit.** The database-backed production paths could not be exercised in this environment, so this is not a claim that production is fully verified.

### High

1. **Advisory-lock calls used the execute-raw API for row-returning `SELECT` statements.**
   - Files: `src/db/seed.ts:30-34`; `src/routes/admins.ts:102-106`.
   - Impact: bootstrap serialization and the active-admin limit depend on PostgreSQL advisory locks. Using the execute API for a `SELECT` is semantically incorrect/ambiguous and can make these critical transaction paths fail or behave differently across Prisma engines.
   - Fix: use `$queryRaw` for both `pg_advisory_xact_lock` calls. The lock remains inside the transaction.

2. **Login could reveal whether a username existed through timing, and case handling was inconsistent.**
   - File: `src/routes/auth.ts:37-63`.
   - Impact: unknown users returned before bcrypt work; stored usernames could be mixed-case while login used an exact lookup.
   - Fix: perform a cost-matched dummy bcrypt comparison for unknown users, use a case-insensitive username lookup, and bound login input lengths. The response remains the same generic 401.

3. **Concurrent failed logins could lose lockout increments.**
   - File: `src/routes/auth.ts:86-110`.
   - Impact: simultaneous requests could read the same old counter and overwrite each other's increments, weakening the five-failure lockout.
   - Fix: lock the user row in a transaction, re-read the latest counter, and update it while the row is locked. Successful login still resets the counter.

4. **JWT verification did not explicitly pin the signing algorithm, and database lookup failures were treated as invalid tokens.**
   - File: `src/middleware/auth.ts:21-90`.
   - Impact: algorithm policy was implicit; database outages were misreported as 401 instead of reaching the generic server-error handler. Deleted/deactivated users and role changes must be reflected immediately.
   - Fix: pin verification to HS256, validate required claims, re-read the session and current user/role/active state from PostgreSQL, and forward database errors to the error handler. Signing now explicitly uses HS256 (`src/routes/auth.ts:166-180`).

5. **Student updates could commit earlier fields before returning a username-validation error.**
   - File: `src/routes/students.ts:493-584`.
   - Impact: a failed request could still change a student's name/PRN because the transaction callback returned a 400 result after an earlier write instead of throwing/rolling back.
   - Fix: validate username before opening the transaction and preserve omitted optional fields. A regression test now asserts the database row remains unchanged after this invalid request (`tests/production_audit_regressions.cjs`).

6. **Unexpected route errors exposed internal error messages.**
   - Files: `src/lib/logger.ts:9-72` and route handlers throughout `src/routes/`.
   - Impact: SQL/Prisma/connection details could be returned to API clients; several caught failures were not logged with structured, redacted context.
   - Fix: centralized `reportInternalError` / `reportRouteError`, generic 500 responses, structured error logging, and redaction of URL credentials, password/token/secret/authorization fields. Expected 4xx application errors remain 4xx.

7. **Malformed dates could silently become NULL, and a partial student profile update could clear omitted fields.**
   - Files: `src/lib/dateValidation.ts:1-29`; `src/routes/students.ts:200-233`; event/tournament/auth/student write routes.
   - Impact: malformed dates could be silently dropped; `/students/me` previously wrote NULL for fields omitted from a partial request.
   - Fix: strict date parsing accepts valid date-only/ISO inputs and returns a 400 for invalid values. `/students/me` now updates only supplied fields. Student edit routes preserve omitted optional fields. Regression tests cover invalid dates and preservation of date of birth.

### Medium

1. **Neon pooled/direct URL handling was inconsistent for migrations.**
   - Files: `src/lib/databaseUrl.ts:1-8`; `scripts/migrate-deploy.js:15-25`.
   - Impact: a pooled runtime URL could carry `pgbouncer=true` into Prisma Migrate, which should use a direct connection.
   - Fix: Prisma runtime URLs force `pgbouncer=true` for Neon `-pooler` hosts. The migration script prefers `DIRECT_URL`; its fallback removes the Neon `-pooler` suffix and removes `pgbouncer`. URL conversion is now separately testable.

2. **Serverless pool sizing and PostgreSQL query waits were insufficiently bounded.**
   - File: `src/db/database.ts:38-64`.
   - Impact: an environment override could set a very large `pg` pool per serverless instance; a slow query could hold a function open.
   - Fix: cap the `pg` pool at five clients on Vercel (20 for a non-serverless process) and set 15-second query/statement timeouts. The Prisma client and `pg` pool remain module-level singletons; no per-request pool is created.

3. **A historical registration repair ran on every cold start.**
   - File: `src/db/database.ts:215-244`.
   - Impact: repeated scans/updates could add cold-start latency and contention across serverless instances.
   - Fix: guard the repair with a system-setting marker and a transaction-scoped advisory lock; hide the internal marker from the public settings response (`src/routes/settings.ts:20-25`).

4. **CORS origin validation accepted URL-shaped values that were not origins.**
   - Files: `src/lib/env.ts:10-53`; `src/index.ts:37-60`.
   - Impact: paths, credentials, query strings, or fragments in `APP_ORIGINS` could cause surprising allow-list behavior and could leak embedded values in validation errors.
   - Fix: validate exact HTTP(S) origins, allow a trailing slash, reject paths/credentials/query/fragments, and never echo invalid configured values. Runtime CORS rejects unknown origins with 403.

5. **Proxy trust was unconditional and public health checks performed a database query without a dedicated limit.**
   - File: `src/index.ts:35`, `149-167`.
   - Impact: a non-proxied deployment could trust spoofed `X-Forwarded-For`; health probes could create unbounded database traffic.
   - Fix: trust one proxy hop only when `VERCEL=1`; otherwise do not trust forwarded headers. Rate-limit public health checks to 60/minute.

6. **List endpoints allowed oversized page sizes and unbounded offsets.**
   - Files: `src/routes/students.ts:303-310`, `src/routes/registrations.ts:16-22`, `src/routes/results.ts:24-30`, and other paginated route handlers.
   - Impact: one request could materialize up to 10,000 rows or request an extreme offset.
   - Fix: cap the largest student/registration/result pages at 1,000 and clamp page numbers to a safe maximum. Other existing smaller endpoint limits remain in place.

7. **The test helper could create/drop a remote database if handed a remote URL.**
   - File: `tests/helpers/pg_setup.cjs:5-15`.
   - Impact: an accidental `DATABASE_URL`/`TEST_DATABASE_URL` pointing at Neon could cause destructive test setup against a remote database.
   - Fix: refuse every non-loopback hostname before any database operation. Added a test proving the guard runs before destructive operations.

8. **Vercel configuration test assertions were stale.**
   - File: `tests/vercel_serverless.cjs:52-85`.
   - Impact: the test expected `npm run build` and no rewrite, contradicting the checked-in Vercel deployment that uses `npm run vercel-build` and routes requests to `/api/index`.
   - Fix: update assertions to verify the actual TypeScript serverless entry point, rewrite, and migration-aware build command. No deployment behavior was changed.

### Low

1. **No standard test script existed.** Added `npm test` with serial test-file execution (`package.json:5-12`) to reduce concurrent database setup load.
2. **No backend `.gitignore` protected local files.** Added ignores for `.env*` (while keeping `.env.example`), `data/`, `node_modules/`, `dist/`, and backup artifacts. The uploaded `.env`, generated JWT secret, and SQLite data were not copied into this worktree or committed.
3. **The official department seed list contained a duplicate `ELE` entry.** Removed the duplicate; it previously caused a redundant upsert but did not create a second department because `code` is unique.
4. **The example JWT secret looked like a usable production value.** Replaced the active placeholder with a comment; production validation now rejects the exact old placeholder.

## Database/schema review

- Static comparison found 28 Prisma models and 28 corresponding tables in `0001_init`; all schema-mapped index names were present across the migrations.
- No migration or schema rewrite was made.
- `better-sqlite3` was not reintroduced. The supplied ZIP's old local SQLite data was excluded from the worktree and is covered by the new `data/` ignore rule.

## Verification results

- TypeScript compile (`tsc --noEmit`): **passed**.
- TypeScript emit (`tsc`): **passed**.
- Focused environment/database URL/date/local-test-safety tests: **11 passed, 0 failed**.
- Focused mocked HTTP/security/CORS/smoke tests: **9 passed, 0 failed**.
- Focused in-memory TTL test: **1 passed, 0 failed**.
- CJS/JS syntax checks for tests and scripts: **passed**.
- Offline `npm audit` cache: reported 0 advisories. This is not a current online registry audit.

### Verification blocked by this execution environment

- `npm run build` could not complete because Prisma 6.19.3 attempted to download the Linux schema engine from `binaries.prisma.sh`, and DNS/network access was unavailable (`EAI_AGAIN`). The direct TypeScript compile succeeded, but this does not replace `prisma generate`.
- The full PostgreSQL-backed suite was not run: this environment has no Docker, `postgres`, `initdb`, or `psql` executable. The test helper now refuses remote databases, so no Neon/production fallback was attempted.
- The local HTTP smoke assertions ran against the test's mocked database: `GET /health` **200**, bootstrap-superadmin fixture login **200**, authenticated `/api/auth/me` **200**, bad JWT **401**. This is not a real PostgreSQL/serverless smoke test.
- `unit_logic.cjs` includes frontend-file checks, but the supplied archive contained only `backend/`; those frontend checks could not be executed from this archive.

## Deliberately not changed

- Dev/test seed accounts and passwords in `src/db/seed.ts` were retained because the existing integration suites and local development flow depend on those fixtures. The production seed path does not use them; production bootstrap requires `INITIAL_SUPERADMIN_USERNAME` and `INITIAL_SUPERADMIN_PASSWORD`. Do not deploy with a non-production `NODE_ENV`.
- Existing password/session policy and public certificate-verification behavior were preserved except for the specific fixes above.
- No dependencies were upgraded, no SQLite dependency was added, and no production data or remote database was modified.

## Required deployment configuration

- `DATABASE_URL`: Neon pooled connection string for the runtime (`-pooler` host; SSL enabled). The runtime now enforces `pgbouncer=true` for this host.
- `DIRECT_URL`: Neon direct, non-pooled connection string for migrations. Set it for every Vercel environment that runs `vercel-build` (Production and Preview if both deploy against separate databases). The migration script removes `pgbouncer` from this URL.
- `JWT_SECRET`: unique random value of at least 32 non-whitespace characters; never use the example placeholder.
- `APP_ORIGINS`: comma-separated exact frontend origins only, e.g. `https://your-frontend.vercel.app` (no `/login` path; a trailing slash is accepted).
- `INITIAL_SUPERADMIN_USERNAME` and `INITIAL_SUPERADMIN_PASSWORD`: required only when bootstrapping an empty database; username 3-32 characters, password 16-72 UTF-8 bytes. Keep these values in Vercel environment settings, not source control or logs.
- Leave `SKIP_DB_MIGRATE` unset/false where Vercel should run migrations. No manual `PGPOOL_MAX` change is required; Vercel pool size is capped at five.

The uploaded `backend/.env` did not contain `DATABASE_URL`; configure a local loopback PostgreSQL URL before running the database-backed suite. Do not substitute the Neon URL for local tests.
