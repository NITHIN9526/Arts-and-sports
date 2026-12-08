import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Users, Trophy, Edit2, Trash2 } from 'lucide-react';
import api from '../../lib/api';
import { Event, Registration, Result, Category } from '../../types';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { formatDateTime } from '../../lib/utils';
import toast from 'react-hot-toast';
import { X } from 'lucide-react';

// Reusable edit modal (same form as EventsPage EventModal)
function EditEventModal({ event, onClose }: { event: Event; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: event.name, category_id: String(event.category_id), date: event.date || '',
    time: event.time || '', venue: event.venue || '', max_participants: String(event.max_participants),
    group_size: String(event.group_size || 1), status: event.status,
    first_place_points: String(event.first_place_points), second_place_points: String(event.second_place_points),
    third_place_points: String(event.third_place_points), participation_points: String(event.participation_points),
  });

  const { data: categories } = useQuery({ queryKey: ['categories'], queryFn: async () => (await api.get('/categories')).data as Category[] });

  const mut = useMutation({
    mutationFn: () => api.put(`/events/${event.id}`, {
      ...form, category_id: Number(form.category_id), max_participants: Number(form.max_participants),
      group_size: Number(form.group_size), first_place_points: Number(form.first_place_points),
      second_place_points: Number(form.second_place_points), third_place_points: Number(form.third_place_points),
      participation_points: Number(form.participation_points),
    }),
    onSuccess: () => { toast.success('Event updated!'); queryClient.invalidateQueries({ queryKey: ['event', String(event.id)] }); queryClient.invalidateQueries({ queryKey: ['events'] }); onClose(); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed')
  });

  const f = (key: string) => ({ value: (form as any)[key], onChange: (e: any) => setForm({ ...form, [key]: e.target.value }) });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Edit Event">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90dvh] flex flex-col">
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-xl font-bold">Edit Event</h2>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X size={20} /></button>
        </div>
        <div className="p-6 overflow-y-auto flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2"><label className="form-label">Event Name *</label><input className="form-input" {...f('name')} /></div>
          <div><label className="form-label">Category *</label>
            <select className="form-input" {...f('category_id')}>
              {categories?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div><label className="form-label">Status</label>
            <select className="form-input" {...f('status')}>
              <option value="upcoming">Upcoming</option><option value="ongoing">Ongoing</option>
              <option value="completed">Completed</option><option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div><label className="form-label">Group Size</label><input type="number" min={1} className="form-input" {...f('group_size')} /></div>
          <div><label className="form-label">Max Participants</label><input type="number" min={1} className="form-input" {...f('max_participants')} /></div>
          <div><label className="form-label">Date</label><input type="date" className="form-input" {...f('date')} /></div>
          <div><label className="form-label">Time</label><input type="time" className="form-input" {...f('time')} /></div>
          <div className="sm:col-span-2"><label className="form-label">Venue</label><input className="form-input" {...f('venue')} /></div>
          <div><label className="form-label">1st Place Pts</label><input type="number" min={0} className="form-input" {...f('first_place_points')} /></div>
          <div><label className="form-label">2nd Place Pts</label><input type="number" min={0} className="form-input" {...f('second_place_points')} /></div>
          <div><label className="form-label">3rd Place Pts</label><input type="number" min={0} className="form-input" {...f('third_place_points')} /></div>
          <div><label className="form-label">Participation Pts</label><input type="number" min={0} className="form-input" {...f('participation_points')} /></div>
        </div>
        <div className="flex gap-3 p-6 border-t">
          <button onClick={onClose} className="flex-1 btn-secondary">Cancel</button>
          <button onClick={() => mut.mutate()} disabled={!form.name || mut.isPending} className="flex-1 btn-primary">{mut.isPending ? 'Saving...' : 'Save Changes'}</button>
        </div>
      </div>
    </div>
  );
}

