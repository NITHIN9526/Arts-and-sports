import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { Event, ScoreEntry } from '../../types';

export function ScoresPage() {
  const [selectedEvent, setSelectedEvent] = useState('');
  
  const { data: events } = useQuery({ queryKey: ['events-minimal'], queryFn: async () => (await api.get('/events')).data });
  const { data: scores, isLoading } = useQuery({
    queryKey: ['scores', selectedEvent],
    queryFn: async () => selectedEvent ? (await api.get(`/scores/event/${selectedEvent}`)).data : null,
    enabled: !!selectedEvent
  });

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Scores Overview</h2>
      <div className="card p-4">
        <label className="form-label">Select Event</label>
        <select value={selectedEvent} onChange={e => setSelectedEvent(e.target.value)} className="form-input max-w-md">
          <option value="">-- Choose Event --</option>
          {events?.map((e: Event) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </div>

      {selectedEvent && (
        <div className="card !p-0">
          {isLoading ? <LoadingSpinner /> : (
            <div className="table-container border-0 rounded-none">
              <table className="table">
                <thead>
                  <tr>
                    <th>Chest #</th><th>Student</th>
                    {scores?.matrix?.[0]?.judge_scores?.map((j: any) => <th key={j.judge_id}>{j.judge_name}</th>)}
                    <th className="bg-indigo-50 font-bold text-indigo-900">Average</th>
                  </tr>
                </thead>
                <tbody>
                  {scores?.matrix?.map((row: ScoreEntry) => (
                    <tr key={row.student_id}>
                      <td>{row.chest_number}</td><td className="font-medium">{row.student_name}</td>
                      {row.judge_scores.map(js => (
                        <td key={js.judge_id} className={js.submitted ? 'text-green-600 font-medium' : 'text-gray-400'}>
                          {js.submitted ? js.score : 'Pending'}
                        </td>
                      ))}
                      <td className="bg-indigo-50/50 font-bold text-indigo-600">{row.avg_score !== null ? row.avg_score.toFixed(2) : '-'}</td>
                    </tr>
                  ))}
                  {!scores?.matrix?.length && <tr><td colSpan={10} className="text-center py-4">No scores found</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
