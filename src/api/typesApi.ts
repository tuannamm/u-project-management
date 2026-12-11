import type { Tone } from '../components/kit/Badge';
import type { ApiClient } from './apiClient';

export type TypeKind = 'project' | 'task';

export type FieldType = 'text' | 'textarea' | 'number' | 'date' | 'datetime' | 'select' | 'multiselect' | 'checkbox' | 'user' | 'url' | 'email';
export type FieldValue = string | number | boolean | string[];
export interface FieldDefinition {
  key: string; label: string; type: FieldType; required: boolean; defaultValue: FieldValue | null;
  helpText: string | null; order: number; active: boolean;
  config: { maxLength?: number; min?: number; max?: number; decimals?: number; minSelected?: number; maxSelected?: number };
  options: { value: string; label: string; active: boolean }[];
}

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
  schemaVersion?: number;
  fields?: FieldDefinition[];
}

export interface TypeFields {
  name: string;
  description?: string;
  color: Tone;
  icon: TypeIcon;
}

export type FieldWrite = Omit<FieldDefinition, 'order'>;

export function typesApi(api: ApiClient, kind: TypeKind) {
  const base = `/${kind}-types`;
  const one = (id: string) => `${base}/${encodeURIComponent(id)}`;
  return {
    list: () => api.get<{ items: CatalogType[] }>(base),
    create: (input: TypeFields & { code: string }) => api.post<CatalogType>(base, input),
    update: (id: string, patch: TypeFields & { version: number }) => api.patch<CatalogType>(one(id), patch),
    setActive: (id: string, active: boolean, version: number) =>
      api.post<CatalogType>(`${one(id)}/${active ? 'activate' : 'deactivate'}`, { version }),
    addField: (id: string, field: FieldWrite, version: number) => api.post<CatalogType>(`${one(id)}/fields`, { ...field, version }),
    updateField: (id: string, key: string, field: Partial<Omit<FieldWrite, 'key' | 'type'>>, version: number) => api.patch<CatalogType>(`${one(id)}/fields/${encodeURIComponent(key)}`, { ...field, version }),
    reorderFields: (id: string, keys: string[], version: number) => api.post<CatalogType>(`${one(id)}/fields/reorder`, { version, keys }),
  };
}
