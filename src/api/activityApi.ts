import type { ApiClient } from './apiClient';
import type { CursorPage } from './pagination';
import { toQuery } from './resourceApi';

export type ActivityKind = 'defined' | 'undefined';

export interface ActivityActor {
  type: 'user' | 'system';
  id: string;
  label: string | null;
  username?: string | null;
}

export interface ActivityTarget {
  type: string;
  id: string;
  label: string;
}

export interface ActivityScope {
  projectId: string;
  label: string;
}

export interface ActivityLog {
  id: string;
  kind: ActivityKind;
  type: string;
  action: string;
  version: number;
  source: string;
  occurredAt: string;
  receivedAt: string;
  correlationId: string;
  causationId?: string;
  actor: ActivityActor;
  target?: ActivityTarget;
  detail?: { key: string; params: Record<string, string | number | boolean | null> };
  scope?: ActivityScope;
  data?: unknown;
}

export interface ListActivitiesParams {
  projectId?: string;
  actorId?: string;
  targetType?: string;
  targetId?: string;
  type?: string;
  action?: string;
  kind?: ActivityKind;
  from?: string;
  to?: string;
  sort?: 'occurredAt';
  order?: 'desc';
  limit?: number;
  cursor?: string;
  anchor?: string;
}

export type ListProjectActivitiesParams = Omit<ListActivitiesParams, 'projectId' | 'kind'>;

const enc = encodeURIComponent;

/** Bọc các endpoint nhật ký hoạt động (specs/identity/openapi.yml & w-activity-log / w-resource-management). */
export function activityApi(api: ApiClient) {
  return {
    list: (params: ListActivitiesParams = {}) =>
      api.get<CursorPage<ActivityLog>>(`/activities${toQuery(params)}`),
    listByProject: (projectId: string, params: ListProjectActivitiesParams = {}) =>
      api.get<CursorPage<ActivityLog>>(`/projects/${enc(projectId)}/activities${toQuery(params)}`),
  };
}

export type ActivityApi = ReturnType<typeof activityApi>;
