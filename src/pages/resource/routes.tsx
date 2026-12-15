import { Navigate, Route } from 'react-router-dom';
import { RequirePermission } from '../../permissions/RequirePermission';
import { CreateProjectPage } from './CreateProjectPage';
import { MyTasksPage } from './MyTasksPage';
import { ProjectActivitiesTab } from './project/ProjectActivitiesTab';
import { ProjectDetailPage } from './ProjectDetailPage';
import { ProjectMembersTab } from './ProjectMembersTab';
import { ProjectReviewPage } from './ProjectReviewPage';
import { ProjectsPage } from './ProjectsPage';
import { ProjectTasksTab } from './ProjectTasksTab';
import { ProjectTimeTab } from './ProjectTimeTab';
import { TaskDetailPage } from './TaskDetailPage';
import { TimesheetPage } from './TimesheetPage';
import { TimesheetReviewDetailPage } from './TimesheetReviewPages';

/**
 * Route của dự án / công việc / chấm công. Dự án, công việc của tôi và chấm công: mọi người dùng.
 * Gateway/service mới là nơi chặn thật; RequirePermission chỉ để không hiện trang vô nghĩa.
 */
export const resourceRoutes = (
  <>
    <Route path="/projects" element={<ProjectsPage />} />
    <Route path="/projects/new" element={<RequirePermission permission="projects:create"><CreateProjectPage /></RequirePermission>} />
    <Route
      path="/projects/:projectId/review"
      element={
        <RequirePermission permission="approvals:decide">
          <ProjectReviewPage />
        </RequirePermission>
      }
    />
    <Route path="/projects/:projectId" element={<ProjectDetailPage />}>
      <Route index element={<Navigate to="tasks" replace />} />
      <Route path="tasks" element={<ProjectTasksTab />} />
      <Route path="members" element={<ProjectMembersTab />} />
      <Route path="time" element={<ProjectTimeTab />} />
      <Route path="activities" element={<ProjectActivitiesTab />} />
    </Route>
    <Route path="/tasks/:taskId" element={<TaskDetailPage />} />
    <Route path="/my-tasks" element={<MyTasksPage />} />
    <Route path="/timesheet" element={<TimesheetPage />} />
    <Route path="/timesheet-review" element={<RequirePermission permission="timesheets:read-all"><Navigate replace to="/approvals?type=timesheet&scope=weeks" /></RequirePermission>} />
    <Route path="/timesheet-review/:timesheetId" element={<RequirePermission permission="timesheets:read-all"><TimesheetReviewDetailPage /></RequirePermission>} />
  </>
);
