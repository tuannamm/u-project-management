import type { FieldDefinition, FieldValue } from '../../../api/typesApi';
import { ApiError } from '../../../api/apiClient';

export type FieldValues = Record<string, FieldValue | null>;

export function serverFieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || !['CUSTOM_FIELD_INVALID', 'CUSTOM_FIELD_REQUIRED'].includes(error.code ?? '')) return {};
  const details = error.details as { fields?: Array<{ key?: unknown; rule?: unknown }> } | undefined;
  const fields = details?.fields;
  return Object.fromEntries((Array.isArray(fields) ? fields : []).filter((item) => item && typeof item.key === 'string').map((item) => [item.key as string, item.rule === 'required' ? 'required' : 'invalid']));
}

function calendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validateField(field: FieldDefinition, value: FieldValue | null | undefined, participants: string[]): string | undefined {
  if (value == null) return field.required ? 'required' : undefined;
  const { config, type } = field;
  if (type === 'checkbox') return typeof value === 'boolean' ? undefined : 'type';
  if (type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return 'type';
    if (config.min !== undefined && value < config.min) return 'min';
    if (config.max !== undefined && value > config.max) return 'max';
    const scale = 10 ** (config.decimals ?? 0);
    return Math.abs(value * scale - Math.round(value * scale)) > 1e-7 ? 'decimals' : undefined;
  }
  if (type === 'multiselect') {
    if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) return 'type';
    if (new Set(value).size !== value.length) return 'duplicate';
    if (value.some((v) => !field.options.some((o) => o.active && o.value === v))) return 'option';
    if (value.length < (config.minSelected ?? 1)) return 'min_selected';
    return config.maxSelected !== undefined && value.length > config.maxSelected ? 'max_selected' : undefined;
  }
  if (typeof value !== 'string') return 'type';
  if (type === 'text' || type === 'textarea') {
    if (!value.trim()) return 'blank';
    return value.length > (config.maxLength ?? (type === 'text' ? 255 : 2000)) ? 'max_length' : undefined;
  }
  if (type === 'date') return calendarDate(value) ? undefined : 'format';
  if (type === 'datetime') return /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(value) && calendarDate(value.slice(0, 10)) && !Number.isNaN(Date.parse(value)) ? undefined : 'format';
  if (type === 'select') return field.options.some((o) => o.active && o.value === value) ? undefined : 'option';
  if (type === 'user') return value.length > 0 && value.length <= 128 && participants.includes(value) ? undefined : 'not_member';
  if (type === 'email') return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? undefined : 'format';
  if (type === 'url') {
    try { return value.length <= 2000 && ['http:', 'https:'].includes(new URL(value).protocol) ? undefined : 'format'; } catch { return 'format'; }
  }
  return undefined;
}

export function validateFields(fields: FieldDefinition[], values: FieldValues, participants: string[]): Record<string, string> {
  const errors = Object.fromEntries(fields.filter((field) => field.active).map((field) => [field.key, validateField(field, values[field.key], participants)]).filter((entry): entry is [string, string] => !!entry[1]));
  const stored = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null));
  if (new Blob([JSON.stringify(stored)]).size > 16 * 1024) errors.$size = 'total_size';
  return errors;
}
