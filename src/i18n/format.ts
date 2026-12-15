import i18n from './index';
import { formatDate, toIso } from '../components/kit/date';

/** BCP-47 locale for Intl APIs, derived from the active UI language. */
export const intlLocale = (): string => (i18n.language === 'en' ? 'en-US' : 'vi-VN');

export const formatNumber = (value: number, options?: Intl.NumberFormatOptions): string =>
  new Intl.NumberFormat(intlLocale(), options).format(value);

export const formatDay = (value: string | number | Date): string => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(value);
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : formatDate(toIso(date.getFullYear(), date.getMonth(), date.getDate()));
};

export const formatDateTime = (value: string | number | Date): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : `${formatDay(date)} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};

/** Shared person-name order: vi = "lastName firstName", en = "firstName lastName". */
export function formatPersonName(name: { firstName?: string | null; lastName?: string | null }): string {
  const parts = i18n.language === 'en' ? [name.firstName, name.lastName] : [name.lastName, name.firstName];
  return parts.map((p) => p?.trim()).filter(Boolean).join(' ');
}

/** Lazy label bag: `nsLabels('ns','prefix').title` resolves `ns:prefix.title` at read time so language switches apply. */
export function nsLabels(ns: string, prefix: string): Record<string, string> {
  return new Proxy({} as Record<string, string>, { get: (_t, key) => (typeof key === 'string' ? i18n.t(`${ns}:${prefix}.${key}`) : undefined) });
}