export function EventDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showEdit, setShowEdit] = useState(false);
  const [confirmRegAction, setConfirmRegAction] = useState<{ kind: 'approve' | 'reject'; studentId: number; studentName: string } | null>(null);

  const { data: event, isLoading: eventLoading } = useQuery({
    queryKey: ['event', id], queryFn: async () => (await api.get(`/events/${id}`)).data as Event
  });

  const { data: participants, isLoading: partsLoading } = useQuery({
    queryKey: ['eventParticipants', id], queryFn: async () => (await api.get(`/registrations/event/${id}`)).data as Registration[]
  });

  const finalizeMutation = useMutation({
    mutationFn: () => api.post(`/results/${id}/finalize`),
    onSuccess: () => { toast.success('Results finalized!'); queryClient.invalidateQueries({ queryKey: ['event', id] }); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to finalize')
  });

  const invalidateRegistrationQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['eventParticipants', id] });
    queryClient.invalidateQueries({ queryKey: ['event', id] });
    queryClient.invalidateQueries({ queryKey: ['registrations-global'] });
  };

  const approveRegistrationMut = useMutation({
    mutationFn: (studentId: number) => api.put(`/registrations/event/${id}/student/${studentId}`, { approval_status: 'approved' }),
    onSuccess: () => { toast.success('Registration approved'); setConfirmRegAction(null); invalidateRegistrationQueries(); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to approve registration'),
  });

  const rejectRegistrationMut = useMutation({
    mutationFn: (studentId: number) => api.put(`/registrations/event/${id}/student/${studentId}`, { approval_status: 'rejected' }),
    onSuccess: () => { toast.success('Registration rejected'); setConfirmRegAction(null); invalidateRegistrationQueries(); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to reject registration'),
  });

  const approveWithdrawMut = useMutation({
    mutationFn: (studentId: number) => api.put(`/registrations/event/${id}/student/${studentId}`, { status: 'withdrawn' }),
    onSuccess: () => { toast.success('Withdrawal approved'); invalidateRegistrationQueries(); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to approve withdrawal'),
  });

  const rejectWithdrawMut = useMutation({
    mutationFn: (studentId: number) => api.put(`/registrations/event/${id}/student/${studentId}`, { status: 'registered' }),
    onSuccess: () => { toast.success('Withdrawal rejected'); invalidateRegistrationQueries(); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to reject withdrawal'),
  });

  const removeParticipantMut = useMutation({
    mutationFn: (studentId: number) => api.put(`/registrations/event/${id}/student/${studentId}`, { status: 'withdrawn' }),
    onSuccess: () => { toast.success('Participant removed'); invalidateRegistrationQueries(); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to remove participant'),
  });

  if (eventLoading || partsLoading) return <LoadingSpinner />;
  if (!event) return <div>Event not found</div>;

  const isGroup = (event.group_size || 1) > 1;
  const isRegMutating = approveRegistrationMut.isPending || rejectRegistrationMut.isPending;
  const activeParticipants = participants?.filter(p => p.approval_status === 'approved' && !['withdrawn'].includes(p.status)) || [];
  const pendingApprovals = participants?.filter(p => p.approval_status === 'pending' && p.status === 'registered') || [];
  const pendingWithdrawals = participants?.filter(p => p.status === 'withdrawal_pending') || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate('..')} className="p-2 bg-white rounded-lg border shadow-sm hover:bg-gray-50"><ArrowLeft size={20} /></button>
        <div className="flex-1 flex items-center gap-3 flex-wrap">
          <h2 className="text-2xl font-bold">{event.name}</h2>
          {isGroup && (
            <span className="inline-flex items-center gap-1 text-sm bg-violet-100 text-violet-700 font-semibold px-2.5 py-1 rounded-full">
              <Users size={14} /> Group of {event.group_size}
            </span>
          )}
          <StatusBadge status={event.status} />
        </div>
        <button onClick={() => setShowEdit(true)} className="btn-secondary flex items-center gap-2"><Edit2 size={16} /> Edit</button>
      </div>

      {pendingApprovals.length > 0 && (
        <div className="card border-l-4 border-amber-400 bg-amber-50/50">
          <h4 className="font-bold text-amber-800 mb-3">Pending Admin Approval Requests ({pendingApprovals.length})</h4>
          <div className="space-y-2">
            {pendingApprovals.map(p => (
              <div key={p.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white/80 rounded-lg p-2.5 border border-amber-100">
                <span className="font-medium text-sm">{p.student_name} <span className="text-gray-500">(Chest {p.chest_number || '-'})</span></span>
                <div className="flex gap-2">
                  <button type="button" disabled={isRegMutating} onClick={() => setConfirmRegAction({ kind: 'approve', studentId: p.student_id, studentName: p.student_name || 'this student' })} className="btn-sm btn-primary disabled:opacity-50">Approve</button>
                  <button type="button" disabled={isRegMutating} onClick={() => setConfirmRegAction({ kind: 'reject', studentId: p.student_id, studentName: p.student_name || 'this student' })} className="btn-sm btn-secondary disabled:opacity-50">Reject</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {pendingWithdrawals.length > 0 && (
        <div className="card border-l-4 border-amber-400 bg-amber-50/50">
          <h4 className="font-bold text-amber-800 mb-3">⚠️ Pending Withdrawal Requests ({pendingWithdrawals.length})</h4>
          <div className="space-y-2">
            {pendingWithdrawals.map(p => (
              <div key={p.id} className="flex items-center justify-between">
                <span className="font-medium">{p.student_name} <span className="text-gray-500 text-sm">(Chest {p.chest_number})</span></span>
                <div className="flex gap-2">
                  <button onClick={() => approveWithdrawMut.mutate(p.student_id)} className="btn-sm btn-primary">Approve</button>
                  <button onClick={() => rejectWithdrawMut.mutate(p.student_id)} className="btn-sm btn-secondary">Reject</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="card">
            <h3 className="font-bold text-lg mb-4 flex items-center gap-2"><Users size={20} /> Participants ({activeParticipants.length})</h3>
            <div className="table-container">
              <table className="table">
                <thead><tr><th>Chest #</th><th>Name</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {activeParticipants.map(p => (
                    <tr key={p.id}>
                      <td className="font-mono font-bold">{p.chest_number}</td>
                      <td className="font-medium">{p.student_name}</td>
                      <td><StatusBadge status={p.status} /></td>
                      <td>
                        {p.status === 'registered' && (
                          <button onClick={() => { if (confirm(`Remove ${p.student_name} from this event?`)) removeParticipantMut.mutate(p.student_id); }} className="btn-sm btn-danger flex items-center gap-1"><Trash2 size={12} /> Remove</button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!activeParticipants.length && <tr><td colSpan={4} className="text-center py-4 text-gray-500">No participants registered</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="card">
            <h3 className="font-bold mb-4">Event Details</h3>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-gray-500">Category</span><span className="font-medium">{event.category_name}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Type</span><span className="font-medium">{isGroup ? `Group (${event.group_size} members)` : 'Individual'}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Date & Time</span><span className="font-medium">{event.date ? formatDateTime(event.date + 'T' + (event.time || '00:00')) : 'Date TBA'}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Venue</span><span className="font-medium">{event.venue || 'TBA'}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Capacity</span><span className="font-medium">{event.participant_count || 0} / {event.max_participants}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Points (1st/2nd/3rd)</span><span className="font-medium text-amber-600">{event.first_place_points} / {event.second_place_points} / {event.third_place_points}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Participation</span><span className="font-medium">+{event.participation_points} pts</span></div>
            </div>
          </div>

          <div className="card">
            <h3 className="font-bold mb-4 flex items-center gap-2"><Trophy size={20} /> Results</h3>
            {event.results_finalized ? (
              <div className="text-center p-4 bg-green-50 text-green-700 rounded-lg font-medium">✅ Results Finalized</div>
            ) : (
              <div className="text-center p-4 bg-amber-50 text-amber-700 rounded-lg">Results pending finalization</div>
            )}
            {!event.results_finalized && event.status === 'completed' && (
              <button onClick={() => { if(confirm('Finalize results? This cannot be undone.')) finalizeMutation.mutate(); }}
                disabled={finalizeMutation.isPending} className="w-full btn-primary mt-4">
                {finalizeMutation.isPending ? 'Finalizing...' : 'Finalize Results'}
              </button>
            )}
          </div>
        </div>
      </div>

      {showEdit && <EditEventModal event={event} onClose={() => setShowEdit(false)} />}
      {confirmRegAction && (
        <ConfirmDialog
          isOpen={!!confirmRegAction}
          onClose={() => { if (!isRegMutating) setConfirmRegAction(null); }}
          onConfirm={() => {
            if (confirmRegAction.kind === 'approve') approveRegistrationMut.mutate(confirmRegAction.studentId);
            else rejectRegistrationMut.mutate(confirmRegAction.studentId);
          }}
          title={confirmRegAction.kind === 'approve' ? 'Approve Registration' : 'Reject Registration'}
          message={
            confirmRegAction.kind === 'approve'
              ? `Approve ${confirmRegAction.studentName}'s registration for "${event.name}"?`
              : `Reject ${confirmRegAction.studentName}'s registration for "${event.name}"?`
          }
          confirmLabel={confirmRegAction.kind === 'approve' ? 'Approve' : 'Reject'}
          variant={confirmRegAction.kind === 'approve' ? 'warning' : 'danger'}
          isLoading={isRegMutating}
        />
      )}
    </div>
  );
}
