import React from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';

export function StudentPoints() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: async () => (await api.get('/dashboard')).data
  });

  if (isLoading) return <LoadingSpinner />;
  if (isError) return (
    <div className="card text-center py-8 space-y-3 max-w-4xl mx-auto">
      <p className="text-red-600 font-medium">Failed to load your points summary.</p>
      <button type="button" onClick={() => refetch()} className="btn-secondary btn-sm">Retry</button>
    </div>
  );

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <h2 className="text-2xl font-bold">My Points Summary</h2>
      
      <div className="card text-center bg-gradient-to-br from-indigo-900 to-emerald-900 text-white border-0 py-12">
        <p className="text-indigo-200 mb-2 font-medium uppercase tracking-widest">Total Points Earned</p>
        <h1 className="text-5xl sm:text-7xl font-bold mb-4 break-words">{data?.totalPoints || 0}</h1>
        <div className="inline-block max-w-full px-4 sm:px-6 py-2 bg-white/15 rounded-full border border-white/20 text-sm sm:text-base">
          Current Rank: <strong className="text-xl">#{data?.rank || '-'}</strong>
        </div>
      </div>
    </div>
  );
}
