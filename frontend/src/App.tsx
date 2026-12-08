import React, { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import { LoadingSpinner } from './components/ui/LoadingSpinner';
import { lazyNamed } from './lib/lazyNamed';

const Login = lazy(() => import('./pages/Login'));
const TutorLogin = lazy(() => import('./pages/TutorLogin'));
const ForcePasswordChange = lazy(() => import('./pages/ForcePasswordChange'));
const AdminLayout = lazy(() => import('./layouts/AdminLayout'));
const JudgeLayout = lazy(() => import('./layouts/JudgeLayout'));
const StudentLayout = lazy(() => import('./layouts/StudentLayout'));
const TutorLayout = lazy(() => import('./layouts/TutorLayout'));
const VerifyCertificatePage = lazyNamed(() => import('./pages/VerifyCertificatePage'), 'VerifyCertificatePage');

function RouteFallback() {
  return (
    <div className="min-h-[50vh] flex items-center justify-center">
      <LoadingSpinner />
    </div>
  );
}

function ScrollToTopOnNavigate() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

function PrivateRoute({
  children,
  allowedRoles,
  redirectTo = '/login',
}: {
  children: React.ReactNode;
  allowedRoles: string[];
  redirectTo?: string;
}) {
  const { token, user } = useAuthStore();
  if (!token || !user) return <Navigate to={redirectTo} replace />;
  if (user.mustChangePassword && window.location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  if (!allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  const { user } = useAuthStore();

  return (
    <>
      <ScrollToTopOnNavigate />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/verify-certificate" element={<VerifyCertificatePage />} />
      <Route path="/verify-certificate/:code" element={<VerifyCertificatePage />} />
      <Route path="/change-password" element={<ForcePasswordChange />} />
      
      <Route path="/superadmin/*" element={
        <PrivateRoute allowedRoles={['superadmin']}>
          <AdminLayout role="superadmin" />
        </PrivateRoute>
      } />
      
      <Route path="/admin/*" element={
        <PrivateRoute allowedRoles={['admin', 'superadmin']}>
          <AdminLayout role="admin" />
        </PrivateRoute>
      } />
      
      <Route path="/judge/*" element={
        <PrivateRoute allowedRoles={['judge']}>
          <JudgeLayout />
        </PrivateRoute>
      } />
      
      <Route path="/tutor/login" element={<TutorLogin />} />

      <Route path="/tutor/*" element={
        <PrivateRoute allowedRoles={['tutor']} redirectTo="/tutor/login">
          <TutorLayout />
        </PrivateRoute>
      } />
      
      <Route path="/student/*" element={
        <PrivateRoute allowedRoles={['student']}>
          <StudentLayout />
        </PrivateRoute>
      } />
      
      <Route path="/" element={
        user ? (
          <Navigate to={`/${user.role}`} replace />
        ) : (
          <Navigate to="/login" replace />
        )
      } />
        </Routes>
      </Suspense>
    </>
  );
}
