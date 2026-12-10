-- Additive, non-destructive performance indexes for large-scale queries (1000+ students, analytics, notifications)
CREATE INDEX IF NOT EXISTS "idx_students_dept_sem" ON "students"("department_code", "semester");
CREATE INDEX IF NOT EXISTS "idx_students_name" ON "students"("name");
CREATE INDEX IF NOT EXISTS "idx_event_regs_registered_at" ON "event_registrations"("registered_at");
CREATE INDEX IF NOT EXISTS "idx_event_regs_group_reg" ON "event_registrations"("group_reg_id");
CREATE INDEX IF NOT EXISTS "idx_notifications_dedup" ON "notifications"("user_id", "type", "entity_type", "entity_id");
