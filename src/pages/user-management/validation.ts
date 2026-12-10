/** Kiểm tra phía client để báo lỗi ngay tại trường; server vẫn kiểm tra lại. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Khớp quy tắc đặt mã role ở backend (role.policy: chữ thường, số, `-`, 2–50 ký tự). */
const ROLE_KEY = /^[a-z][a-z0-9-]{1,49}$/;

export function usernameError(value: string): string | undefined {
  return value.trim() ? undefined : 'Nhập tên đăng nhập.';
}

export function emailError(value: string): string | undefined {
  const email = value.trim();
  if (!email) return 'Nhập email.';
  return EMAIL.test(email) ? undefined : 'Email không đúng định dạng.';
}

export function roleKeyError(value: string): string | undefined {
  const key = value.trim();
  if (!key) return 'Nhập mã vai trò.';
  return ROLE_KEY.test(key) ? undefined : 'Mã dài 2–50 ký tự, bắt đầu bằng chữ thường; chỉ dùng chữ thường, số hoặc dấu -.';
}

export function roleNameError(value: string): string | undefined {
  return value.trim() ? undefined : 'Nhập tên hiển thị.';
}
