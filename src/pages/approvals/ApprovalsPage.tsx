import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { approvalApi, type ApprovalStatus } from '../../api/approvalApi';
import { Alert, Button, Card, CursorPagination, DataTable, EmptyState, Select } from '../../components/kit';
import { useLoad } from '../../hooks/useLoad';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { intlLocale } from '../../i18n/format';
import { ExportButton } from '../../components/resource/ExportButton';

export function ApprovalsPage() {
  useTranslation('approvals');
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
  return <div className="pm-page"><div className="pm-page-head"><div><h1>{i18n.t('approvals:text0')}</h1><p className="hint">{i18n.t('approvals:text1')}</p></div></div>
    <ExportButton type={tab === 'mine' ? 'my-approvals' : tab === 'all' ? 'approvals-all' : 'approvals-inbox'} permission={tab === 'all' ? 'approvals:read-all' : undefined} filters={{ status: status || undefined, subjectType: type || undefined }} />
    <div className="dtx-tabs" role="group" aria-label={i18n.t('approvals:text2')}>{([['inbox', i18n.t('approvals:text3')], ['mine', i18n.t('approvals:text4')], ...(can('approvals:read-all') ? [['all', i18n.t('approvals:text5')]] : [])] as const).map(([key, label]) => <button type="button" key={key} className={`dtx-tab ${tab === key ? 'dtx-tab--active' : ''}`} aria-pressed={tab === key} onClick={() => { setTab(key as 'inbox' | 'mine' | 'all'); setCursors([]); }}>{label}</button>)}</div>
    <Card><div className="pm-toolbar"><Select aria-label={i18n.t('approvals:text6')} value={type} onValueChange={v => { setType(v || ''); setCursors([]); }} items={[{ value: '', label: i18n.t('approvals:text7') }, { value: 'project', label: i18n.t('approvals:text8') }, { value: 'timesheet', label: i18n.t('approvals:text9') }, { value: 'task', label: i18n.t('approvals:text10') }]} /><Select aria-label={i18n.t('approvals:text11')} value={status} onValueChange={v => { setStatus(v || ''); setCursors([]); }} items={[{ value: '', label: i18n.t('approvals:text12') }, { value: 'pending', label: i18n.t('approvals:text13') }, { value: 'approved', label: i18n.t('approvals:text14') }, { value: 'rejected', label: i18n.t('approvals:text15') }]} /></div>
      {error ? <div className="pm-alert-wrap"><Alert tone="err" title={i18n.t('approvals:text16')} action={<Button variant="secondary" onClick={reload}>{i18n.t('approvals:text17')}</Button>}>{error}</Alert></div> : <DataTable caption={i18n.t('approvals:text2')} loading={loading && !data} rows={data?.items || []} rowKey={item => item.id} empty={<EmptyState title={i18n.t('approvals:text18')} />} columns={[{ key: 'subject', header: i18n.t('approvals:text19'), render: item => <Link to={`/approvals/${item.id}`}>{item.subject.label}</Link> }, { key: 'type', header: i18n.t('approvals:text20'), render: item => item.subject.type === 'project' ? i18n.t('approvals:text8') : item.subject.type === 'timesheet' ? i18n.t('approvals:text9') : item.subject.type === 'task' ? i18n.t('approvals:text10') : item.subject.type }, { key: 'status', header: i18n.t('approvals:text21'), render: item => ({ pending: i18n.t('approvals:text13'), approved: i18n.t('approvals:text14'), rejected: i18n.t('approvals:text15') }[item.status]) }, { key: 'created', header: i18n.t('approvals:text22'), render: item => new Date(item.createdAt).toLocaleDateString(intlLocale()) }, { key: 'review', header: <span className="dtx-sr">{i18n.t('approvals:text23')}</span>, mobileLabel: i18n.t('approvals:text24'), render: item => item.subject.type === 'project' && can('approvals:decide') ? <Link to={`/projects/${encodeURIComponent(item.subject.id)}/review`}>{i18n.t('approvals:text25')}</Link> : null }]} />}
      {data && <div className="pm-card-foot"><CursorPagination hasPrev={cursors.length > 0} hasNext={!!data.pageInfo?.hasNext && !!data.pageInfo.nextCursor} loading={loading} onPrev={() => setCursors(s => s.slice(0, -1))} onNext={() => { const next = data.pageInfo.nextCursor; if (next) setCursors(s => [...s, next]); }} /></div>}
    </Card></div>;
}
