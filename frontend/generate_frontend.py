import os

base_dir = "/Users/user1/Desktop/project/frontend/src"
directories = [
    "",
    "types",
    "lib",
    "store",
    "components",
    "layouts",
    "pages",
    "pages/admin",
    "pages/judge",
    "pages/student",
    "hooks",
]

for d in directories:
    os.makedirs(os.path.join(base_dir, d), exist_ok=True)

files = {}

files["types/index.ts"] = """
export interface User {
  id: number;
  username: string;
  role: 'superadmin' | 'admin' | 'judge' | 'student';
  name: string;
  mustChangePassword: boolean;
}

export interface Student {
  id: number;
  user_id: number;
  student_id: string;
  admission_number?: string;
  name: string;
  photo?: string;
  class_course?: string;
  division?: string;
  gender?: string;
  date_of_birth?: string;
  phone?: string;
  email?: string;
  house_id?: number;
  house_name?: string;
  house_color?: string;
  chest_number?: string;
  username: string;
  is_active: number;
  must_change_password: number;
  total_points?: number;
  rank?: number;
  event_count?: number;
}

export interface Admin {
  id: number;
  user_id: number;
  name: string;
  email?: string;
  phone?: string;
  username: string;
  is_active: number;
}

export interface Judge {
  id: number;
  user_id: number;
  name: string;
  email?: string;
  phone?: string;
  username: string;
  is_active: number;
  assigned_events?: Event[];
}

export interface Category {
  id: number;
  name: string;
  description?: string;
  color: string;
  icon: string;
  is_active: number;
}

export interface Event {
  id: number;
  name: string;
  category_id: number;
  category_name?: string;
  category_color?: string;
  date?: string;
  time?: string;
  venue?: string;
  max_participants: number;
  status: 'upcoming' | 'ongoing' | 'completed' | 'cancelled';
  results_finalized: number;
  first_place_points: number;
  second_place_points: number;
  third_place_points: number;
  participation_points: number;
  judge_count?: number;
  participant_count?: number;
  is_registered?: boolean;
}

export interface Score {
  student_id: number;
  student_name: string;
  chest_number?: string;
  judge_scores: { judge_id: number; judge_name: string; score: number | null; submitted: boolean }[];
  avg_score: number | null;
}

export interface Result {
  id: number;
  event_id: number;
  event_name?: string;
  student_id: number;
  student_name?: string;
  chest_number?: string;
  final_score: number;
  position?: number;
  points_awarded: number;
  finalized: number;
}

export interface PointsEntry {
  student_id: number;
  student_name: string;
  chest_number?: string;
  house_name?: string;
  house_color?: string;
  class_course?: string;
  arts_points: number;
  sports_points: number;
  track_points: number;
  total_points: number;
  rank?: number;
}

export interface Certificate {
  id: number;
  cert_id: string;
  student_id: number;
  student_name?: string;
  chest_number?: string;
  event_id: number;
  event_name?: string;
  category_name?: string;
  cert_type: 'participation' | 'first' | 'second' | 'third' | 'special';
  issued_at: string;
  is_printed: number;
}

export interface House {
  id: number;
  name: string;
  color: string;
}
"""

files["lib/api.ts"] = """
import axios from 'axios';
import { useAuthStore } from '../store/authStore';

export const api = axios.create({
  baseURL: '/api'
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      useAuthStore.getState().logout();
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);
"""

files["store/authStore.ts"] = """
import { create } from 'zustand';
import { User } from '../types';

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (token: string, user: User) => void;
  logout: () => void;
  updateUser: (user: Partial<User>) => void;
}

const savedToken = localStorage.getItem('token');
const savedUser = localStorage.getItem('user');

export const useAuthStore = create<AuthState>((set) => ({
  token: savedToken,
  user: savedUser ? JSON.parse(savedUser) : null,
  isAuthenticated: !!savedToken,
  login: (token, user) => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
    set({ token, user, isAuthenticated: true });
  },
  logout: () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    set({ token: null, user: null, isAuthenticated: false });
  },
  updateUser: (updatedUser) => set((state) => {
    if (!state.user) return state;
    const user = { ...state.user, ...updatedUser };
    localStorage.setItem('user', JSON.stringify(user));
    return { user };
  })
}));
"""

