import { formatDate as formatKitDate, toIso } from '../../../components/kit/date';
import { isoTime, relativeTime as kitRelativeTime } from '../../../components/kit/time';

const pad = (n: number) => String(n).padStart(2, '0');
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function toLocalIso(date: Date): string {
  return toIso(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Format a YYYY-MM-DD or timestamp string/Date consistently as dd/MM/yyyy. */
export function formatTaskDate(value?: string | Date | null): string {
  if (!value) return '—';
  if (typeof value === 'string' && ISO_DAY.test(value)) {
    return formatKitDate(value);
  }
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return formatKitDate(toLocalIso(parsed));
}

/** Format a timestamp as "dd/MM/yyyy HH:mm" using the kit dd/MM/yyyy date helper. */
export function formatTaskDateTime(value?: string | Date | null): string {
  if (!value) return '—';
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return `${formatKitDate(toLocalIso(parsed))} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

/** Relative time within 7 days ("5 minutes ago"), falling back to dd/MM/yyyy. */
export function formatCommentRelativeTime(value: string | Date, now = Date.now()): string {
  const parsed = value instanceof Date ? value : new Date(value);
  const t = parsed.getTime();
  if (Number.isNaN(t)) return '';
  const todayMidnight = new Date(now).setHours(0, 0, 0, 0);
  const targetMidnight = new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((todayMidnight - targetMidnight) / 86_400_000);
  if (days < 7 && now - t >= -60_000) {
    return kitRelativeTime(parsed, now);
  }
  return formatTaskDate(parsed);
}

export { isoTime };
