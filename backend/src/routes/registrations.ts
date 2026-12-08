import express from 'express';
import { prisma, pool, formatDateOnly, isUniqueViolation, isRosterLockedError } from '../db/database';
import { authenticateToken, requireAdmin, requireStudent } from '../middleware/auth';
import { logAction } from '../middleware/audit';
import { createNotification, getStudentUserId } from '../lib/notifications';
import { invalidateCachePrefix } from '../lib/cache';

const router = express.Router();

router.get('/', authenticateToken, requireAdmin, async (req, res) => {
  const search = req.query.search as string;
  const eventId = req.query.event_id as string;
  const status = req.query.status as string;
  const approvalStatus = req.query.approval_status as string;
  const department = req.query.department as string;
  const semester = req.query.semester as string;
  const page = parseInt(req.query.page as string, 10) || 1;
  const limit = parseInt(req.query.limit as string, 10) || 50;
  const offset = (page - 1) * limit;

  try {
    const conditions: string[] = ['1=1'];
    const params: any[] = [];

    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(s.name ILIKE $${idx} OR s.prn ILIKE $${idx} OR e.name ILIKE $${idx} OR s.chest_number ILIKE $${idx})`);
    }
    if (eventId) {
      params.push(Number(eventId));
      conditions.push(`er.event_id = $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`er.status = $${params.length}`);
    }
    if (approvalStatus && ['pending', 'approved', 'rejected'].includes(approvalStatus)) {
      params.push(approvalStatus);
      conditions.push(`er.approval_status = $${params.length}`);
    }
    if (department) {
      params.push(department);
      conditions.push(`s.department_code = $${params.length}`);
    }
    if (semester) {
      params.push(Number(semester));
      conditions.push(`s.semester = $${params.length}`);
    }

    const baseQuery = `
      FROM event_registrations er
      JOIN students s ON er.student_id = s.id
      JOIN events e ON er.event_id = e.id
      JOIN categories c ON e.category_id = c.id
      WHERE ${conditions.join(' AND ')}
    `;

    const [totalRes, regsRes, pendingRes] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS c ${baseQuery}`, params),
      pool.query(
        `SELECT er.*, s.name AS student_name, s.prn, s.chest_number, s.department_code AS department, s.semester,
                e.name AS event_name, e.group_size AS event_group_size, c.name AS category_name
         ${baseQuery}
         ORDER BY CASE WHEN er.approval_status = 'pending' AND er.status = 'registered' THEN 0 ELSE 1 END,
                  er.registered_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS c
         FROM event_registrations
         WHERE approval_status = 'pending' AND status NOT IN ('withdrawn', 'withdrawal_pending', 'pending_group')`
      ),
    ]);

    res.json({
      data: regsRes.rows,
      total: Number(totalRes.rows[0]?.c || 0),
      pendingCount: Number(pendingRes.rows[0]?.c || 0),
      page,
      limit,
    });
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.get('/event/:eventId', authenticateToken, async (req: any, res) => {
  if (!['admin', 'superadmin', 'judge'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  const eventId = Number(req.params.eventId);

  try {
    if (req.user.role === 'judge') {
      const judge = await prisma.judge.findUnique({ where: { user_id: Number(req.user.id) }, select: { id: true } });
      const assign = judge
        ? await prisma.judgeAssignment.findUnique({
            where: { judge_id_event_id: { judge_id: judge.id, event_id: eventId } },
            select: { id: true },
          })
        : null;
      if (!assign) return res.status(403).json({ error: 'Not assigned to this event' });
    }

    const { rows } = await pool.query(
      `SELECT er.*, s.name AS student_name, s.chest_number
       FROM event_registrations er
       JOIN students s ON er.student_id = s.id
       WHERE er.event_id = $1`,
      [eventId]
    );
    res.json(rows);
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.post('/event/:eventId', authenticateToken, requireStudent, async (req: any, res) => {
  const eventId = Number(req.params.eventId);
  try {
    const student = await prisma.student.findUnique({
      where: { user_id: Number(req.user.id) },
      select: { id: true, gender: true, semester: true, department_code: true },
    });
    if (!student) return res.status(404).json({ error: 'Student profile not found' });

    const { rows } = await pool.query(
      `SELECT name, status, allowed_semesters, allowed_departments, max_participants
       FROM events
       WHERE id = $1`,
      [eventId]
    );
    const event = rows[0];
    if (!event) return res.status(404).json({ error: 'Event not found' });

    const hasBoys = /\bboys\b/i.test(event.name);
    const hasGirls = /\bgirls\b/i.test(event.name);
    if (hasBoys && !hasGirls && student.gender !== 'male') return res.status(400).json({ error: 'This event is restricted to boys' });
    if (hasGirls && !hasBoys && student.gender !== 'female') return res.status(400).json({ error: 'This event is restricted to girls' });

    if (event.allowed_semesters) {
      try {
        const allowed = JSON.parse(event.allowed_semesters);
        if (Array.isArray(allowed) && allowed.length > 0 && !allowed.includes(student.semester)) {
          return res.status(400).json({
            error: `Event is restricted to specific semesters. You are in Semester ${student.semester || 1}.`,
          });
        }
      } catch { /* ignore */ }
    }

    if (event.allowed_departments) {
      try {
        const allowedDepts = JSON.parse(event.allowed_departments);
        if (Array.isArray(allowedDepts) && allowedDepts.length > 0 && !allowedDepts.includes(student.department_code)) {
          return res.status(400).json({
            error: `Event is restricted to specific departments. Your department (${student.department_code || 'None'}) is not eligible.`,
          });
        }
      } catch { /* ignore */ }
    }

    if (event.status !== 'upcoming') return res.status(400).json({ error: 'Event is not upcoming' });

    const outcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.eventRegistration.findUnique({
        where: { student_id_event_id: { student_id: student.id, event_id: eventId } },
        select: { status: true, approval_status: true },
      });

      if (existing && existing.status !== 'withdrawn') {
        if (existing.approval_status === 'rejected') {
          return { errorStatus: 409, error: 'Your registration for this event was rejected by an administrator.' };
        }
        if (existing.status === 'pending_group') {
          return { errorStatus: 409, error: 'You already have a pending group registration for this event' };
        }
        return { errorStatus: 409, error: 'You are already registered for this event' };
      }

      const activeCount = await tx.eventRegistration.count({
        where: {
          event_id: eventId,
          status: { not: 'withdrawn' },
          approval_status: { not: 'rejected' },
        },
      });
      if (activeCount >= Number(event.max_participants)) {
        return { errorStatus: 400, error: 'Event is full' };
      }

      if (existing && existing.status === 'withdrawn') {
        await tx.eventRegistration.update({
          where: { student_id_event_id: { student_id: student.id, event_id: eventId } },
          data: { status: 'registered', approval_status: 'pending', group_reg_id: null, registered_at: new Date() },
        });
      } else {
        await tx.eventRegistration.create({
          data: { student_id: student.id, event_id: eventId, status: 'registered', approval_status: 'pending' },
        });
      }
      return { ok: true };
    });

    if ('errorStatus' in outcome && outcome.errorStatus) {
      return res.status(outcome.errorStatus).json({ error: outcome.error });
    }

    await logAction(req.user.id, 'CREATE', 'event_registrations', `${student.id}-${eventId}`, 'Registered for event');
    res.status(201).json({
      success: true,
      approval_status: 'pending',
      message: 'Registration submitted. Waiting for Admin Approval.',
    });
  } catch (e: any) {
    if (isUniqueViolation(e)) return res.status(409).json({ error: 'You are already registered for this event' });
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.delete('/event/:eventId', authenticateToken, requireStudent, async (req: any, res) => {
  const eventId = Number(req.params.eventId);
  try {
    const student = await prisma.student.findUnique({ where: { user_id: Number(req.user.id) }, select: { id: true } });
    if (!student) return res.status(404).json({ error: 'Not registered' });

    const reg = await prisma.eventRegistration.findUnique({
      where: { student_id_event_id: { student_id: student.id, event_id: eventId } },
      select: { status: true, approval_status: true },
    });
    if (!reg) return res.status(404).json({ error: 'Not registered' });
    if (reg.approval_status === 'rejected') return res.status(400).json({ error: 'Rejected registrations cannot be withdrawn' });
    if (reg.status !== 'registered') return res.status(400).json({ error: 'Cannot withdraw' });

    await prisma.eventRegistration.update({
      where: { student_id_event_id: { student_id: student.id, event_id: eventId } },
      data: { status: 'withdrawal_pending' },
    });
    await logAction(req.user.id, 'UPDATE', 'event_registrations', `${student.id}-${eventId}`, 'Requested withdrawal from event');
    res.json({ success: true });
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.get('/me', authenticateToken, requireStudent, async (req: any, res) => {
  try {
    const student = await prisma.student.findUnique({ where: { user_id: Number(req.user.id) }, select: { id: true } });
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const { rows } = await pool.query(
      `SELECT er.*, e.name AS event_name, e.date, c.name AS category_name, gr.team_name
       FROM event_registrations er
       JOIN events e ON er.event_id = e.id
       JOIN categories c ON e.category_id = c.id
       LEFT JOIN group_members gm ON gm.student_id = er.student_id
       LEFT JOIN group_registrations gr ON gr.id = gm.group_id AND gr.event_id = e.id
       WHERE er.student_id = $1`,
      [student.id]
    );
    res.json(rows.map((r) => ({ ...r, date: formatDateOnly(r.date) })));
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.get('/student/:studentId', authenticateToken, async (req: any, res) => {
  const targetStudentId = Number(req.params.studentId);
  try {
    if (!['student', 'tutor', 'admin', 'superadmin'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (req.user.role === 'student') {
      const student = await prisma.student.findUnique({ where: { user_id: Number(req.user.id) }, select: { id: true } });
      if (!student || student.id !== targetStudentId) return res.status(403).json({ error: 'Forbidden' });
    }
    if (req.user.role === 'tutor') {
      const target = await prisma.student.findUnique({ where: { id: targetStudentId }, select: { department_code: true } });
      if (!target || target.department_code !== req.user.departmentCode) {
        return res.status(403).json({ error: 'You can only view registrations for students in your assigned department' });
      }
    }

    const { rows } = await pool.query(
      `SELECT er.*, e.name AS event_name, e.date, c.name AS category_name, gr.team_name
       FROM event_registrations er
       JOIN events e ON er.event_id = e.id
       JOIN categories c ON e.category_id = c.id
       LEFT JOIN group_members gm ON gm.student_id = er.student_id
       LEFT JOIN group_registrations gr ON gr.id = gm.group_id AND gr.event_id = e.id
       WHERE er.student_id = $1`,
      [targetStudentId]
    );
    res.json(rows.map((r) => ({ ...r, date: formatDateOnly(r.date) })));
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

router.put('/event/:eventId/student/:studentId', authenticateToken, requireAdmin, async (req: any, res) => {
  const eventId = Number(req.params.eventId);
  const studentId = Number(req.params.studentId);
  const { status, approval_status } = req.body || {};

  if (approval_status !== undefined) {
    if (!['approved', 'rejected'].includes(approval_status)) {
      return res.status(400).json({ error: 'Approval status must be approved or rejected' });
    }
    try {
      const outcome = await prisma.$transaction(async (tx) => {
        const reg = await tx.eventRegistration.findUnique({
          where: { student_id_event_id: { student_id: studentId, event_id: eventId } },
          select: { status: true, approval_status: true },
        });
        if (!reg) return { errorStatus: 404, error: 'Registration not found' };
        if (['withdrawn', 'withdrawal_pending', 'pending_group'].includes(reg.status)) {
          return { errorStatus: 400, error: 'Registration is not ready for approval' };
        }
        if (reg.approval_status !== 'pending') {
          return { errorStatus: 409, error: `Registration has already been ${reg.approval_status}` };
        }

        const ev = await tx.event.findUnique({
          where: { id: eventId },
          select: { name: true, max_participants: true },
        });
        if (!ev) return { errorStatus: 404, error: 'Event not found' };

        if (approval_status === 'approved') {
          const approvedCount = await tx.eventRegistration.count({
            where: {
              event_id: eventId,
              approval_status: 'approved',
              status: { not: 'withdrawn' },
            },
          });
          if (approvedCount >= Number(ev.max_participants)) {
            return { errorStatus: 409, error: 'Event has reached maximum approved capacity' };
          }
        }

        await tx.eventRegistration.update({
          where: { student_id_event_id: { student_id: studentId, event_id: eventId } },
          data: { approval_status },
        });
        return { ok: true, eventName: ev.name };
      });

      if ('errorStatus' in outcome && outcome.errorStatus) {
        return res.status(outcome.errorStatus).json({ error: outcome.error });
      }

      const studentUserId = await getStudentUserId(studentId);
      if (studentUserId) {
        await createNotification({
          userId: studentUserId,
          type: approval_status === 'approved' ? 'registration_approved' : 'registration_rejected',
          title: approval_status === 'approved' ? 'Registration Approved' : 'Registration Rejected',
          message:
            approval_status === 'approved'
              ? `Your registration for ${outcome.eventName || 'an event'} has been approved.`
              : `Your registration for ${outcome.eventName || 'an event'} has been rejected by an administrator.`,
          link: '/student/registrations',
          entityType: 'event_registration',
          entityId: `${eventId}-${studentId}`,
        });
      }
      await logAction(req.user.id, 'UPDATE', 'event_registrations', `${studentId}-${eventId}`, `Participation registration ${approval_status}`);
      invalidateCachePrefix('points:');
      return res.json({ success: true, approval_status });
    } catch (e: any) {
      return res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
    }
  }

  if (!['registered', 'confirmed', 'withdrawn'].includes(status)) {
    return res.status(400).json({ error: 'Invalid registration status' });
  }
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const reg = await tx.eventRegistration.findUnique({
        where: { student_id_event_id: { student_id: studentId, event_id: eventId } },
        select: { status: true },
      });
      if (!reg) return { errorStatus: 404, error: 'Registration not found' };
      if (status === 'withdrawn' && reg.status === 'withdrawn') {
        return { errorStatus: 409, error: 'Registration is already withdrawn' };
      }
      if (status === 'registered' && reg.status !== 'withdrawal_pending') {
        return { errorStatus: 409, error: 'No pending withdrawal request to reject' };
      }
      const ev = await tx.event.findUnique({ where: { id: eventId }, select: { name: true } });
      await tx.eventRegistration.update({
        where: { student_id_event_id: { student_id: studentId, event_id: eventId } },
        data: { status },
      });
      return { ok: true, prevStatus: reg.status, eventName: ev?.name };
    });

    if ('errorStatus' in outcome && outcome.errorStatus) {
      return res.status(outcome.errorStatus).json({ error: outcome.error });
    }

    if (outcome.prevStatus === 'withdrawal_pending' && (status === 'withdrawn' || status === 'registered')) {
      const studentUserId = await getStudentUserId(studentId);
      if (studentUserId) {
        const approved = status === 'withdrawn';
        await createNotification({
          userId: studentUserId,
          type: approved ? 'withdrawal_approved' : 'withdrawal_rejected',
          title: approved ? 'Withdrawal Approved' : 'Withdrawal Rejected',
          message: approved
            ? `Your withdrawal request for ${outcome.eventName || 'an event'} was approved.`
            : `Your withdrawal request for ${outcome.eventName || 'an event'} was rejected.`,
          link: '/student/registrations',
          entityType: 'event_registration',
          entityId: `${eventId}-${studentId}`,
        });
      }
    }

    invalidateCachePrefix('points:');
    res.json({ success: true, status });
  } catch (e: any) {
    res.status(isRosterLockedError(e) ? 409 : 500).json({ error: e.message });
  }
});

export default router;