files["index.css"] = """
@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  body {
    @apply bg-gray-50 text-gray-900;
  }
}

@layer components {
  .sidebar-link {
    @apply flex items-center gap-3 px-4 py-2.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-all text-sm font-medium;
  }
  .sidebar-link.active {
    @apply text-white bg-white/20;
  }
  .stat-card {
    @apply bg-white rounded-xl shadow-sm border border-gray-100 p-5;
  }
  .btn {
    @apply inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all disabled:opacity-50;
  }
  .btn-primary {
    @apply btn bg-indigo-600 text-white hover:bg-indigo-700;
  }
  .btn-secondary {
    @apply btn bg-gray-100 text-gray-700 hover:bg-gray-200;
  }
  .btn-danger {
    @apply btn bg-red-600 text-white hover:bg-red-700;
  }
  .btn-success {
    @apply btn bg-emerald-600 text-white hover:bg-emerald-700;
  }
  .form-input {
    @apply w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent;
  }
  .form-label {
    @apply block text-sm font-medium text-gray-700 mb-1;
  }
}
"""

files["main.tsx"] = """
import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import App from './App';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Toaster position="top-right" />
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
);
"""

files["App.tsx"] = """
import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import Login from './pages/Login';
import ForcePasswordChange from './pages/ForcePasswordChange';
import AdminLayout from './layouts/AdminLayout';
import JudgeLayout from './layouts/JudgeLayout';
import StudentLayout from './layouts/StudentLayout';

const ProtectedRoute = ({ children, allowedRoles }: { children: React.ReactNode, allowedRoles: string[] }) => {
  const { isAuthenticated, user } = useAuthStore();

  if (!isAuthenticated || !user) return <Navigate to="/login" replace />;
  if (!allowedRoles.includes(user.role)) return <Navigate to="/" replace />;
  
  if (user.mustChangePassword && window.location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }

  return <>{children}</>;
};

const App = () => {
  const { user } = useAuthStore();

  return (
    <Routes>
      <Route path="/" element={
        user ? (
          user.role === 'superadmin' || user.role === 'admin' ? <Navigate to={`/${user.role}`} /> :
          user.role === 'judge' ? <Navigate to="/judge" /> :
          <Navigate to="/student" />
        ) : <Navigate to="/login" />
      } />
      <Route path="/login" element={<Login />} />
      <Route path="/change-password" element={
        <ProtectedRoute allowedRoles={['student']}><ForcePasswordChange /></ProtectedRoute>
      } />
      
      {/* Super Admin Routes */}
      <Route path="/superadmin/*" element={<ProtectedRoute allowedRoles={['superadmin']}><AdminLayout role="superadmin" /></ProtectedRoute>} />
      
      {/* Admin Routes */}
      <Route path="/admin/*" element={<ProtectedRoute allowedRoles={['admin']}><AdminLayout role="admin" /></ProtectedRoute>} />
      
      {/* Judge Routes */}
      <Route path="/judge/*" element={<ProtectedRoute allowedRoles={['judge']}><JudgeLayout /></ProtectedRoute>} />
      
      {/* Student Routes */}
      <Route path="/student/*" element={<ProtectedRoute allowedRoles={['student']}><StudentLayout /></ProtectedRoute>} />
    </Routes>
  );
};

export default App;
"""

