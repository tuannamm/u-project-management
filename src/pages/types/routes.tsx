import { Navigate, Outlet, Route, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Tabs } from '../../components/kit/Tabs';
import { RequirePermission } from '../../permissions/RequirePermission';
import { TypesPage } from './TypesPage';

function SettingsPage() {
  const { t } = useTranslation('layout');
  const { pathname } = useLocation();
  return (
    <div className="pm-page">
      <div className="pm-page-head"><h1>{t('settings')}</h1></div>
      <Tabs label={t('settings')} activePath={pathname} items={[
        { to: '/settings/project-types', label: t('s8') },
        { to: '/settings/task-types', label: t('s9') },
      ]}>
        <Outlet />
      </Tabs>
    </div>
  );
}

export const typeRoutes = (
  <>
    <Route path="/project-types" element={<Navigate to="/settings/project-types" replace />} />
    <Route path="/task-types" element={<Navigate to="/settings/task-types" replace />} />
    <Route path="/settings" element={<RequirePermission permission="types:manage"><SettingsPage /></RequirePermission>}>
      <Route index element={<Navigate to="project-types" replace />} />
      <Route path="project-types" element={<TypesPage key="project" kind="project" />} />
      <Route path="task-types" element={<TypesPage key="task" kind="task" />} />
    </Route>
  </>
);
