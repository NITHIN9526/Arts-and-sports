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
let savedUser: User | null = null;
try { savedUser = JSON.parse(localStorage.getItem('user') || 'null'); } catch { localStorage.removeItem('user'); localStorage.removeItem('token'); }

export const useAuthStore = create<AuthState>((set) => ({
  token: savedToken,
  user: savedUser,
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

