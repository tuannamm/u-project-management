import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { approvalApi, type ApprovalStatus } from '../../api/approvalApi';
import { Alert, Button, Card, CursorPagination, DataTable, EmptyState, Select } from '../../components/kit';
import { useLoad } from '../../hooks/useLoad';
import { usePermissions } from '../../permissions/PermissionsProvider';

export function ApprovalsPage() {
  const { api, can } = usePermissions();
  const service = useMemo(() => approvalApi(api), [api]);
  const [tab, setTab] = useState<'inbox' | 'mine' | 'all'>('inbox');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [cursors, setCursors] = useState<string[]>([]);
  const load = useCallback(() => {
    const params = { status: (status || undefined) as ApprovalStatus | undefined, subjectType: type || undefined, limit: 10, cursor: cursors[cursors.length - 1] };
    return tab === 'mine' ? service.listMine(params) : tab === 'all' ? service.listAll(params) : service.listInbox(params);
  }, [service, tab, status, type, cursors]);
  const { data, error, loading, reload } = useLoad(load);
  return <div className="pm-page"><div className="pm-page-head"><div><h1>Phê duyệt</h1><p className="hint">Theo dõi yêu cầu cần duyệt và yêu cầu đã gửi.</p></div></div>
    <div className="dtx-tabs" role="group" aria-label="Danh sách phê duyệt">{([['inbox', 'Cần tôi duyệt'], ['mine', 'Tôi đã gửi'], ...(can('approvals:read-all') ? [['all', 'Tất cả']] : [])] as const).map(([key, label]) => <button type="button" key={key} className={`dtx-tab ${tab === key ? 'dtx-tab--active' : ''}`} aria-pressed={tab === key} onClick={() => { setTab(key as 'inbox' | 'mine' | 'all'); setCursors([]); }}>{label}</button>)}</div>
    <Card><div className="pm-toolbar"><Select aria-label="Lọc theo loại" value={type} onValueChange={v => { setType(v || ''); setCursors([]); }} items={[{ value: '', label: 'Mọi loại' }, { value: 'project', label: 'Dự án' }, { value: 'timesheet', label: 'Bảng chấm công' }, { value: 'task', label: 'Công việc' }]} /><Select aria-label="Lọc theo trạng thái" value={status} onValueChange={v => { setStatus(v || ''); setCursors([]); }} items={[{ value: '', label: 'Mọi trạng thái' }, { value: 'pending', label: 'Chờ duyệt' }, { value: 'approved', label: 'Đã duyệt' }, { value: 'rejected', label: 'Đã từ chối' }]} /></div>
      {error ? <div className="pm-alert-wrap"><Alert tone="err" title="Không tải được yêu cầu" action={<Button variant="secondary" onClick={reload}>Thử lại</Button>}>{error}</Alert></div> : <DataTable caption="Danh sách phê duyệt" loading={loading && !data} rows={data?.items || []} rowKey={item => item.id} empty={<EmptyState title="Không có yêu cầu phù hợp" />} columns={[{ key: 'subject', header: 'Yêu cầu', render: item => <Link to={`/approvals/${item.id}`}>{item.subject.label}</Link> }, { key: 'type', header: 'Loại', render: item => item.subject.type === 'project' ? 'Dự án' : item.subject.type === 'timesheet' ? 'Bảng chấm công' : item.subject.type === 'task' ? 'Công việc' : item.subject.type }, { key: 'status', header: 'Trạng thái', render: item => ({ pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Đã từ chối' }[item.status]) }, { key: 'created', header: 'Ngày gửi', render: item => new Date(item.createdAt).toLocaleDateString('vi-VN') }, { key: 'review', header: <span className="dtx-sr">Liên kết</span>, mobileLabel: 'Xem xét', render: item => item.subject.type === 'project' && can('approvals:decide') ? <Link to={`/projects/${encodeURIComponent(item.subject.id)}/review`}>Xem xét dự án</Link> : null }]} />}
      {data && <div className="pm-card-foot"><CursorPagination hasPrev={cursors.length > 0} hasNext={!!data.pageInfo?.hasNext && !!data.pageInfo.nextCursor} loading={loading} onPrev={() => setCursors(s => s.slice(0, -1))} onNext={() => { const next = data.pageInfo.nextCursor; if (next) setCursors(s => [...s, next]); }} /></div>}
    </Card></div>;
}
