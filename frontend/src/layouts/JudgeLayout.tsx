import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LoadingSpinner } from '../components/ui/LoadingSpinner';
import { Routes, Route, NavLink, useNavigate, Navigate, useLocation } from 'react-router-dom';
import { LogOut, LayoutDashboard, Calendar, CheckCircle, Award, BookOpen, MoreHorizontal, X, UserRound } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { JudgeDashboard } from '../pages/judge/JudgeDashboard';
import { JudgeEventsPage } from '../pages/judge/JudgeEventsPage';
import { JudgeEventDetail } from '../pages/judge/JudgeEventDetail';
import { JudgeResultsPage } from '../pages/judge/JudgeResultsPage';
import { InstructionsPage } from '../pages/InstructionsPage';
import { JudgeProfilePage } from '../pages/judge/JudgeProfilePage';

export default function JudgeLayout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const { data: judgeProfile, isLoading: profileLoading, isError: profileError } = useQuery({
    queryKey: ['judge-my-profile'],
    queryFn: async () => (await api.get('/judges/my/profile')).data,
    retry: 1
  });
  const profileComplete = !!judgeProfile && [judgeProfile.name, judgeProfile.email, judgeProfile.phone].every(value => typeof value === 'string' && value.trim().length > 0);

  const handleLogout = async () => {
    try { await api.post('/auth/logout'); } catch {}
    logout(); toast.success('Logged out'); navigate('/login');
  };

  const navItems = [
    { to: '/judge', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/judge/instructions', label: 'Instructions', icon: BookOpen },
    { to: '/judge/events', label: 'My Events', icon: Calendar },
    { to: '/judge/results', label: 'Results', icon: CheckCircle },
    { to: '/judge/profile', label: 'My Profile', icon: UserRound },
  ];

  const Sidebar = () => (
    <div className="flex flex-col h-full bg-slate-800 text-white">
      <div className="p-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-blue-600 rounded-lg flex items-center justify-center"><Award size={20} /></div>
          <div><p className="font-bold text-sm">Sports & Arts</p><p className="text-xs text-slate-400">Judge Portal</p></div>
        </div>
      </div>
      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
        {navItems.map(item => (
          <NavLink key={item.to} to={item.to} end={item.end}
            className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}>
            <item.icon size={18} /><span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="p-3 border-t border-white/10">
        <div className="flex items-center gap-3 px-3 py-2">
          <div className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center text-xs font-bold">{user?.name?.charAt(0)}</div>
          <div className="flex-1 min-w-0"><p className="text-sm font-medium truncate">{user?.name}</p><p className="text-xs text-slate-400">Judge</p></div>
          <button onClick={handleLogout} aria-label="Log out" className="p-2 text-slate-400 hover:text-white"><LogOut size={18} /></button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-[100dvh] min-h-0 overflow-hidden bg-gray-50">
      <div className="hidden md:flex md:w-64 flex-col"><Sidebar /></div>
      <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
        <header className="bg-white border-b border-gray-200 px-3 sm:px-4 py-3 flex items-center gap-3 sm:gap-4 min-h-14 shrink-0">
          <h1 className="font-semibold text-gray-800 flex-1 min-w-0 text-sm sm:text-base truncate">Judge Portal</h1>
          <span className="text-sm text-gray-500 hidden sm:block truncate max-w-40">{user?.name}</span>
        </header>
        <main className="app-scroll flex-1 min-w-0 overscroll-y-contain touch-scroll p-3 sm:p-4 md:p-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-6">
          {profileLoading ? <LoadingSpinner /> : profileError ? <div className="card text-center text-red-600">Unable to verify your judge profile. Please refresh or contact the administrator.</div> : !profileComplete ? <JudgeProfilePage onboarding /> : <Routes>
            <Route index element={<JudgeDashboard />} />
            <Route path="instructions" element={<InstructionsPage />} />
            <Route path="events" element={<JudgeEventsPage />} />
            <Route path="events/:id" element={<JudgeEventDetail />} />
            <Route path="results" element={<JudgeResultsPage />} />
            <Route path="profile" element={<JudgeProfilePage />} />
            <Route path="*" element={<Navigate to="" replace />} />
          </Routes>}
        </main>
        {profileComplete && moreOpen && (
          <div className="md:hidden fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Judge menu">
            <button aria-label="Close menu" className="absolute inset-0 bg-black/40" onClick={() => setMoreOpen(false)} />
            <section className="absolute bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-3 right-3 rounded-2xl bg-white shadow-2xl border border-gray-200 p-4">
              <div className="flex items-center justify-between mb-3">
                <div><h2 className="font-semibold text-gray-900">Account</h2><p className="text-sm text-gray-500">{user?.name} · Judge</p></div>
                <button onClick={() => setMoreOpen(false)} aria-label="Close menu" className="p-2 rounded-lg text-gray-500 hover:bg-gray-100"><X size={20}/></button>
              </div>
              <NavLink to="/judge/profile" onClick={() => setMoreOpen(false)} className="w-full flex items-center gap-3 rounded-xl p-3 text-sm font-medium bg-gray-50 text-gray-700 hover:bg-gray-100"><UserRound size={19}/><span>My Profile</span></NavLink>
              <button onClick={handleLogout} className="mt-2 w-full flex items-center gap-3 rounded-xl p-3 text-sm font-medium bg-gray-50 text-gray-700 hover:bg-gray-100"><LogOut size={19}/><span>Log out</span></button>
            </section>
          </div>
        )}
        {profileComplete && <nav aria-label="Judge navigation" className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur border-t border-gray-200 grid grid-cols-5 z-30 safe-area-bottom">
          {navItems.filter(item => item.to !== '/judge/profile').map(item => (
            <NavLink key={item.to} to={item.to} end={item.end}
              className={({ isActive }) => `flex flex-col items-center justify-center min-h-14 py-2 text-[11px] sm:text-xs ${isActive ? 'text-blue-700' : 'text-gray-500'}`}>
              <item.icon size={20}/><span className="mt-0.5 truncate max-w-full px-1">{item.label}</span>
            </NavLink>
          ))}
          <button type="button" onClick={() => setMoreOpen(open => !open)} aria-expanded={moreOpen}
            className={`flex flex-col items-center justify-center min-h-14 py-2 text-[11px] sm:text-xs ${moreOpen || location.pathname === '/judge/profile' ? 'text-blue-700' : 'text-gray-500'}`}>
            <MoreHorizontal size={20}/><span className="mt-0.5">More</span>
          </button>
        </nav>}
      </div>
    </div>
  );
}
