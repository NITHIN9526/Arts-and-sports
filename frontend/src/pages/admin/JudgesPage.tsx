import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { Judge } from '../../types';
import { X, UserPlus, RotateCcw, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';

function JudgeModal({ onClose, existing }: { onClose: () => void; existing?: Judge }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: existing?.name || '', email: existing?.email || '', phone: existing?.phone || '', username: existing?.username || ''
  });

  const mut = useMutation({
    mutationFn: () => existing ? api.put(`/judges/${existing.id}`, form) : api.post('/judges', form),
    onSuccess: () => {
      toast.success(existing ? 'Judge updated!' : 'Judge created! Default password is Judge@123');
      queryClient.invalidateQueries({ queryKey: ['judges'] });
      onClose();
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed')
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md flex flex-col">
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-xl font-bold">{existing ? 'Edit Judge' : 'Add Judge'}</h2>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X size={20} /></button>
        </div>
        <div className="p-6 space-y-4">
          <div><label className="form-label">Full Name *</label><input className="form-input" value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></div>
          <div><label className="form-label">Username *</label><input className="form-input" value={form.username} onChange={e => setForm({...form, username: e.target.value})} /></div>
          <div><label className="form-label">Email</label><input type="email" className="form-input" value={form.email} onChange={e => setForm({...form, email: e.target.value})} /></div>
          <div><label className="form-label">Phone</label><input className="form-input" value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} /></div>
        </div>
        <div className="flex gap-3 p-6 border-t">
          <button onClick={onClose} className="flex-1 btn-secondary">Cancel</button>
          <button onClick={() => mut.mutate()} disabled={!form.name || !form.username || mut.isPending} className="flex-1 btn-primary">{mut.isPending ? 'Saving...' : 'Save'}</button>
        </div>
      </div>
    </div>
  );
}

export function JudgesPage() {
  const [showModal, setShowModal] = useState<{ show: boolean, edit?: Judge }>({ show: false });
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['judges'], queryFn: async () => (await api.get('/judges')).data });

  const deactivateMut = useMutation({
    mutationFn: (id: number) => api.delete(`/judges/${id}`),
    onSuccess: () => { toast.success('Judge deactivated'); queryClient.invalidateQueries({ queryKey: ['judges'] }); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to deactivate')
  });

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold">Judges</h2>
        <button onClick={() => setShowModal({ show: true })} className="btn-primary flex items-center gap-2"><UserPlus size={16} /> Add Judge</button>
      </div>

      <div className="card !p-0">
        <div className="table-container border-0 rounded-none">
          <table className="table">
            <thead><tr><th>Name</th><th>Username</th><th>Email</th><th>Events Assigned</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {data?.map((j: Judge) => (
                <tr key={j.id}>
                  <td className="font-medium">{j.name}</td>
                  <td>{j.username}</td>
                  <td>{j.email || '-'}</td>
                  <td>{j.event_count || 0}</td>
                  <td><span className={`badge ${j.is_active ? 'badge-green' : 'badge-red'}`}>{j.is_active ? 'Active' : 'Inactive'}</span></td>
                  <td>
                    <div className="flex gap-2">
                      <button onClick={() => setShowModal({ show: true, edit: j })} className="btn-sm btn-secondary">Edit</button>
                      <button onClick={() => { if(confirm(`Deactivate judge ${j.name}?`)) deactivateMut.mutate(j.id); }} disabled={!j.is_active} className="btn-sm btn-danger"><Trash2 size={14}/></button>
                    </div>
                  </td>
                </tr>
              ))}
              {!data?.length && <tr><td colSpan={6} className="text-center py-8 text-gray-500">No judges found.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {showModal.show && <JudgeModal onClose={() => setShowModal({ show: false })} existing={showModal.edit} />}
    </div>
  );
}