files["pages/Login.tsx"] = """
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';

export default function Login() {
  const login = useAuthStore(state => state.login);
  const navigate = useNavigate();

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    login('dummy-token', { id: 1, username: 'admin', role: 'superadmin', name: 'Admin', mustChangePassword: false });
    navigate('/superadmin');
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="bg-white p-8 rounded-xl shadow-md w-96">
        <h2 className="text-2xl font-bold mb-6 text-center">Login</h2>
        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="form-label">Username</label>
            <input type="text" className="form-input" required />
          </div>
          <div>
            <label className="form-label">Password</label>
            <input type="password" className="form-input" required />
          </div>
          <button type="submit" className="btn-primary w-full justify-center">Login</button>
        </form>
      </div>
    </div>
  );
}
"""

files["pages/ForcePasswordChange.tsx"] = """
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';

export default function ForcePasswordChange() {
  const { updateUser } = useAuthStore();
  const navigate = useNavigate();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateUser({ mustChangePassword: false });
    navigate('/student');
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="bg-white p-8 rounded-xl shadow-md w-96">
        <h2 className="text-xl font-bold mb-4">Change Password</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="form-label">New Password</label>
            <input type="password" minLength={6} className="form-input" required />
          </div>
          <button type="submit" className="btn-primary w-full justify-center">Update</button>
        </form>
      </div>
    </div>
  );
}
"""

files["layouts/AdminLayout.tsx"] = """
import React from 'react';
import { Routes, Route, Link, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';

export default function AdminLayout({ role }: { role: string }) {
  const logout = useAuthStore(state => state.logout);
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="flex h-screen bg-gray-100">
      <div className="w-64 bg-gray-900 text-white p-4">
        <h1 className="text-xl font-bold mb-8">Admin Panel</h1>
        <nav className="space-y-2">
          <Link to={`/${role}`} className="sidebar-link">Dashboard</Link>
          <button onClick={handleLogout} className="sidebar-link w-full text-left mt-auto">Logout</button>
        </nav>
      </div>
      <div className="flex-1 overflow-auto p-8">
        <Routes>
          <Route path="/" element={<h2 className="text-2xl font-bold">Dashboard</h2>} />
        </Routes>
      </div>
    </div>
  );
}
"""

files["layouts/JudgeLayout.tsx"] = """
import React from 'react';
import { Routes, Route, Link, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';

export default function JudgeLayout() {
  const logout = useAuthStore(state => state.logout);
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="flex h-screen bg-gray-100">
      <div className="w-64 bg-gray-900 text-white p-4">
        <h1 className="text-xl font-bold mb-8">Judge Panel</h1>
        <nav className="space-y-2">
          <Link to="/judge" className="sidebar-link">Dashboard</Link>
          <button onClick={handleLogout} className="sidebar-link w-full text-left mt-auto">Logout</button>
        </nav>
      </div>
      <div className="flex-1 overflow-auto p-8">
        <Routes>
          <Route path="/" element={<h2 className="text-2xl font-bold">Judge Dashboard</h2>} />
        </Routes>
      </div>
    </div>
  );
}
"""

files["layouts/StudentLayout.tsx"] = """
import React from 'react';
import { Routes, Route, Link, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';

export default function StudentLayout() {
  const logout = useAuthStore(state => state.logout);
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="flex h-screen bg-gray-100">
      <div className="w-64 bg-gray-900 text-white p-4">
        <h1 className="text-xl font-bold mb-8">Student Panel</h1>
        <nav className="space-y-2">
          <Link to="/student" className="sidebar-link">Dashboard</Link>
          <button onClick={handleLogout} className="sidebar-link w-full text-left mt-auto">Logout</button>
        </nav>
      </div>
      <div className="flex-1 overflow-auto p-8">
        <Routes>
          <Route path="/" element={<h2 className="text-2xl font-bold">Student Dashboard</h2>} />
        </Routes>
      </div>
    </div>
  );
}
"""

for path, content in files.items():
    full_path = os.path.join(base_dir, path)
    with open(full_path, "w") as f:
        f.write(content.strip() + "\n")

print("Files generated successfully.")
