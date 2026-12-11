import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { notificationApi } from '../../api/notificationApi';
import { errorMessage } from '../../api/errorMessage';
import { Alert, Badge, Button, Card, CardBody, CursorPagination, EmptyState, IconBell, IconTrash, Select, SkeletonText, fullTime, isoTime, relativeTime } from '../../components/kit';
import { notificationPath } from '../../components/notifications/NotificationBell';
import {
  formatNotificationBody,
  formatNotificationTitle,
  notificationTemplateLabel,
  notificationTemplateTone,
} from '../../components/notifications/notificationLabels';
import '../../components/notifications/notifications.css';
import { useLoad } from '../../hooks/useLoad';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { useNotifications } from '../../realtime/NotificationsProvider';
import { ConfirmDialog } from '../user-management/ConfirmDialog';

const T = {
  title: 'Thông báo',
  intro: 'Các cập nhật mới về dự án, công việc và phê duyệt.',
  markAll: 'Đánh dấu tất cả đã đọc',
  filter: 'Lọc thông báo',
  filters: [{ value: 'all', label: 'Tất cả' }, { value: 'unread', label: 'Chưa đọc' }, { value: 'read', label: 'Đã đọc' }],
  deleteAll: 'Xóa tất cả',
  deleteAllTitle: 'Xóa tất cả thông báo?',
  deleteAllText: 'Không thể khôi phục thông báo đã xóa.',
  deleteOne: (title: string) => `Xóa thông báo ${title}`,
  error: 'Không thể tải hoặc cập nhật thông báo',
  retry: 'Thử lại',
  empty: 'Không có thông báo phù hợp',
  emptyText: 'Thông báo mới sẽ hiện ở đây.',
  unread: 'Chưa đọc: ',
};

export function NotificationsPage() {
  const { api } = usePermissions();
  const service = useMemo(() => notificationApi(api), [api]);
  const { revision, refresh } = useNotifications();
  const [filter, setFilter] = useState('all');
  const [cursors, setCursors] = useState<string[]>([]);
  const [failure, setFailure] = useState('');
  const [confirming, setConfirming] = useState(false);
  const load = useCallback(() => { void revision; return service.list({ unread: filter === 'all' ? undefined : filter === 'unread', limit: 10, cursor: cursors[cursors.length - 1] }); }, [service, filter, cursors, revision]);
  const { data, error, loading, reload } = useLoad(load);
  const mutate = async (action: () => Promise<unknown>) => { try { await action(); setFailure(''); refresh(); } catch (e) { setFailure(errorMessage(e)); } };

  return (
    <div className="pm-page">
      <div className="pm-page-head">
        <div>
          <h1>{T.title}</h1>
          <p className="hint">{T.intro}</p>
        </div>
        <Button variant="secondary" onClick={() => void mutate(service.markAllRead)}>{T.markAll}</Button>
      </div>
      <Card>
        <div className="pm-toolbar">
          <Select className="pm-toolbar__select" aria-label={T.filter} value={filter} onValueChange={(v) => { setFilter(v || 'all'); setCursors([]); }} items={T.filters} />
          <Button variant="ghost" onClick={() => setConfirming(true)}>{T.deleteAll}</Button>
        </div>
        <CardBody>
          {(error || failure) && <Alert tone="err" title={T.error} action={<Button variant="secondary" size="sm" onClick={reload}>{T.retry}</Button>}>{error || failure}</Alert>}
          {loading && !data && <SkeletonText lines={4} />}
          {!loading && !data?.items.length && !error && <EmptyState icon={<IconBell />} title={T.empty}>{T.emptyText}</EmptyState>}
          <ul className="pm-notification-list">
            {data?.items.map((item) => {
              const templateLabel = notificationTemplateLabel(item.template);
              const title = formatNotificationTitle(item);
              return (
                <li className="pm-notification-row" key={item.id}>
                  <Link className="dtx-notif__item" data-unread={item.readAt ? undefined : ''} to={notificationPath(item)} onClick={() => { if (!item.readAt) void mutate(() => service.markRead(item.id)); }}>
                    <span className="dtx-notif__main">
                      {templateLabel && <span><Badge size="sm" tone={notificationTemplateTone(item.template)}>{templateLabel}</Badge></span>}
                      <span className="dtx-notif__item-title">{!item.readAt && <span className="dtx-sr">{T.unread}</span>}{title}</span>
                      <span className="dtx-notif__desc">{formatNotificationBody(item)}</span>
                      {isoTime(item.createdAt) && <time className="dtx-notif__time" dateTime={isoTime(item.createdAt)} title={fullTime(item.createdAt)}>{relativeTime(item.createdAt)}</time>}
                    </span>
                    {!item.readAt && <i className="dtx-notif__dot" aria-hidden="true" />}
                  </Link>
                  <Button variant="ghost" size="sm" icon aria-label={T.deleteOne(title)} onClick={() => void mutate(() => service.deleteOne(item.id))}><IconTrash aria-hidden="true" /></Button>
                </li>
              );
            })}
          </ul>
          {data && <CursorPagination hasPrev={cursors.length > 0} hasNext={!!data.pageInfo?.hasNext && !!data.pageInfo.nextCursor} loading={loading} onPrev={() => setCursors((s) => s.slice(0, -1))} onNext={() => { const next = data.pageInfo.nextCursor; if (next) setCursors((s) => [...s, next]); }} />}
        </CardBody>
      </Card>
      {confirming && (
        <ConfirmDialog
          title={T.deleteAllTitle}
          description={T.deleteAllText}
          confirmLabel={T.deleteAll}
          danger
          onCancel={() => setConfirming(false)}
          onConfirm={() => { setConfirming(false); setCursors([]); void mutate(service.deleteAll); }}
        />
      )}
    </div>
  );
}
