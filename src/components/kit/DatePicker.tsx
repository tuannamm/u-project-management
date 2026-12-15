import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../cx';
import { Button } from './Button';
import { useEscapeLayer } from './escapeStack';
import { useFieldControlProps } from './Field';
import { IconCalendar, IconChevronDown, IconChevronLeft, IconChevronRight } from './icons';
import { intlLocale } from '../../i18n/format';
import {
  DEFAULT_DATE_FORMAT,
  addDays,
  addMonths,
  clampDate,
  formatDate,
  monthGrid,
  parseDate,
  toIso,
  todayIso,
  weekday,
} from './date';

const inRange = (iso: string | null, min?: string, max?: string): iso is string =>
  !!iso && (!min || iso >= min) && (!max || iso <= max);

export type DateRange = { from: string | null; to: string | null };

export type CalendarProps = {
  value?: string | null;
  range?: DateRange;
  onValueChange?: (value: string) => void;
  min?: string;
  max?: string;
  autoFocus?: boolean;
  className?: string;
};

/** Month grid, Monday first. */
export function Calendar({ value, range, onValueChange, min, max, autoFocus, className }: CalendarProps) {
  const { t, i18n } = useTranslation('shared');
  const locale = intlLocale();
  const longDate = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const weekdays = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(Date.UTC(2024, 0, i + 1));
    const short = i18n.language === 'vi' ? ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'][i] : new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(date);
    const full = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(date);
    return [short, full];
  });
  const anchor = value ?? range?.from ?? null;
  const [focus, setFocus] = useState(() => clampDate(anchor ?? todayIso(), min, max));
  const [hover, setHover] = useState<string | null>(null);
  const preview = !!range?.from && !range.to;
  const end = range?.to ?? (preview ? hover : null);
  const [lo, hi] = anchor && end && range ? (anchor < end ? [anchor, end] : [end, anchor]) : [null, null];
  const bandOf = (iso: string) =>
    !lo || !hi || lo === hi || iso < lo || iso > hi ? undefined : iso === lo ? 'start' : iso === hi ? 'end' : 'mid';
  const isSelected = (iso: string) => (range ? iso === anchor || (!preview && !!bandOf(iso)) : iso === value);
  const moved = useRef(!!autoFocus);
  const gridRef = useRef<HTMLTableElement>(null);
  const titleId = useId();
  const [y, m] = [+focus.slice(0, 4), +focus.slice(5, 7) - 1];
  const days = useMemo(() => monthGrid(y, m), [y, m]);
  const today = todayIso();

  useEffect(() => {
    if (anchor) setFocus(clampDate(anchor, min, max));
  }, [anchor, min, max]);

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    gridRef.current?.querySelector<HTMLElement>(`[data-date="${focus}"]`)?.focus();
  }, [focus]);

  const move = (iso: string) => {
    moved.current = true;
    setFocus(clampDate(iso, min, max));
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const wd = weekday(focus);
    const step: Record<string, string> = {
      ArrowLeft: addDays(focus, -1),
      ArrowRight: addDays(focus, 1),
      ArrowUp: addDays(focus, -7),
      ArrowDown: addDays(focus, 7),
      Home: addDays(focus, -wd),
      End: addDays(focus, 6 - wd),
      PageUp: addMonths(focus, e.shiftKey ? -12 : -1),
      PageDown: addMonths(focus, e.shiftKey ? 12 : 1),
    };
    if (!(e.key in step)) return;
    e.preventDefault();
    move(step[e.key]);
  };

  return (
    <div className={cx('dtx-cal', className)}>
      <div className="dtx-cal__head">
        <button
          type="button"
          className="dtx-cal__nav"
          aria-label={t('previousMonth')}
          disabled={!!min && toIso(y, m, 0) < min}
          onClick={() => setFocus(clampDate(addMonths(focus, -1), min, max))}
        >
          <IconChevronLeft aria-hidden="true" />
        </button>
        <span className="dtx-cal__title" id={titleId} aria-live="polite">
          {i18n.language === 'vi' ? t('monthYear', { month: m + 1, year: y }) : new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m, 1)))}
        </span>
        <button
          type="button"
          className="dtx-cal__nav"
          aria-label={t('nextMonth')}
          disabled={!!max && toIso(y, m + 1, 1) > max}
          onClick={() => setFocus(clampDate(addMonths(focus, 1), min, max))}
        >
          <IconChevronRight aria-hidden="true" />
        </button>
      </div>
      <table
        role="grid"
        ref={gridRef}
        aria-labelledby={titleId}
        aria-multiselectable={range ? true : undefined}
        data-preview={preview || undefined}
        onKeyDown={onKeyDown}
      >
        <thead>
          <tr>
            {weekdays.map(([s, full]) => (
              <th key={s} scope="col" abbr={full}>
                {s}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[0, 1, 2, 3, 4, 5].map((r) => (
            <tr key={r}>
              {days.slice(r * 7, r * 7 + 7).map((iso) => (
                <td key={iso} aria-selected={isSelected(iso)} data-range={bandOf(iso)}>
                  <button
                    type="button"
                    className="dtx-cal__day"
                    data-date={iso}
                    data-outside={+iso.slice(5, 7) - 1 !== m || undefined}
                    tabIndex={iso === focus ? 0 : -1}
                    aria-current={iso === today ? 'date' : undefined}
                    aria-label={longDate.format(new Date(`${iso}T00:00:00Z`))}
                    disabled={!inRange(iso, min, max)}
                    onClick={() => {
                      setFocus(iso);
                      onValueChange?.(iso);
                    }}
                    onMouseEnter={() => setHover(iso)}
                    onFocus={() => setHover(iso)}
                  >
                    {+iso.slice(8)}
                  </button>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type DatePickerProps = {
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (value: string | null) => void;
  /** Ngày gõ đúng định dạng nhưng ngoài min/max, để form tự báo lỗi cụ thể. */
  onOutOfRange?: (value: string) => void;
  min?: string;
  max?: string;
  format?: string;
  placeholder?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  name?: string;
  'aria-label'?: string;
  className?: string;
};

export function DatePicker({
  value,
  defaultValue = null,
  onValueChange,
  onOutOfRange,
  min,
  max,
  format: formatProp,
  placeholder: placeholderProp,
  size = 'md',
  disabled,
  name,
  className,
  'aria-label': ariaLabel,
}: DatePickerProps) {
  const { t, i18n } = useTranslation('shared');
  const format = formatProp ?? (i18n.language === 'en' ? 'MM/dd/yyyy' : DEFAULT_DATE_FORMAT);
  const placeholder = placeholderProp ?? format.toLowerCase();
  const field = useFieldControlProps();
  const [inner, setInner] = useState(defaultValue);
  const current = value === undefined ? inner : value;
  const [text, setText] = useState(formatDate(current, format));
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const today = todayIso();

  useEffect(() => setText(formatDate(current, format)), [current, format]);

  useEscapeLayer(open, () => {
    setOpen(false);
    triggerRef.current?.focus();
  });

  useEffect(() => {
    if (!open) return undefined;
    const onMouseDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [open]);

  const commit = (iso: string | null) => {
    setInner(iso);
    setText(formatDate(iso, format));
    if (iso !== current) onValueChange?.(iso);
  };
  const settle = () => {
    const t = text.trim();
    const iso = parseDate(t, format);
    commit(!t ? null : inRange(iso, min, max) ? iso : current);
  };
  const pick = (iso: string | null) => {
    commit(iso);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div ref={wrapRef} className={cx('dtx-date', size === 'sm' && 'dtx-date--sm', className)}>
      <input
        id={field?.controlId}
        className="dtx-input"
        value={text}
        placeholder={placeholder}
        inputMode="numeric"
        autoComplete="off"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={field?.invalid ? true : undefined}
        aria-describedby={field?.describedBy}
        onChange={(e) => {
          setText(e.target.value);
          const iso = parseDate(e.target.value, format);
          if (inRange(iso, min, max) && iso !== current) {
            setInner(iso);
            onValueChange?.(iso);
          } else if (onOutOfRange && iso && iso !== current && !inRange(iso, min, max)) {
            setInner(iso);
            onOutOfRange(iso);
          }
        }}
        onBlur={settle}
        onKeyDown={(e) => {
          if (e.key === 'Enter') settle();
          if (e.key === 'ArrowDown' && e.altKey) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      />
      <button
        ref={triggerRef}
        type="button"
        className="dtx-date__btn"
        disabled={disabled}
        aria-label={t('openCalendar')}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((prev) => !prev)}
      >
        <IconCalendar aria-hidden="true" />
      </button>
      {name && <input type="hidden" name={name} value={current ?? ''} />}
      {open && (
        <div className="dtx-select-positioner dtx-select-positioner--inline">
          <div className="dtx-select-popup dtx-date__popup" role="dialog" aria-label={t('selectDate')}>
            <Calendar value={current} min={min} max={max} autoFocus onValueChange={pick} />
            <div className="dtx-cal__foot">
              <Button variant="ghost" size="sm" disabled={!current} onClick={() => pick(null)}>
                {t('clear')}
              </Button>
              <Button variant="ghost" size="sm" disabled={!inRange(today, min, max)} onClick={() => pick(today)}>
                {t('today')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const EMPTY: DateRange = { from: null, to: null };

export type DateRangePickerProps = {
  value?: DateRange;
  defaultValue?: DateRange;
  onValueChange?: (value: DateRange) => void;
  min?: string;
  max?: string;
  format?: string;
  placeholder?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  label?: ReactNode;
  'aria-label'?: string;
  description?: ReactNode;
  error?: ReactNode;
  name?: string;
  className?: string;
};

export function DateRangePicker({
  value,
  defaultValue = EMPTY,
  onValueChange,
  min,
  max,
  format: formatProp,
  placeholder: placeholderProp,
  size = 'md',
  disabled,
  label,
  'aria-label': ariaLabel,
  description,
  error,
  name,
  className,
}: DateRangePickerProps) {
  const { t, i18n } = useTranslation('shared');
  const format = formatProp ?? (i18n.language === 'en' ? 'MM/dd/yyyy' : DEFAULT_DATE_FORMAT);
  const placeholder = placeholderProp ?? t('selectRange');
  const [inner, setInner] = useState(defaultValue);
  const range = value ?? inner;
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<string | null>(null);
  const id = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const positionerRef = useRef<HTMLDivElement>(null);
  const hint = error ?? description;
  const from = formatDate(range.from, format);
  const to = formatDate(range.to, format);

  const commit = (r: DateRange) => {
    setInner(r);
    onValueChange?.(r);
  };
  const onOpenChange = (o: boolean) => {
    setOpen(o);
    setAnchor(null);
  };
  const close = () => {
    onOpenChange(false);
    triggerRef.current?.focus();
  };
  // One-sided: the pending first click becomes only the start, or only the end, of the range.
  const commitOne = (side: 'from' | 'to') => {
    if (!anchor) return;
    commit(side === 'from' ? { from: anchor, to: null } : { from: null, to: anchor });
    close();
  };
  const summary =
    range.from && range.to ? (from === to ? from : `${from} – ${to}`) : range.from ? t('rangeFrom', { date: from }) : range.to ? t('rangeTo', { date: to }) : '';

  // Keep the popup inside the viewport: nudge it sideways when it would cross either edge.
  useLayoutEffect(() => {
    const el = positionerRef.current;
    if (!open || !el) return undefined;
    const fit = () => {
      el.style.transform = '';
      const r = el.getBoundingClientRect();
      if (!r.width) return;
      const vw = document.documentElement.clientWidth;
      const dx = r.right > vw - 8 ? vw - 8 - r.right : 0;
      const shift = r.left + dx < 8 ? 8 - (r.left + dx) + dx : dx;
      if (shift) el.style.transform = `translateX(${shift}px)`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [open]);
  const pick = (iso: string) => {
    if (!anchor) return setAnchor(iso);
    commit(anchor <= iso ? { from: anchor, to: iso } : { from: iso, to: anchor });
    onOpenChange(false);
    triggerRef.current?.focus();
  };

  useEscapeLayer(open, () => {
    onOpenChange(false);
    triggerRef.current?.focus();
  });

  useEffect(() => {
    if (!open) return undefined;
    const onMouseDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) onOpenChange(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className={cx('dtx-field dtx-select-wrap', className)}>
      <span id={`${id}l`} className="dtx-field__label" hidden={!label}>
        {label ?? ariaLabel}
      </span>
      <button
        ref={triggerRef}
        type="button"
        className={cx('dtx-select-trigger', size === 'sm' && 'dtx-select-trigger--sm')}
        disabled={disabled}
        data-popup-open={open ? '' : undefined}
        aria-labelledby={`${id}l ${id}v`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-describedby={hint ? `${id}h` : undefined}
        onClick={() => !disabled && onOpenChange(!open)}
      >
        <IconCalendar className="dtx-range__icon" aria-hidden="true" />
        <span id={`${id}v`} className="dtx-select-value dtx-num" data-placeholder={summary ? undefined : ''}>
          {summary || placeholder}
        </span>
        <IconChevronDown className="dtx-select-chev" aria-hidden="true" />
      </button>
      {open && (
        <div ref={positionerRef} className="dtx-select-positioner dtx-select-positioner--inline">
          <div className="dtx-select-popup dtx-date__popup" role="dialog" aria-label={t('selectRange')}>
            <Calendar
              value={anchor ? undefined : !range.from !== !range.to ? (range.from ?? range.to) : undefined}
              range={anchor ? { from: anchor, to: null } : range.from && range.to ? range : undefined}
              min={min}
              max={max}
              autoFocus
              onValueChange={pick}
            />
            {anchor && (
              <div className="dtx-cal__only">
                <Button variant="ghost" size="sm" onClick={() => commitOne('from')}>
                  {t('onlyFrom')}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => commitOne('to')}>
                  {t('onlyTo')}
                </Button>
              </div>
            )}
            <div className="dtx-cal__foot">
              <Button
                variant="ghost"
                size="sm"
                disabled={!range.from && !range.to && !anchor}
                onClick={() => {
                  commit(EMPTY);
                  close();
                }}
              >
                {t('clear')}
              </Button>
              <span className="dtx-cal__hint" aria-live="polite">
                {t(anchor ? 'selectEnd' : 'selectStart')}
              </span>
            </div>
          </div>
        </div>
      )}
      {hint && (
        <p id={`${id}h`} className={cx(error ? 'dtx-field__error' : 'dtx-field__desc')} style={{ margin: 0 }}>
          {hint}
        </p>
      )}
      {name && (
        <>
          <input type="hidden" name={`${name}From`} value={range.from ?? ''} />
          <input type="hidden" name={`${name}To`} value={range.to ?? ''} />
        </>
      )}
    </div>
  );
}
