import axios from 'axios';

const rawApiUrl = String((import.meta as any).env?.VITE_API_URL || '').trim().replace(/\/+$/, '');
const baseURL = rawApiUrl ? (rawApiUrl.endsWith('/api') ? rawApiUrl : `${rawApiUrl}/api`) : '/api';

const api = axios.create({ baseURL });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const requestUrl = String(error.config?.url || '');
    const skipAuthRedirect =
      requestUrl.includes('/auth/login') || requestUrl.includes('/auth/change-password');
    if (error.response?.status === 401 && !skipAuthRedirect) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      const isTutorArea = window.location.pathname.startsWith('/tutor');
      window.location.href = isTutorArea ? '/tutor/login' : '/login';
    }
    return Promise.reject(error);
  }
);

export default api;
