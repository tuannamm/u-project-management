import { Navigate, Route, Routes } from 'react-router-dom';
import './components/kit/kit.css';
import './App.css';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';
import { ToastProvider } from './components/kit/Overlays';
import { ThemeProvider } from './components/kit/ThemeProvider';
import { CallbackPage } from './pages/CallbackPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { NotFoundPage } from './pages/ForbiddenPage';
import { accountRoutes } from './pages/account/routes';
import { activityRoutes } from './pages/activities/routes';
import { approvalRoutes } from './pages/approvals/routes';
import { notificationRoutes } from './pages/notifications/routes';
import { resourceRoutes } from './pages/resource/routes';
import { dlqRoutes } from './pages/dlq/routes';
import { typeRoutes } from './pages/types/routes';
import { userManagementRoutes } from './pages/user-management/routes';
import { workflowRoutes } from './pages/workflows/routes';
import { NotificationsProvider } from './realtime/NotificationsProvider';
import { PermissionsProvider } from './permissions/PermissionsProvider';
import { ExportsPage } from './pages/exports/ExportsPage';
import { ExportDownloads } from './realtime/ExportDownloads';

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <PermissionsProvider>
          <NotificationsProvider><ExportDownloads /><Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/callback" element={<CallbackPage />} />
            <Route
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/exports" element={<ExportsPage />} />
              {accountRoutes}
              {userManagementRoutes}
              {typeRoutes}
              {dlqRoutes}
              {workflowRoutes}
              {resourceRoutes}
              {approvalRoutes}
              {notificationRoutes}
              {activityRoutes}
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes></NotificationsProvider>
        </PermissionsProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
