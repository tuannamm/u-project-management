import { Link, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import './components/kit/theme.css';
import './components/kit/button.css';
import './components/kit/tabs.css';
import './App.css';
import { useAuth } from './auth/AuthProvider';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { CallbackPage } from './pages/CallbackPage';
import { DashboardPage } from './pages/DashboardPage';
import { NotFoundPage } from './pages/ForbiddenPage';
import { userManagementRoutes } from './pages/user-management/routes';
import { PermissionsProvider, usePermissions } from './permissions/PermissionsProvider';

function Header() {
  const { status, user, logout } = useAuth();
  const { can } = usePermissions();
  return (
    <header className="top">
      <Link to="/app" className="brand">
        Project Management
      </Link>
      <nav aria-label="Tài khoản">
        {status === 'authenticated' && (
          <>
            {(can('users:read') || can('roles:read')) && <Link to="/user-management">Quản lý người dùng</Link>}
            <span>{user?.name}</span>
            <button type="button" className="btn" onClick={() => void logout()}>
              Đăng xuất
            </button>
          </>
        )}
      </nav>
    </header>
  );
}

export default function App() {
  return (
    <PermissionsProvider>
      <Header />
      <main>
        <Routes>
          <Route path="/" element={<Navigate to="/app" replace />} />
          <Route path="/callback" element={<CallbackPage />} />
          <Route
            path="/app"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route element={<ProtectedRoute><Outlet /></ProtectedRoute>}>{userManagementRoutes}</Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </PermissionsProvider>
  );
}
