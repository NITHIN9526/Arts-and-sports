import axios from 'axios';

export function resolveApiBaseUrl(
  rawValue: unknown = (import.meta as any).env?.VITE_API_URL,
  isProd: boolean = Boolean((import.meta as any).env?.PROD)
): string {
  const configured = String(rawValue || '').trim().replace(/\/+$/, '');
  if (configured) {
    return configured.endsWith('/api') ? configured : `${configured}/api`;
  }
  if (isProd) {
    console.error(
      'VITE_API_URL is not set for this build. Set it to your backend URL (for example https://my-backend.vercel.app) and redeploy the frontend; until then API calls go to this site\'s own /api path.'
    );
  }
  return '/api';
}

const baseURL = resolveApiBaseUrl();

const api = axios.create({ baseURL });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token && !config.headers.Authorization) config.headers.Authorization = `Bearer ${token}`;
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
    } else if (
      error.response?.status === 403 &&
      error.response?.data?.code === 'MUST_CHANGE_PASSWORD' &&
      !window.location.pathname.startsWith('/change-password')
    ) {
      try {
        const stored = JSON.parse(localStorage.getItem('user') || 'null');
        if (stored && typeof stored === 'object') {
          stored.mustChangePassword = true;
          localStorage.setItem('user', JSON.stringify(stored));
        }
      } catch {}
      window.location.href = '/change-password';
    }
    return Promise.reject(error);
  }
);

export default api;
