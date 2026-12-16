import type { ApiClient } from './apiClient';
import { toQuery } from './resourceApi';

export interface ManagedProjectMember {
  userId: string;
  name: string;
  active: boolean;
}

export interface ManagedProject {
  projectId: string;
  key: string;
  name: string;
  members: ManagedProjectMember[];
}

export interface ManagedProjectsResponse {
  items: ManagedProject[];
}

export interface OffboardingStartRequest {
  userId: string;
  newManagers: Record<string, string>;
}

export interface OffboardingStartResponse {
  id: string;
}

export type WorkflowStatus =
  | 'running'
  | 'completed'
  | 'compensating'
  | 'compensated'
  | 'compensation_incomplete';

export type WorkflowStepStatus =
  | 'pending'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'compensating'
  | 'compensated'
  | 'skipped';

export interface WorkflowError {
  code?: string;
  message?: string;
}

export interface WorkflowStepCompensation {
  status?: string;
  attempts?: number;
  alreadyDone?: boolean;
  restored?: string[];
  skipped?: Array<{ taskId?: string; reason?: string } | string>;
  result?: unknown;
  error?: WorkflowError | string | null;
  warning?: string | null;
}

export interface WorkflowStep {
  key: string;
  status: WorkflowStepStatus;
  attempts: number;
  startedAt?: string | null;
  finishedAt?: string | null;
  result?: unknown;
  error?: WorkflowError | string | null;
  compensation?: WorkflowStepCompensation | string | null;
  warning?: string | null;
}

export interface UnrevertedItem {
  step: string;
  item: string;
  reason: string;
}

export interface WorkflowContext {
  userId?: string;
  userName?: string;
  newManagers?: Record<string, string>;
  withdrawnRequestIds?: string[];
  [key: string]: unknown;
}

export interface WorkflowInstance {
  id: string;
  type: string;
  status: WorkflowStatus;
  startedBy: string;
  startedAt: string;
  finishedAt?: string | null;
  context?: WorkflowContext;
  steps?: WorkflowStep[];
  unreverted?: UnrevertedItem[];
  withdrawnRequestIds?: string[];
  error?: WorkflowError | string | null;
}

export interface WorkflowListFilter {
  status?: WorkflowStatus;
  type?: string;
  cursor?: string;
  limit?: number;
}

export interface WorkflowListPage {
  items: WorkflowInstance[];
  pageInfo?: {
    limit?: number;
    hasNext?: boolean;
    nextCursor?: string | null;
  };
  nextCursor?: string | null;
}

export function workflowApi(api: ApiClient) {
  return {
    getManagedProjects: (userId: string) =>
      api.get<ManagedProjectsResponse>(`/users/${encodeURIComponent(userId)}/managed-projects`),
    startOffboarding: (body: OffboardingStartRequest) =>
      api.post<OffboardingStartResponse>('/workflows/offboarding', body),
    list: (filter: WorkflowListFilter = {}) =>
      api.get<WorkflowListPage>(`/workflows${toQuery(filter)}`),
    get: (id: string) =>
      api.get<WorkflowInstance>(`/workflows/${encodeURIComponent(id)}`),
  };
}
