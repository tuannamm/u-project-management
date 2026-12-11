import i18n from '../i18n';
import { ApiError } from './apiClient';

/** Localized message for an API error (messages live in i18n/errors); never leaks internal details. */
export function errorMessage(error: unknown): string {
  const t = (key: string) => i18n.t(`errors:${key}`);
  if (!(error instanceof ApiError)) return t('generic');
  // Business code first: some codes arrive with 502/503 and a generic "retry" would be wrong (e.g. account already created).
  if (error.code && i18n.exists(`errors:code.${error.code}`)) return t(`code.${error.code}`);
  if (error.retryable) return t('retryable');
  switch (error.status) {
    case 400:
      return t('s400');
    case 403:
      return t('s403');
    case 404:
      return t('s404');
    case 409:
      return t('s409');
    default:
      return t('generic');
  }
}
