import express from 'express';
import { prisma, pool, formatDateOnly } from '../db/database';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { DEPARTMENTS } from '../lib/studentLogic';

const router = express.Router();

const ARTS_CATEGORY_SQL = "LOWER(c.name) = 'arts'";
const SPORTS_CATEGORY_SQL = "LOWER(c.name) IN ('sports', 'track & field')";

interface ParsedFilters {
  academicYear: string;
  month: string; // '' or 'YYYY-MM'
  department: string;
  category: 'all' | 'arts' | 'sports';
}

function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function getPreviousMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${String(m - 1).padStart(2, '0')}`;
}

function buildComparison(total: number, currentMonthCount: number, previousMonthCount: number) {
  const delta = currentMonthCount - previousMonthCount;
  let changePercent = 0;
  if (previousMonthCount > 0) {
    changePercent = Math.round(((currentMonthCount - previousMonthCount) / previousMonthCount) * 100);
  } else if (currentMonthCount > 0) {
    changePercent = 100;
  }
  return {
    value: total,
    currentMonth: currentMonthCount,
    previousMonth: previousMonthCount,
    delta,
    changePercent,
  };
}

async function getDefaultAcademicYear(): Promise<string> {
  const row = await prisma.systemSetting.findUnique({ where: { key: 'academic_year' }, select: { value: true } });
  return row?.value || '2026-2027';
}

function validateFilters(query: any): { filters?: ParsedFilters; error?: string } {
  const academicYear = typeof query.academic_year === 'string' ? query.academic_year.trim() : '';
  if (academicYear && !/^\d{4}-\d{4}$/.test(academicYear)) {
    return { error: 'Invalid academic_year format (expected YYYY-YYYY)' };
  }

  const month = typeof query.month === 'string' ? query.month.trim() : '';
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return { error: 'Invalid month format (expected YYYY-MM)' };
  }

  const department = typeof query.department === 'string' ? query.department.trim().toUpperCase() : '';
  if (department && !/^[A-Z0-9_-]{2,16}$/.test(department)) {
    return { error: 'Invalid department code' };
  }

  const rawCategory = typeof query.category === 'string' ? query.category.trim().toLowerCase() : 'all';
  if (!['all', 'arts', 'sports', ''].includes(rawCategory)) {
    return { error: 'Invalid category filter (expected all, arts, or sports)' };
  }
  const category: 'all' | 'arts' | 'sports' =
    rawCategory === 'arts' ? 'arts' : rawCategory === 'sports' ? 'sports' : 'all';

  return { filters: { academicYear, month, department, category } };
}

router.get('/filters', authenticateToken, requireAdmin, async (_req, res) => {
  try {
    const defaultYear = await getDefaultAcademicYear();
    const [yearsRes, deptsRes, monthsRes] = await Promise.all([
      pool.query(
        `SELECT DISTINCT COALESCE(academic_year, $1) AS year FROM events WHERE is_active = true
         UNION
         SELECT DISTINCT COALESCE(academic_year, $1) AS year FROM tournaments WHERE status != 'cancelled'`,
        [defaultYear]
      ),
      pool.query('SELECT code, name FROM departments WHERE is_active = true ORDER BY code ASC'),
      pool.query(`
        SELECT DISTINCT m FROM (
          SELECT TO_CHAR(registered_at, 'YYYY-MM') AS m FROM event_registrations
          UNION
          SELECT TO_CHAR(date, 'YYYY-MM') AS m FROM events WHERE date IS NOT NULL AND is_active = true
          UNION
          SELECT TO_CHAR(created_at, 'YYYY-MM') AS m FROM students
          UNION
          SELECT TO_CHAR(created_at, 'YYYY-MM') AS m FROM sports_teams WHERE status = 'active'
          UNION
          SELECT TO_CHAR(CURRENT_DATE, 'YYYY-MM') AS m
        ) t
        WHERE m IS NOT NULL
        ORDER BY m DESC
      `),
    ]);

    const academicYears = Array.from(
      new Set([defaultYear, ...yearsRes.rows.map((r) => r.year).filter(Boolean)])
    )
      .sort()
      .reverse();

    const departments =
      deptsRes.rows.length > 0
        ? deptsRes.rows
        : DEPARTMENTS.map((d) => ({ code: d.code, name: d.name }));

    const months = monthsRes.rows.map((r) => ({ value: r.m, label: monthLabel(r.m) }));

    res.json({
      academicYears,
      defaultAcademicYear: defaultYear,
      months,
      departments,
      categories: [
        { value: 'all', label: 'All Categories (Arts & Sports)' },
        { value: 'arts', label: 'Arts Events' },
        { value: 'sports', label: 'Sports & Teams' },
      ],
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/', authenticateToken, requireAdmin, async (req, res) => {
  const { filters, error } = validateFilters(req.query);
  if (error || !filters) {
    return res.status(400).json({ error: error || 'Invalid analytics filters' });
  }

  try {
    const defaultYear = await getDefaultAcademicYear();
    const { academicYear, month, department, category } = filters;

    if (department) {
      const deptExists = await prisma.department.findUnique({ where: { code: department }, select: { code: true } });
      if (!deptExists && !DEPARTMENTS.some((d) => d.code === department)) {
        return res.status(400).json({ error: `Unknown department: ${department}` });
      }
    }

    const nowYm = new Date().toISOString().slice(0, 7);
    const refMonth = month || nowYm;
    const prevMonth = getPreviousMonth(refMonth);

    // Event filters
    const eventMonthConds: string[] = ['e.is_active = true'];
    const eventMonthParams: any[] = [];
    if (academicYear) {
      eventMonthParams.push(defaultYear, academicYear);
      eventMonthConds.push(`COALESCE(e.academic_year, $${eventMonthParams.length - 1}) = $${eventMonthParams.length}`);
    }
    if (category === 'arts') eventMonthConds.push(ARTS_CATEGORY_SQL);
    else if (category === 'sports') eventMonthConds.push(SPORTS_CATEGORY_SQL);
    if (month) {
      eventMonthParams.push(month);
      eventMonthConds.push(`TO_CHAR(COALESCE(e.date, e.created_at::date), 'YYYY-MM') = $${eventMonthParams.length}`);
    }

    const compEvConds: string[] = ['e.is_active = true'];
    const compEvParams: any[] = [refMonth, prevMonth];
    if (academicYear) {
      compEvParams.push(defaultYear, academicYear);
      compEvConds.push(`COALESCE(e.academic_year, $${compEvParams.length - 1}) = $${compEvParams.length}`);
    }
    if (category === 'arts') compEvConds.push(ARTS_CATEGORY_SQL);
    else if (category === 'sports') compEvConds.push(SPORTS_CATEGORY_SQL);

    // Registration filters
    const regConds: string[] = ["er.status IN ('registered','confirmed')", 'e.is_active = true'];
    const regParams: any[] = [];
    if (academicYear) {
      regParams.push(defaultYear, academicYear);
      regConds.push(`COALESCE(e.academic_year, $${regParams.length - 1}) = $${regParams.length}`);
    }
    if (month) {
      regParams.push(month);
      regConds.push(`TO_CHAR(er.registered_at, 'YYYY-MM') = $${regParams.length}`);
    }
    if (department) {
      regParams.push(department);
      regConds.push(`s.department_code = $${regParams.length}`);
    }
    if (category === 'arts') regConds.push(ARTS_CATEGORY_SQL);
    else if (category === 'sports') regConds.push(SPORTS_CATEGORY_SQL);

    const compRegConds: string[] = ["er.status IN ('registered','confirmed')", 'e.is_active = true'];
    const compRegParams: any[] = [refMonth, prevMonth];
    if (academicYear) {
      compRegParams.push(defaultYear, academicYear);
      compRegConds.push(`COALESCE(e.academic_year, $${compRegParams.length - 1}) = $${compRegParams.length}`);
    }
    if (department) {
      compRegParams.push(department);
      compRegConds.push(`s.department_code = $${compRegParams.length}`);
    }
    if (category === 'arts') compRegConds.push(ARTS_CATEGORY_SQL);
    else if (category === 'sports') compRegConds.push(SPORTS_CATEGORY_SQL);

    // Student filters
    const stuConds: string[] = ['1=1'];
    const stuParams: any[] = [];
    if (department) {
      stuParams.push(department);
      stuConds.push(`s.department_code = $${stuParams.length}`);
    }
    if (month) {
      stuParams.push(month);
      stuConds.push(`TO_CHAR(s.created_at, 'YYYY-MM') = $${stuParams.length}`);
    }

    const compStuConds: string[] = department ? ['s.department_code = $3'] : ['1=1'];
    const compStuParams: any[] = department ? [refMonth, prevMonth, department] : [refMonth, prevMonth];

    // Tutor filters
    const tutorConds: string[] = ['1=1'];
    const tutorParams: any[] = [];
    if (department) {
      tutorParams.push(department);
      tutorConds.push(`t.department_code = $${tutorParams.length}`);
    }
    const tutorTotalParams: any[] = [];
    const tutorTotalConds: string[] = ['u.is_active = true'];
    if (department) {
      tutorTotalParams.push(department);
      tutorTotalConds.push(`t.department_code = $${tutorTotalParams.length}`);
    }
    if (month) {
      tutorTotalParams.push(month);
      tutorTotalConds.push(`TO_CHAR(t.created_at, 'YYYY-MM') = $${tutorTotalParams.length}`);
    }
    const compTutorConds: string[] = department ? ['u.is_active = true', 't.department_code = $3'] : ['u.is_active = true'];
    const compTutorParams: any[] = department ? [refMonth, prevMonth, department] : [refMonth, prevMonth];

    // Team filters
    const teamConds: string[] = ["st.status = 'active'"];
    const teamParams: any[] = [];
    if (category === 'arts') teamConds.push('1=0');
    if (department) {
      teamParams.push(department);
      teamConds.push(`st.department_code = $${teamParams.length}`);
    }
    if (month) {
      teamParams.push(month);
      teamConds.push(`TO_CHAR(st.created_at, 'YYYY-MM') = $${teamParams.length}`);
    }

    const compTeamConds: string[] = ["st.status = 'active'"];
    const compTeamParams: any[] = [refMonth, prevMonth];
    if (category === 'arts') compTeamConds.push('1=0');
    if (department) {
      compTeamParams.push(department);
      compTeamConds.push(`st.department_code = $${compTeamParams.length}`);
    }

    // Distinct participant union filters
    const partRegConds: string[] = ["er.status IN ('registered','confirmed')", 'e.is_active = true'];
    const partParams: any[] = [];
    if (academicYear) {
      partParams.push(defaultYear, academicYear);
      partRegConds.push(`COALESCE(e.academic_year, $${partParams.length - 1}) = $${partParams.length}`);
    }
    if (month) {
      partParams.push(month);
      partRegConds.push(`TO_CHAR(er.registered_at, 'YYYY-MM') = $${partParams.length}`);
    }
    if (department) {
      partParams.push(department);
      partRegConds.push(`s.department_code = $${partParams.length}`);
    }
    if (category === 'arts') partRegConds.push(ARTS_CATEGORY_SQL);
    else if (category === 'sports') partRegConds.push(SPORTS_CATEGORY_SQL);

    const partTeamConds: string[] = ["st.status = 'active'", "stm.status = 'accepted'"];
    if (category === 'arts') partTeamConds.push('1=0');
    if (month) {
      partParams.push(month);
      partTeamConds.push(`TO_CHAR(COALESCE(stm.responded_at, stm.invited_at, stm.created_at), 'YYYY-MM') = $${partParams.length}`);
    }
    if (department) {
      partParams.push(department);
      partTeamConds.push(`st.department_code = $${partParams.length}`);
    }

    const compPartRegConds: string[] = ["er.status IN ('registered','confirmed')", 'e.is_active = true'];
    const compPartParams: any[] = [refMonth, prevMonth];
    if (academicYear) {
      compPartParams.push(defaultYear, academicYear);
      compPartRegConds.push(`COALESCE(e.academic_year, $${compPartParams.length - 1}) = $${compPartParams.length}`);
    }
    if (department) {
      compPartParams.push(department);
      compPartRegConds.push(`s.department_code = $${compPartParams.length}`);
    }
    if (category === 'arts') compPartRegConds.push(ARTS_CATEGORY_SQL);
    else if (category === 'sports') compPartRegConds.push(SPORTS_CATEGORY_SQL);

    const compPartTeamConds: string[] = ["st.status = 'active'", "stm.status = 'accepted'"];
    if (category === 'arts') compPartTeamConds.push('1=0');
    if (department) {
      compPartParams.push(department);
      compPartTeamConds.push(`st.department_code = $${compPartParams.length}`);
    }

    // Sports-only distinct participant params
    const sportsPartParams: any[] = [];
    const spRegConds = ["er.status IN ('registered','confirmed')", 'e.is_active = true', SPORTS_CATEGORY_SQL];
    if (academicYear) {
      sportsPartParams.push(defaultYear, academicYear);
      spRegConds.push(`COALESCE(e.academic_year, $${sportsPartParams.length - 1}) = $${sportsPartParams.length}`);
    }
    if (month) {
      sportsPartParams.push(month);
      spRegConds.push(`TO_CHAR(er.registered_at, 'YYYY-MM') = $${sportsPartParams.length}`);
    }
    if (department) {
      sportsPartParams.push(department);
      spRegConds.push(`s.department_code = $${sportsPartParams.length}`);
    }
    const spTeamConds = ["st.status = 'active'", "stm.status = 'accepted'"];
    if (month) {
      sportsPartParams.push(month);
      spTeamConds.push(`TO_CHAR(COALESCE(stm.responded_at, stm.invited_at, stm.created_at), 'YYYY-MM') = $${sportsPartParams.length}`);
    }
    if (department) {
      sportsPartParams.push(department);
      spTeamConds.push(`st.department_code = $${sportsPartParams.length}`);
    }

    // Helper for parameterized event reports
    const buildEventReport = async (catFilterSql?: string) => {
      const p: any[] = [defaultYear];
      const eConds: string[] = ['e.is_active = true'];
      if (catFilterSql) eConds.push(catFilterSql);
      else if (category === 'arts') eConds.push(ARTS_CATEGORY_SQL);
      else if (category === 'sports') eConds.push(SPORTS_CATEGORY_SQL);
      if (academicYear) {
        p.push(academicYear);
        eConds.push(`COALESCE(e.academic_year, $1) = $${p.length}`);
      }
      let joinConds = "er.event_id = e.id AND er.status IN ('registered','confirmed')";
      if (month) {
        p.push(month);
        joinConds += ` AND TO_CHAR(er.registered_at, 'YYYY-MM') = $${p.length}`;
      }
      if (department) {
        p.push(department);
        joinConds += ` AND EXISTS (SELECT 1 FROM students s WHERE s.id = er.student_id AND s.department_code = $${p.length})`;
      }
      const { rows } = await pool.query(
        `SELECT e.id AS event_id, e.name AS event_name, c.name AS category_name,
                COALESCE(e.academic_year, $1) AS academic_year,
                e.date, e.status, e.max_participants,
                COUNT(DISTINCT er.id)::int AS registrations_count,
                COUNT(DISTINCT er.student_id)::int AS unique_participants
         FROM events e
         JOIN categories c ON c.id = e.category_id
         LEFT JOIN event_registrations er ON ${joinConds}
         WHERE ${eConds.join(' AND ')}
         GROUP BY e.id, e.name, c.name, e.academic_year, e.date, e.status, e.max_participants
         ORDER BY registrations_count DESC, e.name ASC`,
        p
      );
      return rows.map((r) => ({
        ...r,
        date: formatDateOnly(r.date),
        fill_rate:
          r.max_participants > 0
            ? Math.min(100, Math.round((Number(r.registrations_count || 0) * 100) / Number(r.max_participants)))
            : 0,
      }));
    };

    // Student department breakdown params
    const stuDeptParamList: any[] = [];
    const dConds: string[] = ['d.is_active = true'];
    if (department) {
      stuDeptParamList.push(department);
      dConds.push(`d.code = $${stuDeptParamList.length}`);
    }
    let sMonthCond = '';
    let erMonthCond = '';
    if (month) {
      stuDeptParamList.push(month);
      sMonthCond = `AND TO_CHAR(s.created_at, 'YYYY-MM') = $${stuDeptParamList.length}`;
      erMonthCond = `AND TO_CHAR(er.registered_at, 'YYYY-MM') = $${stuDeptParamList.length}`;
    }
    let erYearCond = '';
    if (academicYear) {
      stuDeptParamList.push(defaultYear, academicYear);
      erYearCond = `AND COALESCE(e.academic_year, $${stuDeptParamList.length - 1}) = $${stuDeptParamList.length}`;
    }
    const erCatCond =
      category === 'arts'
        ? `AND ${ARTS_CATEGORY_SQL}`
        : category === 'sports'
        ? `AND ${SPORTS_CATEGORY_SQL}`
        : '';

    const ptsParams: any[] = [];
    const ptsConds: string[] = ['r.finalized = true'];
    if (academicYear) {
      ptsParams.push(defaultYear, academicYear);
      ptsConds.push(`COALESCE(e.academic_year, $${ptsParams.length - 1}) = $${ptsParams.length}`);
    }
    if (category === 'arts') ptsConds.push(ARTS_CATEGORY_SQL);
    else if (category === 'sports') ptsConds.push(SPORTS_CATEGORY_SQL);
    if (department) {
      ptsParams.push(department);
      ptsConds.push(`s.department_code = $${ptsParams.length}`);
    }

    const [
      stuTotalExact,
      stuCompExact,
      tutorTotalExact,
      tutorCompExact,
      deptCountRes,
      evTotalsRes,
      evCompRes,
      regTotalsRes,
      regCompRes,
      teamTotalsRes,
      teamCompRes,
      partTotalRes,
      partCompRes,
      spDistinctCountRes,
      accountStatusRes,
      exactStuDeptRes,
      deptPointsRes,
      stuMonthlyRows,
      regMonthlyRows,
      cleanArtsEvents,
      artsDeptRes,
      artsTrendRes,
      sportsTeamDistRes,
      cleanSportsEvents,
      sportsActivitiesRes,
      tournamentRankRes,
      tournamentWinnersRes,
      tutorAnalyticsRes,
      cleanEventReport,
    ] = await Promise.all([
      pool.query(`SELECT COUNT(DISTINCT s.id)::int AS total FROM students s WHERE ${stuConds.join(' AND ')}`, stuParams),
      pool.query(
        `SELECT
           COUNT(DISTINCT CASE WHEN TO_CHAR(s.created_at, 'YYYY-MM') = $1 THEN s.id END)::int AS curr_m,
           COUNT(DISTINCT CASE WHEN TO_CHAR(s.created_at, 'YYYY-MM') = $2 THEN s.id END)::int AS prev_m
         FROM students s
         WHERE ${compStuConds.join(' AND ')}`,
        compStuParams
      ),
      pool.query(
        `SELECT COUNT(DISTINCT t.id)::int AS total
         FROM tutors t
         JOIN users u ON u.id = t.user_id
         WHERE ${tutorTotalConds.join(' AND ')}`,
        tutorTotalParams
      ),
      pool.query(
        `SELECT
           COUNT(DISTINCT CASE WHEN TO_CHAR(t.created_at, 'YYYY-MM') = $1 THEN t.id END)::int AS curr_m,
           COUNT(DISTINCT CASE WHEN TO_CHAR(t.created_at, 'YYYY-MM') = $2 THEN t.id END)::int AS prev_m
         FROM tutors t
         JOIN users u ON u.id = t.user_id
         WHERE ${compTutorConds.join(' AND ')}`,
        compTutorParams
      ),
      pool.query(
        `SELECT COUNT(DISTINCT id)::int AS total FROM departments d WHERE d.is_active = true ${department ? 'AND d.code = $1' : ''}`,
        department ? [department] : []
      ),
      pool.query(
        `SELECT
           COUNT(DISTINCT CASE WHEN ${ARTS_CATEGORY_SQL} THEN e.id END)::int AS arts_total,
           COUNT(DISTINCT CASE WHEN ${SPORTS_CATEGORY_SQL} THEN e.id END)::int AS sports_total
         FROM events e
         JOIN categories c ON c.id = e.category_id
         WHERE ${eventMonthConds.join(' AND ')}`,
        eventMonthParams
      ),
      pool.query(
        `SELECT
           COUNT(DISTINCT CASE WHEN ${ARTS_CATEGORY_SQL} AND TO_CHAR(COALESCE(e.date, e.created_at::date), 'YYYY-MM') = $1 THEN e.id END)::int AS arts_curr,
           COUNT(DISTINCT CASE WHEN ${ARTS_CATEGORY_SQL} AND TO_CHAR(COALESCE(e.date, e.created_at::date), 'YYYY-MM') = $2 THEN e.id END)::int AS arts_prev,
           COUNT(DISTINCT CASE WHEN ${SPORTS_CATEGORY_SQL} AND TO_CHAR(COALESCE(e.date, e.created_at::date), 'YYYY-MM') = $1 THEN e.id END)::int AS sports_curr,
           COUNT(DISTINCT CASE WHEN ${SPORTS_CATEGORY_SQL} AND TO_CHAR(COALESCE(e.date, e.created_at::date), 'YYYY-MM') = $2 THEN e.id END)::int AS sports_prev
         FROM events e
         JOIN categories c ON c.id = e.category_id
         WHERE ${compEvConds.join(' AND ')}`,
        compEvParams
      ),
      pool.query(
        `SELECT COUNT(DISTINCT er.id)::int AS total
         FROM event_registrations er
         JOIN events e ON e.id = er.event_id
         JOIN categories c ON c.id = e.category_id
         JOIN students s ON s.id = er.student_id
         WHERE ${regConds.join(' AND ')}`,
        regParams
      ),
      pool.query(
        `SELECT
           COUNT(DISTINCT CASE WHEN TO_CHAR(er.registered_at, 'YYYY-MM') = $1 THEN er.id END)::int AS curr_m,
           COUNT(DISTINCT CASE WHEN TO_CHAR(er.registered_at, 'YYYY-MM') = $2 THEN er.id END)::int AS prev_m
         FROM event_registrations er
         JOIN events e ON e.id = er.event_id
         JOIN categories c ON c.id = e.category_id
         JOIN students s ON s.id = er.student_id
         WHERE ${compRegConds.join(' AND ')}`,
        compRegParams
      ),
      pool.query(
        `SELECT COUNT(DISTINCT st.id)::int AS total
         FROM sports_teams st
         WHERE ${teamConds.join(' AND ')}`,
        teamParams
      ),
      pool.query(
        `SELECT
           COUNT(DISTINCT CASE WHEN TO_CHAR(st.created_at, 'YYYY-MM') = $1 THEN st.id END)::int AS curr_m,
           COUNT(DISTINCT CASE WHEN TO_CHAR(st.created_at, 'YYYY-MM') = $2 THEN st.id END)::int AS prev_m
         FROM sports_teams st
         WHERE ${compTeamConds.join(' AND ')}`,
        compTeamParams
      ),
      pool.query(
        `SELECT COUNT(DISTINCT student_id)::int AS total
         FROM (
           SELECT er.student_id
           FROM event_registrations er
           JOIN events e ON e.id = er.event_id
           JOIN categories c ON c.id = e.category_id
           JOIN students s ON s.id = er.student_id
           WHERE ${partRegConds.join(' AND ')}
           UNION
           SELECT stm.student_id
           FROM sports_team_members stm
           JOIN sports_teams st ON st.id = stm.team_id
           WHERE ${partTeamConds.join(' AND ')}
         ) u_part`,
        partParams
      ),
      pool.query(
        `SELECT
           COUNT(DISTINCT CASE WHEN ym = $1 THEN student_id END)::int AS curr_m,
           COUNT(DISTINCT CASE WHEN ym = $2 THEN student_id END)::int AS prev_m
         FROM (
           SELECT er.student_id, TO_CHAR(er.registered_at, 'YYYY-MM') AS ym
           FROM event_registrations er
           JOIN events e ON e.id = er.event_id
           JOIN categories c ON c.id = e.category_id
           JOIN students s ON s.id = er.student_id
           WHERE ${compPartRegConds.join(' AND ')}
           UNION
           SELECT stm.student_id, TO_CHAR(COALESCE(stm.responded_at, stm.invited_at, stm.created_at), 'YYYY-MM') AS ym
           FROM sports_team_members stm
           JOIN sports_teams st ON st.id = stm.team_id
           WHERE ${compPartTeamConds.join(' AND ')}
         ) p_monthly`,
        compPartParams
      ),
      category === 'arts'
        ? Promise.resolve({ rows: [{ total: 0 }] })
        : pool.query(
            `SELECT COUNT(DISTINCT student_id)::int AS total
             FROM (
               SELECT er.student_id
               FROM event_registrations er
               JOIN events e ON e.id = er.event_id
               JOIN categories c ON c.id = e.category_id
               JOIN students s ON s.id = er.student_id
               WHERE ${spRegConds.join(' AND ')}
               UNION
               SELECT stm.student_id
               FROM sports_team_members stm
               JOIN sports_teams st ON st.id = stm.team_id
               WHERE ${spTeamConds.join(' AND ')}
             ) sp`,
            sportsPartParams
          ),
      pool.query(
        `SELECT
           COUNT(DISTINCT CASE WHEN u.is_active = true THEN s.id END)::int AS active,
           COUNT(DISTINCT CASE WHEN u.is_active = false THEN s.id END)::int AS inactive,
           COUNT(DISTINCT CASE WHEN u.approval_status = 'pending' THEN s.id END)::int AS pending_accounts,
           COUNT(DISTINCT CASE WHEN u.approval_status = 'approved' THEN s.id END)::int AS approved_accounts,
           COUNT(DISTINCT CASE WHEN u.approval_status = 'rejected' THEN s.id END)::int AS rejected_accounts
         FROM students s
         JOIN users u ON u.id = s.user_id
         WHERE ${stuConds.join(' AND ')}`,
        stuParams
      ),
      pool.query(
        `SELECT d.code AS department_code,
                d.name AS department_name,
                COUNT(DISTINCT s.id)::int AS total_students,
                COUNT(DISTINCT CASE WHEN u.is_active = true THEN s.id END)::int AS active_students,
                COUNT(DISTINCT CASE WHEN u.is_active = false THEN s.id END)::int AS inactive_students,
                COUNT(DISTINCT er.student_id)::int AS participating_students,
                COUNT(DISTINCT er.id)::int AS registrations_count,
                COUNT(DISTINCT CASE WHEN ${ARTS_CATEGORY_SQL} THEN er.id END)::int AS arts_registrations,
                COUNT(DISTINCT CASE WHEN ${SPORTS_CATEGORY_SQL} THEN er.id END)::int AS sports_registrations
         FROM departments d
         LEFT JOIN students s ON s.department_code = d.code ${sMonthCond}
         LEFT JOIN users u ON u.id = s.user_id
         LEFT JOIN event_registrations er ON er.student_id = s.id
           AND er.status IN ('registered','confirmed')
           ${erMonthCond}
           AND EXISTS (
             SELECT 1 FROM events e JOIN categories c ON c.id = e.category_id
             WHERE e.id = er.event_id AND e.is_active = true ${erYearCond} ${erCatCond}
           )
         LEFT JOIN events e ON e.id = er.event_id
         LEFT JOIN categories c ON c.id = e.category_id
         WHERE ${dConds.join(' AND ')}
         GROUP BY d.code, d.name
         ORDER BY participating_students DESC, registrations_count DESC, total_students DESC`,
        stuDeptParamList
      ),
      pool.query(
        `SELECT s.department_code, COALESCE(SUM(r.points_awarded), 0)::int AS total_points
         FROM results r
         JOIN students s ON s.id = r.student_id
         JOIN events e ON e.id = r.event_id
         JOIN categories c ON c.id = e.category_id
         WHERE ${ptsConds.join(' AND ')} AND s.department_code IS NOT NULL
         GROUP BY s.department_code`,
        ptsParams
      ),
      pool.query(
        `SELECT TO_CHAR(s.created_at, 'YYYY-MM') AS month, COUNT(DISTINCT s.id)::int AS count
         FROM students s
         WHERE ${stuConds.join(' AND ')}
         GROUP BY TO_CHAR(s.created_at, 'YYYY-MM')
         ORDER BY month ASC`,
        stuParams
      ),
      pool.query(
        `SELECT TO_CHAR(er.registered_at, 'YYYY-MM') AS month, COUNT(DISTINCT er.id)::int AS count
         FROM event_registrations er
         JOIN events e ON e.id = er.event_id
         JOIN categories c ON c.id = e.category_id
         JOIN students s ON s.id = er.student_id
         WHERE ${regConds.join(' AND ')}
         GROUP BY TO_CHAR(er.registered_at, 'YYYY-MM')
         ORDER BY month ASC`,
        regParams
      ),
      category === 'sports' ? Promise.resolve([]) : buildEventReport(ARTS_CATEGORY_SQL),
      category === 'sports'
        ? Promise.resolve({ rows: [] })
        : (() => {
            const p: any[] = [];
            const deptWhere = department ? (p.push(department), `AND d.code = $${p.length}`) : '';
            const extraParts: string[] = [];
            if (academicYear) {
              p.push(defaultYear, academicYear);
              extraParts.push(`AND COALESCE(e.academic_year, $${p.length - 1}) = $${p.length}`);
            }
            if (month) {
              p.push(month);
              extraParts.push(`AND TO_CHAR(er.registered_at, 'YYYY-MM') = $${p.length}`);
            }
            const extraReg = extraParts.join(' ');
            return pool.query(
              `SELECT d.code AS department_code, d.name AS department_name,
                      COUNT(DISTINCT er.id)::int AS registrations_count,
                      COUNT(DISTINCT er.student_id)::int AS unique_participants
               FROM departments d
               LEFT JOIN students s ON s.department_code = d.code
               LEFT JOIN event_registrations er ON er.student_id = s.id
                 AND er.status IN ('registered','confirmed')
                 AND EXISTS (
                   SELECT 1 FROM events e JOIN categories c ON c.id = e.category_id
                   WHERE e.id = er.event_id AND e.is_active = true AND ${ARTS_CATEGORY_SQL} ${extraReg}
                 )
               WHERE d.is_active = true ${deptWhere}
               GROUP BY d.code, d.name
               ORDER BY registrations_count DESC, d.code ASC`,
              p
            );
          })(),
      category === 'sports'
        ? Promise.resolve({ rows: [] })
        : (() => {
            const p: any[] = [];
            const conds = ['e.is_active = true', ARTS_CATEGORY_SQL, "er.status IN ('registered','confirmed')"];
            if (academicYear) {
              p.push(defaultYear, academicYear);
              conds.push(`COALESCE(e.academic_year, $${p.length - 1}) = $${p.length}`);
            }
            if (department) {
              p.push(department);
              conds.push(`s.department_code = $${p.length}`);
            }
            if (month) {
              p.push(month);
              conds.push(`TO_CHAR(er.registered_at, 'YYYY-MM') = $${p.length}`);
            }
            return pool.query(
              `SELECT TO_CHAR(er.registered_at, 'YYYY-MM') AS month,
                      COUNT(DISTINCT er.id)::int AS registrations_count,
                      COUNT(DISTINCT er.student_id)::int AS participants_count
               FROM event_registrations er
               JOIN events e ON e.id = er.event_id
               JOIN categories c ON c.id = e.category_id
               JOIN students s ON s.id = er.student_id
               WHERE ${conds.join(' AND ')}
               GROUP BY TO_CHAR(er.registered_at, 'YYYY-MM')
               ORDER BY month ASC`,
              p
            );
          })(),
      category === 'arts'
        ? Promise.resolve({ rows: [] })
        : (() => {
            const p: any[] = [];
            const deptWhere = department ? (p.push(department), `AND d.code = $${p.length}`) : '';
            const monthWhere = month ? (p.push(month), `AND TO_CHAR(st.created_at, 'YYYY-MM') = $${p.length}`) : '';
            return pool.query(
              `SELECT d.code AS department_code, d.name AS department_name,
                      COUNT(DISTINCT st.id)::int AS team_count,
                      COUNT(DISTINCT CASE WHEN stm.status = 'accepted' THEN stm.student_id END)::int AS player_count
               FROM departments d
               LEFT JOIN sports_teams st ON st.department_code = d.code AND st.status = 'active' ${monthWhere}
               LEFT JOIN sports_team_members stm ON stm.team_id = st.id
               WHERE d.is_active = true ${deptWhere}
               GROUP BY d.code, d.name
               ORDER BY team_count DESC, player_count DESC, d.code ASC`,
              p
            );
          })(),
      category === 'arts' ? Promise.resolve([]) : buildEventReport(SPORTS_CATEGORY_SQL),
      category === 'arts'
        ? Promise.resolve({ rows: [] })
        : pool.query(
            `SELECT st.sport AS activity_name,
                    COUNT(DISTINCT st.id)::int AS team_count,
                    COUNT(DISTINCT CASE WHEN stm.status = 'accepted' THEN stm.student_id END)::int AS participants_count
             FROM sports_teams st
             LEFT JOIN sports_team_members stm ON stm.team_id = st.id
             WHERE ${teamConds.join(' AND ')}
             GROUP BY st.sport
             ORDER BY participants_count DESC, team_count DESC, st.sport ASC`,
            teamParams
          ),
      category === 'arts'
        ? Promise.resolve({ rows: [] })
        : (() => {
            const p: any[] = [];
            const extraTourney: string[] = ["t.status IN ('ongoing', 'completed')"];
            if (academicYear) {
              p.push(defaultYear, academicYear);
              extraTourney.push(`COALESCE(t.academic_year, $${p.length - 1}) = $${p.length}`);
            }
            if (month) {
              p.push(month);
              extraTourney.push(`TO_CHAR(COALESCE(t.start_date, t.created_at::date), 'YYYY-MM') = $${p.length}`);
            }
            const deptWhere = department ? (p.push(department), `AND st.department_code = $${p.length}`) : '';
            return pool.query(
              `SELECT st.department_code,
                      COUNT(DISTINCT t.id)::int AS tournaments_played,
                      COUNT(DISTINCT CASE WHEN t.winner_team_id = st.id THEN t.id END)::int AS titles_won,
                      COALESCE(SUM(tt.wins), 0)::int AS match_wins,
                      COALESCE(SUM(tt.draws), 0)::int AS match_draws,
                      COALESCE(SUM(tt.losses), 0)::int AS match_losses,
                      COALESCE(SUM(tt.points), 0)::int AS tournament_points
               FROM tournament_teams tt
               JOIN tournaments t ON t.id = tt.tournament_id
               JOIN sports_teams st ON st.id = tt.team_id
               WHERE tt.status = 'registered' AND ${extraTourney.join(' AND ')} ${deptWhere}
               GROUP BY st.department_code
               ORDER BY titles_won DESC, tournament_points DESC, match_wins DESC`,
              p
            );
          })(),
      category === 'arts'
        ? Promise.resolve({ rows: [] })
        : (() => {
            const p: any[] = [];
            const conds: string[] = ["t.status != 'cancelled'"];
            if (academicYear) {
              p.push(defaultYear, academicYear);
              conds.push(`COALESCE(t.academic_year, $${p.length - 1}) = $${p.length}`);
            }
            if (month) {
              p.push(month);
              conds.push(`TO_CHAR(COALESCE(t.start_date, t.created_at::date), 'YYYY-MM') = $${p.length}`);
            }
            if (department) {
              p.push(department);
              conds.push(
                `(wt.department_code = $${p.length} OR rt.department_code = $${p.length} OR EXISTS (
                   SELECT 1 FROM tournament_teams tt JOIN sports_teams st ON st.id = tt.team_id
                   WHERE tt.tournament_id = t.id AND st.department_code = $${p.length}
                 ))`
              );
            }
            return pool.query(
              `SELECT t.id, t.name AS tournament_name, t.sport, t.format, t.status, t.start_date,
                      wt.name AS winner_team_name, wt.department_code AS winner_department,
                      rt.name AS runner_up_team_name, rt.department_code AS runner_up_department
               FROM tournaments t
               LEFT JOIN sports_teams wt ON wt.id = t.winner_team_id
               LEFT JOIN sports_teams rt ON rt.id = t.runner_up_team_id
               WHERE ${conds.join(' AND ')}
               ORDER BY t.created_at DESC
               LIMIT 10`,
              p
            );
          })(),
      pool.query(
        `SELECT t.id, t.user_id, t.name, t.department_code, t.department_name, u.is_active,
                (SELECT COUNT(DISTINCT s.id)::int FROM students s WHERE s.department_code = t.department_code) AS department_students,
                (SELECT COUNT(DISTINCT st.id)::int FROM sports_teams st WHERE st.department_code = t.department_code AND st.status = 'active') AS teams_managed,
                (SELECT COUNT(DISTINCT st2.id)::int FROM sports_teams st2 WHERE st2.created_by = t.user_id AND st2.status = 'active') AS teams_created,
                (SELECT COUNT(DISTINCT er.id)::int FROM event_registrations er JOIN students s2 ON s2.id = er.student_id WHERE s2.department_code = t.department_code AND er.status IN ('registered','confirmed')) AS department_registrations,
                (SELECT COUNT(DISTINCT al.id)::int FROM audit_logs al WHERE al.user_id = t.user_id) AS activity_count,
                (SELECT MAX(al2.created_at) FROM audit_logs al2 WHERE al2.user_id = t.user_id) AS last_active_at
         FROM tutors t
         JOIN users u ON u.id = t.user_id
         WHERE ${tutorConds.join(' AND ')}
         ORDER BY activity_count DESC, teams_managed DESC, t.name ASC`,
        tutorParams
      ),
      buildEventReport(),
    ]);

    const deptPointsMap = new Map(deptPointsRes.rows.map((r) => [r.department_code, Number(r.total_points || 0)]));
    const teamDistMap = new Map(sportsTeamDistRes.rows.map((r) => [r.department_code, r]));

    const trendMap = new Map<string, { month: string; label: string; student_signups: number; event_registrations: number }>();
    for (const r of stuMonthlyRows.rows) {
      if (!r.month) continue;
      trendMap.set(r.month, {
        month: r.month,
        label: monthLabel(r.month),
        student_signups: Number(r.count || 0),
        event_registrations: 0,
      });
    }
    for (const r of regMonthlyRows.rows) {
      if (!r.month) continue;
      const cur = trendMap.get(r.month) || {
        month: r.month,
        label: monthLabel(r.month),
        student_signups: 0,
        event_registrations: 0,
      };
      cur.event_registrations = Number(r.count || 0);
      trendMap.set(r.month, cur);
    }
    const studentTrends = Array.from(trendMap.values()).sort((a, b) => a.month.localeCompare(b.month));

    const tutorStatsRows = tutorAnalyticsRes.rows;
    const tutorsByDepartmentMap = new Map<string, { department_code: string; department_name: string; tutor_count: number; active_tutors: number }>();
    for (const t of tutorStatsRows) {
      const cur = tutorsByDepartmentMap.get(t.department_code) || {
        department_code: t.department_code,
        department_name: t.department_name,
        tutor_count: 0,
        active_tutors: 0,
      };
      cur.tutor_count += 1;
      if (t.is_active) cur.active_tutors += 1;
      tutorsByDepartmentMap.set(t.department_code, cur);
    }

    const studentByDepartment = exactStuDeptRes.rows.map((d) => {
      const teamDist = teamDistMap.get(d.department_code);
      const totalPoints = deptPointsMap.get(d.department_code) || 0;
      const participationRate =
        d.total_students > 0 ? Math.round((d.participating_students * 1000) / d.total_students) / 10 : 0;
      return {
        ...d,
        participation_rate: participationRate,
        sports_teams: Number(teamDist?.team_count || 0),
        team_players: Number(teamDist?.player_count || 0),
        total_points: totalPoints,
        active_tutors: tutorsByDepartmentMap.get(d.department_code)?.active_tutors || 0,
      };
    });

    const mostActiveDepartments = [...studentByDepartment]
      .sort(
        (a, b) =>
          b.participating_students - a.participating_students ||
          b.registrations_count - a.registrations_count ||
          b.total_points - a.total_points
      )
      .map((d, idx) => ({ ...d, rank: idx + 1 }));

    const overview = {
      referenceMonth: refMonth,
      previousMonth: prevMonth,
      totalRegisteredStudents: buildComparison(
        Number(stuTotalExact.rows[0]?.total || 0),
        Number(stuCompExact.rows[0]?.curr_m || 0),
        Number(stuCompExact.rows[0]?.prev_m || 0)
      ),
      totalActiveTutors: buildComparison(
        Number(tutorTotalExact.rows[0]?.total || 0),
        Number(tutorCompExact.rows[0]?.curr_m || 0),
        Number(tutorCompExact.rows[0]?.prev_m || 0)
      ),
      totalDepartments: {
        value: Number(deptCountRes.rows[0]?.total || 0),
        currentMonth: Number(deptCountRes.rows[0]?.total || 0),
        previousMonth: Number(deptCountRes.rows[0]?.total || 0),
        delta: 0,
        changePercent: 0,
      },
      totalArtsEvents: buildComparison(
        Number(evTotalsRes.rows[0]?.arts_total || 0),
        Number(evCompRes.rows[0]?.arts_curr || 0),
        Number(evCompRes.rows[0]?.arts_prev || 0)
      ),
      totalSportsEvents: buildComparison(
        Number(evTotalsRes.rows[0]?.sports_total || 0),
        Number(evCompRes.rows[0]?.sports_curr || 0),
        Number(evCompRes.rows[0]?.sports_prev || 0)
      ),
      totalEventRegistrations: buildComparison(
        Number(regTotalsRes.rows[0]?.total || 0),
        Number(regCompRes.rows[0]?.curr_m || 0),
        Number(regCompRes.rows[0]?.prev_m || 0)
      ),
      totalSportsTeams: buildComparison(
        Number(teamTotalsRes.rows[0]?.total || 0),
        Number(teamCompRes.rows[0]?.curr_m || 0),
        Number(teamCompRes.rows[0]?.prev_m || 0)
      ),
      totalParticipants: buildComparison(
        Number(partTotalRes.rows[0]?.total || 0),
        Number(partCompRes.rows[0]?.curr_m || 0),
        Number(partCompRes.rows[0]?.prev_m || 0)
      ),
    };

    res.json({
      appliedFilters: filters,
      overview,
      studentAnalytics: {
        byDepartment: studentByDepartment,
        registrationTrends: studentTrends,
        accountStatus: accountStatusRes.rows[0] || {
          active: 0,
          inactive: 0,
          pending_accounts: 0,
          approved_accounts: 0,
          rejected_accounts: 0,
        },
        mostActiveDepartments,
      },
      artsAnalytics: {
        totalEvents: overview.totalArtsEvents.value,
        totalRegistrations: cleanArtsEvents.reduce((acc, e) => acc + Number(e.registrations_count || 0), 0),
        eventWiseRegistrations: cleanArtsEvents,
        mostPopularEvents: cleanArtsEvents.slice(0, 5),
        departmentParticipation: artsDeptRes.rows,
        monthlyTrends: artsTrendRes.rows.map((r) => ({ ...r, label: monthLabel(r.month) })),
      },
      sportsAnalytics: {
        totalTeams: overview.totalSportsTeams.value,
        totalParticipants: Number(spDistinctCountRes.rows[0]?.total || 0),
        departmentTeamDistribution: sportsTeamDistRes.rows,
        eventParticipation: cleanSportsEvents,
        popularActivities: sportsActivitiesRes.rows,
        departmentRankings: tournamentRankRes.rows,
        tournamentResults: tournamentWinnersRes.rows.map((t) => ({ ...t, start_date: formatDateOnly(t.start_date) })),
      },
      tutorAnalytics: {
        totalTutors: tutorStatsRows.length,
        activeTutors: tutorStatsRows.filter((t) => t.is_active).length,
        tutorsByDepartment: Array.from(tutorsByDepartmentMap.values()),
        tutors: tutorStatsRows,
      },
      reports: {
        departmentParticipation: mostActiveDepartments,
        eventRegistrations: cleanEventReport,
      },
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
