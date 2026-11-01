import React from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { StatCard } from '../../components/ui/StatCard';
import { Calendar, Award, FileText, CheckCircle } from 'lucide-react';
import { getMedalEmoji } from '../../lib/utils';
import { Result } from '../../types';

export function StudentDashboard() {
  const { data, isLoading } = useQuery({ queryKey: ['student-dashboard'], queryFn: async () => (await api.get('/dashboard')).data });

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="bg-emerald-700 text-white rounded-xl p-5 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold mb-2 break-words">Welcome, {data?.profile?.name}!</h2>
          <p className="text-emerald-100">Here's your sports and arts summary.</p>
        </div>
        <div className="hidden sm:block text-center bg-white/20 px-6 py-4 rounded-xl">
          <p className="text-emerald-100 text-sm font-medium">Chest Number</p>
          <p className="text-4xl font-bold font-mono">{data?.profile?.chest_number || '-'}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
        <StatCard label="Registered" value={data?.registeredEventsCount || 0} icon={Calendar} color="blue" />
        <StatCard label="Results" value={data?.results?.length || 0} icon={CheckCircle} color="emerald" />
        <StatCard label="Total Points" value={data?.totalPoints || 0} icon={Award} color="amber" sub={`Rank #${data?.rank || '-'}`} />
        <StatCard label="Certificates" value={data?.certificatesCount || 0} icon={FileText} color="purple" />
      </div>

      <div className="card">
        <h3 className="font-bold text-lg mb-4">Recent Results</h3>
        <div className="space-y-3">
          {data?.results?.slice(0, 5).map((r: Result) => (
            <div key={r.id} className="flex justify-between items-start gap-3 p-3 border rounded-lg border-gray-100 bg-gray-50/50">
              <div className="min-w-0 flex-1">
                <p className="font-bold text-gray-900 break-words">{r.event_name}</p>
                <p className="text-xs text-gray-500">{r.category_name}</p>
              </div>
              <div className="text-right">
                <p className="font-bold text-lg">{r.position} {getMedalEmoji(r.position)}</p>
                <p className="text-xs font-bold text-emerald-600">+{r.points_awarded} pts</p>
              </div>
            </div>
          ))}
          {!data?.results?.length && <p className="text-sm text-gray-500 text-center py-4">No results yet.</p>}
        </div>
      </div>
    </div>
  );
}
