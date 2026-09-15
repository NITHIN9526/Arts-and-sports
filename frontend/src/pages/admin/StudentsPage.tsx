import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { SearchInput } from '../../components/ui/SearchInput';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { Pagination } from '../../components/ui/Pagination';
import api from '../../lib/api';
import { Student } from '../../types';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { X, Download, UserPlus, RotateCcw, Trash2 } from 'lucide-react';

function AddStudentModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: '', prn: '', admission_number: '', class_course: '', division: '', gender: '', phone: '', email: '', chest_number: '' });

  const { data: houses } = useQuery({ queryKey: ['houses'], queryFn: async () => (await api.get('/houses')).data });
  const [houseId, setHouseId] = useState('');

  const mut = useMutation({
    mutationFn: () => api.post('/students', { ...form, house_id: houseId || null }),
    onSuccess: (res) => {
      toast.success(`Student created! Username: ${res.data.username}, Chest: ${res.data.chest_number}, Default password: 123`);
      queryClient.invalidateQueries({ queryKey: ['students'] });
      onClose();
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to add student')
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-xl font-bold flex items-center gap-2"><UserPlus size={20} /> Add Student</h2>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X size={20} /></button>
        </div>
        <div className="p-6 overflow-y-auto flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2"><label className="form-label">Full Name *</label><input className="form-input" value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="JOHN DOE" /></div>
          <div><label className="form-label">PRN *</label><input className="form-input" value={form.prn} onChange={e => setForm({...form, prn: e.target.value})} /></div>
          <div><label className="form-label">Admission Number</label><input className="form-input" value={form.admission_number} onChange={e => setForm({...form, admission_number: e.target.value})} /></div>
          <div><label className="form-label">Class / Course</label><input className="form-input" value={form.class_course} onChange={e => setForm({...form, class_course: e.target.value})} placeholder="e.g. B.Sc CS" /></div>
          <div><label className="form-label">Division</label><input className="form-input" value={form.division} onChange={e => setForm({...form, division: e.target.value})} placeholder="e.g. A" /></div>
          <div><label className="form-label">Gender</label>
            <select className="form-input" value={form.gender} onChange={e => setForm({...form, gender: e.target.value})}>
              <option value="">-- Select --</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option>
            </select>
          </div>
          <div><label className="form-label">House</label>
            <select className="form-input" value={houseId} onChange={e => setHouseId(e.target.value)}>
              <option value="">-- None --</option>
              {houses?.map((h: any) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </div>
          <div><label className="form-label">Phone</label><input className="form-input" value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} /></div>
          <div><label className="form-label">Email</label><input type="email" className="form-input" value={form.email} onChange={e => setForm({...form, email: e.target.value})} /></div>
          <div><label className="form-label">Chest # (auto-assigned if blank)</label><input className="form-input" value={form.chest_number} onChange={e => setForm({...form, chest_number: e.target.value})} placeholder="e.g. C001" /></div>
        </div>
        <div className="flex gap-3 p-6 border-t">
          <button onClick={onClose} className="flex-1 btn-secondary">Cancel</button>
          <button onClick={() => mut.mutate()} disabled={!form.name || !form.prn || mut.isPending} className="flex-1 btn-primary">{mut.isPending ? 'Creating...' : 'Create Student'}</button>
        </div>
      </div>
    </div>
  );
}

export function StudentsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['students', page, search],
    queryFn: async () => (await api.get('/students', { params: { page, limit: 15, search } })).data
  });

  const resetPasswordMut = useMutation({
    mutationFn: (id: number) => api.post(`/students/${id}/reset-password`),
    onSuccess: () => toast.success('Password reset to "123". Student must change on next login.'),
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed')
  });

  const deactivateMut = useMutation({
    mutationFn: (id: number) => api.delete(`/students/${id}`),
    onSuccess: () => { toast.success('Student deactivated'); queryClient.invalidateQueries({ queryKey: ['students'] }); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed')
  });

  const exportCSV = () => { window.open('/api/students/export/csv', '_blank'); };

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-2xl font-bold">Students</h2>
        <div className="flex gap-2">
          <button onClick={exportCSV} className="btn-secondary flex items-center gap-2"><Download size={16} /> Export CSV</button>
          <button onClick={() => setShowAdd(true)} className="btn-primary flex items-center gap-2"><UserPlus size={16} /> Add Student</button>
        </div>
      </div>

      <div className="card !p-0">
        <div className="p-4 border-b flex gap-4">
          <div className="w-full max-w-sm"><SearchInput value={search} onChange={v => { setSearch(v); setPage(1); }} placeholder="Search name, PRN, chest #..." /></div>
        </div>

        <div className="table-container border-0 rounded-none">
          <table className="table">
            <thead>
              <tr>
                <th>Student</th><th>Chest #</th><th>PRN</th><th>Class</th><th>House</th><th>Points</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data?.data?.map((s: Student) => (
                <tr key={s.id}>
                  <td>
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center font-bold text-xs text-indigo-600">{s.name.charAt(0)}</div>
                      <div>
                        <div className="font-medium">{s.name}</div>
                        <div className="text-xs text-gray-400">{s.username}</div>
                      </div>
                    </div>
                  </td>
                  <td className="font-mono font-bold">{s.chest_number || '-'}</td>
                  <td className="font-mono text-xs">{s.prn || '-'}</td>
                  <td>{s.class_course} {s.division}</td>
                  <td>
                    {s.house_name && <span className="badge" style={{ backgroundColor: s.house_color || '#eee', color: '#000' }}>{s.house_name}</span>}
                  </td>
                  <td className="font-bold text-indigo-600">{(s as any).total_points || 0}</td>
                  <td>
                    <div className="flex gap-1.5">
                      <button onClick={() => navigate(s.id.toString())} className="btn-sm btn-secondary">View</button>
                      <button onClick={() => { if (confirm(`Reset password for ${s.name}?`)) resetPasswordMut.mutate(s.id); }} className="btn-sm btn-warning flex items-center gap-1" title="Reset Password"><RotateCcw size={12} /></button>
                      <button onClick={() => { if (confirm(`Deactivate ${s.name}? They will no longer be able to log in.`)) deactivateMut.mutate(s.id); }} className="btn-sm btn-danger flex items-center gap-1" title="Deactivate"><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {!data?.data?.length && <tr><td colSpan={7} className="text-center py-8 text-gray-500">No students found</td></tr>}
            </tbody>
          </table>
        </div>
        <Pagination page={page} total={data?.total || 0} limit={15} onChange={setPage} />
      </div>

      {showAdd && <AddStudentModal onClose={() => setShowAdd(false)} />}
    </div>
  );
}
