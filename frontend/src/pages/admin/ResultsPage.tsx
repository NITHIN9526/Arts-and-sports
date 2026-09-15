import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { Event, Result } from '../../types';
import { getMedalEmoji } from '../../lib/utils';

export function ResultsPage() {
  const [selectedEvent, setSelectedEvent] = useState('');
  
  const { data: events } = useQuery({ queryKey: ['events-minimal'], queryFn: async () => (await api.get('/events')).data });
  const { data: results, isLoading } = useQuery({
    queryKey: ['results', selectedEvent],
    queryFn: async () => selectedEvent ? (await api.get(`/results/event/${selectedEvent}`)).data : [],
    enabled: !!selectedEvent
  });

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Results</h2>
      <div className="card p-4">
        <label className="form-label">Select Event (Finalized)</label>
        <select value={selectedEvent} onChange={e => setSelectedEvent(e.target.value)} className="form-input max-w-md">
          <option value="">-- Choose Event --</option>
          {events?.filter((e: Event) => e.results_finalized).map((e: Event) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </div>

      {selectedEvent && (
        <div className="card !p-0">
          {isLoading ? <LoadingSpinner /> : (
            <div className="table-container border-0 rounded-none">
              <table className="table">
                <thead><tr><th>Position</th><th>Chest #</th><th>Student</th><th>Final Score</th><th>Points Awarded</th></tr></thead>
                <tbody>
                  {results?.map((r: Result) => (
                    <tr key={r.id} className={r.position && r.position <= 3 ? 'bg-amber-50/30' : ''}>
                      <td className="font-bold text-lg">{r.position} {getMedalEmoji(r.position)}</td>
                      <td>{r.chest_number}</td><td className="font-medium">{r.student_name}</td>
                      <td className="font-semibold">{r.final_score != null ? Number(r.final_score).toFixed(2) : '-'}</td>
                      <td className="font-bold text-indigo-600">+{r.points_awarded}</td>
                    </tr>
                  ))}
                  {!results?.length && <tr><td colSpan={5} className="text-center py-4">No results found</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
