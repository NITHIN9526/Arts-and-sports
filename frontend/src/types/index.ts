export interface User {
  id: number;
  username: string;
  role: 'superadmin' | 'admin' | 'judge' | 'student' | 'tutor';
  departmentCode?: string;
  departmentName?: string;
  name: string;
  mustChangePassword: boolean;
}

export interface Student {
  id: number; user_id: number; student_id: string; prn: string;
  admission_number?: string; name: string; photo?: string;
  department_code?: string; department_name?: string; branch_code?: string; branch_name?: string; division?: string; semester?: number; gender?: string;
  date_of_birth?: string; phone?: string; email?: string;
  chest_number?: string; username: string; is_active: number;
  must_change_password: number; total_points?: number;
  rank?: number; event_count?: number;
}

export interface Admin {
  id: number; user_id: number; name: string;
  email?: string; phone?: string;
  username: string; is_active: number;
}

export interface Judge {
  id: number; user_id: number; name: string;
  email?: string; phone?: string;
  username: string; is_active: number;
  event_count?: number;
  assigned_events?: { id: number; name: string }[];
}



export interface Category {
  id: number; name: string; description?: string;
  color: string; icon: string; is_active: number;
}

export interface Event {
  id: number; name: string; category_id: number;
  category_name?: string; category_color?: string;
  date?: string; time?: string; venue?: string;
  max_participants: number;
  allowed_semesters?: number[];
  allowed_departments?: string[];
  status: 'upcoming' | 'ongoing' | 'completed' | 'cancelled';
  results_finalized: number;
  first_place_points: number; second_place_points: number;
  third_place_points: number; participation_points: number;
  judge_count?: number; participant_count?: number;
  is_registered?: boolean; registration_status?: string; approval_status?: 'pending' | 'approved' | 'rejected' | null; is_active: number;
  group_size?: number;
}

export interface Registration {
  id: number; student_id: number; event_id: number; approval_status?: 'pending' | 'approved' | 'rejected';
  student_name?: string; chest_number?: string;
  event_name?: string; category_name?: string;
  date?: string; status: string; registered_at: string;
  team_name?: string;
}

export interface GroupMember {
  student_id: number;
  name: string;
  chest_number?: string;
  prn?: string;
  status: 'pending' | 'accepted' | 'declined';
}

export interface GroupRegistration {
  id: number;
  event_id: number;
  event_name?: string;
  event_date?: string;
  group_size?: number;
  category_name?: string;
  leader_student_id: number;
  leader_name?: string;
  leader_chest?: string;
  status: 'pending' | 'complete' | 'cancelled';
  members: GroupMember[];
  created_at: string;
  team_name?: string;
}

export interface GroupInvitation {
  member_id: number;
  group_id: number;
  event_id: number;
  event_name: string;
  event_date?: string;
  group_size: number;
  category_name: string;
  leader_name: string;
  leader_chest?: string;
  status: 'pending';
  invited_at: string;
  members: GroupMember[];
  team_name?: string;
}

export interface JudgeScore {
  judge_id: number; judge_name: string;
  score: number | null; submitted: boolean;
}

export interface ScoreEntry {
  student_id: number; student_name: string;
  chest_number?: string;
  judge_scores: JudgeScore[];
  avg_score: number | null;
}

export interface Result {
  id?: number; event_id: number; event_name?: string;
  category_name?: string; student_id: number;
  student_name?: string; chest_number?: string;
  final_score: number; position?: number;
  points_awarded: number; finalized: number;
}

export interface PointsEntry {
  student_id: number; student_name: string;
  chest_number?: string; class_course?: string;
  arts_points: number; sports_points: number;
  track_points: number; total_points: number;
  rank?: number;
}

export interface Certificate {
  id: number; cert_id: string; student_id: number;
  student_name?: string; chest_number?: string;
  event_id: number; event_name?: string;
  category_name?: string;
  cert_type: 'participation' | 'first' | 'second' | 'third' | 'special';
  issued_at: string; is_printed: number;
}

export interface AuditLog {
  id: number; user_id?: number; username?: string;
  action: string; entity_type?: string;
  entity_id?: string; details?: string; created_at: string;
}

export interface DashboardData {
  totalStudents?: number; totalAdmins?: number;
  totalJudges?: number; totalEvents?: number;
  artEvents?: number; sportsEvents?: number;
  trackEvents?: number; upcomingEvents?: number;
  completedEvents?: number; certificatesIssued?: number;
  recentActivity?: AuditLog[];
  topStudents?: PointsEntry[];
  eventsByCategory?: {name: string; count: number}[];
  assignedEvents?: Event[];
  pendingScores?: number;
  submittedCount?: number;
  profile?: Student;
  registeredEventsCount?: number;
  results?: Result[];
  totalPoints?: number;
  rank?: number;
  certificatesCount?: number;
  studentsByDepartment?: { name: string; count: number }[];
  studentsBySemester?: { name: string; count: number }[];
}
