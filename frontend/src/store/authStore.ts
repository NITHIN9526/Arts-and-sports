import { create } from 'zustand';
import { User } from '../types';

const VALID_ROLES = new Set(['superadmin', 'admin', 'judge', 'student', 'tutor']);

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (token: string, user: User) => void;
  logout: () => void;
  updateUser: (user: Partial<User>) => void;
}

const rawToken = localStorage.getItem('token');
let savedUser: User | null = null;
let savedToken: string | null = rawToken;
try {
  const parsed = JSON.parse(localStorage.getItem('user') || 'null');
  if (parsed && typeof parsed === 'object' && parsed.id && VALID_ROLES.has(parsed.role) && rawToken) {
    savedUser = parsed;
  } else {
    savedUser = null;
    savedToken = null;
    localStorage.removeItem('user');
    localStorage.removeItem('token');
  }
} catch {
  savedUser = null;
  savedToken = null;
  localStorage.removeItem('user');
  localStorage.removeItem('token');
}

export const useAuthStore = create<AuthState>((set) => ({
  token: savedToken,
  user: savedUser,
  isAuthenticated: Boolean(savedToken && savedUser),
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
