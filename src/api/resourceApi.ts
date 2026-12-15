import type { ApiClient } from './apiClient';
import type { PageInfo } from './pagination';
import type { TypeRef } from './typesApi';

export interface TaskAttachment {
  fileId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string;
  createdAt: string;
}

export interface AttachmentLimits {
  maxSizeBytes: number;
  maxFilesPerOwner: number;
  allowedMimeTypes: string[];
  inlineMimeTypes: string[];
}

export interface TaskComment {
  id: string;
  taskId: string;
  authorId: string;
  authorName: string;
  body: string | null;
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  version: number;
  canEdit: boolean;
  canDelete: boolean;
}

export interface TaskCommentPage {
  items: TaskComment[];
  pageInfo: {
    limit: number;
    hasNext: boolean;
    nextCursor: string | null;
  };
}

// Kiểu dữ liệu và route theo CONTRACT mục 3–4 (w-resource-management qua gateway).

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface ProjectTaskCounts {
  todo: number;
  in_progress: number;
  in_review: number;
  done: number;
}

export type ProjectStatus = 'active' | 'submitted' | 'completed' | 'archived';
export type ProjectRole = 'manager' | 'member';

export type ProjectDecisionReasonCode = 'SETTLEMENT_FAILED' | 'APPROVAL_REJECTED' | 'APPROVAL_EXPIRED' | 'SELF_APPROVAL_NOT_ALLOWED';

export interface ProjectDecision {
  /** userId, hoặc 'system:<job>' khi hệ thống tự từ chối. */
  by: string;
  /** null = một người đưa ra quyết định. */
  reasonCode?: ProjectDecisionReasonCode | null;
  /** Vòng của quyết định, nếu server lưu. */
  reviewRound?: number;
  at: string;
  note?: string;
  decision: 'approved' | 'rejected';
}

export type ProjectReadinessReason =
  | { code: 'NO_TASKS' }
  | { code: 'TASK_NOT_DONE'; taskId: string; key: string; status: TaskStatus | string }
  | { code: 'WEEK_NOT_APPROVED'; weekStart: string; status: TimesheetStatus | string }
  | { code: 'APPROVAL_PENDING'; subjectType: 'task' | 'timesheet'; subjectId: string; requestId?: string };

export interface ProjectSubmitReadinessResponse {
  projectId: string;
  status: ProjectStatus;
  reviewRound: number;
  ready: boolean;
  reasons: ProjectReadinessReason[];
}

export interface ProjectReviewEntryOriginal {
  taskId: string;
  workDate: string;
  durationMinutes: number;
}

export interface ProjectReviewEntry extends TimeEntry {
  taskId: string;
  weekStart: string;
  version: number;
  approval: { approvedAt: string; approvedBy: string; approvedMinutes: number } | null;
  original: ProjectReviewEntryOriginal | null;
  addedBySm: boolean;
  editedBySm: boolean;
  pendingChange: boolean;
  deletedAt?: string;
  deletedBy?: string;
}

export interface ProjectReviewTotals {
  totalMinutes: number;
  byMember: Array<{ userId: string; durationMinutes: number }>;
  byTask: Array<{ taskId: string; durationMinutes: number }>;
  byWeek: Array<{ weekStart: string; durationMinutes: number }>;
}

export interface ProjectReviewBudget {
  projectId: string;
  budgetMinutes: number | null;
  consumedMinutes: number;
  reservedMinutes: number;
  pendingSettlementDelta: number;
  overBudget: boolean;
  shortfallMinutes: number;
}

export interface ProjectReviewResponse {
  project: Project;
  reviewRound: number;
  entries: { items: ProjectReviewEntry[]; pageInfo: PageInfo };
  /** Luôn tính trên toàn dự án, không theo bộ lọc. */
  totals: ProjectReviewTotals;
  /** Tổng của bộ lọc hiện tại trên mọi trang. */
  filteredTotals?: { totalMinutes: number };
  budget: ProjectReviewBudget;
}

export interface ProjectReviewCreateEntryInput {
  reviewRound: number;
  version: number;
  taskId: string;
  workDate: string;
  durationMinutes: number;
  note?: string;
  billable?: boolean;
}

export interface ProjectReviewUpdateEntryInput {
  reviewRound: number;
  version: number;
  taskId?: string;
  workDate?: string;
  durationMinutes?: number;
  note?: string;
  billable?: boolean;
}

export interface ProjectReviewDeleteEntryQuery {
  version: number;
  reviewRound: number;
}

export interface ProjectReviewEntryResult {
  entry: ProjectReviewEntry;
  budget: ProjectReviewBudget;
}

