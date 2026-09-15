import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { Registration, Event } from '../../types';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function RegistrationsPage() {
  const [selectedEvent, setSelectedEvent] = useState('');

  const { data: events } = useQuery({ queryKey: ['events-minimal'], queryFn: async () => (await api.get('/events')).data });
  const { data: regs, isLoading } = useQuery({
    queryKey: ['registrations', selectedEvent],
    queryFn: async () => selectedEvent ? (await api.get(`/registrations/event/${selectedEvent}`)).data : [],
    enabled: !!selectedEvent
  });

  const queryClient = useQueryClient();
  const approveWithdrawMut = useMutation({
    mutationFn: (r: Registration) => api.put(`/registrations/event/${r.event_id}/student/${r.student_id}`, { status: 'withdrawn' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['registrations'] }),
  });

  const rejectWithdrawMut = useMutation({
    mutationFn: (r: Registration) => api.put(`/registrations/event/${r.event_id}/student/${r.student_id}`, { status: 'registered' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['registrations'] }),
  });

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Registrations</h2>
      <div className="card p-4">
        <label className="form-label">Select Event</label>
        <select value={selectedEvent} onChange={e => setSelectedEvent(e.target.value)} className="form-input max-w-md">
          <option value="">-- Choose Event --</option>
          {events?.map((e: Event) => <option key={e.id} value={e.id}>{e.name} ({e.category_name})</option>)}
        </select>
      </div>

      {selectedEvent && (
        <div className="card !p-0">
          {isLoading ? <LoadingSpinner /> : (
            <div className="table-container border-0 rounded-none">
              <table className="table">
                <thead><tr><th>Chest #</th><th>Student</th><th>Event</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead>
                <tbody>
                  {regs?.map((r: Registration) => (
                    <tr key={r.id}>
                      <td>{r.chest_number}</td><td className="font-medium">{r.student_name}</td>
                      <td>{r.event_name}</td><td><StatusBadge status={r.status} /></td>
                      <td>{new Date(r.registered_at).toLocaleDateString()}</td>
                      <td>
                        {r.status === 'withdrawal_pending' && (
                          <div className="flex gap-2">
                            <button onClick={() => approveWithdrawMut.mutate(r)} className="btn-sm btn-primary">Approve</button>
                            <button onClick={() => rejectWithdrawMut.mutate(r)} className="btn-sm btn-secondary">Reject</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!regs?.length && <tr><td colSpan={6} className="text-center py-4">No registrations found</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
