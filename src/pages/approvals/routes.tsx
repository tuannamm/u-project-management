import { Route } from 'react-router-dom';
import { ApprovalDetailPage } from './ApprovalDetailPage';
import { ApprovalsPage } from './ApprovalsPage';

export const approvalRoutes = (
  <>
    <Route path="/approvals" element={<ApprovalsPage />} />
    <Route path="/approvals/:id" element={<ApprovalDetailPage />} />
  </>
);
