// Toán tuần cho chấm công. Ngày luôn là chuỗi 'YYYY-MM-DD' (không múi giờ) và tuần bắt đầu từ thứ Hai.
// Tính bằng UTC để tránh lệch ngày do giờ mùa hè/múi giờ của trình duyệt.

const DAY_MS = 86_400_000;

const toUtc = (date: string): number => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

const fromUtc = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export const addDays = (date: string, days: number): string => fromUtc(toUtc(date) + days * DAY_MS);

/** Thứ Hai của tuần chứa `date` (CN thuộc tuần trước). */
export function weekStartOf(date: string): string {
  const weekday = new Date(toUtc(date)).getUTCDay(); // 0 = CN
  return addDays(date, -((weekday + 6) % 7));
}

/** 7 ngày của tuần, từ thứ Hai. */
export const weekDays = (weekStart: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

/** Ngày hôm nay theo giờ máy người dùng. */
export function today(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const isMonday = (date: string): boolean => new Date(toUtc(date)).getUTCDay() === 1;

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
export const weekdayLabel = (date: string): string => WEEKDAYS[new Date(toUtc(date)).getUTCDay()];

/** 2026-03-09 -> 09/03/2026 */
export function formatDate(date?: string): string {
  if (!date) return '—';
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y}`;
}

/** 90 -> "1g 30p", 0 -> "0p". */
export function formatMinutes(total: number): string {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes}p`;
  return minutes === 0 ? `${hours}g` : `${hours}g ${minutes}p`;
}
