import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../cx';
import { Counter, IconTile, type Tone } from './Badge';
import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { useEscapeLayer } from './escapeStack';
import { IconBell } from './icons';
import { Skeleton } from './Skeleton';
import { fullTime, isoTime, relativeTime } from './time';

export type NotificationItem = {
  id: string | number;
  title: ReactNode;
  description?: ReactNode;
  time?: string | Date;
  read?: boolean;
  icon?: ReactNode;
  tone?: Tone;
  href?: string;
};

export type NotificationListProps = {
  items: NotificationItem[];
  onSelect?: (item: NotificationItem) => void;
  onMarkAllRead?: () => void;
  loading?: boolean;
  error?: ReactNode;
  onRetry?: () => void;
  emptyText?: ReactNode;
  footer?: ReactNode;
  title?: ReactNode;
  unreadCount?: number;
  className?: string;
};

export function NotificationList({
  items,
  onSelect,
  onMarkAllRead,
  loading,
  error,
  onRetry,
  emptyText,
  footer,
  title,
  unreadCount,
  className,
}: NotificationListProps) {
  const { t } = useTranslation('notifications');
  const id = useId();
  const unread = unreadCount ?? items.filter((i) => !i.read).length;
  let body: ReactNode;
  if (error) {
    body = (
      <EmptyState
        size="sm"
        tone="err"
        title={error}
        action={
          onRetry && (
            <Button variant="secondary" size="sm" onClick={onRetry}>
              {t('retry')}
            </Button>
          )
        }
      />
    );
  } else if (loading && !items.length) {
    body = (
      <div className="dtx-notif__loading" role="status" aria-label={t('loading')}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="dtx-notif__skeleton">
            <Skeleton width={28} height={28} radius={4} />
            <div>
              <Skeleton width="70%" height={12} />
              <Skeleton width="90%" />
              <Skeleton width="30%" />
            </div>
          </div>
        ))}
      </div>
    );
  } else if (!items.length) {
    body = (
      <EmptyState size="sm" icon={<IconBell />} title={emptyText ?? t('none')}>
        {!emptyText && t('emptyText')}
      </EmptyState>
    );
  } else {
    body = (
      <ul className="dtx-notif__list">
        {items.map((item) => (
          <li key={item.id}>
            <Row item={item} onSelect={onSelect} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className={cx('dtx-notif', className)} aria-labelledby={`${id}t`}>
      <div className="dtx-notif__head">
        <span id={`${id}t`} className="dtx-notif__title">
          {title ?? t('title')}
        </span>
        {unread > 0 && <span className="dtx-notif__unread dtx-num">{t('unreadCount', { count: unread })}</span>}
        {onMarkAllRead && unread > 0 && (
          <Button variant="ghost" size="sm" className="dtx-notif__all" onClick={onMarkAllRead}>
            {t('markAll')}
          </Button>
        )}
      </div>
      {body}
      {footer && <div className="dtx-notif__foot">{footer}</div>}
    </section>
  );
}

function Row({ item, onSelect }: { item: NotificationItem; onSelect?: (item: NotificationItem) => void }) {
  const { t } = useTranslation('notifications');
  const content = (
    <>
      {item.icon && <IconTile tone={item.tone}>{item.icon}</IconTile>}
      <span className="dtx-notif__main">
        <span className="dtx-notif__item-title">
          {!item.read && <span className="dtx-sr">{t('unreadPrefix')}</span>}
          {item.title}
        </span>
        {item.description && <span className="dtx-notif__desc">{item.description}</span>}
        {item.time && isoTime(item.time) && (
          <time className="dtx-notif__time" dateTime={isoTime(item.time)} title={fullTime(item.time)}>
            {relativeTime(item.time)}
          </time>
        )}
      </span>
      {!item.read && <i className="dtx-notif__dot" aria-hidden="true" />}
    </>
  );
  const props = { className: 'dtx-notif__item', 'data-unread': item.read ? undefined : '' };
  if (item.href) {
    return (
      <a {...props} href={item.href} onClick={() => onSelect?.(item)}>
        {content}
      </a>
    );
  }
  if (onSelect) {
    return (
      <button type="button" {...props} onClick={() => onSelect(item)}>
        {content}
      </button>
    );
  }
  return <div {...props}>{content}</div>;
}

export type NotificationProps = NotificationListProps & {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  'aria-label'?: string;
};

/** Bell button with unread count; opens NotificationList in a popover. */
export function Notification({
  open,
  defaultOpen = false,
  onOpenChange,
  'aria-label': labelProp,
  onSelect,
  unreadCount,
  ...list
}: NotificationProps) {
  const { t } = useTranslation('notifications');
  const label = labelProp ?? t('title');
  const [inner, setInner] = useState(defaultOpen);
  const isOpen = open ?? inner;
  const setOpen = (o: boolean) => {
    setInner(o);
    onOpenChange?.(o);
  };
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const unread = unreadCount ?? list.items.filter((i) => !i.read).length;

  useEscapeLayer(isOpen, () => {
    setOpen(false);
    triggerRef.current?.focus();
  });

  useEffect(() => {
    if (!isOpen) return undefined;
    queueMicrotask(() => popupRef.current?.focus());
    const onMouseDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={rootRef} className="dtx-menu-root">
      <button
        ref={triggerRef}
        type="button"
        className="dtx-btn dtx-btn--ghost dtx-btn--icon dtx-notif-bell"
        aria-label={unread ? t('bellUnread', { label, count: unread }) : label}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        onClick={() => setOpen(!isOpen)}
      >
        <IconBell aria-hidden="true" />
        {unread > 0 && (
          <Counter key={unread} solid tone="err" className="dtx-notif-bell__count">
            {unread > 99 ? '99+' : unread}
          </Counter>
        )}
      </button>
      {isOpen && (
        <div className="dtx-select-positioner dtx-select-positioner--inline dtx-select-positioner--end">
          <div
            ref={popupRef}
            tabIndex={-1}
            role="dialog"
            aria-label={label}
            className="dtx-select-popup dtx-notif-popup"
          >
            <NotificationList
              {...list}
              unreadCount={unread}
              onSelect={
                onSelect
                  ? (item) => {
                      onSelect(item);
                      setOpen(false);
                    }
                  : undefined
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
