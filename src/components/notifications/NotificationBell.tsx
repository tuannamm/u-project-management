import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { notificationApi, type NotificationRecord } from '../../api/notificationApi';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { useNotifications } from '../../realtime/NotificationsProvider';
import { useOpenTaskDrawer } from '../resource/taskDrawerState';
import { Notification } from '../kit/Notification';
import { formatNotificationBody, formatNotificationTitle } from './notificationLabels';
import './notifications.css';

export function isTaskNotification(item: NotificationRecord): boolean {
  return item.template !== 'export.completed' && item.template !== 'export.failed' && item.link?.type === 'task' && Boolean(item.link.id);
}

export function notificationPath(item: NotificationRecord): string {
  if (item.template === 'export.completed' || item.template === 'export.failed') return '/exports';
  const link = item.link;
  if (!link) return '/notifications';
  const id = encodeURIComponent(link.id);
  switch (link.type) {
    case 'task': return `/tasks/${id}`;
    case 'project': return `/projects/${id}`;
    case 'timesheet': return `/timesheet-review/${id}`;
    case 'approval': return `/approvals/${id}`;
    case 'user': return `/user-management/users/${id}`;
    case 'workflow': return `/workflows/${id}`;
    default: return '/notifications';
  }
}

export function NotificationBell() {
  const { t } = useTranslation('notifications');
  const T = { label: t('title'), unread: (count: number) => t('announcement', { count }), error: t('bellError'), all: t('viewAll') };
  const { api } = usePermissions();
  const service = useMemo(() => notificationApi(api), [api]);
  const { count, revision, refresh } = useNotifications();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRecord[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const navigate = useNavigate();
  const openTask = useOpenTaskDrawer();

  useEffect(() => {
    if (!open) return;
    let live = true;
    service.list({ limit: 5 })
      .then((page) => { if (live) { setItems(page.items); setError(false); } })
      .catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [open, revision, service, attempt]);

  const select = async (id: string | number) => {
    const item = items?.find((candidate) => candidate.id === id);
    if (!item) return;
    // Lỗi đánh dấu đã đọc: mở lại bảng để người dùng thấy, không điều hướng.
    try { if (!item.readAt) await service.markRead(item.id); refresh(); } catch { setError(true); setOpen(true); return; }
    if (isTaskNotification(item) && item.link) {
      setOpen(false);
      openTask(item.link.id);
      return;
    }
    navigate(notificationPath(item));
  };

  return (
    <div className="pm-notification-bell">
      <Notification
        open={open}
        onOpenChange={setOpen}
        aria-label={T.label}
        title={T.label}
        unreadCount={count}
        loading={items === null}
        error={error ? T.error : undefined}
        onRetry={() => { setError(false); setAttempt((n) => n + 1); }}
        items={(items ?? []).map((item) => ({
          id: item.id,
          title: formatNotificationTitle(item),
          description: formatNotificationBody(item),
          time: item.createdAt,
          read: !!item.readAt,
        }))}
        onSelect={(item) => void select(item.id)}
        onMarkAllRead={() => { service.markAllRead().then(refresh).catch(() => setError(true)); }}
        footer={<Link to="/notifications" className="dtx-btn dtx-btn--ghost dtx-btn--sm" onClick={() => setOpen(false)}>{T.all}</Link>}
      />
      <span className="dtx-sr" role="status">{count > 0 ? T.unread(count) : ''}</span>
    </div>
  );
}
