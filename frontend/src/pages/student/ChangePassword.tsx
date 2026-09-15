import React, { useState } from 'react';
import { useAuthStore } from '../../store/authStore';
import api from '../../lib/api';
import toast from 'react-hot-toast';
import { KeyRound, Loader } from 'lucide-react';

export function ChangePassword() {
  const [current, setCurrent] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const { updateUser } = useAuthStore();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPw.length < 6) return toast.error('Password must be at least 6 characters');
    if (newPw !== confirm) return toast.error('Passwords do not match');
    setLoading(true);
    try {
      await api.post('/auth/change-password', { currentPassword: current, newPassword: newPw });
      updateUser({ mustChangePassword: false });
      toast.success('Password changed successfully!');
      setCurrent(''); setNewPw(''); setConfirm('');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to change password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto space-y-6 mt-8">
      <div className="card p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-2 bg-emerald-100 text-emerald-600 rounded-lg"><KeyRound size={24} /></div>
          <h2 className="text-2xl font-bold">Change Password</h2>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="form-label">Current Password</label>
            <input type="password" value={current} onChange={e => setCurrent(e.target.value)} className="form-input" required />
          </div>
          <div>
            <label className="form-label">New Password</label>
            <input type="password" value={newPw} onChange={e => setNewPw(e.target.value)} className="form-input" placeholder="Min 6 characters" required />
          </div>
          <div>
            <label className="form-label">Confirm New Password</label>
            <input type="password" value={confirm} onChange={e => setConfirm(e.target.value)} className="form-input" required />
          </div>
          <button type="submit" disabled={loading} className="btn-success w-full mt-2">
            {loading ? <><Loader size={16} className="animate-spin" /> Updating...</> : 'Update Password'}
          </button>
        </form>
      </div>
    </div>
  );
}
