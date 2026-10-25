import React, { useState } from 'react';
import { KeyRound, Loader, Award } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

export default function ForcePasswordChange() {
  const [current, setCurrent] = useState('123');
  const [newPw, setNewPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { updateUser, user } = useAuthStore();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPw.length < 6) { setError('Password must be at least 6 characters'); return; }
    if (newPw !== confirm) { setError('Passwords do not match'); return; }
    setLoading(true);
    try {
      await api.post('/auth/change-password', { currentPassword: current, newPassword: newPw });
      updateUser({ mustChangePassword: false });
      toast.success('Password changed successfully!');
      navigate(`/${user?.role || 'student'}`);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to change password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-900 to-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-8">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-emerald-100 rounded-2xl mb-4">
            <KeyRound size={28} className="text-emerald-600" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Change Your Password</h1>
          <p className="text-gray-500 mt-1 text-sm">You must set a new password before continuing.</p>
        </div>
        {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="form-label">Current Password</label>
            <input type="password" value={current} onChange={e => setCurrent(e.target.value)} className="form-input" placeholder="Current password (default: 123)" />
          </div>
          <div>
            <label className="form-label">New Password</label>
            <input type="password" value={newPw} onChange={e => setNewPw(e.target.value)} className="form-input" placeholder="Minimum 6 characters" />
          </div>
          <div>
            <label className="form-label">Confirm New Password</label>
            <input type="password" value={confirm} onChange={e => setConfirm(e.target.value)} className="form-input" placeholder="Repeat new password" />
          </div>
          <button type="submit" disabled={loading} className="btn-success w-full py-2.5">
            {loading ? <><Loader size={16} className="animate-spin" /> Changing...</> : 'Change Password'}
          </button>
        </form>
      </div>
    </div>
  );
}

