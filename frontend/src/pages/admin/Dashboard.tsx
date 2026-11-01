import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Users, Calendar, Gavel, FileText, Clock, CheckCircle } from 'lucide-react';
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
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
        <StatCard label="Total Students" value={data.totalStudents || 0} icon={Users} color="indigo" />
        <StatCard label="Total Events" value={data.totalEvents || 0} icon={Calendar} color="blue" />
        <StatCard label="Judges" value={data.totalJudges || 0} icon={Gavel} color="purple" />
        <StatCard label="Certificates Issued" value={data.certificatesIssued || 0} icon={FileText} color="green" />
        <StatCard label="Upcoming Events" value={data.upcomingEvents || 0} icon={Clock} color="amber" />
        <StatCard label="Completed Events" value={data.completedEvents || 0} icon={CheckCircle} color="green" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <h3 className="font-semibold text-lg mb-4">Students by Department</h3>
          <div className="h-64">
            {data.studentsByDepartment?.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.studentsByDepartment} dataKey="count" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
                    {data.studentsByDepartment.map((entry: any, index: number) => (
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
          <h3 className="font-semibold text-lg mb-4">Students by Semester</h3>
          <div className="h-64">
            {data.studentsBySemester?.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.studentsBySemester} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip cursor={{ fill: 'transparent' }} />
                  <Bar dataKey="count" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : <p className="text-gray-500 flex items-center justify-center h-full text-sm">No data available</p>}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 card">
          <h3 className="font-semibold text-lg mb-4">Top Students</h3>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>Rank</th><th>Name</th><th>Total Points</th>
                </tr>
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
          <h3 className="font-semibold text-lg mb-4">Recent Activity</h3>
          <div className="space-y-4">
            {data.recentActivity?.map((log) => (
              <div key={log.id} className="flex gap-3 text-sm">
                <div className="w-2 h-2 mt-1.5 rounded-full bg-indigo-500 flex-shrink-0" />
                <div>
                  <p className="text-gray-900">{log.action}</p>
                  <p className="text-xs text-gray-500">{new Date(log.created_at).toLocaleString()}</p>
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
