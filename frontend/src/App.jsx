import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { lazy } from 'react';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { Toaster } from 'react-hot-toast';

// Pages
import Login from './pages/Login';
import PasswordReset from './pages/PasswordReset';

import ProfessorLayout from './pages/professor/ProfessorLayout';
import StudentLayout from './pages/student/StudentLayout';
import AdminLayout from './pages/admin/AdminLayout';
import TALayout from './pages/ta/TALayout';

const ProfOverview = lazy(() => import('./pages/professor/Overview'));
const ProfCourses = lazy(() => import('./pages/professor/Courses'));
const ProfAttendance = lazy(() => import('./pages/professor/Attendance'));
const ProfAnalytics = lazy(() => import('./pages/professor/Analytics'));
const ProfSchedule = lazy(() => import('./pages/professor/Schedule'));
const ProfSettings = lazy(() => import('./pages/professor/Settings'));
const StudentOverview = lazy(() => import('./pages/student/Overview'));
const StudentCourses = lazy(() => import('./pages/student/Courses'));
const StudentHistory = lazy(() => import('./pages/student/History'));
const StudentWarnings = lazy(() => import('./pages/student/Warnings'));
const StudentProfile = lazy(() => import('./pages/student/Profile'));
const AdminOverview = lazy(() => import('./pages/admin/Overview'));
const AdminSchedule = lazy(() => import('./pages/admin/Schedule'));
const AdminRooms = lazy(() => import('./pages/admin/Rooms'));
const AdminUsers = lazy(() => import('./pages/admin/Users'));
const AdminSettings = lazy(() => import('./pages/admin/Settings'));
const AdminReports = lazy(() => import('./pages/admin/Reports'));
const TAOverview = lazy(() => import('./pages/ta/TAOverview'));
const TASubjects = lazy(() => import('./pages/ta/TASubjects'));
const TAAttendance = lazy(() => import('./pages/ta/TAAttendance'));
const TAReports = lazy(() => import('./pages/ta/TAReports'));
const TAProfile = lazy(() => import('./pages/ta/TAProfile'));

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Toaster
          position="top-right"
          toastOptions={{
            className: 'app-toast',
            duration: 3800,
            style: {
              borderRadius: '10px',
              fontSize: '13px',
            },
            success: {
              className: 'app-toast app-toast-success',
              iconTheme: {
                primary: 'var(--color-success)',
                secondary: '#ffffff',
              },
            },
            error: {
              className: 'app-toast app-toast-error',
              iconTheme: {
                primary: 'var(--color-danger)',
                secondary: '#ffffff',
              },
            },
          }}
        />
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<PasswordReset />} />
          <Route path="/reset-password" element={<PasswordReset confirm />} />

          {/* Professor Routes */}
          <Route path="/professor" element={<ProtectedRoute allowedRole="professor"><ProfessorLayout /></ProtectedRoute>}>
            <Route index element={<ProfOverview />} />
            <Route path="courses" element={<ProfCourses />} />
            <Route path="attendance" element={<ProfAttendance />} />
            <Route path="analytics" element={<ProfAnalytics />} />
            <Route path="schedule" element={<ProfSchedule />} />
            <Route path="settings" element={<ProfSettings />} />
            <Route path="*" element={<Navigate to="/professor" replace />} />
          </Route>

          {/* Student Routes */}
          <Route path="/student" element={<ProtectedRoute allowedRole="student"><StudentLayout /></ProtectedRoute>}>
            <Route index element={<StudentOverview />} />
            <Route path="courses" element={<StudentCourses />} />
            <Route path="history" element={<StudentHistory />} />
            <Route path="warnings" element={<StudentWarnings />} />
            <Route path="profile" element={<StudentProfile />} />
          </Route>

          {/* Admin Routes */}
          <Route path="/admin" element={<ProtectedRoute allowedRole="admin"><AdminLayout /></ProtectedRoute>}>
            <Route index element={<AdminOverview />} />
            <Route path="rooms" element={<AdminRooms />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="schedule" element={<AdminSchedule />} />
            <Route path="settings" element={<AdminSettings />} />
            <Route path="reports" element={<AdminReports />} />
          </Route>

          {/* TA Routes */}
          <Route path="/ta" element={<ProtectedRoute allowedRole="ta"><TALayout /></ProtectedRoute>}>
            <Route index element={<TAOverview />} />
            <Route path="subjects" element={<TASubjects />} />
            <Route path="attendance" element={<TAAttendance />} />
            <Route path="reports" element={<TAReports />} />
            <Route path="profile" element={<TAProfile />} />
            <Route path="*" element={<Navigate to="/ta" replace />} />
          </Route>

          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

function ProtectedRoute({ children, allowedRole }) {
  const { user, userType, loading, connectionError, restore, i } = useAuth();
  const location = useLocation();

  if (loading) return <main className="campus-main"><p className="campus-feedback" role="status">{i('loadingAccount')}</p></main>;
  if (connectionError) return (
    <main className="campus-main">
      <p className="campus-feedback" role="alert">{i('networkError')}</p>
      <button type="button" className="campus-text-link mt-3" onClick={restore}>{i('tryAgain')}</button>
    </main>
  );

  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  if (allowedRole && userType !== allowedRole) {
    if (userType === 'professor') return <Navigate to="/professor" replace />;
    if (userType === 'student') return <Navigate to="/student" replace />;
    if (userType === 'ta') return <Navigate to="/ta" replace />;
    return <Navigate to="/admin" replace />;
  }

  return children;
}
