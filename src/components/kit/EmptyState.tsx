import type { ComponentProps, ReactNode } from 'react';
import { cx } from '../cx';
import { toneIcon } from './Badge';

export type EmptyStateProps = Omit<ComponentProps<'div'>, 'title'> & {
  title: ReactNode;
  children?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  tone?: 'neutral' | 'err';
  size?: 'sm' | 'md';
  className?: string;
};

/**
 * What a list, table or page shows when it has nothing to show.
 */
export function EmptyState({
  title,
  children,
  icon,
  action,
  tone = 'neutral',
  size = 'md',
  className,
  ...rest
}: EmptyStateProps) {
  const art = icon ?? (tone === 'err' ? toneIcon.err : null);
  return (
    <div
      role={tone === 'err' ? 'alert' : 'status'}
      className={cx('dtx-empty', `dtx-empty--${size}`, tone === 'err' && 'dtx-empty--err', className)}
      {...rest}
    >
      {art && (
        <span className="dtx-empty__icon" aria-hidden="true">
          {art}
        </span>
      )}
      <p className="dtx-empty__title">{title}</p>
      {children && <div className="dtx-empty__desc">{children}</div>}
      {action && <div className="dtx-empty__actions">{action}</div>}
    </div>
  );
}
