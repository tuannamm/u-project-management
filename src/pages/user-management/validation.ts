import i18n from '../../i18n';

/** Kiểm tra phía client để báo lỗi ngay tại trường; server vẫn kiểm tra lại. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Khớp quy tắc đặt mã role ở backend (role.policy: chữ thường, số, `-`, 2–50 ký tự). */
const ROLE_KEY = /^[a-z][a-z0-9-]{1,49}$/;

export function usernameError(value: string): string | undefined {
  return value.trim() ? undefined : i18n.t('users:val.username');
}

export function emailError(value: string): string | undefined {
  const email = value.trim();
  if (!email) return i18n.t('users:val.email');
  return EMAIL.test(email) ? undefined : i18n.t('users:val.emailFormat');
}

export function roleKeyError(value: string): string | undefined {
  const key = value.trim();
  if (!key) return i18n.t('users:val.roleKey');
  return ROLE_KEY.test(key) ? undefined : i18n.t('users:val.roleKeyFormat');
}

export function roleNameError(value: string): string | undefined {
  return value.trim() ? undefined : i18n.t('users:val.roleName');
}
