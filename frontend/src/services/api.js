import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env?.VITE_API_BASE_URL || (import.meta.env?.DEV ? '/api' : 'http://127.0.0.1:8000'),
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
}, (error) => {
  return Promise.reject(error);
});

const ADMIN_PORTAL_PREFIXES = [
  '/admin',
  '/pharmacy',
  '/laboratory',
  '/radiology',
  '/inpatient',
  '/nursing',
  '/billing',
  '/insurance',
  '/inventory',
  '/workforce',
];

const PUBLIC_AUTH_PATHS = new Set([
  '/patient/login',
  '/doctor/login',
  '/admin/login',
  '/login',
  '/register',
  '/forgot-password',
  '/verify-otp',
  '/reset-password',
  '/',
]);

api.interceptors.response.use((response) => response, (error) => {
  if (error.response && error.response.status === 401) {
    localStorage.removeItem('token');
    const path = window.location.pathname;
    if (!PUBLIC_AUTH_PATHS.has(path)) {
      if (path.startsWith('/doctor')) {
        window.location.replace('/doctor/login');
      } else if (ADMIN_PORTAL_PREFIXES.some((prefix) => path.startsWith(prefix))) {
        window.location.replace('/admin/login');
      } else {
        window.location.replace('/patient/login');
      }
    }
  }
  return Promise.reject(error);
});

export default api;
