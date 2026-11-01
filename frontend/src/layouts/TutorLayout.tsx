import React, { useState } from 'react';
import { Routes, Route, NavLink, useNavigate, Navigate, useLocation } from 'react-router-dom';
import { LayoutDashboard, Users, LogOut, Award, UserRound, KeyRound, UserCheck, MoreHorizontal, X } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { StudentsPage } from '../pages/admin/StudentsPage';
import TutorAccountPage from '../pages/TutorAccountPage';
import { StudentDetail } from '../pages/admin/StudentDetail';
import { useQuery } from '@tanstack/react-query';
import { LoadingSpinner } from '../components/ui/LoadingSpinner';

function TutorHome() {
  const { data, isLoading } = useQuery({
    queryKey: ['tutor-student-count'],
    queryFn: async () => (await api.get('/students', { params: { page: 1, limit: 1 } })).data
  });
  if (isLoading) return <LoadingSpinner />;
  return <div className="space-y-6">
    <div><h2 className="text-2xl font-bold text-gray-900">Department Overview</h2>
      <p className="text-gray-500 mt-1">Manage students assigned to your department.</p></div>
    <div className="card max-w-sm">
      <p className="text-sm text-gray-500">Students in your department</p>
      <p className="text-3xl font-bold mt-2">{data?.total ?? 0}</p>
    </div>
    <NavLink to="/tutor/students" className="btn-primary inline-flex items-center gap-2"><Users size={16}/> Manage Students</NavLink>
  </div>;
}

export default function TutorLayout() {
  const [moreOpen, setMoreOpen] = useState(false);
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const handleLogout = async () => {
    try { await api.post('/auth/logout'); } catch {}
    logout(); toast.success('Logged out successfully'); navigate('/login');
  };

  const navItems = [
    { to: '/tutor', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/tutor/student-approvals', label: 'Approve / Reject', icon: UserCheck },
    { to: '/tutor/students', label: 'Students', icon: Users },
    { to: '/tutor/profile', label: 'My Profile', icon: UserRound },
    { to: '/tutor/change-password', label: 'Change Password', icon: KeyRound },
  ];

  const primaryMobileItems = navItems.slice(0, 4);
  const moreMobileItems = navItems.slice(4);
  const isMoreRoute = moreMobileItems.some(item => location.pathname === item.to || location.pathname.startsWith(item.to + '/'));

  const Sidebar = () => (
    <aside className="flex flex-col h-full bg-gray-900 text-white">
      <div className="p-5 border-b border-white/10 flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center"><Award size={20}/></div>
        <div><p className="font-bold">Sports & Arts</p><p className="text-xs text-gray-400">Department Tutor</p></div>
      </div>
      <div className="px-5 py-4 border-b border-white/10"><p className="font-semibold text-sm">{user?.name}</p><p className="text-xs text-indigo-300 mt-1">{user?.departmentName || user?.departmentCode}</p></div>
      <nav className="flex-1 p-3 space-y-1">
        {navItems.map(item => <NavLink key={item.to} end={item.end} to={item.to} className={({isActive}) => `sidebar-link ${isActive ? 'active' : ''}`}><item.icon size={18}/><span>{item.label}</span></NavLink>)}
      </nav>
      <button onClick={handleLogout} className="m-3 p-3 flex items-center gap-3 text-gray-300 hover:text-white hover:bg-white/10 rounded-lg"><LogOut size={18}/> Sign out</button>
    </aside>
  );

  return <div className="flex h-[100dvh] min-h-0 overflow-hidden bg-gray-50">
    <div className="hidden md:flex md:w-64 md:flex-shrink-0"><Sidebar /></div>
    <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
      <header className="bg-white border-b border-gray-200 px-3 sm:px-6 py-3 sm:py-4 flex items-center gap-3 min-h-14 shrink-0">
        <h1 className="font-semibold text-gray-800 text-sm sm:text-base truncate flex-1">Department Tutor Portal</h1>
        <span className="hidden sm:block text-sm text-gray-500 truncate max-w-48">{user?.name}</span>
      </header>
      <main className="app-scroll flex-1 min-w-0 overscroll-y-contain touch-scroll p-3 sm:p-4 md:p-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-6">
        <Routes><Route index element={<TutorHome/>}/><Route path="students" element={<StudentsPage/>}/><Route path="students/:id" element={<StudentDetail/>}/><Route path="profile" element={<TutorAccountPage section="profile"/>}/><Route path="change-password" element={<TutorAccountPage section="password"/>}/><Route path="student-approvals" element={<TutorAccountPage section="approvals"/>}/><Route path="*" element={<Navigate to="/tutor" replace/>}/></Routes>
      </main>
      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="More tutor pages">
          <button aria-label="Close More menu" className="absolute inset-0 bg-black/40" onClick={() => setMoreOpen(false)} />
          <section className="absolute bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-3 right-3 rounded-2xl bg-white shadow-2xl border border-gray-200 p-4">
            <div className="flex items-center justify-between mb-3">
              <div><h2 className="font-semibold text-gray-900">More</h2><p className="text-sm text-gray-500">{user?.name} · Tutor</p></div>
              <button onClick={() => setMoreOpen(false)} aria-label="Close menu" className="p-2 rounded-lg text-gray-500 hover:bg-gray-100"><X size={20}/></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {moreMobileItems.map(item => (
                <NavLink key={item.to} to={item.to} onClick={() => setMoreOpen(false)}
                  className={({ isActive }) => `flex items-center gap-3 rounded-xl p-3 text-sm font-medium ${isActive ? 'bg-indigo-50 text-indigo-800' : 'bg-gray-50 text-gray-700 hover:bg-gray-100'}`}>
                  <item.icon size={19}/><span>{item.label}</span>
                </NavLink>
              ))}
              <button onClick={handleLogout} className="flex items-center gap-3 rounded-xl p-3 text-sm font-medium bg-gray-50 text-gray-700 hover:bg-gray-100">
                <LogOut size={19}/><span>Log out</span>
              </button>
            </div>
          </section>
        </div>
      )}
      <nav aria-label="Tutor navigation" className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur border-t border-gray-200 grid grid-cols-5 z-30 safe-area-bottom">
        {primaryMobileItems.map(item => (
          <NavLink key={item.to} to={item.to} end={item.end}
            className={({ isActive }) => `flex flex-col items-center justify-center min-h-14 py-2 text-[11px] sm:text-xs ${isActive ? 'text-indigo-700' : 'text-gray-500'}`}>
            <item.icon size={20}/>
            <span className="mt-0.5 truncate max-w-full px-1">{item.label === 'Approve / Reject' ? 'Approvals' : item.label}</span>
          </NavLink>
        ))}
        <button type="button" onClick={() => setMoreOpen(open => !open)} aria-expanded={moreOpen}
          className={`flex flex-col items-center justify-center min-h-14 py-2 text-[11px] sm:text-xs ${moreOpen || isMoreRoute ? 'text-indigo-700' : 'text-gray-500'}`}>
          <MoreHorizontal size={20}/><span className="mt-0.5">More</span>
        </button>
      </nav>
    </div>
  </div>;
}
