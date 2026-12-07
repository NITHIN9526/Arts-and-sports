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

export async function createDatabaseBackup(targetPath?: string): Promise<string> {
  if (databasePath === ':memory:') {
    throw new Error('Cannot backup an in-memory database');
  }
  const backupDir = path.join(dataDir, 'backups');
  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = targetPath || path.join(backupDir, `sports_arts_${stamp}.db`);
  await db.backup(dest);
  try { fs.chmodSync(dest, 0o600); } catch { /* ignore */ }
  return dest;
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

  // ── Upgrade tables: Sports Teams, Tournaments, Notifications ──
  db.exec(`
    CREATE TABLE IF NOT EXISTS sports_teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      sport TEXT NOT NULL,
      department_code TEXT NOT NULL,
      department_name TEXT NOT NULL,
      captain_student_id INTEGER NOT NULL REFERENCES students(id),
      max_members INTEGER NOT NULL DEFAULT 15,
      allow_member_leave INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
      created_by INTEGER REFERENCES users(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(department_code, sport, name)
    );

    CREATE TABLE IF NOT EXISTS sports_team_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES sports_teams(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id),
      role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('captain','member')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected','removed','left')),
      invited_by INTEGER REFERENCES users(id),
      invited_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      responded_at DATETIME,
      UNIQUE(team_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS tournaments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      sport TEXT NOT NULL,
      format TEXT NOT NULL CHECK(format IN ('knockout','league')),
      department_scope TEXT,
      start_date DATE,
      end_date DATE,
      venue TEXT,
      status TEXT NOT NULL DEFAULT 'registration_open' CHECK(status IN ('draft','registration_open','ongoing','completed','cancelled')),
      max_teams INTEGER NOT NULL DEFAULT 16,
      win_points INTEGER NOT NULL DEFAULT 3,
      draw_points INTEGER NOT NULL DEFAULT 1,
      loss_points INTEGER NOT NULL DEFAULT 0,
      winner_team_id INTEGER REFERENCES sports_teams(id),
      runner_up_team_id INTEGER REFERENCES sports_teams(id),
      created_by INTEGER REFERENCES users(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS tournament_teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      team_id INTEGER NOT NULL REFERENCES sports_teams(id),
      seed INTEGER,
      status TEXT NOT NULL DEFAULT 'registered' CHECK(status IN ('registered','withdrawn')),
      matches_played INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0,
      draws INTEGER NOT NULL DEFAULT 0,
      losses INTEGER NOT NULL DEFAULT 0,
      goals_for INTEGER NOT NULL DEFAULT 0,
      goals_against INTEGER NOT NULL DEFAULT 0,
      points INTEGER NOT NULL DEFAULT 0,
      registered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(tournament_id, team_id)
    );

    CREATE TABLE IF NOT EXISTS tournament_matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      round_number INTEGER NOT NULL DEFAULT 1,
      round_name TEXT,
      match_number INTEGER NOT NULL DEFAULT 1,
      team_a_id INTEGER REFERENCES sports_teams(id),
      team_b_id INTEGER REFERENCES sports_teams(id),
      score_a INTEGER,
      score_b INTEGER,
      winner_team_id INTEGER REFERENCES sports_teams(id),
      is_draw INTEGER NOT NULL DEFAULT 0,
      match_date DATE,
      match_time TEXT,
      venue TEXT,
      official_id INTEGER REFERENCES judges(id),
      official_name TEXT,
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','live','completed','bye','cancelled')),
      next_match_id INTEGER REFERENCES tournament_matches(id),
      next_slot TEXT CHECK(next_slot IN ('A','B')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      link TEXT,
      entity_type TEXT,
      entity_id TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS calendar_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      event_type TEXT NOT NULL CHECK(event_type IN ('arts','sports','track','tournament','deadline','general')),
      department_code TEXT,
      event_date DATE NOT NULL,
      end_date DATE,
      start_time TEXT,
      end_time TEXT,
      venue TEXT,
      description TEXT,
      academic_year TEXT,
      linked_event_id INTEGER REFERENCES events(id) ON DELETE SET NULL,
      linked_tournament_id INTEGER REFERENCES tournaments(id) ON DELETE SET NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS certificate_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      certificate_id INTEGER NOT NULL REFERENCES certificates(id) ON DELETE CASCADE,
      cert_id TEXT NOT NULL,
      verification_code TEXT NOT NULL,
      checked_by_user_id INTEGER REFERENCES users(id),
      action TEXT NOT NULL CHECK(action IN ('issued','verified','public_lookup','revoked','restored')),
      status_snapshot TEXT NOT NULL CHECK(status_snapshot IN ('valid','revoked')),
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Performance and uniqueness indexes
    CREATE INDEX IF NOT EXISTS idx_students_dept ON students(department_code);
    CREATE INDEX IF NOT EXISTS idx_students_prn ON students(prn);
    CREATE INDEX IF NOT EXISTS idx_event_regs_event_approval ON event_registrations(event_id, approval_status, status);
    CREATE INDEX IF NOT EXISTS idx_scores_event_judge ON scores(event_id, judge_id);
    CREATE INDEX IF NOT EXISTS idx_results_event_final ON results(event_id, finalized);
    CREATE INDEX IF NOT EXISTS idx_results_student_final ON results(student_id, finalized);
    CREATE INDEX IF NOT EXISTS idx_teams_dept_sport ON sports_teams(department_code, sport, status);
    CREATE INDEX IF NOT EXISTS idx_team_members_student ON sports_team_members(student_id, status);
    CREATE INDEX IF NOT EXISTS idx_tournaments_sport_status ON tournaments(sport, status);
    CREATE INDEX IF NOT EXISTS idx_tournament_matches_tid ON tournament_matches(tournament_id, round_number, match_number);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at);
    CREATE INDEX IF NOT EXISTS idx_calendar_events_date ON calendar_events(event_date, is_active);
    CREATE INDEX IF NOT EXISTS idx_cert_verifications_cert ON certificate_verifications(certificate_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created_action ON audit_logs(created_at, action, entity_type);
  `);

  // Safe column additions for existing databases
  runMigration(`ALTER TABLE events ADD COLUMN academic_year TEXT`);
  runMigration(`ALTER TABLE events ADD COLUMN registration_deadline DATE`);
  runMigration(`ALTER TABLE tournaments ADD COLUMN academic_year TEXT`);
  runMigration(`ALTER TABLE certificates ADD COLUMN verification_code TEXT`);
  runMigration(`ALTER TABLE certificates ADD COLUMN status TEXT NOT NULL DEFAULT 'valid'`);
  runMigration(`ALTER TABLE certificates ADD COLUMN revoked_at DATETIME`);
  runMigration(`ALTER TABLE certificates ADD COLUMN revoked_by INTEGER REFERENCES users(id)`);
  runMigration(`ALTER TABLE certificates ADD COLUMN revoke_reason TEXT`);

  // Ensure existing certificates receive deterministic unique verification codes
  db.exec(`
    UPDATE certificates
    SET verification_code = 'VER-' || REPLACE(cert_id, 'CERT-', '')
    WHERE verification_code IS NULL OR TRIM(verification_code) = '';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_cert_verification_code ON certificates(verification_code);
    CREATE INDEX IF NOT EXISTS idx_events_date_year ON events(date, academic_year, is_active);
    CREATE INDEX IF NOT EXISTS idx_events_active_status ON events(is_active, status, category_id);
    CREATE INDEX IF NOT EXISTS idx_tournaments_dates_year ON tournaments(start_date, academic_year, status);
    CREATE INDEX IF NOT EXISTS idx_event_regs_student_status ON event_registrations(student_id, status, approval_status);
    CREATE INDEX IF NOT EXISTS idx_judge_assign_judge ON judge_assignments(judge_id, event_id);
    CREATE INDEX IF NOT EXISTS idx_cert_student ON certificates(student_id, status);
    CREATE INDEX IF NOT EXISTS idx_group_members_student ON group_members(student_id, status);
  `);

  // Safe cleanup migration for removed QR attendance tables
  db.exec(`
    DROP TABLE IF EXISTS attendance_records;
    DROP TABLE IF EXISTS qr_passes;
  `);

  // Safe default settings for new modules (never overwrites existing settings)
  const insertIgnoreSetting = db.prepare('INSERT OR IGNORE INTO system_settings (key, value) VALUES (?, ?)');
  insertIgnoreSetting.run('default_team_max_members', '15');
  insertIgnoreSetting.run('allow_team_leave', 'true');
  insertIgnoreSetting.run('supported_sports', JSON.stringify(['Football', 'Cricket', 'Volleyball', 'Basketball', 'Badminton', 'Table Tennis', 'Kabaddi', 'Throwball', 'Chess', 'Athletics Relay']));
  insertIgnoreSetting.run('academic_year', '2026-2027');

}

