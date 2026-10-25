import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../lib/api';
import { ArrowLeft } from 'lucide-react';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import toast from 'react-hot-toast';

export function JudgeEventDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [scores, setScores] = useState<Record<number, {score: string, remarks: string}>>({});

  const { data: event } = useQuery({ queryKey: ['event', id], queryFn: async () => (await api.get(`/events/${id}`)).data });
  const { data: participants, isLoading } = useQuery({
    queryKey: ['judge-scores', id],
    queryFn: async () => {
      const res = await api.get(`/scores/event/${id}/judge`);
      const initial: Record<number, any> = {};
      res.data.forEach((p: any) => initial[p.student_id] = { score: p.score ?? '', remarks: p.remarks || '' });
      setScores(initial);
      return res.data;
    }
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = Object.entries(scores).map(([student_id, val]) => ({ student_id: Number(student_id), score: val.score === '' ? null : Number(val.score), remarks: val.remarks }));
      await api.put(`/scores/event/${id}/judge`, { scores: payload });
    },
    onSuccess: () => { toast.success('Scores saved'); queryClient.invalidateQueries({ queryKey: ['judge-scores', id] }); },
    onError: () => toast.error('Failed to save scores')
  });

  const submitMutation = useMutation({
    mutationFn: async () => { await saveMutation.mutateAsync(); return api.post(`/scores/event/${id}/submit`); },
    onSuccess: () => { toast.success('Scores submitted successfully!'); queryClient.invalidateQueries({ queryKey: ['judge-scores', id] }); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to submit')
  });

  if (isLoading) return <LoadingSpinner />;

  const isSubmitted = event?.results_finalized || (participants?.length > 0 && participants.every((p: any) => p.submitted));

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate('..')} className="p-2 bg-white rounded-lg border shadow-sm hover:bg-gray-50"><ArrowLeft size={20} /></button>
        <h2 className="text-2xl font-bold flex-1">{event?.name} - Scoring</h2>
      </div>

      <div className="card !p-0">
        <div className="table-container border-0 rounded-none">
          <table className="table">
            <thead><tr><th>Chest #</th><th>Student</th><th>Score (0-100)</th><th>Remarks</th></tr></thead>
            <tbody>
              {participants?.map((p: any) => (
                <tr key={p.student_id}>
                  <td>{p.chest_number}</td><td className="font-medium">{p.student_name}</td>
                  <td>
                    <input type="number" min="0" max="100" step="0.1" disabled={isSubmitted}
                      value={scores[p.student_id]?.score ?? ''}
                      onChange={e => setScores(s => ({...s, [p.student_id]: {...s[p.student_id], score: e.target.value}}))}
                      className="form-input max-w-[120px]" />
                  </td>
                  <td>
                    <input type="text" disabled={isSubmitted}
                      value={scores[p.student_id]?.remarks ?? ''}
                      onChange={e => setScores(s => ({...s, [p.student_id]: {...s[p.student_id], remarks: e.target.value}}))}
                      className="form-input" placeholder="Optional" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t bg-gray-50 flex justify-end gap-3">
          {!isSubmitted ? (
            <>
              <button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending} className="btn-secondary">Save Draft</button>
              <button onClick={() => { if(confirm('Submit final scores? You cannot edit them after.')) submitMutation.mutate(); }}
                disabled={submitMutation.isPending || saveMutation.isPending || !participants?.length} className="btn-primary">Submit Final Scores</button>
            </>
          ) : (
            <span className="text-green-600 font-bold flex items-center gap-2">✓ Scores Submitted</span>
          )}
        </div>
      </div>
    </div>
  );
}

