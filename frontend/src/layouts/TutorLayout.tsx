import React from 'react';
import { Routes, Route, NavLink, useNavigate, Navigate } from 'react-router-dom';
import { LayoutDashboard, Users, LogOut, Award } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { StudentsPage } from '../pages/admin/StudentsPage';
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
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const handleLogout = async () => {
    try { await api.post('/auth/logout'); } catch {}
    logout(); toast.success('Logged out successfully'); navigate('/login');
  };
  return <div className="flex h-screen overflow-hidden bg-gray-50">
    <aside className="w-64 flex-shrink-0 bg-gray-900 text-white flex flex-col">
      <div className="p-5 border-b border-white/10 flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center"><Award size={20}/></div>
        <div><p className="font-bold">Sports & Arts</p><p className="text-xs text-gray-400">Department Tutor</p></div>
      </div>
      <div className="px-5 py-4 border-b border-white/10"><p className="font-semibold text-sm">{user?.name}</p><p className="text-xs text-indigo-300 mt-1">{user?.departmentName || user?.departmentCode}</p></div>
      <nav className="flex-1 p-3 space-y-1">
        <NavLink end to="/tutor" className={({isActive}) => `sidebar-link ${isActive ? 'active' : ''}`}><LayoutDashboard size={18}/><span>Overview</span></NavLink>
        <NavLink to="/tutor/students" className={({isActive}) => `sidebar-link ${isActive ? 'active' : ''}`}><Users size={18}/><span>Students</span></NavLink>
      </nav>
      <button onClick={handleLogout} className="m-3 p-3 flex items-center gap-3 text-gray-300 hover:text-white hover:bg-white/10 rounded-lg"><LogOut size={18}/> Sign out</button>
    </aside>
    <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
      <header className="bg-white border-b px-6 py-4"><h1 className="font-semibold text-gray-800">Department Tutor Portal</h1></header>
      <main className="flex-1 overflow-y-auto p-4 md:p-6">
        <Routes><Route index element={<TutorHome/>}/><Route path="students" element={<StudentsPage/>}/><Route path="students/:id" element={<StudentDetail/>}/><Route path="*" element={<Navigate to="/tutor" replace/>}/></Routes>
      </main>
    </div>
  </div>;
}
