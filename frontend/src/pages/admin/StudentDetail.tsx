import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, RotateCcw, Edit2, X } from 'lucide-react';
import api from '../../lib/api';
import { Student } from '../../types';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { getMedalEmoji } from '../../lib/utils';
import toast from 'react-hot-toast';

function EditStudentModal({ student, onClose }: { student: Student; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: student.name || '', prn: student.prn || '', admission_number: student.admission_number || '',
    class_course: student.class_course || '', division: student.division || '', gender: student.gender || '',
    phone: student.phone || '', email: student.email || '', chest_number: student.chest_number || '',
    house_id: String((student as any).house_id || ''),
  });

  const { data: houses } = useQuery({ queryKey: ['houses'], queryFn: async () => (await api.get('/houses')).data });

  const mut = useMutation({
    mutationFn: () => api.put(`/students/${student.id}`, { ...form, house_id: form.house_id || null }),
    onSuccess: () => { toast.success('Student updated!'); queryClient.invalidateQueries({ queryKey: ['student', String(student.id)] }); queryClient.invalidateQueries({ queryKey: ['students'] }); onClose(); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed')
  });

  const f = (key: string) => ({ value: (form as any)[key], onChange: (e: any) => setForm({ ...form, [key]: e.target.value }) });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-xl font-bold">Edit Student</h2>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X size={20} /></button>
        </div>
        <div className="p-6 overflow-y-auto flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2"><label className="form-label">Full Name *</label><input className="form-input" {...f('name')} /></div>
          <div><label className="form-label">PRN *</label><input className="form-input" {...f('prn')} /></div>
          <div><label className="form-label">Admission Number</label><input className="form-input" {...f('admission_number')} /></div>
          <div><label className="form-label">Class / Course</label><input className="form-input" {...f('class_course')} /></div>
          <div><label className="form-label">Division</label><input className="form-input" {...f('division')} /></div>
          <div><label className="form-label">Gender</label>
            <select className="form-input" {...f('gender')}>
              <option value="">-- Select --</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option>
            </select>
          </div>
          <div><label className="form-label">House</label>
            <select className="form-input" {...f('house_id')}>
              <option value="">-- None --</option>
              {houses?.map((h: any) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </div>
          <div><label className="form-label">Chest #</label><input className="form-input" {...f('chest_number')} /></div>
          <div><label className="form-label">Phone</label><input className="form-input" {...f('phone')} /></div>
          <div><label className="form-label">Email</label><input type="email" className="form-input" {...f('email')} /></div>
        </div>
        <div className="flex gap-3 p-6 border-t">
          <button onClick={onClose} className="flex-1 btn-secondary">Cancel</button>
          <button onClick={() => mut.mutate()} disabled={!form.name || !form.prn || mut.isPending} className="flex-1 btn-primary">{mut.isPending ? 'Saving...' : 'Save Changes'}</button>
        </div>
      </div>
    </div>
  );
}

export function StudentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showEdit, setShowEdit] = useState(false);

  const { data: student, isLoading } = useQuery({
    queryKey: ['student', id],
    queryFn: async () => (await api.get(`/students/${id}`)).data as Student
  });

  const { data: registrations } = useQuery({
    queryKey: ['student-regs', id],
    queryFn: async () => (await api.get(`/registrations/student/${id}`)).data
  });

  const resetPasswordMut = useMutation({
    mutationFn: () => api.post(`/students/${id}/reset-password`),
    onSuccess: () => toast.success('Password reset to "123". Student must change on next login.'),
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed')
  });

  if (isLoading) return <LoadingSpinner />;
  if (!student) return <div className="p-8 text-center text-red-500">Student not found</div>;

  const results = (student as any).results || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate('..')} className="p-2 bg-white rounded-lg border shadow-sm hover:bg-gray-50"><ArrowLeft size={20} /></button>
        <h2 className="text-2xl font-bold flex-1">Student Profile</h2>
        <div className="flex gap-2">
          <button onClick={() => { if (confirm(`Reset password for ${student.name}?`)) resetPasswordMut.mutate(); }} className="btn-secondary flex items-center gap-2"><RotateCcw size={16} /> Reset Password</button>
          <button onClick={() => setShowEdit(true)} className="btn-primary flex items-center gap-2"><Edit2 size={16} /> Edit</button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Profile card */}
        <div className="card flex flex-col items-center py-8 gap-4">
          <div className="w-24 h-24 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-600 text-4xl font-bold">{student.name.charAt(0)}</div>
          <div className="text-center">
            <h3 className="text-xl font-bold">{student.name}</h3>
            <p className="text-gray-500 text-sm">{(student as any).username}</p>
            {student.chest_number && <span className="badge badge-amber mt-2 text-sm px-3 py-1">Chest: {student.chest_number}</span>}
          </div>
          <div className="w-full border-t pt-4 space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-gray-500">PRN</span><span className="font-mono font-medium">{student.prn || '-'}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Class</span><span className="font-medium">{student.class_course} {student.division}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Gender</span><span className="font-medium capitalize">{student.gender || '-'}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">House</span>
              <span>{student.house_name ? <span className="badge" style={{ backgroundColor: (student as any).house_color || '#eee', color: '#000' }}>{student.house_name}</span> : '-'}</span>
            </div>
            <div className="flex justify-between"><span className="text-gray-500">Phone</span><span className="font-medium">{student.phone || '-'}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Email</span><span className="font-medium">{student.email || '-'}</span></div>
            <div className="flex justify-between border-t pt-2"><span className="text-gray-500">Total Points</span><span className="font-bold text-indigo-600 text-lg">{(student as any).total_points || 0}</span></div>
            {(student as any).rank && <div className="flex justify-between"><span className="text-gray-500">Rank</span><span className="font-bold">#{(student as any).rank}</span></div>}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          {/* Registrations */}
          <div className="card">
            <h3 className="font-bold text-lg mb-4">Registrations</h3>
            {registrations?.length ? (
              <div className="table-container">
                <table className="table">
                  <thead><tr><th>Event</th><th>Category</th><th>Date</th><th>Status</th></tr></thead>
                  <tbody>
                    {registrations.map((r: any) => (
                      <tr key={r.id}>
                        <td className="font-medium">{r.event_name}</td>
                        <td><span className="badge badge-gray">{r.category_name}</span></td>
                        <td className="text-sm text-gray-500">{r.date ? new Date(r.date).toLocaleDateString() : '-'}</td>
                        <td><StatusBadge status={r.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="text-gray-500 text-sm">No registrations yet.</p>}
          </div>

          {/* Results */}
          <div className="card">
            <h3 className="font-bold text-lg mb-4">Results</h3>
            {results.length ? (
              <div className="space-y-2">
                {results.map((r: any, i: number) => (
                  <div key={i} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border">
                    <div>
                      <p className="font-medium">{r.event_name}</p>
                      <p className="text-xs text-gray-500">Score: {r.score != null ? Number(r.score).toFixed(2) : '-'}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-lg">{r.position} {getMedalEmoji(r.position)}</p>
                      <p className="text-xs font-bold text-indigo-600">+{r.points} pts</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : <p className="text-gray-500 text-sm">No results yet.</p>}
          </div>
        </div>
      </div>

      {showEdit && <EditStudentModal student={student} onClose={() => setShowEdit(false)} />}
    </div>
  );
}
