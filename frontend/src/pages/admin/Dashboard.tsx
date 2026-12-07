import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Users, Calendar, Gavel, FileText, Trophy, Shield, Clock, Building2 } from 'lucide-react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import { StatCard } from '../../components/ui/StatCard';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import api from '../../lib/api';
import { DashboardData } from '../../types';

const COLORS = ['#4f46e5', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316'];

export function AdminDashboard() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['adminDashboard'],
    queryFn: async () => {
      const res = await api.get('/dashboard');
      return res.data as DashboardData;
    }
  });

  if (isLoading) return <LoadingSpinner />;
  if (error || !data) return <div className="text-red-500">Failed to load dashboard</div>;

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-gray-900">Dashboard</h2>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard label="Total Students" value={data.totalStudents || 0} icon={Users} color="indigo" sub={`${data.totalDepartments || 6} departments`} />
        <StatCard label="Arts & Cultural Events" value={data.artEvents || 0} icon={Calendar} color="purple" sub={`${data.totalEvents || 0} total active events`} />
        <StatCard label="Sports Tournaments" value={data.totalTournaments || 0} icon={Trophy} color="amber" sub={`${data.ongoingTournaments || 0} ongoing · ${data.completedTournaments || 0} done`} />
        <StatCard label="Sports Teams" value={data.totalTeams || 0} icon={Shield} color="blue" sub={`${data.totalTeamMembers || 0} active players`} />
        <StatCard label="Upcoming Events" value={data.upcomingEvents || 0} icon={Clock} color="amber" sub={`${data.completedEvents || 0} completed`} />
        <StatCard label="Judges & Officials" value={data.totalJudges || 0} icon={Gavel} color="indigo" />
        <StatCard label="Certificates Issued" value={data.certificatesIssued || 0} icon={FileText} color="green" />
        <StatCard label="Departments" value={data.totalDepartments || 6} icon={Building2} color="blue" sub={`${data.completedEvents || 0} completed events`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <h3 className="font-semibold text-lg mb-4">Students by Department</h3>
          <div className="h-64">
            {data.studentsByDepartment?.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.studentsByDepartment} dataKey="count" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
                    {data.studentsByDepartment.map((_entry: any, index: number) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            ) : <p className="text-gray-500 flex items-center justify-center h-full text-sm">No data available</p>}
          </div>
        </div>

        <div className="card">
          <h3 className="font-semibold text-lg mb-4">Department Participation & Points</h3>
          <div className="h-64">
            {data.departmentParticipation?.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.departmentParticipation} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="department_code" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="approved_registrations" name="Approved Regs" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="team_count" name="Sports Teams" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : <p className="text-gray-500 flex items-center justify-center h-full text-sm">No data available</p>}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <h3 className="font-semibold text-lg mb-4">Department-Wise Participation</h3>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr><th>Dept</th><th>Students</th><th>Approved Regs</th><th>Teams</th><th>Points</th></tr>
              </thead>
              <tbody>
                {data.departmentParticipation?.map((d: any) => (
                  <tr key={d.department_code}>
                    <td className="font-semibold">{d.department_code}</td>
                    <td>{d.student_count}</td>
                    <td>{d.approved_registrations}</td>
                    <td>{d.team_count}</td>
                    <td className="font-bold text-indigo-600">{d.total_points}</td>
                  </tr>
                ))}
                {!data.departmentParticipation?.length && <tr><td colSpan={5} className="text-center py-4 text-gray-500">No data</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h3 className="font-semibold text-lg mb-4">Sports-Wise Team Statistics</h3>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr><th>Sport</th><th>Active Teams</th><th>Total Players</th></tr>
              </thead>
              <tbody>
                {data.teamStats?.map((t: any) => (
                  <tr key={t.sport}>
                    <td className="font-semibold">{t.sport}</td>
                    <td>{t.team_count}</td>
                    <td>{t.member_count}</td>
                  </tr>
                ))}
                {!data.teamStats?.length && <tr><td colSpan={3} className="text-center py-4 text-gray-500">No sports teams yet</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card">
          <h3 className="font-semibold text-lg mb-4">Top Students</h3>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr><th>Rank</th><th>Name</th><th>Points</th></tr>
              </thead>
              <tbody>
                {data.topStudents?.map((s) => (
                  <tr key={s.student_id}>
                    <td><span className="badge badge-amber">#{s.rank}</span></td>
                    <td className="font-medium">{s.student_name}</td>
                    <td className="font-bold text-indigo-600">{s.total_points}</td>
                  </tr>
                ))}
                {!data.topStudents?.length && <tr><td colSpan={3} className="text-center py-4">No data</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h3 className="font-semibold text-lg mb-4">Tournament Standings</h3>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr><th>Tournament</th><th>Team</th><th>W-D-L</th><th>Pts</th></tr>
              </thead>
              <tbody>
                {data.tournamentStandings?.slice(0, 6).map((row: any, idx: number) => (
                  <tr key={idx}>
                    <td className="text-xs">{row.tournament_name}</td>
                    <td className="font-medium">{row.team_name}</td>
                    <td className="text-xs">{row.wins}-{row.draws}-{row.losses}</td>
                    <td className="font-bold text-indigo-600">{row.points}</td>
                  </tr>
                ))}
                {!data.tournamentStandings?.length && <tr><td colSpan={4} className="text-center py-4 text-gray-500">No active standings</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h3 className="font-semibold text-lg mb-4">Recent Activity</h3>
          <div className="space-y-3">
            {data.recentActivity?.map((log) => (
              <div key={log.id} className="flex gap-3 text-sm">
                <div className="w-2 h-2 mt-1.5 rounded-full bg-indigo-500 flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-gray-900 text-xs font-medium">{log.action} · {log.details || log.entity_type}</p>
                  <p className="text-[11px] text-gray-500">{log.username || 'system'} · {new Date(log.created_at).toLocaleString()}</p>
                </div>
              </div>
            ))}
            {!data.recentActivity?.length && <p className="text-gray-500 text-sm">No recent activity.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
