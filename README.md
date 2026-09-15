# School/College Sports & Arts Management System

A full-stack web application for managing school/college sports, arts, and track & field events with role-based access control.

## Tech Stack

- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS
- **Backend**: Node.js + Express + TypeScript
- **Database**: SQLite (via better-sqlite3, no setup required)
- **Auth**: JWT + bcrypt

## Prerequisites

- Node.js v18+ (v20 recommended)
- npm v9+

## Quick Start

### 1. Install dependencies
```bash
# Install root concurrently
npm install

# Install backend & frontend deps
npm run install:all
```

### 2. Start development servers
```bash
npm run dev
```

This starts:
- **Backend API**: http://localhost:3001
- **Frontend**: http://localhost:5173

Open http://localhost:5173 in your browser.

### Or start separately:
```bash
# Terminal 1 — Backend
cd backend && npm run dev

# Terminal 2 — Frontend
cd frontend && npm run dev
```

---

## Default Login Credentials

| Role        | Username      | Password    | Notes                              |
|-------------|---------------|-------------|----------------------------------  |
| Super Admin | `superadmin`  | `Admin@123` | Full system access                 |
| Admin 1     | `admin1`      | `Admin@123` | Manage students, events, judges    |
| Admin 2     | `admin2`      | `Admin@123` | Manage students, events, judges    |
| Judge 1     | `judge1`      | `Judge@123` | Score assigned events              |
| Judge 2     | `judge2`      | `Judge@123` | Score assigned events              |
| Student 1   | `student001`  | `123`       | Must change password on first login|
| Student 2   | `student002`  | `123`       | Must change password on first login|
| ...         | `student015`  | `123`       | 15 sample students total           |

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
│   │   ├── routes/           # All API routes (16 files)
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
│   │   │   ├── admin/        # 16 admin pages
│   │   │   ├── judge/        # 4 judge pages
│   │   │   └── student/      # 8 student pages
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
- ✅ Force password change on first student login

---

## API Endpoints

Base URL: `http://localhost:3001/api`

| Module | Endpoints |
|--------|-----------|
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
| Houses | `/houses` |

---

## Database

The SQLite database is automatically created at `backend/data/sports_arts.db` when the server starts for the first time. No database setup required.

To reset the database (re-seed), simply delete `backend/data/sports_arts.db` and restart the server.
