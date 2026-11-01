import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, UserRound, Check, X, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { LoadingSpinner } from '../components/ui/LoadingSpinner';

type PendingStudent = { user_id: number; username: string; student_id: number; student_code: string; prn: string; name: string; department_code: string; department_name: string; semester: number; phone?: string; email?: string };

export default function TutorAccountPage() {
  const queryClient = useQueryClient();
  const { updateUser } = useAuthStore();
  const [tab, setTab] = useState<'profile' | 'password' | 'approvals'>('profile');
  const [profile, setProfile] = useState({ name: '', email: '', phone: '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const { isLoading: profileLoading } = useQuery({
    queryKey: ['tutor-profile'],
    queryFn: async () => {
      const data = (await api.get('/tutors/my/profile')).data;
      setProfile({ name: data.name || '', email: data.email || '', phone: data.phone || '' });
      return data;
    }
  });
  const { data: requests, isLoading: requestsLoading } = useQuery({
    queryKey: ['tutor-student-approvals'],
    queryFn: async () => (await api.get('/tutors/my/student-approval-requests')).data as PendingStudent[],
    enabled: tab === 'approvals'
  });
  const saveProfile = useMutation({
    mutationFn: async () => (await api.put('/tutors/my/profile', profile)).data,
    onSuccess: () => { updateUser({ name: profile.name }); toast.success('Profile updated'); queryClient.invalidateQueries({ queryKey: ['tutor-profile'] }); },
    onError: (e: any) => toast.error(e.response?.data?.error || 'Could not update profile')
  });
  const changePassword = useMutation({
    mutationFn: async () => api.post('/auth/change-password', { currentPassword: passwords.currentPassword, newPassword: passwords.newPassword }),
    onSuccess: () => { setPasswords({ currentPassword: '', newPassword: '', confirm: '' }); toast.success('Password changed successfully'); },
    onError: (e: any) => toast.error(e.response?.data?.error || 'Could not change password')
  });
  const decide = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: 'approved' | 'rejected' }) => api.put(`/tutors/my/student-approval-requests/${id}`, { status }),
    onSuccess: (_data, variables) => { toast.success(variables.status === 'approved' ? 'Student approved' : 'Student rejected'); queryClient.invalidateQueries({ queryKey: ['tutor-student-approvals'] }); queryClient.invalidateQueries({ queryKey: ['students'] }); },
    onError: (e: any) => toast.error(e.response?.data?.error || 'Could not update request')
  });
  if (profileLoading) return <LoadingSpinner />;
  return <div className="space-y-5 max-w-4xl">
    <div><h2 className="text-2xl font-bold">Tutor Account</h2><p className="text-sm text-gray-500 mt-1">Manage your profile, password and department student registrations.</p></div>
    <div className="flex flex-wrap gap-2">
      <button onClick={() => setTab('profile')} className={`btn-sm ${tab === 'profile' ? 'btn-primary' : 'btn-secondary'}`}><UserRound size={14} className="inline mr-1"/> My Profile</button>
      <button onClick={() => setTab('password')} className={`btn-sm ${tab === 'password' ? 'btn-primary' : 'btn-secondary'}`}><KeyRound size={14} className="inline mr-1"/> Change Password</button>
      <button onClick={() => setTab('approvals')} className={`btn-sm ${tab === 'approvals' ? 'btn-primary' : 'btn-secondary'}`}>Approve / Reject Students</button>
    </div>
    {tab === 'profile' && <form className="card space-y-4" onSubmit={e => { e.preventDefault(); saveProfile.mutate(); }}>
      <h3 className="font-semibold">My Profile</h3>
      <div><label className="form-label">Full name *</label><input className="form-input" required value={profile.name} onChange={e => setProfile({ ...profile, name: e.target.value })}/></div>
      <div><label className="form-label">Email</label><input className="form-input" type="email" value={profile.email} onChange={e => setProfile({ ...profile, email: e.target.value })}/></div>
      <div><label className="form-label">Phone</label><input className="form-input" value={profile.phone} onChange={e => setProfile({ ...profile, phone: e.target.value })}/></div>
      <button className="btn-primary inline-flex items-center gap-2" disabled={saveProfile.isPending}><Save size={16}/> {saveProfile.isPending ? 'Saving...' : 'Save Profile'}</button>
    </form>}
    {tab === 'password' && <form className="card space-y-4 max-w-xl" onSubmit={e => { e.preventDefault(); if (passwords.newPassword.length < 8) return toast.error('New password must be at least 8 characters'); if (passwords.newPassword !== passwords.confirm) return toast.error('Passwords do not match'); changePassword.mutate(); }}>
      <h3 className="font-semibold">Change Password</h3>
      <div><label className="form-label">Current password</label><input required type="password" autoComplete="current-password" className="form-input" value={passwords.currentPassword} onChange={e => setPasswords({ ...passwords, currentPassword: e.target.value })}/></div>
      <div><label className="form-label">New password (minimum 8 characters)</label><input required minLength={8} type="password" autoComplete="new-password" className="form-input" value={passwords.newPassword} onChange={e => setPasswords({ ...passwords, newPassword: e.target.value })}/></div>
      <div><label className="form-label">Confirm new password</label><input required type="password" autoComplete="new-password" className="form-input" value={passwords.confirm} onChange={e => setPasswords({ ...passwords, confirm: e.target.value })}/></div>
      <button className="btn-primary inline-flex items-center gap-2" disabled={changePassword.isPending}><KeyRound size={16}/> {changePassword.isPending ? 'Updating...' : 'Change Password'}</button>
    </form>}
    {tab === 'approvals' && <div className="card space-y-4">
      <div><h3 className="font-semibold">Pending Student Registrations</h3><p className="text-sm text-gray-500">Only requests from your assigned department are shown.</p></div>
      {requestsLoading ? <LoadingSpinner/> : requests?.length ? requests.map(s => <div key={s.user_id} className="border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div><p className="font-semibold">{s.name}</p><p className="text-sm text-gray-600">PRN: {s.prn} · Semester {s.semester}</p><p className="text-xs text-gray-500">{s.student_code} · {s.email || s.phone || s.username}</p></div>
        <div className="flex gap-2"><button disabled={decide.isPending} onClick={() => decide.mutate({ id: s.user_id, status: 'approved' })} className="btn-sm btn-primary inline-flex items-center gap-1"><Check size={14}/> Approve</button><button disabled={decide.isPending} onClick={() => { if (confirm(`Reject registration for ${s.name}?`)) decide.mutate({ id: s.user_id, status: 'rejected' }); }} className="btn-sm btn-danger inline-flex items-center gap-1"><X size={14}/> Reject</button></div>
      </div>) : <p className="text-sm text-gray-500 py-6 text-center">No pending registrations for your department.</p>}
    </div>}
  </div>;
}