export interface Project {
  id: string;
  key: string;
  name: string;
  description?: string;
  status: ProjectStatus;
  /** null = dữ liệu cũ chưa phân loại. */
  type: TypeRef | null;
  reviewRound?: number;
  submittedAt?: string | null;
  submittedBy?: string | null;
  decision?: ProjectDecision | null;
  statusBeforeArchive?: 'active' | 'completed' | null;
  currentApprovalRequestId?: string | null;
  managerId: string;
  memberCount: number;
  startDate?: string;
  endDate?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
  version?: number;
  /** Vai trò của người đang xem trong dự án này. */
  myRole: ProjectRole | null;
  /** Trường từ read-model GET /projects (OpenAPI ProjectListItem). */
  managerName?: string | null;
  taskCounts?: ProjectTaskCounts;
  lastActivityAt?: string;
  budgetMinutes?: number | null;
  consumedMinutes?: number;
  reservedMinutes?: number;
}

export interface ProjectListResponse {
  items: Project[];
  pageInfo?: PageInfo;
  total?: number;
  page?: number;
  limit?: number;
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
  type: TypeRef | null;
  schemaVersion?: number | null;
  fields?: import('./typesApi').FieldDefinition[];
  customFields?: Record<string, import('./typesApi').FieldValue>;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: string | null;
  reporterId: string;
  dueDate?: string;
  estimateMinutes?: number;
  labels: string[];
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface TaskApprovalView {
  pending: boolean;
  approverIds: string[];
}

export interface TaskListItem {
  version?: number;
  canChangeStatus?: boolean;
  id: string;
  projectId: string;
  projectKey: string;
  projectName?: string;
  key: string;
  number: number;
  title: string;
  type: TypeRef | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate?: string | null;
  assigneeId: string | null;
  assigneeName?: string | null;
  approval?: TaskApprovalView | null;
  updatedAt: string;
  createdAt: string;
}

export interface TaskListResponse {
  items: TaskListItem[];
  pageInfo?: PageInfo;
  total?: number;
  page?: number;
  limit?: number;
}

export type TaskSort = 'number' | 'createdAt';
export type SortOrder = 'asc' | 'desc';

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
  typeId: string;
  key: string;
  name: string;
  description?: string;
  managerId: string;
  startDate?: string;
  endDate?: string;
  budgetHours?: number;
}

export interface UpdateProjectInput {
  typeId?: string;
  name?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  version?: number;
}

export interface TaskFilters {
  typeId?: string;
  status?: TaskStatus;
  assigneeId?: string;
  priority?: TaskPriority;
  search?: string;
  sort?: TaskSort;
  order?: SortOrder;
  limit?: number;
  cursor?: string;
  anchor?: string;
}

export interface MyTaskFilters {
  typeId?: string;
  status?: TaskStatus;
  sort?: TaskSort;
  order?: SortOrder;
  limit?: number;
  cursor?: string;
  anchor?: string;
}

export interface CreateTaskInput {
  typeId: string;
  schemaVersion?: number;
  customFields?: Record<string, import('./typesApi').FieldValue | null>;
  title: string;
  description?: string;
  priority?: TaskPriority;
  assigneeId?: string;
  dueDate?: string;
  estimateMinutes?: number;
  labels?: string[];
}

