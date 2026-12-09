import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { Admin } from '../../types';
import { X, UserPlus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';

function AdminModal({ onClose, existing }: { onClose: () => void; existing?: Admin }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: existing?.name || '', email: existing?.email || '', phone: existing?.phone || '', username: existing?.username || ''
  });

  const mut = useMutation({
    mutationFn: () => existing ? api.put(`/admins/${existing.id}`, form) : api.post('/admins', form),
    onSuccess: (res) => {
      const tempPw = res.data?.temporary_password;
      toast.success(
        existing
          ? 'Admin updated!'
          : tempPw
            ? `Admin created! Temporary password: ${tempPw}`
            : 'Admin created!',
        { duration: existing ? 4000 : 10000 }
      );
      queryClient.invalidateQueries({ queryKey: ['admins'] });
      onClose();
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed')
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={existing ? 'Edit Admin' : 'Add Admin'}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md flex flex-col max-h-[90dvh]">
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-xl font-bold">{existing ? 'Edit Admin' : 'Add Admin'}</h2>
          <button type="button" onClick={onClose} aria-label="Close modal" className="p-1 hover:bg-gray-100 rounded-lg"><X size={20} /></button>
        </div>
        <div className="p-6 space-y-4">
          <div><label htmlFor="admin-name" className="form-label">Full Name *</label><input id="admin-name" className="form-input" value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></div>
          <div><label htmlFor="admin-username" className="form-label">Username *</label><input id="admin-username" className="form-input" value={form.username} onChange={e => setForm({...form, username: e.target.value})} /></div>
          <div><label htmlFor="admin-email" className="form-label">Email</label><input id="admin-email" type="email" className="form-input" value={form.email} onChange={e => setForm({...form, email: e.target.value})} /></div>
          <div><label htmlFor="admin-phone" className="form-label">Phone</label><input id="admin-phone" className="form-input" value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} /></div>
        </div>
        <div className="flex gap-3 p-6 border-t">
          <button type="button" onClick={onClose} className="flex-1 btn-secondary">Cancel</button>
          <button type="button" onClick={() => mut.mutate()} disabled={!form.name || !form.username || mut.isPending} className="flex-1 btn-primary">{mut.isPending ? 'Saving...' : 'Save'}</button>
        </div>
      </div>
    </div>
  );
}

export function AdminsPage() {
  const [showModal, setShowModal] = useState<{ show: boolean, edit?: Admin }>({ show: false });
  const queryClient = useQueryClient();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['admins'], queryFn: async () => (await api.get('/admins')).data });

  const deactivateMut = useMutation({
    mutationFn: (id: number) => api.delete(`/admins/${id}`),
    onSuccess: () => { toast.success('Admin deactivated'); queryClient.invalidateQueries({ queryKey: ['admins'] }); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to deactivate')
  });

  if (isLoading) return <LoadingSpinner />;
  if (isError) return (
    <div className="card text-center py-8 space-y-3">
      <p className="text-red-600 font-medium">Failed to load administrators.</p>
      <button type="button" onClick={() => refetch()} className="btn-secondary btn-sm">Retry</button>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold">Administrators</h2>
        <button onClick={() => setShowModal({ show: true })} className="btn-primary flex items-center gap-2"><UserPlus size={16} /> Add Admin</button>
      </div>

      <div className="card !p-0">
        <div className="table-container border-0 rounded-none">
          <table className="table">
            <thead><tr><th>Name</th><th>Username</th><th>Email</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {data?.map((a: Admin) => (
                <tr key={a.id}>
                  <td className="font-medium">{a.name}</td>
                  <td>{a.username}</td>
                  <td>{a.email || '-'}</td>
                  <td><span className={`badge ${a.is_active ? 'badge-green' : 'badge-red'}`}>{a.is_active ? 'Active' : 'Inactive'}</span></td>
                  <td>
                    <div className="flex gap-2">
                      <button onClick={() => setShowModal({ show: true, edit: a })} className="btn-sm btn-secondary">Edit</button>
                      <button type="button" onClick={() => { if(confirm(`Deactivate admin ${a.name}?`)) deactivateMut.mutate(a.id); }} disabled={!a.is_active} aria-label={`Deactivate ${a.name}`} className="btn-sm btn-danger"><Trash2 size={14}/></button>
                    </div>
                  </td>
                </tr>
              ))}
              {!data?.length && <tr><td colSpan={5} className="text-center py-8 text-gray-500">No administrators found.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {showModal.show && <AdminModal onClose={() => setShowModal({ show: false })} existing={showModal.edit} />}
    </div>
  );
}
