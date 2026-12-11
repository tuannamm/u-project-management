import type { Tone } from '../components/kit/Badge';
import type { ApiClient } from './apiClient';

export type TypeKind = 'project' | 'task';

export const TYPE_COLORS = ['brand', 'ok', 'warn', 'err', 'neutral', 'violet'] as const satisfies readonly Tone[];
export const TYPE_ICONS = [
  'folder', 'check-square', 'clock', 'clipboard', 'stamp', 'activity',
  'users', 'calendar', 'send', 'pencil', 'info', 'alert',
] as const;
export type TypeIcon = (typeof TYPE_ICONS)[number];

/** Loại gắn trên dự án/công việc. */
export interface TypeRef {
  id: string;
  code: string;
  name: string;
  color: Tone;
  icon: TypeIcon;
  active: boolean;
}

export interface CatalogType extends TypeRef {
  description: string | null;
  version: number;
}

export interface TypeFields {
  name: string;
  description?: string;
  color: Tone;
  icon: TypeIcon;
}

export function typesApi(api: ApiClient, kind: TypeKind) {
  const base = `/${kind}-types`;
  const one = (id: string) => `${base}/${encodeURIComponent(id)}`;
  return {
    list: () => api.get<{ items: CatalogType[] }>(base),
    create: (input: TypeFields & { code: string }) => api.post<CatalogType>(base, input),
    update: (id: string, patch: TypeFields & { version: number }) => api.patch<CatalogType>(one(id), patch),
    setActive: (id: string, active: boolean, version: number) =>
      api.post<CatalogType>(`${one(id)}/${active ? 'activate' : 'deactivate'}`, { version }),
  };
}
