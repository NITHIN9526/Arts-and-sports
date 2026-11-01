import React, { useState } from 'react';
import { Routes, Route, NavLink, useNavigate, Navigate, useLocation } from 'react-router-dom';
import { LogOut, LayoutDashboard, User, Calendar, ClipboardList, BarChart3, Award, FileText, KeyRound, MoreHorizontal, X } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useQuery } from '@tanstack/react-query';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { StudentDashboard } from '../pages/student/StudentDashboard';
import { StudentProfile } from '../pages/student/StudentProfile';
import { StudentEventsPage } from '../pages/student/StudentEventsPage';
import { StudentRegistrations } from '../pages/student/StudentRegistrations';
import { StudentResults } from '../pages/student/StudentResults';
import { StudentPoints } from '../pages/student/StudentPoints';
import { StudentCertificates } from '../pages/student/StudentCertificates';
import { ChangePassword } from '../pages/student/ChangePassword';
import { InstructionsPage } from '../pages/InstructionsPage';
import { BookOpen } from 'lucide-react';

export default function StudentLayout() {
  const [moreOpen, setMoreOpen] = useState(false);
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();

  const { data: invitations } = useQuery({
    queryKey: ['my-invitations'],
    queryFn: async () => (await api.get('/group-registrations/my-invitations')).data,
    refetchInterval: 30000,
  });
  const pendingInviteCount: number = (invitations as any[])?.filter((i: any) => i.status === 'pending').length ?? 0;

  const handleLogout = async () => {
    try { await api.post('/auth/logout'); } catch {}
    logout(); toast.success('Logged out'); navigate('/login');
  };

  const navItems = [
    { to: '/student', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/student/instructions', label: 'Instructions', icon: BookOpen },
    { to: '/student/profile', label: 'My Profile', icon: User },
    { to: '/student/events', label: 'Events', icon: Calendar },
    { to: '/student/registrations', label: 'My Registrations', icon: ClipboardList },
    { to: '/student/results', label: 'My Results', icon: BarChart3 },
    { to: '/student/points', label: 'My Points', icon: Award },
    { to: '/student/certificates', label: 'Certificates', icon: FileText },
    { to: '/student/change-password', label: 'Change Password', icon: KeyRound },
  ];
  const primaryMobileItems = [navItems[0], navItems[1], navItems[3], navItems[4]];
  const moreMobileItems = [navItems[2], navItems[5], navItems[6], navItems[7], navItems[8]];
  const isMoreRoute = moreMobileItems.some(item => location.pathname === item.to || location.pathname.startsWith(item.to + '/'));

  const Sidebar = () => (
    <div className="flex flex-col h-full bg-emerald-900 text-white">
      <div className="p-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-emerald-600 rounded-lg flex items-center justify-center"><Award size={20} /></div>
          <div><p className="font-bold text-sm">Sports & Arts</p><p className="text-xs text-emerald-300">Student Portal</p></div>
        </div>
      </div>
      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
        {navItems.map(item => (
          <NavLink key={item.to} to={item.to} end={item.end}
            className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}>
            <item.icon size={18} /><span>{item.label}</span>
            {item.label === 'My Registrations' && pendingInviteCount > 0 && (
              <span className="ml-auto bg-red-500 text-white text-xs font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center">
                {pendingInviteCount}
              </span>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="p-3 border-t border-white/10">
        <div className="flex items-center gap-3 px-3 py-2">
          <div className="w-8 h-8 bg-emerald-600 rounded-full flex items-center justify-center text-xs font-bold">{user?.name?.charAt(0)}</div>
          <div className="flex-1 min-w-0"><p className="text-sm font-medium truncate">{user?.name}</p><p className="text-xs text-emerald-300">Student</p></div>
          <button onClick={handleLogout} aria-label="Log out" className="p-2 text-emerald-300 hover:text-white"><LogOut size={18} /></button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-[100dvh] min-h-0 overflow-hidden bg-gray-50">
      <div className="hidden md:flex md:w-64 flex-col"><Sidebar /></div>
      <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
        <header className="bg-white border-b px-3 sm:px-4 py-3 flex items-center gap-3 sm:gap-4 min-h-14 shrink-0">
          <h1 className="font-semibold text-gray-800 flex-1 min-w-0 text-sm sm:text-base truncate">Student Portal</h1>
          <span className="text-sm text-gray-500 hidden sm:block">{user?.name}</span>
        </header>
        <main className="app-scroll flex-1 min-w-0 overscroll-y-contain touch-scroll p-3 sm:p-4 md:p-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-6">
          <Routes>
            <Route index element={<StudentDashboard />} />
            <Route path="instructions" element={<InstructionsPage />} />
            <Route path="profile" element={<StudentProfile />} />
            <Route path="events" element={<StudentEventsPage />} />
            <Route path="registrations" element={<StudentRegistrations />} />
            <Route path="results" element={<StudentResults />} />
            <Route path="points" element={<StudentPoints />} />
            <Route path="certificates" element={<StudentCertificates />} />
            <Route path="change-password" element={<ChangePassword />} />
            <Route path="*" element={<Navigate to="" replace />} />
          </Routes>
        </main>

        {moreOpen && (
          <div className="md:hidden fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="More student pages">
            <button aria-label="Close More menu" className="absolute inset-0 bg-black/40" onClick={() => setMoreOpen(false)} />
            <section className="absolute bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-3 right-3 rounded-2xl bg-white shadow-2xl border border-gray-200 p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-semibold text-gray-900">More</h2>
                <button onClick={() => setMoreOpen(false)} aria-label="Close menu" className="p-2 rounded-lg text-gray-500 hover:bg-gray-100"><X size={20} /></button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {moreMobileItems.map(item => (
                  <NavLink key={item.to} to={item.to} onClick={() => setMoreOpen(false)}
                    className={({ isActive }) => `flex items-center gap-3 rounded-xl p-3 text-sm font-medium ${isActive ? 'bg-emerald-50 text-emerald-800' : 'bg-gray-50 text-gray-700 hover:bg-gray-100'}`}>
                    <item.icon size={19} /><span>{item.label}</span>
                  </NavLink>
                ))}
                <button onClick={handleLogout} className="flex items-center gap-3 rounded-xl p-3 text-sm font-medium bg-gray-50 text-gray-700 hover:bg-gray-100">
                  <LogOut size={19} /><span>Log out</span>
                </button>
              </div>
            </section>
          </div>
        )}

        <nav aria-label="Student navigation" className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur border-t border-gray-200 grid grid-cols-5 z-30 safe-area-bottom">
          {primaryMobileItems.map(item => (
            <NavLink key={item.to} to={item.to} end={item.end}
              className={({ isActive }) => `flex flex-col items-center justify-center min-h-14 py-2 text-[11px] sm:text-xs ${isActive ? 'text-emerald-700' : 'text-gray-500'}`}>
              <item.icon size={20} />
              <span className="mt-0.5 truncate max-w-full px-1">{item.label === 'My Registrations' ? 'Registrations' : item.label}</span>
            </NavLink>
          ))}
          <button type="button" onClick={() => setMoreOpen(open => !open)} aria-expanded={moreOpen}
            className={`flex flex-col items-center justify-center min-h-14 py-2 text-[11px] sm:text-xs ${moreOpen || isMoreRoute ? 'text-emerald-700' : 'text-gray-500'}`}>
            <MoreHorizontal size={20} />
            <span className="mt-0.5">More</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