export type UpdateTaskInput = Partial<Pick<CreateTaskInput, 'title' | 'description' | 'priority' | 'dueDate' | 'estimateMinutes' | 'labels'>> & {
  schemaVersion?: number;
  customFields?: Record<string, import('./typesApi').FieldValue | null>;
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
    listProjects: (
      params: {
        status?: ProjectStatus;
        typeId?: string;
        search?: string;
        sort?: 'createdAt' | 'name' | 'key';
        order?: 'asc' | 'desc';
        limit?: number;
        cursor?: string;
        anchor?: string;
        page?: number;
      } = {},
    ) => api.get<ProjectListResponse>(`/projects${toQuery(params)}`),
    getProject: (id: string) => api.get<Project>(`/projects/${enc(id)}`),
    createProject: (input: CreateProjectInput, idempotencyKey?: string) =>
      api.post<Project>('/projects', input, { idempotencyKey }),
    updateProject: (id: string, patch: UpdateProjectInput) => api.patch<Project>(`/projects/${enc(id)}`, patch),
    archiveProject: (id: string) => api.post<Project>(`/projects/${enc(id)}/archive`),
    restoreProject: (id: string) => api.post<Project>(`/projects/${enc(id)}/restore`),
    deleteProject: (id: string) => api.delete<null>(`/projects/${enc(id)}`),
    setManager: (id: string, userId: string) => api.put<Project>(`/projects/${enc(id)}/manager`, { userId }),
    submitReadiness: (id: string) => api.get<ProjectSubmitReadinessResponse>(`/projects/${enc(id)}/submit-readiness`),
    submitProject: (id: string) => api.post<Project>(`/projects/${enc(id)}/submit`),
    getProjectReview: (
      id: string,
      params: {
        sort?: 'workDate';
        order?: 'asc' | 'desc';
        limit?: number;
        cursor?: string;
        anchor?: string;
        userId?: string;
        taskId?: string;
        /** Thứ Hai của tuần (YYYY-MM-DD). Cursor gắn với bộ lọc: đổi bộ lọc phải bỏ cursor. */
        weekStart?: string;
        includeDeleted?: boolean;
      } = {},
    ) => api.get<ProjectReviewResponse>(`/projects/${enc(id)}/review${toQuery(params)}`),
    addProjectReviewEntry: (id: string, input: ProjectReviewCreateEntryInput, idempotencyKey?: string) =>
      api.post<ProjectReviewEntryResult>(`/projects/${enc(id)}/review/entries`, input, { idempotencyKey }),
    updateProjectReviewEntry: (id: string, entryId: string, patch: ProjectReviewUpdateEntryInput) =>
      api.patch<ProjectReviewEntryResult>(`/projects/${enc(id)}/review/entries/${enc(entryId)}`, patch),
    deleteProjectReviewEntry: (id: string, entryId: string, params: ProjectReviewDeleteEntryQuery) =>
      api.delete<ProjectReviewEntryResult>(`/projects/${enc(id)}/review/entries/${enc(entryId)}${toQuery(params)}`),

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
      api.get<TaskListResponse>(`/projects/${enc(projectId)}/tasks${toQuery(filters)}`),
    listMyTasks: (params: MyTaskFilters = {}) =>
      api.get<TaskListResponse>(`/me/tasks${toQuery(params)}`),
    createTask: (projectId: string, input: CreateTaskInput, idempotencyKey?: string) =>
      api.post<Task>(`/projects/${enc(projectId)}/tasks`, input, { idempotencyKey }),
    getTask: (id: string) => api.get<Task>(`/tasks/${enc(id)}`),
    listAttachments: (id: string) => api.get<{ items: TaskAttachment[]; limits: AttachmentLimits }>(`/tasks/${enc(id)}/attachments`),
    prepareAttachment: (id: string, file: File) => api.post<{ fileId: string; upload: { url: string; fields: Record<string, string> }; expiresAt: string }>(`/tasks/${enc(id)}/attachments`, { fileName: file.name, mimeType: file.type, sizeBytes: file.size }),
    confirmAttachment: (id: string, fileId: string) => api.post<TaskAttachment>(`/tasks/${enc(id)}/attachments/${enc(fileId)}/confirm`),
    attachmentUrl: (id: string, fileId: string, disposition: 'inline' | 'attachment') => api.get<{ url: string; expiresAt: string }>(`/tasks/${enc(id)}/attachments/${enc(fileId)}/url?disposition=${disposition}`),
    deleteAttachment: (id: string, fileId: string) => api.delete<null>(`/tasks/${enc(id)}/attachments/${enc(fileId)}`),
    listComments: (id: string, params: { cursor?: string; limit?: number } = {}) =>
      api.get<TaskCommentPage>(`/tasks/${enc(id)}/comments${toQuery(params)}`),
    addComment: (id: string, body: string) =>
      api.post<TaskComment>(`/tasks/${enc(id)}/comments`, { body }),
    editComment: (id: string, commentId: string, body: string, version: number) =>
      api.patch<TaskComment>(`/tasks/${enc(id)}/comments/${enc(commentId)}`, { body, version }),
    deleteComment: (id: string, commentId: string, version: number) =>
      api.delete<TaskComment>(`/tasks/${enc(id)}/comments/${enc(commentId)}`, { version }),
    updateTask: (id: string, patch: UpdateTaskInput) => api.patch<Task>(`/tasks/${enc(id)}`, patch),
    changeStatus: (id: string, status: TaskStatus, version?: number) =>
      api.post<Task>(`/tasks/${enc(id)}/status`, { status, ...(version !== undefined && { version }) }),
    assign: (id: string, assigneeId: string | null) => api.put<Task>(`/tasks/${enc(id)}/assignee`, { assigneeId }),
    deleteTask: (id: string) => api.delete<null>(`/tasks/${enc(id)}`),

    // Chấm công (của tôi)
    createEntry: (input: TimeEntryInput, idempotencyKey?: string) =>
      api.post<TimeEntry>('/me/time-entries', input, { idempotencyKey }),
    updateEntry: (id: string, patch: UpdateTimeEntryInput) => api.patch<TimeEntry>(`/time-entries/${enc(id)}`, patch),
    deleteEntry: (id: string) => api.delete<null>(`/time-entries/${enc(id)}`),
  };
}

export type ResourceApi = ReturnType<typeof resourceApi>;
