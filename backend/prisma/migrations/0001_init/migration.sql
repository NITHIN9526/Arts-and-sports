-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "departments" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" SERIAL NOT NULL,
    "username" TEXT NOT NULL,
    "email" TEXT,
    "password_hash" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "must_change_password" BOOLEAN NOT NULL DEFAULT false,
    "approval_status" TEXT NOT NULL DEFAULT 'approved',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "user_id" INTEGER NOT NULL,
    "expires_at" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "color" TEXT NOT NULL DEFAULT '#8B5CF6',
    "icon" TEXT NOT NULL DEFAULT 'star',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admins" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutors" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "department_code" TEXT NOT NULL,
    "department_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tutors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "students" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "student_id" TEXT NOT NULL,
    "prn" TEXT NOT NULL,
    "admission_number" TEXT,
    "name" TEXT NOT NULL,
    "photo" TEXT,
    "department_code" TEXT,
    "department_name" TEXT,
    "branch_code" TEXT,
    "branch_name" TEXT,
    "class_course" TEXT,
    "division" TEXT,
    "semester" INTEGER NOT NULL DEFAULT 1,
    "gender" TEXT,
    "date_of_birth" DATE,
    "phone" TEXT,
    "email" TEXT,
    "chest_number" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "students_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chest_number_sequences" (
    "department_code" TEXT NOT NULL,
    "semester" INTEGER NOT NULL,
    "last_sequence" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chest_number_sequences_pkey" PRIMARY KEY ("department_code","semester")
);

