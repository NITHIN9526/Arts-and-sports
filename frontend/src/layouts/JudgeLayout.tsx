import React, { useState } from 'react';
import { Routes, Route, NavLink, useNavigate, Navigate } from 'react-router-dom';
import { Menu, LogOut, LayoutDashboard, Calendar, CheckCircle, Award } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { JudgeDashboard } from '../pages/judge/JudgeDashboard';
import { JudgeEventsPage } from '../pages/judge/JudgeEventsPage';
import { JudgeEventDetail } from '../pages/judge/JudgeEventDetail';
import { JudgeResultsPage } from '../pages/judge/JudgeResultsPage';
import { InstructionsPage } from '../pages/InstructionsPage';
import { BookOpen } from 'lucide-react';

export default function JudgeLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try { await api.post('/auth/logout'); } catch {}
    logout(); toast.success('Logged out'); navigate('/login');
  };

  const navItems = [
    { to: '/judge', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/judge/instructions', label: 'Instructions', icon: BookOpen },
    { to: '/judge/events', label: 'My Events', icon: Calendar },
    { to: '/judge/results', label: 'Results', icon: CheckCircle },
  ];

  const Sidebar = () => (
    <div className="flex flex-col h-full bg-slate-800 text-white">
      <div className="p-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-blue-600 rounded-lg flex items-center justify-center">
            <Award size={20} /></div>
          <div><p className="font-bold text-sm">Sports & Arts</p><p className="text-xs text-slate-400">Judge Portal</p></div>
        </div>
      </div>
      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
        {navItems.map(item => (
          <NavLink key={item.to} to={item.to} end={item.end}
            className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
            onClick={() => setSidebarOpen(false)}>
            <item.icon size={18} /><span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="p-3 border-t border-white/10">
        <div className="flex items-center gap-3 px-3 py-2">
          <div className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center text-xs font-bold">{user?.name?.charAt(0)}</div>
          <div className="flex-1 min-w-0"><p className="text-sm font-medium truncate">{user?.name}</p><p className="text-xs text-slate-400">Judge</p></div>
          <button onClick={handleLogout} className="p-1 text-slate-400 hover:text-white"><LogOut size={16} /></button>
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
          <button onClick={() => setSidebarOpen(true)} className="md:hidden p-2 rounded-lg text-gray-500 hover:bg-gray-100"><Menu size={20} /></button>
          <h1 className="font-semibold text-gray-800 flex-1 min-w-0 text-sm sm:text-base truncate">Judge Portal</h1>
          <span className="text-sm text-gray-500 hidden sm:block truncate max-w-40">{user?.name}</span>
        </header>
        <main className="flex-1 min-w-0 overflow-y-auto overscroll-y-contain p-3 sm:p-4 md:p-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Routes>
            <Route index element={<JudgeDashboard />} />
            <Route path="instructions" element={<InstructionsPage />} />
            <Route path="events" element={<JudgeEventsPage />} />
            <Route path="events/:id" element={<JudgeEventDetail />} />
            <Route path="results" element={<JudgeResultsPage />} />
            <Route path="*" element={<Navigate to="" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
