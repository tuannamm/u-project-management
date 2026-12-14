import type { ApiClient } from './apiClient';
import type { CursorPage } from './pagination';
import { toQuery } from './resourceApi';

export type ExportView = { exportId: string; type: string; format: string; status: string; errorCode: string | null; rowCount: number | null; sizeBytes: number | null; createdAt: string; expiresAt: string };

export function exportApi(api: ApiClient) {
  return {
    list: (params: { limit?: number; cursor?: string } = {}) => api.get<CursorPage<ExportView>>(`/exports${toQuery(params)}`),
    download: (id: string) => api.get<{ url: string }>(`/exports/${encodeURIComponent(id)}/download`),
  };
}
