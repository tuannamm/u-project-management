import { Route } from 'react-router-dom';
import { RequirePermission } from '../../permissions/RequirePermission';
import { TypesPage } from './TypesPage';

export const typeRoutes = (
  <>
    <Route
      path="/project-types"
      element={<RequirePermission permission="types:manage"><TypesPage key="project" kind="project" /></RequirePermission>}
    />
    <Route
      path="/task-types"
      element={<RequirePermission permission="types:manage"><TypesPage key="task" kind="task" /></RequirePermission>}
    />
  </>
);
