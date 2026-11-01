import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, UserRound } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';

type JudgeProfile = { name: string; email: string | null; phone: string | null; username: string };

export function JudgeProfilePage({ onboarding = false }: { onboarding?: boolean }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const updateUser = useAuthStore(state => state.updateUser);
  const { data, isLoading, isError } = useQuery<JudgeProfile>({
    queryKey: ['judge-my-profile'],
    queryFn: async () => (await api.get('/judges/my/profile')).data
  });
  const [form, setForm] = useState({ name: '', email: '', phone: '' });

  useEffect(() => {
    if (data) setForm({ name: data.name || '', email: data.email || '', phone: data.phone || '' });
  }, [data]);

  const mutation = useMutation({
    mutationFn: async () => (await api.put('/judges/my/profile', form)).data,
    onSuccess: (result) => {
      updateUser({ name: result.profile.name });
      queryClient.setQueryData(['judge-my-profile'], (current: JudgeProfile | undefined) => current ? { ...current, ...result.profile } : current);
      toast.success('Profile updated successfully');
      if (onboarding) navigate('/judge', { replace: true });
    },
    onError: (error: any) => toast.error(error.response?.data?.error || 'Could not update profile')
  });

  if (isLoading) return <LoadingSpinner />;
  if (isError || !data) return <div className="card text-center text-red-600">Unable to load your profile. Please refresh and try again.</div>;

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">{onboarding ? 'Complete Your Judge Profile' : 'My Profile'}</h2>
        <p className="text-sm text-gray-500 mt-1">{onboarding ? 'Before accessing judge features, please provide your full name, email address and phone number. All three fields are required.' : 'Keep your contact details up to date.'}</p>
      </div>
      {onboarding && <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">Your judge account setup is not complete yet. Dashboard, events, scoring and results will become available after you save these details.</div>}
      <form className="card space-y-4" onSubmit={e => { e.preventDefault(); mutation.mutate(); }}>
        <div className="flex items-center gap-3 pb-3 border-b">
          <div className="w-11 h-11 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center"><UserRound size={22}/></div>
          <div><p className="font-semibold text-gray-900">{data.username}</p><p className="text-xs text-gray-500">Judge account</p></div>
        </div>
        <div>
          <label htmlFor="judge-name" className="form-label">Full name *</label>
          <input id="judge-name" required maxLength={100} className="form-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
        </div>
        <div>
          <label htmlFor="judge-email" className="form-label">Email address *</label>
          <input id="judge-email" type="email" required maxLength={254} className="form-input" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
        </div>
        <div>
          <label htmlFor="judge-phone" className="form-label">Phone number *</label>
          <input id="judge-phone" type="tel" required maxLength={20} autoComplete="tel" className="form-input" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
        </div>
        <div className="flex justify-end pt-2">
          <button type="submit" disabled={mutation.isPending || !form.name.trim() || !form.email.trim() || !form.phone.trim()} className="btn-primary inline-flex items-center justify-center gap-2 w-full sm:w-auto">
            <Save size={16}/>{mutation.isPending ? 'Saving...' : onboarding ? 'Complete Profile & Continue' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
