const rel = new Intl.RelativeTimeFormat('vi', { numeric: 'auto' });
const day = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'long' });
const clock = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' });
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);

/**
 * "Vừa xong", "5 phút trước", "3 giờ trước", then calendar days, then "03/09/2026".
 */
export function relativeTime(when: string | Date, now = Date.now()): string {
  const t = new Date(when).getTime();
  if (Number.isNaN(t)) return '';
  const s = (now - t) / 1000;
  if (s < 60) return 'Vừa xong';
  if (s < 3600) return rel.format(-Math.floor(s / 60), 'minute');
  if (s < 86400) return rel.format(-Math.floor(s / 3600), 'hour');
  const days = Math.round((midnight(now) - midnight(t)) / 86400000);
  return days < 7 ? rel.format(-days, 'day') : day.format(t);
}

/** "14:32 · 07/10/2026". */
export function shortTime(when: string | Date): string {
  const d = new Date(when);
  return Number.isNaN(d.getTime()) ? '' : `${clock.format(d)} · ${day.format(d)}`;
}

/** For `<time dateTime>`. */
export function isoTime(when: string | Date): string {
  const d = new Date(when);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

/** "17:05 · Thứ Năm, 03/09/2026". */
export function fullTime(when: string | Date): string {
  const d = new Date(when);
  return Number.isNaN(d.getTime())
    ? ''
    : `${clock.format(d)} · ${weekday.format(d).replace(/^./, (c) => c.toUpperCase())}, ${day.format(d)}`;
}
