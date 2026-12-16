import { Route } from 'react-router-dom';
import { RequirePermission } from '../../permissions/RequirePermission';
import { WorkflowsPage } from './WorkflowsPage';

export const workflowRoutes = (
  <Route
    path="/workflows/:id?"
    element={
      <RequirePermission permission="workflows:manage">
        <WorkflowsPage />
      </RequirePermission>
    }
  />
);
