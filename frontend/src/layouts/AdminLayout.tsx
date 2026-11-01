import React, { useState } from 'react';
import { Routes, Route, NavLink, useNavigate, Navigate } from 'react-router-dom';
import { Menu, X, LogOut, LayoutDashboard, Users, UserCog, Gavel, BookOpen, Calendar, ClipboardList, Star, BarChart3, Award, FileText, Settings, Shield, Home } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import toast from 'react-hot-toast';
import api from '../lib/api';

// Lazy-loaded page imports
import { AdminDashboard } from '../pages/admin/Dashboard';
import { StudentsPage } from '../pages/admin/StudentsPage';
import { StudentDetail } from '../pages/admin/StudentDetail';
import { AdminsPage } from '../pages/admin/AdminsPage';
import { TutorsPage } from '../pages/admin/TutorsPage';
import { JudgesPage } from '../pages/admin/JudgesPage';
import { CategoriesPage } from '../pages/admin/CategoriesPage';
import { EventsPage } from '../pages/admin/EventsPage';
import { EventDetail } from '../pages/admin/EventDetail';
import { RegistrationsPage } from '../pages/admin/RegistrationsPage';
import { ScoresPage } from '../pages/admin/ScoresPage';
import { ResultsPage } from '../pages/admin/ResultsPage';
import { PointsTablePage } from '../pages/admin/PointsTablePage';
import { CertificatesPage } from '../pages/admin/CertificatesPage';
import { ReportsPage } from '../pages/admin/ReportsPage';
import { AuditLogPage } from '../pages/admin/AuditLogPage';
import { SettingsPage } from '../pages/admin/SettingsPage';
import { InstructionsPage } from '../pages/InstructionsPage';
import { StudentAccountApprovalsPage } from '../pages/admin/StudentAccountApprovalsPage';

export default function AdminLayout({ role }: { role: 'superadmin' | 'admin' }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const base = `/${role}`;
  const isSuperAdmin = role === 'superadmin';

  const handleLogout = async () => {
    try { await api.post('/auth/logout'); } catch {}
    logout();
    toast.success('Logged out successfully');
    navigate('/login');
  };

  const navItems = [
    { to: `${base}`, label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: `${base}/students`, label: 'Students', icon: Users },
    { to: `${base}/student-approvals`, label: 'Student Account Requests', icon: UserCog },
    { to: `${base}/instructions`, label: 'Instructions', icon: BookOpen },
    ...(isSuperAdmin ? [{ to: `${base}/admins`, label: 'Admins', icon: UserCog }] : []),
    { to: `${base}/tutors`, label: 'Department Tutors', icon: UserCog },
    { to: `${base}/judges`, label: 'Judges', icon: Gavel },
    { to: `${base}/categories`, label: 'Categories', icon: BookOpen },
    { to: `${base}/events`, label: 'Events', icon: Calendar },
    { to: `${base}/registrations`, label: 'Registrations', icon: ClipboardList },
    { to: `${base}/scores`, label: 'Scores', icon: Star },
    { to: `${base}/results`, label: 'Results', icon: BarChart3 },
    { to: `${base}/points`, label: 'Points Table', icon: Award },
    { to: `${base}/certificates`, label: 'Certificates', icon: FileText },
    { to: `${base}/reports`, label: 'Reports', icon: ClipboardList },
    ...(isSuperAdmin ? [
      { to: `${base}/audit`, label: 'Audit Log', icon: Shield },
      { to: `${base}/settings`, label: 'Settings', icon: Settings },
    ] : []),
  ];

  const Sidebar = () => (
    <div className="flex flex-col h-full bg-gray-900 text-white">
      <div className="p-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-indigo-600 rounded-lg flex items-center justify-center">
            <Award size={20} className="text-white" />
          </div>
          <div>
            <p className="font-bold text-sm leading-tight">Sports & Arts</p>
            <p className="text-xs text-gray-400">{isSuperAdmin ? 'Super Admin' : 'Admin'}</p>
          </div>
        </div>
      </div>
      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
        {navItems.map(item => (
          <NavLink key={item.to} to={item.to} end={item.end}
            className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
            onClick={() => setSidebarOpen(false)}>
            <item.icon size={18} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="p-3 border-t border-white/10">
        <div className="flex items-center gap-3 px-3 py-2">
          <div className="w-8 h-8 bg-indigo-600 rounded-full flex items-center justify-center text-xs font-bold">
            {user?.name?.charAt(0)}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{user?.name}</p>
            <p className="text-xs text-gray-400">{user?.username}</p>
          </div>
          <button onClick={handleLogout} className="p-1 text-gray-400 hover:text-white">
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-[100dvh] h-screen overflow-hidden bg-gray-50">
      <div className="hidden md:flex md:w-64 md:flex-shrink-0 flex-col">
        <Sidebar />
      </div>
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
          <div className="absolute left-0 top-0 bottom-0 w-[min(18rem,85vw)] flex flex-col shadow-2xl">
            <Sidebar />
          </div>
        </div>
      )}
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="bg-white border-b border-gray-200 px-3 sm:px-4 py-3 flex items-center gap-3 sm:gap-4 min-h-14 shrink-0">
          <button onClick={() => setSidebarOpen(true)} className="md:hidden p-2 rounded-lg text-gray-500 hover:bg-gray-100">
            <Menu size={20} />
          </button>
          <h1 className="font-semibold text-gray-800 flex-1 min-w-0 text-sm sm:text-base truncate">Sports & Arts Management System</h1>
          <span className="text-sm text-gray-500 hidden sm:block">{user?.name}</span>
        </header>
        <main className="flex-1 min-w-0 overflow-y-auto overscroll-y-contain p-3 sm:p-4 md:p-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Routes>
            <Route index element={<AdminDashboard />} />
            <Route path="instructions" element={<InstructionsPage />} />
            <Route path="students" element={<StudentsPage />} />
            <Route path="student-approvals" element={<StudentAccountApprovalsPage />} />
            <Route path="students/:id" element={<StudentDetail />} />
            {isSuperAdmin && <Route path="admins" element={<AdminsPage />} />}
            <Route path="tutors" element={<TutorsPage />} />
            <Route path="judges" element={<JudgesPage />} />
            <Route path="categories" element={<CategoriesPage />} />
            <Route path="events" element={<EventsPage />} />
            <Route path="events/:id" element={<EventDetail />} />
            <Route path="registrations" element={<RegistrationsPage />} />
            <Route path="scores" element={<ScoresPage />} />
            <Route path="results" element={<ResultsPage />} />
            <Route path="points" element={<PointsTablePage />} />
            <Route path="certificates" element={<CertificatesPage />} />
            <Route path="reports" element={<ReportsPage />} />
            {isSuperAdmin && <Route path="audit" element={<AuditLogPage />} />}
            {isSuperAdmin && <Route path="settings" element={<SettingsPage />} />}
            <Route path="*" element={<Navigate to="" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
