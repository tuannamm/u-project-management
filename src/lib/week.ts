// Toán tuần cho chấm công. Ngày luôn là chuỗi 'YYYY-MM-DD' (không múi giờ) và tuần bắt đầu từ thứ Hai.
// Tính bằng UTC để tránh lệch ngày do giờ mùa hè/múi giờ của trình duyệt.
import i18n from '../i18n';
import { intlLocale } from '../i18n/format';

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

export const APP_TIMEZONE = 'Asia/Ho_Chi_Minh';

/** Ngày hôm nay (YYYY-MM-DD) theo múi giờ nghiệp vụ (mặc định Asia/Ho_Chi_Minh, khớp server). */
export function today(now: Date = new Date(), timeZone: string = APP_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** Các ngày trong tuần có thể ghi giờ (<= hôm nay theo múi giờ nghiệp vụ). */
export function loggableWeekDays(weekStart: string, todayDate: string = today()): string[] {
  return weekDays(weekStart).filter((day) => day <= todayDate);
}

/** Cả tuần đều ở tương lai (chưa có ngày nào <= hôm nay). */
export function isFutureWeek(weekStart: string, todayDate: string = today()): boolean {
  return loggableWeekDays(weekStart, todayDate).length === 0;
}

export const isMonday = (date: string): boolean => new Date(toUtc(date)).getUTCDay() === 1;

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
export const weekdayLabel = (date: string): string => i18n.language === 'vi'
  ? WEEKDAYS[new Date(toUtc(date)).getUTCDay()]
  : new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(toUtc(date));

/** 2026-03-09 -> 09/03/2026 */
export function formatDate(date?: string): string {
  if (!date) return '—';
  return new Intl.DateTimeFormat(intlLocale(), { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(toUtc(date));
}

/** 90 -> "1g 30p", 0 -> "0p". */
export function formatMinutes(total: number): string {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  const h = i18n.language === 'en' ? 'h' : 'g';
  const m = i18n.language === 'en' ? 'm' : 'p';
  if (hours === 0) return `${minutes}${m}`;
  return minutes === 0 ? `${hours}${h}` : `${hours}${h} ${minutes}${m}`;
}
