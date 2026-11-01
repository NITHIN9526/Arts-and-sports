# School/College Sports & Arts Management System

A full-stack web application for managing school/college sports, arts, and track & field events with role-based access control.

## Tech Stack

- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS
- **Backend**: Node.js + Express + TypeScript
- **Database**: SQLite (via better-sqlite3, no setup required)
- **Auth**: JWT + bcrypt

## Prerequisites

- Node.js v24 (required for the updated toolchain)
- npm v9+

## Quick Start

### 1. Install dependencies
```bash
npm install
npm run install:all
```

### 2. Start development servers
```bash
npm run dev
```

This starts the backend API at http://localhost:3001 and the frontend at http://localhost:5173.

### Or start separately
```bash
# Terminal 1 — Backend
cd backend && npm run dev

# Terminal 2 — Frontend
cd frontend && npm run dev
```

---

## Default Login Credentials

| Role | Username | Password | Notes |
|---|---|---|---|
| Super Admin | `superadmin` | `Admin@123` | Full system access |
| Admin 1 | `admin1` | `Admin@123` | Manage students, events, judges |
| Admin 2 | `admin2` | `Admin@123` | Manage students, events, judges |
| Judge 1 | `judge1` | `Judge@123` | Score assigned events |
| Judge 2 | `judge2` | `Judge@123` | Score assigned events |
| Tutor | Set by admin | `Tutor@123` | Default password for newly created tutors |
| Student 1 | `student001` | `123` | Existing student policy retained |
| Student 2 | `student002` | `123` | Existing student policy retained |
| ... | `student015` | `123` | 15 sample students total |

**Tutor login:** An admin creates each tutor account and chooses its username. Unless a different password is entered during creation, the initial password is `Tutor@123`. There is no fixed default tutor username. Change this shared default before using the system in a real deployment.

---

## Project Structure

```
project/
├── backend/                  # Express API server
│   ├── src/
│   │   ├── db/
│   │   │   ├── database.ts   # SQLite schema + initDB
│   │   │   └── seed.ts       # Seed data
│   │   ├── middleware/
│   │   │   ├── auth.ts       # JWT middleware + role guards
│   │   │   └── audit.ts      # Audit logging
│   │   ├── routes/           # API routes
│   │   └── index.ts          # Express server entry
│   ├── data/                 # SQLite DB file (auto-created)
│   ├── uploads/              # Uploaded files
│   └── package.json
│
├── frontend/                 # React SPA
│   ├── src/
│   │   ├── pages/
│   │   │   ├── Login.tsx
│   │   │   ├── ForcePasswordChange.tsx
│   │   │   ├── admin/
│   │   │   ├── judge/
│   │   │   └── student/
│   │   ├── layouts/          # Role-specific layouts
│   │   ├── components/       # Reusable UI components
│   │   ├── store/            # Zustand auth store
│   │   ├── lib/              # API client + utils
│   │   └── types/            # TypeScript types
│   └── package.json
│
└── package.json              # Root scripts
```

---

## Features

### User Roles
- **Super Admin** — Full system control, manage admins, audit logs, system settings
- **Admin (x2)** — Manage students, events, judges, certificates, results
- **Tutors** — Manage department student requests and view department students
- **Judges** — Enter scores for assigned events (max 5 per event)
- **Students** — View profile, register for events, see results & certificates

### Core Features
- ✅ Secure JWT authentication with role-based access
- ✅ Student chest number management (auto-assign, unique)
- ✅ Event management: Arts, Sports, Track & Field categories
- ✅ Multi-judge scoring with average calculation
- ✅ Result finalization with automatic ranking & points
- ✅ Points leaderboard with 🥇🥈🥉 display
- ✅ Certificate generation with PDF download & print
- ✅ Reports with CSV/Excel export
- ✅ Audit logging for all admin actions
- ✅ Responsive design (desktop, tablet, mobile)
- Student default password remains `123`; existing reset/change behavior is preserved.

---

## API Endpoints

Base URL: `http://localhost:3001/api`

| Module | Endpoints |
|---|---|
| Auth | `/auth/login`, `/auth/logout`, `/auth/change-password` |
| Students | `/students` (CRUD + import/export) |
| Admins | `/admins` (Super Admin only) |
| Judges | `/judges` (CRUD + assignments) |
| Categories | `/categories` |
| Events | `/events` (CRUD + judge assignment) |
| Registrations | `/registrations` |
| Scores | `/scores` (judge entry + submission) |
| Results | `/results` (finalization + ranking) |
| Points | `/points` (leaderboard + house ranking) |
| Certificates | `/certificates` (generate + track) |
| Dashboard | `/dashboard` (role-specific) |
| Reports | `/reports` |
| Audit | `/audit` (Super Admin only) |
| Settings | `/settings` |
| Group registrations | `/group-registrations` |

---

## Database

The SQLite database is automatically created at `backend/data/sports_arts.db` when the server starts for the first time. No database setup required.

To reset the database (re-seed), delete `backend/data/sports_arts.db` and restart the server.

## Demo branch fixes and verification

Run `npm install`, `npm run install:all`, `npm test`, and `npm run build` from the project root. Start with `npm run dev`. Stop the server before backing up `backend/data/sports_arts.db`. Do not delete it when upgrading.

- Student default passwords, self-registration password behavior, and password reset requirements are unchanged.
- Development creates a random local secret in ignored `backend/data/.jwt-secret`. Production requires `JWT_SECRET` (at least 32 characters); no fixed fallback exists. Existing tokens from older versions are invalidated.
- Sessions are checked against current user roles and active status. Logout revokes the session; password changes revoke other sessions; resets revoke all target sessions.
- Regular admins cannot reset administrator accounts. Superadmin passwords must be changed using their own authenticated password-change flow. Nonstudent resets require `newPassword` with at least 12 characters.
- Scores are numbers from 0 through 100. Only eligible registrations can be scored; withdrawn and incomplete-group registrations are excluded. Every assigned judge must finish before finalization.
- Submissions and finalized results are locked. The participant/judge roster is frozen after scoring starts. There is intentionally no silent reopen operation.
- Ties use competition ranking (1, 1, 3); tied winners receive the points for their shared position. Confirm this policy with college organizers before a live event. Scoring remains per participant, including group-event members; team-level scoring is not implemented.
- Winner certificates must match finalized positions. Participation certificates require eligible registration and finalized events. Duplicate certificates are blocked; special certificates require a superadmin.
- `HOST` defaults to `127.0.0.1`; set `HOST=0.0.0.0` explicitly for LAN access. `PORT` defaults to 3001. `APP_ORIGINS` is a comma-separated browser-origin allowlist.
- Tests use an isolated in-memory database and never modify the college database.

This patch is not a certification that all possible bugs are eliminated. Browser interaction, team-scoring policy, real-data migration, load testing and production deployment need separate acceptance testing. Demo administrator credentials must be changed before deployment.
