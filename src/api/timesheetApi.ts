import type { ApiClient } from './apiClient';
import type { CursorPage } from './pagination';
import type { TimeEntry, TimesheetStatus } from './resourceApi';

export interface Entry extends TimeEntry {
  approval: { approvedAt: string; approvedBy: string; approvedMinutes: number } | null;
  addedBySm: boolean;
  editedBySm: boolean;
  pendingChange: boolean;
  deletedAt?: string;
}
export interface Sheet {
  id: string | null; projectId: string; weekStart: string; weekEnd: string;
  status: TimesheetStatus; reviewNote?: string; totalMinutes: number;
  dailyMinutes: Record<string, number>; entries?: Entry[]; currentApprovalRequestId: string | null;
  round: number; includeApproved: boolean;
}
export interface BudgetImpact {
  budgetMinutes: number | null; consumedMinutes: number; reservedMinutes: number;
  remainingMinutes: number | null; shortfallMinutes: number; exceedsBudget: boolean;
}
export interface EntryInput { taskId: string; workDate: string; durationMinutes: number; note?: string; billable?: boolean }
const enc = encodeURIComponent;
export const timesheetApi = (api: ApiClient) => ({
  week: (projectId: string, week: string) => api.get<Sheet>(`/projects/${enc(projectId)}/timesheets/weeks/${enc(week)}`),
  list: (projectId: string, filters: { status?: string; weekStart?: string; cursor?: string } = {}) => {
    const query = new URLSearchParams({ limit: '100' });
    Object.entries(filters).forEach(([key, value]) => { if (value) query.set(key, value); });
    return api.get<CursorPage<Sheet>>(`/projects/${enc(projectId)}/timesheets?${query}`);
  },
  get: (id: string) => api.get<Sheet>(`/timesheets/${enc(id)}`),
  submit: (projectId: string, week: string, includeApproved: boolean) => api.post<Sheet>(`/projects/${enc(projectId)}/timesheets/${enc(week)}/submit`, { includeApproved }),
  budget: (id: string) => api.get<BudgetImpact>(`/timesheets/${enc(id)}/budget-impact`),
  add: (id: string, input: EntryInput) => api.post(`/timesheets/${enc(id)}/entries`, input),
  update: (id: string, entryId: string, input: Partial<EntryInput>) => api.patch(`/timesheets/${enc(id)}/entries/${enc(entryId)}`, input),
});
