import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { seed } from './seed';

const dataDir = path.join(__dirname, '../../data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const databasePath = process.env.DATABASE_PATH || path.join(dataDir, 'sports_arts.db');
if (databasePath !== ':memory:') {
  fs.mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true, mode: 0o700 });
}
export const db = new Database(databasePath);
// Enforce referential integrity and safer concurrent access for the local SQLite store.
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');
if (databasePath !== ':memory:') db.pragma('journal_mode = WAL');
if (databasePath !== ':memory:' && fs.existsSync(databasePath)) {
  try { fs.chmodSync(databasePath, 0o600); } catch { /* Windows ACLs are managed by the host OS. */ }
}

export function initDB() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      description TEXT,
      color TEXT DEFAULT '#8B5CF6',
      icon TEXT DEFAULT 'star',
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('superadmin','admin','judge','student')),
      is_active INTEGER DEFAULT 1,
      must_change_password INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS tutors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      department_code TEXT NOT NULL,
      department_name TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id),
      student_id TEXT UNIQUE NOT NULL,
      prn TEXT UNIQUE NOT NULL,
      admission_number TEXT UNIQUE,
      name TEXT NOT NULL,
      photo TEXT,
      class_course TEXT,
      division TEXT,
      semester INTEGER DEFAULT 1,
      gender TEXT CHECK(gender IN ('male','female','other')),
      date_of_birth DATE,
      phone TEXT,
      email TEXT,

      chest_number TEXT UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS judges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category_id INTEGER NOT NULL REFERENCES categories(id),
      date DATE,
      time TEXT,
      venue TEXT,
      max_participants INTEGER DEFAULT 50,
      group_size INTEGER DEFAULT 1,
      status TEXT DEFAULT 'upcoming' CHECK(status IN ('upcoming','ongoing','completed','cancelled')),
      allowed_semesters TEXT,
      results_finalized INTEGER DEFAULT 0,
      first_place_points INTEGER DEFAULT 5,
      second_place_points INTEGER DEFAULT 3,
      third_place_points INTEGER DEFAULT 1,
      participation_points INTEGER DEFAULT 0,
      created_by INTEGER REFERENCES users(id),
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS judge_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      judge_id INTEGER NOT NULL REFERENCES judges(id),
      event_id INTEGER NOT NULL REFERENCES events(id),
      assigned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(judge_id, event_id)
    );

    CREATE TABLE IF NOT EXISTS event_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id),
      event_id INTEGER NOT NULL REFERENCES events(id),
      registered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      status TEXT DEFAULT 'registered' CHECK(status IN ('registered','confirmed','withdrawn','withdrawal_pending','pending_group')),
      UNIQUE(student_id, event_id)
    );

    CREATE TABLE IF NOT EXISTS group_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES events(id),
      leader_student_id INTEGER NOT NULL REFERENCES students(id),
      team_name TEXT,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','complete','cancelled')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(event_id, leader_student_id)
    );

    CREATE TABLE IF NOT EXISTS group_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL REFERENCES group_registrations(id),
      student_id INTEGER NOT NULL REFERENCES students(id),
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined')),
      invited_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      responded_at DATETIME,
      UNIQUE(group_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES events(id),
      student_id INTEGER NOT NULL REFERENCES students(id),
      judge_id INTEGER NOT NULL REFERENCES judges(id),
      score REAL,
      remarks TEXT,
      submitted INTEGER DEFAULT 0,
      submitted_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(event_id, student_id, judge_id)
    );

    CREATE TABLE IF NOT EXISTS results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES events(id),
      student_id INTEGER NOT NULL REFERENCES students(id),
      final_score REAL DEFAULT 0,
      position INTEGER,
      points_awarded INTEGER DEFAULT 0,
      finalized INTEGER DEFAULT 0,
      finalized_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(event_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS certificates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cert_id TEXT UNIQUE NOT NULL,
      student_id INTEGER NOT NULL REFERENCES students(id),
      event_id INTEGER NOT NULL REFERENCES events(id),
      cert_type TEXT NOT NULL CHECK(cert_type IN ('participation','first','second','third','special')),
      issued_by INTEGER NOT NULL REFERENCES users(id),
      issued_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      is_printed INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT,
      details TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT UNIQUE NOT NULL,
      value TEXT,
      updated_by INTEGER REFERENCES users(id),
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Tutor accounts use a dedicated profile table; their API role is resolved at login.
  db.exec(`
    CREATE TABLE IF NOT EXISTS tutors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      department_code TEXT NOT NULL,
      department_name TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_tutors_department ON tutors(department_code);
  `);

  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  if (userCount.count === 0) {
    seed();
  }

  // ── Safe migrations for existing databases ──────────────────────────────────
  // Each ALTER TABLE is wrapped in try/catch: SQLite throws if column already exists.
  const runMigration = (sql: string) => {
    try { db.exec(sql); } catch { /* column already exists – skip */ }
  };

  runMigration(`ALTER TABLE events ADD COLUMN group_size INTEGER DEFAULT 1`);
  runMigration(`ALTER TABLE event_registrations ADD COLUMN group_reg_id INTEGER REFERENCES group_registrations(id)`);
  runMigration(`ALTER TABLE group_registrations ADD COLUMN team_name TEXT`);
  runMigration(`ALTER TABLE students ADD COLUMN semester INTEGER DEFAULT 1`);
  runMigration(`ALTER TABLE events ADD COLUMN allowed_semesters TEXT`);
  runMigration(`ALTER TABLE events ADD COLUMN allowed_departments TEXT`);
  // Existing registrations remain eligible; new registrations explicitly start pending.
  runMigration(`ALTER TABLE event_registrations ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved' CHECK(approval_status IN ('pending','approved','rejected'))`);
  // Student self-registration requires admin approval; existing accounts stay approved.
  runMigration(`ALTER TABLE users ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved' CHECK(approval_status IN ('pending','approved','rejected'))`);

  // Create group tables if not present (safe, uses IF NOT EXISTS)
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS group_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES events(id),
      leader_student_id INTEGER NOT NULL REFERENCES students(id),
      team_name TEXT,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','complete','cancelled')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(event_id, leader_student_id)
    );

    CREATE TABLE IF NOT EXISTS group_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL REFERENCES group_registrations(id),
      student_id INTEGER NOT NULL REFERENCES students(id),
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined')),
      invited_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      responded_at DATETIME,
      UNIQUE(group_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS chest_number_sequences (
      department_code TEXT NOT NULL,
      semester INTEGER NOT NULL,
      last_sequence INTEGER DEFAULT 0,
      PRIMARY KEY (department_code, semester)
    );
  `);

  runMigration(`ALTER TABLE students ADD COLUMN department_code TEXT`);
  runMigration(`ALTER TABLE students ADD COLUMN department_name TEXT`);
  runMigration(`ALTER TABLE students ADD COLUMN branch_code TEXT`);
  runMigration(`ALTER TABLE students ADD COLUMN branch_name TEXT`);

  // Migrate existing class_course if department_code is null
  try {
    const needMigration = db.prepare('SELECT COUNT(*) as c FROM students WHERE department_code IS NULL AND class_course IS NOT NULL').get() as { c: number };
    if (needMigration.c > 0) {
      db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
        UPDATE students SET 
          department_code = class_course,
          department_name = class_course
        WHERE department_code IS NULL AND class_course IS NOT NULL
      `);
    }
  } catch (e) {
    console.error("Migration error: ", e);
  }
  // Freeze the competition roster once judging starts; avoid changing the basis of results.
  for (const table of ['event_registrations', 'judge_assignments']) {
    for (const action of ['INSERT', 'UPDATE', 'DELETE']) {
      const ref = action === 'INSERT' ? 'NEW' : 'OLD';
      db.exec(`CREATE TRIGGER IF NOT EXISTS lock_${table}_${action}
        BEFORE ${action} ON ${table}
        WHEN EXISTS (SELECT 1 FROM scores WHERE event_id = ${ref}.event_id)
          OR EXISTS (SELECT 1 FROM events WHERE id = ${ref}.event_id AND results_finalized = 1)
        BEGIN SELECT RAISE(ABORT, 'Competition roster is locked after scoring begins'); END;`);
    }
  }

}

