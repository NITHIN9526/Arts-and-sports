import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../../store/authStore';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { StatCard } from '../../components/ui/StatCard';
import { Calendar, Edit3, CheckCircle } from 'lucide-react';

export function JudgeDashboard() {
  const { user } = useAuthStore();
  const { data, isLoading } = useQuery({ queryKey: ['judge-dashboard'], queryFn: async () => (await api.get('/dashboard')).data });

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="bg-blue-600 text-white rounded-xl p-8 shadow-sm">
        <h2 className="text-3xl font-bold mb-2">Welcome, {user?.name}!</h2>
        <p className="text-blue-100">Here's your judging overview for today.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <StatCard label="Assigned Events" value={data?.totalEvents || 0} icon={Calendar} color="blue" />
        <StatCard label="Pending Scoring" value={data?.pendingScores || 0} icon={Edit3} color="amber" />
        <StatCard label="Completed" value={data?.submittedCount || 0} icon={CheckCircle} color="green" />
      </div>
    </div>
  );
}
