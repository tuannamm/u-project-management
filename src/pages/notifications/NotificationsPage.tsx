import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { notificationApi } from '../../api/notificationApi';
import { errorMessage } from '../../api/errorMessage';
import { Alert, Badge, Button, Card, CardBody, CursorPagination, EmptyState, Select, SkeletonText } from '../../components/kit';
import { notificationPath } from '../../components/notifications/NotificationBell';
import {
  formatNotificationBody,
  formatNotificationTitle,
  notificationTemplateLabel,
  notificationTemplateTone,
} from '../../components/notifications/notificationLabels';
import { useLoad } from '../../hooks/useLoad';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { useNotifications } from '../../realtime/NotificationsProvider';

export function NotificationsPage() {
  const { api } = usePermissions(); const service = useMemo(() => notificationApi(api), [api]);
  const { revision, refresh } = useNotifications();
  const [filter, setFilter] = useState('all'); const [cursors, setCursors] = useState<string[]>([]); const [failure, setFailure] = useState('');
  const load = useCallback(() => { void revision; return service.list({ unread: filter === 'all' ? undefined : filter === 'unread', limit: 10, cursor: cursors[cursors.length - 1] }); }, [service, filter, cursors, revision]);
  const { data, error, loading, reload } = useLoad(load);
  const mutate = async (action: () => Promise<unknown>) => { try { await action(); setFailure(''); refresh(); } catch (e) { setFailure(errorMessage(e)); } };
  return <div className="pm-page"><div className="pm-page-head"><div><h1>Thông báo</h1><p className="hint">Các cập nhật mới về dự án, công việc và phê duyệt.</p></div><Button variant="secondary" onClick={() => void mutate(service.markAllRead)}>Đánh dấu tất cả đã đọc</Button></div><Card><div className="pm-toolbar"><Select aria-label="Lọc thông báo" value={filter} onValueChange={v => { setFilter(v || 'all'); setCursors([]); }} items={[{ value: 'all', label: 'Tất cả' }, { value: 'unread', label: 'Chưa đọc' }, { value: 'read', label: 'Đã đọc' }]} /><Button variant="danger" onClick={() => { if (window.confirm('Xóa tất cả thông báo?')) { setCursors([]); void mutate(service.deleteAll); } }}>Xóa tất cả</Button></div><CardBody>
    {(error || failure) && <Alert tone="err" title="Không thể tải hoặc cập nhật thông báo" action={<Button variant="secondary" onClick={reload}>Thử lại</Button>}>{error || failure}</Alert>}{loading && !data && <SkeletonText lines={4} />}{!loading && !data?.items.length && !error && <EmptyState title="Không có thông báo phù hợp" />}
    <div className="pm-notification-list">{data?.items.map(item => {
      const templateLabel = notificationTemplateLabel(item.template);
      return <div className="pm-notification-row" key={item.id}><div>{templateLabel && <div style={{ marginBottom: 4 }}><Badge size="sm" tone={notificationTemplateTone(item.template)}>{templateLabel}</Badge></div>}<Link to={notificationPath(item)} onClick={() => { if (!item.readAt) void mutate(() => service.markRead(item.id)); }}><strong>{formatNotificationTitle(item)}{!item.readAt && ' • Chưa đọc'}</strong></Link><p>{formatNotificationBody(item)}</p><small>{new Date(item.createdAt).toLocaleString('vi-VN')}</small></div><Button variant="ghost" onClick={() => void mutate(() => service.deleteOne(item.id))} aria-label={`Xóa thông báo ${formatNotificationTitle(item)}`}>Xóa</Button></div>;
    })}</div>
    {data && <CursorPagination hasPrev={cursors.length > 0} hasNext={!!data.pageInfo?.hasNext && !!data.pageInfo.nextCursor} loading={loading} onPrev={() => setCursors(s => s.slice(0, -1))} onNext={() => { const next = data.pageInfo.nextCursor; if (next) setCursors(s => [...s, next]); }} />}</CardBody></Card></div>;
}
