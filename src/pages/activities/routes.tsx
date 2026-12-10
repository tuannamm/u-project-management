import { Route } from 'react-router-dom';
import { RequirePermission } from '../../permissions/RequirePermission';
import { ActivitiesPage } from './ActivitiesPage';

export const activityRoutes = (
  <Route
    path="/activities"
    element={
      <RequirePermission permission={['activities:read', 'activities:read-all']}>
        <ActivitiesPage />
      </RequirePermission>
    }
  />
);
