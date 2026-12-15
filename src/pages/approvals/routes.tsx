import { Route } from 'react-router-dom';
import { ApprovalsPage } from './ApprovalsPage';

export const approvalRoutes = (
  <>
    <Route path="/approvals/:id?" element={<ApprovalsPage />} />
  </>
);