-- CreateTable
CREATE TABLE "judges" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "judges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "events" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "category_id" INTEGER NOT NULL,
    "date" DATE,
    "time" TEXT,
    "venue" TEXT,
    "max_participants" INTEGER NOT NULL DEFAULT 50,
    "group_size" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'upcoming',
    "allowed_semesters" TEXT,
    "allowed_departments" TEXT,
    "academic_year" TEXT,
    "registration_deadline" DATE,
    "results_finalized" BOOLEAN NOT NULL DEFAULT false,
    "first_place_points" INTEGER NOT NULL DEFAULT 5,
    "second_place_points" INTEGER NOT NULL DEFAULT 3,
    "third_place_points" INTEGER NOT NULL DEFAULT 1,
    "participation_points" INTEGER NOT NULL DEFAULT 0,
    "created_by" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "judge_assignments" (
    "id" SERIAL NOT NULL,
    "judge_id" INTEGER NOT NULL,
    "event_id" INTEGER NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "judge_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_registrations" (
    "id" SERIAL NOT NULL,
    "student_id" INTEGER NOT NULL,
    "event_id" INTEGER NOT NULL,
    "group_reg_id" INTEGER,
    "registered_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'registered',
    "approval_status" TEXT NOT NULL DEFAULT 'approved',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_registrations" (
    "id" SERIAL NOT NULL,
    "event_id" INTEGER NOT NULL,
    "leader_student_id" INTEGER NOT NULL,
    "team_name" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_members" (
    "id" SERIAL NOT NULL,
    "group_id" INTEGER NOT NULL,
    "student_id" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "invited_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scores" (
    "id" SERIAL NOT NULL,
    "event_id" INTEGER NOT NULL,
    "student_id" INTEGER NOT NULL,
    "judge_id" INTEGER NOT NULL,
    "score" DOUBLE PRECISION,
    "remarks" TEXT,
    "submitted" BOOLEAN NOT NULL DEFAULT false,
    "submitted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "results" (
    "id" SERIAL NOT NULL,
    "event_id" INTEGER NOT NULL,
    "student_id" INTEGER NOT NULL,
    "final_score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "position" INTEGER,
    "points_awarded" INTEGER NOT NULL DEFAULT 0,
    "finalized" BOOLEAN NOT NULL DEFAULT false,
    "finalized_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certificates" (
    "id" SERIAL NOT NULL,
    "cert_id" TEXT NOT NULL,
    "verification_code" TEXT,
    "status" TEXT NOT NULL DEFAULT 'valid',
    "student_id" INTEGER NOT NULL,
    "event_id" INTEGER NOT NULL,
    "cert_type" TEXT NOT NULL,
    "issued_by" INTEGER NOT NULL,
    "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_printed" BOOLEAN NOT NULL DEFAULT false,
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_by" INTEGER,
    "revoke_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "certificates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certificate_verifications" (
    "id" SERIAL NOT NULL,
    "certificate_id" INTEGER NOT NULL,
    "cert_id" TEXT NOT NULL,
    "verification_code" TEXT NOT NULL,
    "checked_by_user_id" INTEGER,
    "action" TEXT NOT NULL,
    "status_snapshot" TEXT NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "certificate_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance" (
    "id" SERIAL NOT NULL,
    "event_id" INTEGER NOT NULL,
    "student_id" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'present',
    "marked_by" INTEGER,
    "marked_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER,
    "action" TEXT NOT NULL,
    "entity_type" TEXT,
    "entity_id" TEXT,
    "details" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "id" SERIAL NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT,
    "updated_by" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sports_teams" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "sport" TEXT NOT NULL,
    "department_code" TEXT NOT NULL,
    "department_name" TEXT NOT NULL,
    "captain_student_id" INTEGER NOT NULL,
    "max_members" INTEGER NOT NULL DEFAULT 15,
    "allow_member_leave" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_by" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sports_teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sports_team_members" (
    "id" SERIAL NOT NULL,
    "team_id" INTEGER NOT NULL,
    "student_id" INTEGER NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'member',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "invited_by" INTEGER,
    "invited_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sports_team_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tournaments" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "sport" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "department_scope" TEXT,
    "start_date" DATE,
    "end_date" DATE,
    "venue" TEXT,
    "status" TEXT NOT NULL DEFAULT 'registration_open',
    "max_teams" INTEGER NOT NULL DEFAULT 16,
    "win_points" INTEGER NOT NULL DEFAULT 3,
    "draw_points" INTEGER NOT NULL DEFAULT 1,
    "loss_points" INTEGER NOT NULL DEFAULT 0,
    "academic_year" TEXT,
    "winner_team_id" INTEGER,
    "runner_up_team_id" INTEGER,
    "created_by" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tournaments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tournament_teams" (
    "id" SERIAL NOT NULL,
    "tournament_id" INTEGER NOT NULL,
    "team_id" INTEGER NOT NULL,
    "seed" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'registered',
    "matches_played" INTEGER NOT NULL DEFAULT 0,
    "wins" INTEGER NOT NULL DEFAULT 0,
    "draws" INTEGER NOT NULL DEFAULT 0,
    "losses" INTEGER NOT NULL DEFAULT 0,
    "goals_for" INTEGER NOT NULL DEFAULT 0,
    "goals_against" INTEGER NOT NULL DEFAULT 0,
    "points" INTEGER NOT NULL DEFAULT 0,
    "registered_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tournament_teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tournament_matches" (
    "id" SERIAL NOT NULL,
    "tournament_id" INTEGER NOT NULL,
    "round_number" INTEGER NOT NULL DEFAULT 1,
    "round_name" TEXT,
    "match_number" INTEGER NOT NULL DEFAULT 1,
    "team_a_id" INTEGER,
    "team_b_id" INTEGER,
    "score_a" INTEGER,
    "score_b" INTEGER,
    "winner_team_id" INTEGER,
    "is_draw" BOOLEAN NOT NULL DEFAULT false,
    "match_date" DATE,
    "match_time" TEXT,
    "venue" TEXT,
    "official_id" INTEGER,
    "official_name" TEXT,
    "status" TEXT NOT NULL DEFAULT 'scheduled',
    "next_match_id" INTEGER,
    "next_slot" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tournament_matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "link" TEXT,
    "entity_type" TEXT,
    "entity_id" TEXT,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendar_events" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "department_code" TEXT,
    "event_date" DATE NOT NULL,
    "end_date" DATE,
    "start_time" TEXT,
    "end_time" TEXT,
    "venue" TEXT,
    "description" TEXT,
    "academic_year" TEXT,
    "linked_event_id" INTEGER,
    "linked_tournament_id" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "calendar_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "departments_code_key" ON "departments"("code");

-- CreateIndex
CREATE INDEX "idx_departments_active" ON "departments"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "idx_users_role_active" ON "users"("role", "is_active");

-- CreateIndex
CREATE INDEX "idx_users_approval_status" ON "users"("approval_status");

-- CreateIndex
CREATE INDEX "idx_sessions_user" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "idx_sessions_expires_at" ON "sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "categories_name_key" ON "categories"("name");

-- CreateIndex
CREATE INDEX "idx_categories_active" ON "categories"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "admins_user_id_key" ON "admins"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "tutors_user_id_key" ON "tutors"("user_id");

-- CreateIndex
CREATE INDEX "idx_tutors_department" ON "tutors"("department_code");

-- CreateIndex
CREATE UNIQUE INDEX "students_user_id_key" ON "students"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "students_student_id_key" ON "students"("student_id");

-- CreateIndex
CREATE UNIQUE INDEX "students_prn_key" ON "students"("prn");

-- CreateIndex
CREATE UNIQUE INDEX "students_admission_number_key" ON "students"("admission_number");

-- CreateIndex
CREATE UNIQUE INDEX "students_chest_number_key" ON "students"("chest_number");

-- CreateIndex
CREATE INDEX "idx_students_dept" ON "students"("department_code");

-- CreateIndex
CREATE INDEX "idx_students_prn" ON "students"("prn");

-- CreateIndex
CREATE UNIQUE INDEX "judges_user_id_key" ON "judges"("user_id");

-- CreateIndex
CREATE INDEX "idx_events_date_year" ON "events"("date", "academic_year", "is_active");

-- CreateIndex
CREATE INDEX "idx_events_active_status" ON "events"("is_active", "status", "category_id");

-- CreateIndex
CREATE INDEX "idx_judge_assign_judge" ON "judge_assignments"("judge_id", "event_id");

-- CreateIndex
CREATE UNIQUE INDEX "judge_assignments_judge_id_event_id_key" ON "judge_assignments"("judge_id", "event_id");

-- CreateIndex
CREATE INDEX "idx_event_regs_event_approval" ON "event_registrations"("event_id", "approval_status", "status");

-- CreateIndex
CREATE INDEX "idx_event_regs_student_status" ON "event_registrations"("student_id", "status", "approval_status");

-- CreateIndex
CREATE UNIQUE INDEX "event_registrations_student_id_event_id_key" ON "event_registrations"("student_id", "event_id");

-- CreateIndex
CREATE UNIQUE INDEX "group_registrations_event_id_leader_student_id_key" ON "group_registrations"("event_id", "leader_student_id");

-- CreateIndex
CREATE INDEX "idx_group_members_student" ON "group_members"("student_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "group_members_group_id_student_id_key" ON "group_members"("group_id", "student_id");

-- CreateIndex
CREATE INDEX "idx_scores_event_judge" ON "scores"("event_id", "judge_id");

-- CreateIndex
CREATE UNIQUE INDEX "scores_event_id_student_id_judge_id_key" ON "scores"("event_id", "student_id", "judge_id");

-- CreateIndex
CREATE INDEX "idx_results_event_final" ON "results"("event_id", "finalized");

-- CreateIndex
CREATE INDEX "idx_results_student_final" ON "results"("student_id", "finalized");

-- CreateIndex
CREATE UNIQUE INDEX "results_event_id_student_id_key" ON "results"("event_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_cert_id_key" ON "certificates"("cert_id");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_verification_code_key" ON "certificates"("verification_code");

-- CreateIndex
CREATE INDEX "idx_cert_student" ON "certificates"("student_id", "status");

-- CreateIndex
CREATE INDEX "idx_cert_verifications_cert" ON "certificate_verifications"("certificate_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_attendance_event_status" ON "attendance"("event_id", "status");

-- CreateIndex
CREATE INDEX "idx_attendance_student" ON "attendance"("student_id");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_event_id_student_id_key" ON "attendance"("event_id", "student_id");

-- CreateIndex
CREATE INDEX "idx_audit_logs_created_action" ON "audit_logs"("created_at", "action", "entity_type");

-- CreateIndex
CREATE UNIQUE INDEX "system_settings_key_key" ON "system_settings"("key");

-- CreateIndex
CREATE INDEX "idx_teams_dept_sport" ON "sports_teams"("department_code", "sport", "status");

-- CreateIndex
CREATE UNIQUE INDEX "sports_teams_department_code_sport_name_key" ON "sports_teams"("department_code", "sport", "name");

-- CreateIndex
CREATE INDEX "idx_team_members_student" ON "sports_team_members"("student_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "sports_team_members_team_id_student_id_key" ON "sports_team_members"("team_id", "student_id");

-- CreateIndex
CREATE INDEX "idx_tournaments_sport_status" ON "tournaments"("sport", "status");

-- CreateIndex
CREATE INDEX "idx_tournaments_dates_year" ON "tournaments"("start_date", "academic_year", "status");

-- CreateIndex
CREATE UNIQUE INDEX "tournament_teams_tournament_id_team_id_key" ON "tournament_teams"("tournament_id", "team_id");

-- CreateIndex
CREATE INDEX "idx_tournament_matches_tid" ON "tournament_matches"("tournament_id", "round_number", "match_number");

-- CreateIndex
CREATE INDEX "idx_notifications_user" ON "notifications"("user_id", "is_read", "created_at");

-- CreateIndex
CREATE INDEX "idx_calendar_events_date" ON "calendar_events"("event_date", "is_active");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admins" ADD CONSTRAINT "admins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutors" ADD CONSTRAINT "tutors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutors" ADD CONSTRAINT "tutors_department_code_fkey" FOREIGN KEY ("department_code") REFERENCES "departments"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "students" ADD CONSTRAINT "students_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "students" ADD CONSTRAINT "students_department_code_fkey" FOREIGN KEY ("department_code") REFERENCES "departments"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chest_number_sequences" ADD CONSTRAINT "chest_number_sequences_department_code_fkey" FOREIGN KEY ("department_code") REFERENCES "departments"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judges" ADD CONSTRAINT "judges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_assignments" ADD CONSTRAINT "judge_assignments_judge_id_fkey" FOREIGN KEY ("judge_id") REFERENCES "judges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_assignments" ADD CONSTRAINT "judge_assignments_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_group_reg_id_fkey" FOREIGN KEY ("group_reg_id") REFERENCES "group_registrations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_registrations" ADD CONSTRAINT "group_registrations_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_registrations" ADD CONSTRAINT "group_registrations_leader_student_id_fkey" FOREIGN KEY ("leader_student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "group_registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scores" ADD CONSTRAINT "scores_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scores" ADD CONSTRAINT "scores_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scores" ADD CONSTRAINT "scores_judge_id_fkey" FOREIGN KEY ("judge_id") REFERENCES "judges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "results" ADD CONSTRAINT "results_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "results" ADD CONSTRAINT "results_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_issued_by_fkey" FOREIGN KEY ("issued_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificate_verifications" ADD CONSTRAINT "certificate_verifications_certificate_id_fkey" FOREIGN KEY ("certificate_id") REFERENCES "certificates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificate_verifications" ADD CONSTRAINT "certificate_verifications_checked_by_user_id_fkey" FOREIGN KEY ("checked_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_marked_by_fkey" FOREIGN KEY ("marked_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sports_teams" ADD CONSTRAINT "sports_teams_department_code_fkey" FOREIGN KEY ("department_code") REFERENCES "departments"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sports_teams" ADD CONSTRAINT "sports_teams_captain_student_id_fkey" FOREIGN KEY ("captain_student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sports_teams" ADD CONSTRAINT "sports_teams_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sports_team_members" ADD CONSTRAINT "sports_team_members_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "sports_teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sports_team_members" ADD CONSTRAINT "sports_team_members_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sports_team_members" ADD CONSTRAINT "sports_team_members_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_winner_team_id_fkey" FOREIGN KEY ("winner_team_id") REFERENCES "sports_teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_runner_up_team_id_fkey" FOREIGN KEY ("runner_up_team_id") REFERENCES "sports_teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournament_teams" ADD CONSTRAINT "tournament_teams_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournament_teams" ADD CONSTRAINT "tournament_teams_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "sports_teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournament_matches" ADD CONSTRAINT "tournament_matches_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournament_matches" ADD CONSTRAINT "tournament_matches_team_a_id_fkey" FOREIGN KEY ("team_a_id") REFERENCES "sports_teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournament_matches" ADD CONSTRAINT "tournament_matches_team_b_id_fkey" FOREIGN KEY ("team_b_id") REFERENCES "sports_teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournament_matches" ADD CONSTRAINT "tournament_matches_winner_team_id_fkey" FOREIGN KEY ("winner_team_id") REFERENCES "sports_teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournament_matches" ADD CONSTRAINT "tournament_matches_official_id_fkey" FOREIGN KEY ("official_id") REFERENCES "judges"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournament_matches" ADD CONSTRAINT "tournament_matches_next_match_id_fkey" FOREIGN KEY ("next_match_id") REFERENCES "tournament_matches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_linked_event_id_fkey" FOREIGN KEY ("linked_event_id") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_linked_tournament_id_fkey" FOREIGN KEY ("linked_tournament_id") REFERENCES "tournaments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- PostgreSQL CHECK constraints for domain integrity
ALTER TABLE "users"
  ADD CONSTRAINT "chk_users_role" CHECK ("role" IN ('superadmin', 'admin', 'judge', 'student')),
  ADD CONSTRAINT "chk_users_approval_status" CHECK ("approval_status" IN ('pending', 'approved', 'rejected'));

ALTER TABLE "students"
  ADD CONSTRAINT "chk_students_semester" CHECK ("semester" BETWEEN 1 AND 6),
  ADD CONSTRAINT "chk_students_gender" CHECK ("gender" IS NULL OR "gender" IN ('male', 'female', 'other'));

ALTER TABLE "chest_number_sequences"
  ADD CONSTRAINT "chk_chest_seq_semester" CHECK ("semester" BETWEEN 1 AND 6),
  ADD CONSTRAINT "chk_chest_seq_last_sequence" CHECK ("last_sequence" >= 0);

ALTER TABLE "events"
  ADD CONSTRAINT "chk_events_status" CHECK ("status" IN ('upcoming', 'ongoing', 'completed', 'cancelled')),
  ADD CONSTRAINT "chk_events_max_participants" CHECK ("max_participants" > 0),
  ADD CONSTRAINT "chk_events_group_size" CHECK ("group_size" >= 1),
  ADD CONSTRAINT "chk_events_points" CHECK ("first_place_points" >= 0 AND "second_place_points" >= 0 AND "third_place_points" >= 0 AND "participation_points" >= 0);

ALTER TABLE "event_registrations"
  ADD CONSTRAINT "chk_event_regs_status" CHECK ("status" IN ('registered', 'confirmed', 'withdrawn', 'withdrawal_pending', 'pending_group')),
  ADD CONSTRAINT "chk_event_regs_approval_status" CHECK ("approval_status" IN ('pending', 'approved', 'rejected'));

ALTER TABLE "group_registrations"
  ADD CONSTRAINT "chk_group_regs_status" CHECK ("status" IN ('pending', 'complete', 'cancelled'));

ALTER TABLE "group_members"
  ADD CONSTRAINT "chk_group_members_status" CHECK ("status" IN ('pending', 'accepted', 'declined'));

ALTER TABLE "scores"
  ADD CONSTRAINT "chk_scores_range" CHECK ("score" IS NULL OR ("score" >= 0 AND "score" <= 100));

ALTER TABLE "certificates"
  ADD CONSTRAINT "chk_certificates_type" CHECK ("cert_type" IN ('participation', 'first', 'second', 'third', 'special')),
  ADD CONSTRAINT "chk_certificates_status" CHECK ("status" IN ('valid', 'revoked'));

ALTER TABLE "certificate_verifications"
  ADD CONSTRAINT "chk_cert_verifications_action" CHECK ("action" IN ('issued', 'verified', 'public_lookup', 'revoked', 'restored')),
  ADD CONSTRAINT "chk_cert_verifications_status" CHECK ("status_snapshot" IN ('valid', 'revoked'));

ALTER TABLE "attendance"
  ADD CONSTRAINT "chk_attendance_status" CHECK ("status" IN ('present', 'absent', 'excused'));

ALTER TABLE "sports_teams"
  ADD CONSTRAINT "chk_sports_teams_max_members" CHECK ("max_members" BETWEEN 2 AND 50),
  ADD CONSTRAINT "chk_sports_teams_status" CHECK ("status" IN ('active', 'inactive'));

ALTER TABLE "sports_team_members"
  ADD CONSTRAINT "chk_sports_team_members_role" CHECK ("role" IN ('captain', 'member')),
  ADD CONSTRAINT "chk_sports_team_members_status" CHECK ("status" IN ('pending', 'accepted', 'rejected', 'removed', 'left'));

ALTER TABLE "tournaments"
  ADD CONSTRAINT "chk_tournaments_format" CHECK ("format" IN ('knockout', 'league')),
  ADD CONSTRAINT "chk_tournaments_status" CHECK ("status" IN ('draft', 'registration_open', 'ongoing', 'completed', 'cancelled')),
  ADD CONSTRAINT "chk_tournaments_max_teams" CHECK ("max_teams" >= 2);

ALTER TABLE "tournament_teams"
  ADD CONSTRAINT "chk_tournament_teams_status" CHECK ("status" IN ('registered', 'withdrawn'));

ALTER TABLE "tournament_matches"
  ADD CONSTRAINT "chk_tournament_matches_status" CHECK ("status" IN ('scheduled', 'live', 'completed', 'bye', 'cancelled')),
  ADD CONSTRAINT "chk_tournament_matches_next_slot" CHECK ("next_slot" IS NULL OR "next_slot" IN ('A', 'B'));

ALTER TABLE "calendar_events"
  ADD CONSTRAINT "chk_calendar_events_type" CHECK ("event_type" IN ('arts', 'sports', 'track', 'tournament', 'deadline', 'general'));

-- Freeze competition roster once judging begins or results are finalized
CREATE OR REPLACE FUNCTION prevent_locked_roster_change()
RETURNS TRIGGER AS $$
DECLARE
  target_event_id INTEGER;
BEGIN
  target_event_id := COALESCE(NEW.event_id, OLD.event_id);
  IF EXISTS (SELECT 1 FROM scores WHERE event_id = target_event_id)
     OR EXISTS (SELECT 1 FROM events WHERE id = target_event_id AND results_finalized = true) THEN
    RAISE EXCEPTION 'Competition roster is locked after scoring begins';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_lock_event_registrations ON "event_registrations";
CREATE TRIGGER trg_lock_event_registrations
  BEFORE INSERT OR UPDATE OR DELETE ON "event_registrations"
  FOR EACH ROW EXECUTE FUNCTION prevent_locked_roster_change();

DROP TRIGGER IF EXISTS trg_lock_judge_assignments ON "judge_assignments";
CREATE TRIGGER trg_lock_judge_assignments
  BEFORE INSERT OR UPDATE OR DELETE ON "judge_assignments"
  FOR EACH ROW EXECUTE FUNCTION prevent_locked_roster_change();
