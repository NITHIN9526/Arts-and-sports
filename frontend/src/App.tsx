import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import ForcePasswordChange from './pages/ForcePasswordChange';
import AdminLayout from './layouts/AdminLayout';
import JudgeLayout from './layouts/JudgeLayout';
import StudentLayout from './layouts/StudentLayout';
import TutorLayout from './layouts/TutorLayout';
import { useAuthStore } from './store/authStore';

function PrivateRoute({ children, allowedRoles }: { children: React.ReactNode, allowedRoles: string[] }) {
  const { token, user } = useAuthStore();
  if (!token || !user) return <Navigate to="/login" replace />;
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
    <Routes>
      <Route path="/login" element={<Login />} />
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
      
      <Route path="/tutor/*" element={
        <PrivateRoute allowedRoles={['tutor']}>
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
  );
}
