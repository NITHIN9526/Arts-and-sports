import React from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { Result } from '../../types';
import { getMedalEmoji } from '../../lib/utils';

export function StudentResults() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['my-results'],
    queryFn: async () => (await api.get('/results/me')).data
  });

  if (isLoading) return <LoadingSpinner />;
  if (isError) return (
    <div className="card text-center py-8 space-y-3">
      <p className="text-red-600 font-medium">Failed to load your results.</p>
      <button type="button" onClick={() => refetch()} className="btn-secondary btn-sm">Retry</button>
    </div>
  );

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">My Results</h2>
      <div className="md:hidden space-y-3">
        {data?.map((r: Result) => (
          <article key={r.id} className="card space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="font-bold text-gray-900 break-words">{r.event_name}</p><p className="text-sm text-gray-500 break-words">{r.category_name}</p></div>
              <span className="shrink-0 font-bold text-lg">{r.position} {getMedalEmoji(r.position)}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 border-t border-gray-100 pt-3 text-sm">
              <div><p className="text-xs text-gray-500">Score</p><p className="font-mono font-semibold">{r.final_score != null ? Number(r.final_score).toFixed(2) : "-"}</p></div>
              <div><p className="text-xs text-gray-500">Points Earned</p><p className="font-bold text-emerald-600">+{r.points_awarded}</p></div>
            </div>
          </article>
        ))}
        {!data?.length && <div className="card text-center py-8 text-gray-500">No results available yet.</div>}
      </div>
      <div className="hidden md:block card !p-0">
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
