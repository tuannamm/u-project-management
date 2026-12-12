import type { ApiClient } from './apiClient';
import { toQuery } from './resourceApi';

export interface DlqFilter { dlq?: string; sourceQueue?: string; type?: string; status?: string; from?: string; to?: string; limit?: number; cursor?: string }
export interface DlqMessage { id: string; dlq: string; sourceQueue: string; type: string | null; messageId: string | null; status: string; deathReason: string | null; lastError: string | null; deathCount: number; redriveCount: number; autoRedriveCount: number; nextAutoRedriveAt: string | null; parkedAt: string }
export interface DlqDetail extends DlqMessage { payload?: unknown; payloadRaw?: string; headers?: unknown; history?: { action: string; actorId: string; actorName?: string; at: string; note?: string }[] }
export interface DlqJob { jobId: string; status: string; matched: number; done: number; failed: number; startedAt: string; finishedAt?: string | null }
export interface DlqResult { id: string; status: string; error?: string | { code?: string; message?: string } }
export function dlqApi(api: ApiClient) {
  return {
    summary: () => api.get<{ dlq: string; sourceQueue: string; parked: number; exhausted: number; redriving: number; oldestParkedAt: string | null }[]>('/admin/dlq/summary'),
    list: (filter: DlqFilter) => api.get<{ items: DlqMessage[]; nextCursor: string | null }>(`/admin/dlq/messages${toQuery(filter)}`),
    get: (id: string) => api.get<DlqDetail>(`/admin/dlq/messages/${encodeURIComponent(id)}`),
    act: (action: 'redrive' | 'discard', ids: string[], note?: string) => api.post<{ results: DlqResult[] }>(`/admin/dlq/messages/${action}`, { ids, ...(note ? { note } : {}) }),
    start: (filter: Omit<DlqFilter, 'status' | 'limit' | 'cursor'>) => api.post<{ jobId: string; matched: number }>('/admin/dlq/jobs/redrive', { filter }),
    job: (id: string) => api.get<DlqJob>(`/admin/dlq/jobs/${encodeURIComponent(id)}`),
  };
}
