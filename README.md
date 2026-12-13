# School/College Sports & Arts Management System

A full-stack web application for managing school/college sports, arts, and track & field events with role-based access control.

## Tech Stack

- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS
- **Backend**: Node.js + Express + TypeScript
- **Database**: PostgreSQL (via Prisma ORM + `pg` connection pool)
- **Auth**: JWT + bcrypt

## Prerequisites

- Node.js v20+ (v24 recommended in `package.json` engines)
- npm v9+
- PostgreSQL 15+ (local installation, Docker, or managed cloud PostgreSQL such as Render, Neon, Supabase, or AWS RDS)
- PostgreSQL client utilities (`pg_dump`, `pg_restore`, `psql`) for backup and restore commands

## Quick Start

### 1. Install dependencies
```bash
npm install
npm run install:all
```

### 2. Configure PostgreSQL environment variables
Copy `backend/.env.example` to `backend/.env` and set your `DATABASE_URL` and `JWT_SECRET`:
```bash
cp backend/.env.example backend/.env
```

Example `backend/.env` for local development:
```env
NODE_ENV=development
HOST=127.0.0.1
PORT=3001
APP_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/sports_arts?schema=public&connection_limit=20&pool_timeout=15"
JWT_SECRET=replace-with-a-random-64-char-secret
PGPOOL_MAX=20
PG_SSL=false
```

> Never commit `.env` files or expose `DATABASE_URL` / `PGPASSWORD` to frontend Vite (`VITE_*`) variables.

### 3. Apply PostgreSQL schema migrations
```bash
cd backend
npx prisma generate
npx prisma migrate deploy
```

On first backend startup (`npm run dev` or `npm start`), `initDB()` automatically ensures official departments, default settings, and initial seed accounts exist if the `users` table is empty, and promotes any legacy pending event registrations so students can participate immediately without registration approval.

### 4. Start development servers
```bash
npm run dev
```

This starts the backend API at `http://localhost:3001` and the frontend at `http://localhost:5173`.

### Or start separately
```bash
# Terminal 1 — Backend
cd backend && npm run dev

# Terminal 2 — Frontend
cd frontend && npm run dev
```

---

## Backup and Recovery (PostgreSQL)

### Automated / CLI Backup
Super Admins can trigger a backup via `POST /api/settings/backup`, or operators can run:
```bash
cd backend
npm run db:backup
# Or specify a custom path:
npm run db:backup -- /var/backups/sports_arts/manual_backup.dump
```
This runs `pg_dump` in custom archive format (`-Fc`) with `PGPASSWORD` passed via environment (never CLI arguments) and immediately verifies archive integrity via `pg_restore --list`.

### Verify & Restore a Backup
```bash
cd backend
# Verify archive integrity without modifying the database:
npm run db:restore -- ./data/backups/<backup-file>.dump --verify-only

# Restore into the configured DATABASE_URL (single-transaction clean restore):
npm run db:restore -- ./data/backups/<backup-file>.dump
```

Or using standard `pg_dump` / `pg_restore` directly:
```bash
pg_dump "$DATABASE_URL" --no-owner --no-privileges -Fc -f sports_arts.dump
pg_restore --list sports_arts.dump
pg_restore --clean --if-exists --single-transaction --no-owner --no-privileges -d "$DATABASE_URL" sports_arts.dump
```

---

## Hosting Guide (any provider: Vercel + Neon example)

You only need a PostgreSQL database and two places to run the code. Nothing is hard-coded: everything is set through environment variables.

### Backend environment variables

| Variable | Required | Value |
|---|---|---|
| `NODE_ENV` | yes | `production` |
| `DATABASE_URL` | yes | PostgreSQL URL, for example your Neon string ending in `?sslmode=require` (pooled or direct both work) |
| `JWT_SECRET` | yes | 32+ random characters: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `APP_ORIGINS` | yes | Your frontend URL, comma-separated if several, no trailing slash (`https://my-app.vercel.app`) |
| `INITIAL_SUPERADMIN_USERNAME` | first run | 3-32 characters: letters, numbers, `.`, `_`, `-` |
| `INITIAL_SUPERADMIN_PASSWORD` | first run | 16-72 characters |
| `PG_SSL` | managed DBs | `true` for Neon, RDS, Supabase, Render |
| `DIRECT_URL` | optional | Non-pooled URL used only for migrations (auto-derived for Neon `-pooler` hosts) |
| `SKIP_DB_MIGRATE` | optional | `true` to stop the Vercel build from applying migrations |
| `INITIAL_SUPERADMIN_NAME`, `INSTITUTION_NAME`, `ACADEMIC_YEAR` | optional | Display values for the first bootstrap |

