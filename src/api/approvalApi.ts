import type { ApiClient } from './apiClient';
import type { CursorPage } from './pagination';
import { toQuery } from './resourceApi';

export interface ApprovalActorRef {
  type: 'user' | 'system';
  id: string;
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface ApprovalSubject {
  type: string;
  id: string;
  label: string;
}

export interface ApprovalScope {
  projectId: string;
  label: string;
}

export interface ApprovalDecision {
  by: string;
  at: string;
  note?: string;
  auto: boolean;
}

export interface ApprovalRequest {
  id: string;
  subject: ApprovalSubject;
  scope?: ApprovalScope;
  requestedBy: ApprovalActorRef;
  sourceEventId: string;
  source: string;
  approvers: string[];
  approversRevision?: number;
  status: ApprovalStatus;
  decision?: ApprovalDecision;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface BudgetExceededDetails {
  reason?: string;
  projectId?: string;
  budgetMinutes?: number;
  consumedMinutes?: number;
  reservedMinutes?: number;
  requestedMinutes?: number;
  shortfallMinutes?: number;
}

export interface ListApprovalsParams {
  status?: ApprovalStatus;
  subjectType?: string;
  projectId?: string;
  limit?: number;
  cursor?: string;
  anchor?: string;
}

const enc = encodeURIComponent;

/** Bọc các endpoint phê duyệt (specs/identity/openapi.yml & w-manage-approval). */
export function approvalApi(api: ApiClient) {
  return {
    listInbox: (params: ListApprovalsParams = {}) =>
      api.get<CursorPage<ApprovalRequest>>(`/approvals${toQuery(params)}`),
    listMine: (params: ListApprovalsParams = {}) =>
      api.get<CursorPage<ApprovalRequest>>(`/approvals/mine${toQuery(params)}`),
    listAll: (params: ListApprovalsParams = {}) =>
      api.get<CursorPage<ApprovalRequest>>(`/approvals/all${toQuery(params)}`),
    get: (id: string) => api.get<ApprovalRequest>(`/approvals/${enc(id)}`),
    approve: (id: string, note?: string) => {
      const trimmed = note?.trim();
      return api.post<ApprovalRequest>(`/approvals/${enc(id)}/approve`, trimmed ? { note: trimmed } : {});
    },
    reject: (id: string, note: string) =>
      api.post<ApprovalRequest>(`/approvals/${enc(id)}/reject`, { note: note.trim() }),
  };
}

export type ApprovalApi = ReturnType<typeof approvalApi>;
