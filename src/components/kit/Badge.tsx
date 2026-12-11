import type { ComponentProps, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../cx';
import { IconAlertTriangle, IconCheckCircle, IconCircleAlert, IconInfo, IconX } from './icons';

export type Tone = 'brand' | 'ok' | 'warn' | 'err' | 'neutral' | 'violet';
/** The tones that report a state; each has one icon, shared by Toast and Alert. */
export type StatusTone = 'brand' | 'ok' | 'warn' | 'err';
export const toneIcon: Record<StatusTone, ReactNode> = {
  brand: <IconInfo />,
  ok: <IconCheckCircle />,
  warn: <IconAlertTriangle />,
  err: <IconCircleAlert />,
};

export type BadgeProps = ComponentProps<'span'> & {
  tone?: Tone;
  variant?: 'soft' | 'surface' | 'outline' | 'solid';
  size?: 'sm' | 'md' | 'lg';
  pill?: boolean;
  dot?: boolean;
  live?: boolean;
  icon?: ReactNode;
  onRemove?: () => void;
  removeLabel?: string;
};

export function Badge({
  tone = 'brand',
  variant = 'soft',
  size = 'md',
  pill,
  dot,
  live,
  icon,
  onRemove,
  removeLabel,
  className,
  children,
  ...rest
}: BadgeProps) {
  const { t } = useTranslation('shared');
  return (
    <span
      className={cx(
        'dtx-badge',
        `dtx-tone-${tone}`,
        variant !== 'soft' && `dtx-badge--${variant}`,
        size !== 'md' && `dtx-badge--${size}`,
        pill && 'dtx-badge--pill',
        className,
      )}
      {...rest}
    >
      {(dot || live) && <i className={cx('dtx-dot', live && 'dtx-dot--live')} aria-hidden="true" />}
      {icon}
      {children}
      {onRemove && (
        <button type="button" className="dtx-badge__remove" aria-label={removeLabel ?? t('remove')} onClick={onRemove}>
          <IconX size={10} strokeWidth={2.5} />
        </button>
      )}
    </span>
  );
}

/** Tabular count for nav items and tabs. */
export function Counter({
  tone = 'neutral',
  solid,
  children,
  className,
}: {
  tone?: Tone;
  solid?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return <span className={cx('dtx-badge dtx-badge--counter', `dtx-tone-${tone}`, solid && 'dtx-badge--solid', className)}>{children}</span>;
}

/** 12px progress ring, usable inside a Badge or standalone. value: 0–100. */
export function ProgressRing({ value, size = 12, label }: { value: number; size?: number; label?: string }) {
  const C = 2 * Math.PI * 6;
  const v = Math.max(0, Math.min(100, value));
  return (
    <svg
      className="dtx-ring"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="2.4" />
      <circle
        cx="8"
        cy="8"
        r="6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeDasharray={C}
        strokeDashoffset={C * (1 - v / 100)}
        transform="rotate(-90 8 8)"
      />
    </svg>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="dtx-kbd">{children}</kbd>;
}

/** Small tinted square that holds an icon (select options, lists). */
export function IconTile({ tone = 'brand', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={cx('dtx-icon-tile', `dtx-tone-${tone}`)} aria-hidden="true">
      {children}
    </span>
  );
}
