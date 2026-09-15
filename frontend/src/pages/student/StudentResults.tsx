import React from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { Result } from '../../types';
import { getMedalEmoji } from '../../lib/utils';

export function StudentResults() {
  const { data, isLoading } = useQuery({
    queryKey: ['my-results'],
    queryFn: async () => (await api.get('/results/me')).data
  });

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">My Results</h2>
      <div className="card !p-0">
        <div className="table-container border-0 rounded-none">
          <table className="table">
            <thead><tr><th>Event</th><th>Category</th><th>Position</th><th>Score</th><th>Points Earned</th></tr></thead>
            <tbody>
              {data?.map((r: Result) => (
                <tr key={r.id} className={r.position && r.position <= 3 ? 'bg-amber-50/20' : ''}>
                  <td className="font-bold">{r.event_name}</td>
                  <td><span className="badge badge-gray">{r.category_name}</span></td>
                  <td className="font-bold text-lg">{r.position} {getMedalEmoji(r.position)}</td>
                  <td className="font-mono">{r.final_score != null ? Number(r.final_score).toFixed(2) : '-'}</td>
                  <td className="font-bold text-emerald-600">+{r.points_awarded}</td>
                </tr>
              ))}
              {!data?.length && <tr><td colSpan={5} className="text-center py-8">No results available yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
