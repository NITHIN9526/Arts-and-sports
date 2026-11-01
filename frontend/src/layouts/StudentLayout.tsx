import React, { useState } from 'react';
import { Routes, Route, NavLink, useNavigate, Navigate } from 'react-router-dom';
import { Menu, LogOut, LayoutDashboard, User, Calendar, ClipboardList, BarChart3, Award, FileText, KeyRound } from 'lucide-react';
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
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();

  const { data: invitations } = useQuery({
    queryKey: ['my-invitations'],
    queryFn: async () => (await api.get('/group-registrations/my-invitations')).data,
    refetchInterval: 30000, // poll every 30s for new invitations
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
            className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
            onClick={() => setSidebarOpen(false)}>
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
          <button onClick={handleLogout} className="p-1 text-emerald-300 hover:text-white"><LogOut size={16} /></button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-[100dvh] h-screen overflow-hidden bg-gray-50">
      <div className="hidden md:flex md:w-64 flex-col"><Sidebar /></div>
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
          <div className="absolute left-0 top-0 bottom-0 w-[min(18rem,85vw)] flex flex-col shadow-2xl"><Sidebar /></div>
        </div>
      )}
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="bg-white border-b px-3 sm:px-4 py-3 flex items-center gap-3 sm:gap-4 min-h-14 shrink-0">
          <button onClick={() => setSidebarOpen(true)} className="md:hidden p-2 rounded-lg text-gray-500"><Menu size={20} /></button>
          <h1 className="font-semibold text-gray-800 flex-1 min-w-0 text-sm sm:text-base truncate">Student Portal</h1>
          <span className="text-sm text-gray-500 hidden sm:block">{user?.name}</span>
        </header>
        <main className="flex-1 min-w-0 overflow-y-auto overscroll-y-contain p-3 sm:p-4 md:p-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-6">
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
        {/* Mobile bottom nav */}
        <nav aria-label="Student navigation" className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur border-t border-gray-200 flex z-30 safe-area-bottom">
          {navItems.slice(0, 5).map(item => (
            <NavLink key={item.to} to={item.to} end={item.end}
              className={({ isActive }) => `flex-1 flex flex-col items-center justify-center min-h-14 py-2 text-[11px] sm:text-xs ${isActive ? 'text-emerald-700' : 'text-gray-500'}`}>
              <item.icon size={20} />
              <span className="mt-0.5 truncate max-w-full px-1">{item.label.split(' ')[0]}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
