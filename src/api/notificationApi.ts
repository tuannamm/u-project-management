import type { ApiClient } from './apiClient';
import type { CursorPage } from './pagination';
import { toQuery } from './resourceApi';

export interface NotificationLink {
  type: string;
  id: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  template: string;
  title: string;
  body: string;
  params: Record<string, string | number>;
  content?: Record<string, { title: string; body: string }>;
  link?: NotificationLink;
  source: string;
  sourceEventId: string;
  createdAt: string;
  readAt: string | null;
}

export type NotificationRealtimeEvent =
  | { kind: 'created'; notification: NotificationRecord }
  | { kind: 'read'; id: string; readAt: string }
  | { kind: 'read_all'; readAt: string; updatedCount: number }
  | { kind: 'deleted'; id: string }
  | { kind: 'deleted_all'; deletedCount: number };

export interface UnreadCountResponse {
  count: number;
}

export interface MarkAllReadResponse {
  updatedCount: number;
  readAt: string;
}

export interface ListNotificationsParams {
  unread?: boolean;
  limit?: number;
  cursor?: string;
  anchor?: string;
}

const enc = encodeURIComponent;

/** Bọc các endpoint thông báo (specs/identity/openapi.yml & w-notification). */
export function notificationApi(api: ApiClient) {
  return {
    list: (params: ListNotificationsParams = {}) =>
      api.get<CursorPage<NotificationRecord>>(`/notifications${toQuery(params)}`),
    unreadCount: () => api.get<UnreadCountResponse>('/notifications/unread-count'),
    markRead: (id: string) => api.post<NotificationRecord>(`/notifications/${enc(id)}/read`),
    markAllRead: () => api.post<MarkAllReadResponse>('/notifications/read-all'),
    deleteOne: (id: string) => api.delete<null>(`/notifications/${enc(id)}`),
    deleteAll: () => api.delete<null>('/notifications'),
  };
}

export type NotificationApi = ReturnType<typeof notificationApi>;
