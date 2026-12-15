import i18n from '../../i18n';
import { formatDay, formatDateTime, intlLocale } from '../../i18n/format';
const locale = () => intlLocale();
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);

/**
 * "Vừa xong", "5 phút trước", "3 giờ trước", then calendar days, then "03/09/2026".
 */
export function relativeTime(when: string | Date, now = Date.now()): string {
  const t = new Date(when).getTime();
  if (Number.isNaN(t)) return '';
  const s = (now - t) / 1000;
  if (s < 60) return i18n.t('shared:justNow');
  const rel = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  if (s < 3600) return rel.format(-Math.floor(s / 60), 'minute');
  if (s < 86400) return rel.format(-Math.floor(s / 3600), 'hour');
  const days = Math.round((midnight(now) - midnight(t)) / 86400000);
  return days < 7 ? rel.format(-days, 'day') : formatDay(t);
}

/** "07/10/2026 14:32". */
export function shortTime(when: string | Date): string {
  const d = new Date(when);
  return Number.isNaN(d.getTime()) ? '' : formatDateTime(d);
}

/** For `<time dateTime>`. */
export function isoTime(when: string | Date): string {
  const d = new Date(when);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

/** "Thứ Năm, 03/09/2026 17:05". */
export function fullTime(when: string | Date): string {
  const d = new Date(when);
  const weekday = new Intl.DateTimeFormat(locale(), { weekday: 'long' });
  return Number.isNaN(d.getTime())
    ? ''
    : `${weekday.format(d).replace(/^./, (c) => c.toUpperCase())}, ${formatDateTime(d)}`;
}