The first request after the very first deploy creates your superadmin from the `INITIAL_SUPERADMIN_*` values (only when the database has no users). If a required variable is missing, the server logs one message listing everything that is wrong.

### Frontend environment variable

| Variable | Required | Value |
|---|---|---|
| `VITE_API_URL` | yes | Your backend URL, for example `https://my-backend.vercel.app` |

Vite bakes this in at build time, so redeploy the frontend after changing it.

### Deploy on Vercel + Neon

1. Create a Neon project and copy its connection string.
2. Import the repo in Vercel **twice**: once with Root Directory `backend`, once with Root Directory `frontend`.
3. Add the backend variables to the backend project and `VITE_API_URL` to the frontend project, then deploy the backend first. The backend build applies database migrations automatically (`vercel-build`).
4. Open `https://<your-backend>/health`. You should see `{"status":"ok","database":"connected"}`.
5. Open the frontend and log in with `INITIAL_SUPERADMIN_USERNAME` and `INITIAL_SUPERADMIN_PASSWORD`.

Errors are written to the host logs as one JSON line each (`unhandled_request_error`, `health_check_failed`, `startup_failed`).

### Deploy on a normal server (VPS, Render, Railway)

```bash
cd backend
npm ci
npx prisma generate
npx prisma migrate deploy   # use a direct (non-pooled) DATABASE_URL here
npm run build
npm start
```

Serve the built `frontend/dist` from any static host with `VITE_API_URL` set at build time.

---

## Running Tests

Ensure `DATABASE_URL` (or `TEST_DATABASE_URL`) points to a reachable PostgreSQL instance where the configured role can create/drop test databases (`sports_arts_test_*`), then run:

```bash
DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/postgres?schema=public" npm test
```

Tests automatically create isolated per-suite PostgreSQL databases and never touch production data.

---

## Default Login Credentials (Development Seed Only)

> **Important:** Student accounts do **not** share a default password. Each newly created, imported, or seeded student receives a unique generated temporary password (`temporary_password`) and is required to set a strong password (12+ characters with uppercase, lowercase, and numeric characters) on first sign-in.

| Role | Username | Password | Notes |
|---|---|---|---|
| Super Admin | `superadmin` | `Admin@123` (dev seed) | Full system access |
| Admin 1 | `admin1` | `Admin@123` (dev seed) | Manage students, events, judges |
| Admin 2 | `admin2` | `Admin@123` (dev seed) | Manage students, events, judges |
| Judge 1 | `judge1` | `Judge@123` (dev seed) | Score assigned events |
| Judge 2 | `judge2` | `Judge@123` (dev seed) | Score assigned events |
| Tutor | Set by admin | Unique generated `temporary_password` | Returned once on creation; change required on first login |
| Students | PRN / `student001`..`student015` | Unique generated `temporary_password` | Returned once on creation/import/reset; change required on first login |

> **Security notice:** Change all seeded administrator and judge credentials immediately before deploying to production, and configure `JWT_SECRET` in `backend/.env`.

---

## Project Structure

```
project/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma                   # PostgreSQL relational schema
│   │   └── migrations/0001_init/           # SQL DDL, CHECK constraints, and roster lock triggers
│   ├── src/
│   │   ├── db/
│   │   │   ├── database.ts                 # PrismaClient + pg.Pool + initDB + pg_dump/pg_restore backups
│   │   │   └── seed.ts                     # Idempotent PostgreSQL seed script
│   │   ├── scripts/
│   │   │   ├── backup.ts                   # PostgreSQL backup CLI
│   │   │   ├── restore.ts                  # PostgreSQL restore & verification CLI
│   │   │   └── migrate_students.ts         # Department/chest number normalization script
│   │   ├── middleware/                     # JWT auth + audit logging
│   │   ├── lib/                            # Competition, notifications, cache, student logic
│   │   ├── routes/                         # Express API routes
│   │   └── index.ts                        # Express server entry
│   ├── tests/                              # PostgreSQL integration, security, perf & migration tests
│   └── .env.example
├── frontend/                               # React SPA (zero DB credentials exposed)
├── .env.example
└── package.json
```
