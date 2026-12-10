import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { notificationApi, type NotificationRecord } from '../../api/notificationApi';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { useNotifications } from '../../realtime/NotificationsProvider';
import { Counter } from '../kit/Badge';
import { useEscapeLayer } from '../kit/escapeStack';
import { IconBell } from '../kit/icons';
import { formatNotificationBody, formatNotificationTitle } from './notificationLabels';
import './notifications.css';

export function notificationPath(item: NotificationRecord): string {
  const link = item.link;
  if (!link) return '/notifications';
  const id = encodeURIComponent(link.id);
  switch (link.type) {
    case 'task': return `/tasks/${id}`;
    case 'project': return `/projects/${id}`;
    case 'timesheet': return `/timesheet-review/${id}`;
    case 'approval': return `/approvals/${id}`;
    default: return '/notifications';
  }
}
export function NotificationBell() {
  const { api } = usePermissions();
  const service = useMemo(() => notificationApi(api), [api]);
  const { count, revision, refresh } = useNotifications();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [error, setError] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  useEffect(() => {
    if (!open) return;
    let live = true;
    service.list({ limit: 5 }).then(page => { if (live) { setItems(page.items); setError(false); } }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [open, revision, service]);
  useEscapeLayer(open, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', click);
    return () => { document.removeEventListener('mousedown', click); };
  }, [open]);
  const select = async (item: NotificationRecord) => {
    try { if (!item.readAt) await service.markRead(item.id); refresh(); } catch { setError(true); return; }
    setOpen(false); navigate(notificationPath(item));
  };
  return <div className="pm-notification-bell" ref={ref}>
    <button type="button" className="dtx-btn dtx-btn--ghost dtx-btn--icon dtx-notif-bell" aria-label={count ? `Thông báo, ${count} chưa đọc` : 'Thông báo'} aria-expanded={open} onClick={() => setOpen(!open)}><IconBell aria-hidden="true" />{count > 0 && <Counter solid tone="err" className="dtx-notif-bell__count">{count > 99 ? '99+' : count}</Counter>}</button>
    <span className="dtx-sr" role="status">{count > 0 ? `Bạn có ${count} thông báo chưa đọc` : ''}</span>
    {open && <div className="pm-notification-popover" aria-label="Thông báo gần đây"><div className="pm-notification-heading"><strong>Thông báo</strong><button type="button" onClick={() => { service.markAllRead().then(refresh).catch(() => setError(true)); }}>Đánh dấu tất cả đã đọc</button></div>{error && <p role="alert">Không tải hoặc cập nhật được thông báo. Vui lòng thử lại.</p>}{!items.length && !error && <p>Chưa có thông báo.</p>}{items.map(item => <button type="button" className="pm-notification-item" key={item.id} onClick={() => void select(item)}><strong>{formatNotificationTitle(item)}{!item.readAt && ' •'}</strong><span>{formatNotificationBody(item)}</span></button>)}<Link to="/notifications" onClick={() => setOpen(false)}>Xem tất cả</Link></div>}
  </div>;
}
