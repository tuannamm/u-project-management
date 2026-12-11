import type { Tone } from '../components/kit/Badge';
import type { ApiClient } from './apiClient';
import type { PageInfo } from './pagination';
import { toQuery, type ProjectStatus } from './resourceApi';

export interface DashboardTaskCounts {
  todo: number;
  in_progress: number;
  in_review: number;
  done: number;
}

export interface DashboardWeekDay {
  date: string;
  minutes: number;
}

export interface DashboardRejectedTimesheet {
  timesheetId: string;
  projectId: string;
  projectName: string;
  weekStart: string;
}

export interface DashboardTrendPoint {
  weekStart: string;
  loggedMinutes: number;
  approvedMinutes: number;
}

export type DashboardMeWidget = 'tasksByStatus' | 'weekDays' | 'rejectedTimesheets' | 'trend';

export interface DashboardMeResponse {
  tasksByStatus?: DashboardTaskCounts;
  weekDays?: DashboardWeekDay[];
  rejectedTimesheets?: DashboardRejectedTimesheet[];
  trend?: DashboardTrendPoint[];
  asOf: string;
}

export type BudgetLevel = 'none' | 'ok' | 'warn' | 'over';

export interface DashboardProjectBudget {
  budgetMinutes: number | null;
  consumedMinutes: number;
  reservedMinutes: number;
  remainingMinutes: number | null;
  usageRatio: number | null;
  level: BudgetLevel;
}

export interface DashboardWeekAction {
  weekStart: string;
  status: 'draft' | 'rejected';
}

export type DashboardReadinessReason =
  | 'NO_TASKS'
  | 'TASK_NOT_DONE'
  | 'WEEK_NOT_APPROVED'
  | 'APPROVAL_PENDING';

export interface DashboardProjectCard {
  projectId: string;
  projectName: string;
  key: string;
  status: ProjectStatus;
  taskCounts: DashboardTaskCounts;
  budget: DashboardProjectBudget;
  weeksNeedingAction: DashboardWeekAction[];
  submitReady: boolean;
  readinessReasons: DashboardReadinessReason[];
}

export type DashboardPageInfo = Partial<PageInfo> & {
  nextCursor: string | null;
};

export interface DashboardProjectsResponse {
  items: DashboardProjectCard[];
  pageInfo: DashboardPageInfo;
  asOf: string;
}

export interface DashboardProjectDetailResponse extends Partial<DashboardProjectCard> {
  trend?: DashboardTrendPoint[];
  asOf: string;
}

export type ApprovalAgeBucket = 'lt1d' | '1to3d' | '3to7d' | 'gt7d';

export interface DashboardPendingApprovals {
  byType: Array<{ type: string; count: number }>;
  byAge: Array<{ bucket: ApprovalAgeBucket; count: number }>;
  total: number;
}

export interface DashboardBudgetAlert {
  projectId: string;
  projectName: string;
  usageRatio: number;
  level: 'warn' | 'over';
}

export interface DashboardAwaitingReview {
  projectId: string;
  projectName: string;
  submittedAt: string;
}

export interface DashboardTopProject {
  projectId: string;
  projectName: string;
  minutes: number;
}

export interface DashboardTypeBucket {
  typeId: string | null;
  name: string | null;
  color: Tone | null;
}

export type DashboardProjectsByType = DashboardTypeBucket & { count: number };
export type DashboardTasksByType = DashboardTypeBucket & DashboardTaskCounts;

export type DashboardCompanyWidget =
  | 'projectsByType'
  | 'tasksByType'
  | 'pendingApprovals'
  | 'budgetAlerts'
  | 'awaitingReview'
  | 'trend'
  | 'topProjects';

export interface DashboardCompanyResponse {
  projectsByType?: DashboardProjectsByType[];
  tasksByType?: DashboardTasksByType[];
  pendingApprovals?: DashboardPendingApprovals;
  budgetAlerts?: DashboardBudgetAlert[];
  awaitingReview?: DashboardAwaitingReview[];
  trend?: DashboardTrendPoint[];
  topProjects?: DashboardTopProject[];
  asOf: string;
}

export type DashboardAdminWidget = 'users' | 'activityByDay';

export interface DashboardAdminResponse {
  users?: { active: number; disabled: number };
  activityByDay?: Array<{ day: string; count: number }>;
  asOf: string;
}

const enc = encodeURIComponent;

/** Client cho API read-model tổng hợp của w-dashboard qua gateway (contract §3). */
export function dashboardApi(api: ApiClient) {
  return {
    getMe: (widgets?: readonly DashboardMeWidget[]) =>
      api.get<DashboardMeResponse>(
        `/dashboard/me${toQuery(widgets?.length ? { widgets: widgets.join(',') } : {})}`,
      ),
    listProjects: (params: { limit?: number; cursor?: string } = {}) =>
      api.get<DashboardProjectsResponse>(`/dashboard/projects${toQuery(params)}`),
    getProject: (projectId: string, widgets?: readonly string[]) =>
      api.get<DashboardProjectDetailResponse>(
        `/dashboard/projects/${enc(projectId)}${toQuery(widgets?.length ? { widgets: widgets.join(',') } : {})}`,
      ),
    getCompany: (widgets?: readonly DashboardCompanyWidget[]) =>
      api.get<DashboardCompanyResponse>(
        `/dashboard/company${toQuery(widgets?.length ? { widgets: widgets.join(',') } : {})}`,
      ),
    getAdmin: (widgets?: readonly DashboardAdminWidget[]) =>
      api.get<DashboardAdminResponse>(
        `/dashboard/admin${toQuery(widgets?.length ? { widgets: widgets.join(',') } : {})}`,
      ),
  };
}

export type DashboardApi = ReturnType<typeof dashboardApi>;
