import type { ApiClient } from './apiClient';

// Kiểu dữ liệu và route theo CONTRACT mục 3–4 (w-resource-management qua gateway).

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export type ProjectStatus = 'active' | 'archived';
export type ProjectRole = 'manager' | 'member';

export interface Project {
  id: string;
  key: string;
  name: string;
  description?: string;
  status: ProjectStatus;
  managerId: string;
  memberCount: number;
  startDate?: string;
  endDate?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  /** Vai trò của người đang xem trong dự án này. */
  myRole: ProjectRole | null;
}

export interface ProjectMember {
  userId: string;
  role: ProjectRole;
  addedBy: string;
  addedAt: string;
}

export type TaskStatus = 'todo' | 'in_progress' | 'in_review' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface Task {
  id: string;
  projectId: string;
  projectKey: string;
  number: number;
  /** Ví dụ "PM-12". */
  key: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: string | null;
  reporterId: string;
  dueDate?: string;
  estimateMinutes?: number;
  labels: string[];
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface TimeEntry {
  id: string;
  userId: string;
  projectId: string;
  taskId: string | null;
  workDate: string;
  durationMinutes: number;
  note?: string;
  billable: boolean;
  createdAt: string;
  updatedAt: string;
}

export type TimesheetStatus = 'draft' | 'submitted' | 'approved' | 'rejected';

export interface Timesheet {
  /** null = chưa lưu (bản nháp ảo của tuần chưa có dữ liệu). */
  id: string | null;
  userId: string;
  weekStart: string;
  weekEnd: string;
  status: TimesheetStatus;
  submittedAt?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  totalMinutes: number;
  /** Đủ 7 ngày YYYY-MM-DD. */
  dailyMinutes: Record<string, number>;
  entries?: TimeEntry[];
  version: number;
}

export interface CreateProjectInput {
  key: string;
  name: string;
  description?: string;
  managerId: string;
  startDate?: string;
  endDate?: string;
}

export interface UpdateProjectInput {
  name?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  version?: number;
}

export interface TaskFilters {
  status?: TaskStatus;
  assigneeId?: string;
  priority?: TaskPriority;
  search?: string;
  page?: number;
  limit?: number;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  priority?: TaskPriority;
  assigneeId?: string;
  dueDate?: string;
  estimateMinutes?: number;
  labels?: string[];
}

export type UpdateTaskInput = Partial<Pick<CreateTaskInput, 'title' | 'description' | 'priority' | 'dueDate' | 'estimateMinutes' | 'labels'>> & {
  version?: number;
};

export interface TimeEntryInput {
  projectId: string;
  taskId?: string;
  workDate: string;
  durationMinutes: number;
  note?: string;
  billable?: boolean;
}

export type UpdateTimeEntryInput = Partial<TimeEntryInput>;

export interface TimesheetFilters {
  status?: TimesheetStatus;
  weekStart?: string;
  userId?: string;
  page?: number;
  limit?: number;
}

const enc = encodeURIComponent;

/** Chuỗi query từ object; bỏ qua giá trị rỗng/undefined. */
export function toQuery(params: object): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

/** Bọc các endpoint dự án / công việc / chấm công của gateway (CONTRACT mục 4). */
export function resourceApi(api: ApiClient) {
  return {
    // Dự án
    listProjects: (params: { status?: ProjectStatus; search?: string; page?: number; limit?: number } = {}) =>
      api.get<Paged<Project>>(`/projects${toQuery(params)}`),
    getProject: (id: string) => api.get<Project>(`/projects/${enc(id)}`),
    createProject: (input: CreateProjectInput, idempotencyKey?: string) =>
      api.post<Project>('/projects', input, { idempotencyKey }),
    updateProject: (id: string, patch: UpdateProjectInput) => api.patch<Project>(`/projects/${enc(id)}`, patch),
    archiveProject: (id: string) => api.post<Project>(`/projects/${enc(id)}/archive`),
    restoreProject: (id: string) => api.post<Project>(`/projects/${enc(id)}/restore`),
    deleteProject: (id: string) => api.delete<null>(`/projects/${enc(id)}`),
    setManager: (id: string, userId: string) => api.put<Project>(`/projects/${enc(id)}/manager`, { userId }),

    // Thành viên
    listMembers: (id: string) => api.get<{ items: ProjectMember[] }>(`/projects/${enc(id)}/members`),
    addMember: (id: string, userId: string, idempotencyKey?: string) =>
      api.post<ProjectMember>(`/projects/${enc(id)}/members`, { userId }, { idempotencyKey }),
    removeMember: (id: string, userId: string, reassignTo?: string) =>
      api.post<{ reassignedTaskCount: number }>(
        `/projects/${enc(id)}/members/${enc(userId)}/remove`,
        reassignTo ? { reassignTo } : {},
      ),

    // Công việc
    listTasks: (projectId: string, filters: TaskFilters = {}) =>
      api.get<Paged<Task>>(`/projects/${enc(projectId)}/tasks${toQuery(filters)}`),
    listMyTasks: (params: { status?: TaskStatus; page?: number; limit?: number } = {}) =>
      api.get<Paged<Task>>(`/me/tasks${toQuery(params)}`),
    createTask: (projectId: string, input: CreateTaskInput, idempotencyKey?: string) =>
      api.post<Task>(`/projects/${enc(projectId)}/tasks`, input, { idempotencyKey }),
    getTask: (id: string) => api.get<Task>(`/tasks/${enc(id)}`),
    updateTask: (id: string, patch: UpdateTaskInput) => api.patch<Task>(`/tasks/${enc(id)}`, patch),
    changeStatus: (id: string, status: TaskStatus, version?: number) =>
      api.post<Task>(`/tasks/${enc(id)}/status`, { status, ...(version !== undefined && { version }) }),
    assign: (id: string, assigneeId: string | null) => api.put<Task>(`/tasks/${enc(id)}/assignee`, { assigneeId }),
    deleteTask: (id: string) => api.delete<null>(`/tasks/${enc(id)}`),

    // Chấm công (của tôi)
    listMyEntries: (from: string, to: string) =>
      api.get<{ items: TimeEntry[] }>(`/me/time-entries${toQuery({ from, to })}`),
    createEntry: (input: TimeEntryInput, idempotencyKey?: string) =>
      api.post<TimeEntry>('/me/time-entries', input, { idempotencyKey }),
    updateEntry: (id: string, patch: UpdateTimeEntryInput) => api.patch<TimeEntry>(`/time-entries/${enc(id)}`, patch),
    deleteEntry: (id: string) => api.delete<null>(`/time-entries/${enc(id)}`),
    listProjectEntries: (projectId: string, params: { from: string; to: string; userId?: string }) =>
      api.get<{ items: TimeEntry[] }>(`/projects/${enc(projectId)}/time-entries${toQuery(params)}`),

    // Bảng chấm công tuần
    getMyTimesheet: (weekStart: string) => api.get<Timesheet>(`/me/timesheets/${enc(weekStart)}`),
    submitTimesheet: (weekStart: string) => api.post<Timesheet>(`/me/timesheets/${enc(weekStart)}/submit`),
    listTimesheets: (filters: TimesheetFilters = {}) => api.get<Paged<Timesheet>>(`/timesheets${toQuery(filters)}`),
    getTimesheet: (id: string) => api.get<Timesheet>(`/timesheets/${enc(id)}`),
    approveTimesheet: (id: string, note?: string) =>
      api.post<Timesheet>(`/timesheets/${enc(id)}/approve`, note ? { note } : {}),
    rejectTimesheet: (id: string, note: string) => api.post<Timesheet>(`/timesheets/${enc(id)}/reject`, { note }),
    reopenTimesheet: (id: string) => api.post<Timesheet>(`/timesheets/${enc(id)}/reopen`, {}),
  };
}

export type ResourceApi = ReturnType<typeof resourceApi>;
