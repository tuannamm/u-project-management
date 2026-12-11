import type { ComponentProps, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../cx';
import { toneIcon, type StatusTone } from './Badge';
import { Button } from './Button';
import { IconX } from './icons';

export type AlertProps = Omit<ComponentProps<'div'>, 'title'> & {
  tone?: StatusTone;
  /** What happened, in a few words. */
  title?: ReactNode;
  /** Why, and what to do next. */
  children?: ReactNode;
  /** Replaces the tone's icon; `false` hides it. */
  icon?: ReactNode | false;
  /** Buttons under the text. */
  action?: ReactNode;
  /** Shows a close button. */
  onClose?: () => void;
  closeLabel?: string;
};

/**
 * Message that stays in the page until its cause is gone.
 */
export function Alert({
  tone = 'brand',
  title,
  children,
  icon,
  action,
  onClose,
  closeLabel,
  className,
  ...rest
}: AlertProps) {
  const { t } = useTranslation('shared');
  return (
    <div role={tone === 'err' ? 'alert' : 'status'} className={cx('dtx-alert', `dtx-tone-${tone}`, className)} {...rest}>
      {icon !== false && (
        <span className="dtx-alert__icon" aria-hidden="true">
          {icon ?? toneIcon[tone]}
        </span>
      )}
      <div className="dtx-alert__body">
        {title && <p className="dtx-alert__title">{title}</p>}
        {children && <div className="dtx-alert__desc">{children}</div>}
        {action && <div className="dtx-alert__actions">{action}</div>}
      </div>
      {onClose && (
        <Button variant="ghost" size="sm" icon aria-label={closeLabel ?? t('close')} className="dtx-alert__close" onClick={onClose}>
          <IconX aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}
