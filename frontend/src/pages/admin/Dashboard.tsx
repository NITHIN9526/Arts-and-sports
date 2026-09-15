import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Users, Calendar, Gavel, FileText, Clock, CheckCircle } from 'lucide-react';
import { StatCard } from '../../components/ui/StatCard';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import api from '../../lib/api';
import { DashboardData } from '../../types';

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
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard label="Total Students" value={data.totalStudents || 0} icon={Users} color="indigo" />
        <StatCard label="Total Events" value={data.totalEvents || 0} icon={Calendar} color="blue" />
        <StatCard label="Judges" value={data.totalJudges || 0} icon={Gavel} color="purple" />
        <StatCard label="Certificates Issued" value={data.certificatesIssued || 0} icon={FileText} color="green" />
        <StatCard label="Upcoming Events" value={data.upcomingEvents || 0} icon={Clock} color="amber" />
        <StatCard label="Completed Events" value={data.completedEvents || 0} icon={CheckCircle} color="green" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 card">
          <h3 className="font-semibold text-lg mb-4">Top Students</h3>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>Rank</th><th>Name</th><th>House</th><th>Total Points</th>
                </tr>
              </thead>
              <tbody>
                {data.topStudents?.map((s) => (
                  <tr key={s.student_id}>
                    <td><span className="badge badge-amber">#{s.rank}</span></td>
                    <td className="font-medium">{s.student_name}</td>
                    <td><span className="badge" style={{ backgroundColor: s.house_color || '#eee', color: '#000' }}>{s.house_name}</span></td>
                    <td className="font-bold text-indigo-600">{s.total_points}</td>
                  </tr>
                ))}
                {!data.topStudents?.length && <tr><td colSpan={4} className="text-center py-4">No data</td></tr>}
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
