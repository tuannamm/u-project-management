import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { approvalApi, type ApprovalStatus } from '../../api/approvalApi';
import { Alert, Button, Card, CursorPagination, DataTable, EmptyState, Select, Tabs } from '../../components/kit';
import { StatusBadge } from '../../components/resource/StatusBadge';
import { useLoad } from '../../hooks/useLoad';
import { intlLocale } from '../../i18n/format';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { TimesheetReviewListPage } from '../resource/TimesheetReviewPages';
import './approvals.css';

const tones = { pending: 'warning', approved: 'success', rejected: 'danger' } as const;

export function ApprovalsPage() {
  const { t } = useTranslation('approvals');
  const { can } = usePermissions();
  const [params, setParams] = useSearchParams();
  const subject = params.get('type');
  const type = subject === 'project' || subject === 'timesheet' ? subject : 'task';
  const scopes = [
    { value: 'inbox', label: t('text3') },
    { value: 'mine', label: t('text4') },
    ...(can('approvals:read-all') ? [{ value: 'all', label: t('text5') }] : []),
    ...(type === 'timesheet' && can('timesheets:read-all') ? [{ value: 'weeks', label: t('byProject') }] : []),
  ];
  const scope = scopes.find(item => item.value === params.get('scope'))?.value || 'inbox';
  const value = params.get('status');
  const status = value === 'pending' || value === 'approved' || value === 'rejected' ? value : undefined;
  const labels = { pending: t('text13'), approved: t('text14'), rejected: t('text15') };
  const tabs = [
    { to: '/approvals?type=task', label: t('text10') },
    { to: '/approvals?type=timesheet', label: t('text9') },
    { to: '/approvals?type=project', label: t('text8') },
  ];

  return (
    <div className="pm-page">
      <div className="pm-page-head"><div><h1>{t('text0')}</h1><p className="hint">{t('text1')}</p></div></div>
      <Card className="pm-tab-wrap pm-approvals">
        <Tabs items={tabs} label={t('text6')} activePath={`/approvals?type=${type}`}>
          <div className="pm-approval-filters">
            <Select aria-label={t('scope')} value={scope} items={scopes}
              onValueChange={next => setParams({ type, scope: next || 'inbox' })} />
            {scope !== 'weeks' && (
              <Select aria-label={t('text11')} value={status || ''}
                onValueChange={next => setParams({ type, scope, status: next || '' })}
                items={[{ value: '', label: t('text12') }, ...Object.entries(labels).map(([value, label]) => ({ value, label }))]} />
            )}
          </div>
          {scope === 'weeks' ? <TimesheetReviewListPage /> : (
            <Requests key={`${type}-${scope}-${status}`} type={type} scope={scope} status={status} labels={labels} />
          )}
        </Tabs>
      </Card>
    </div>
  );
}

function Requests({ type, scope, status, labels }: {
  type: string;
  scope: string;
  status?: ApprovalStatus;
  labels: Record<ApprovalStatus, string>;
}) {
  const { t } = useTranslation('approvals');
  const { api } = usePermissions();
  const service = useMemo(() => approvalApi(api), [api]);
  const [params] = useSearchParams();
  const [cursors, setCursors] = useState<string[]>([]);
  const load = useCallback(() => {
    const query = { status, subjectType: type, limit: 10, cursor: cursors[cursors.length - 1] };
    return scope === 'mine' ? service.listMine(query) : scope === 'all' ? service.listAll(query) : service.listInbox(query);
  }, [service, scope, status, type, cursors]);
  const { data, error, loading, reload } = useLoad(load);
  if (error) return <Alert tone="err" title={t('text16')} action={<Button variant="secondary" onClick={reload}>{t('text17')}</Button>}>{error}</Alert>;
  const next = data?.pageInfo?.nextCursor;
  return (
    <>
      <DataTable caption={t('text2')} loading={loading && !data} rows={data?.items || []} rowKey={item => item.id}
        empty={<EmptyState title={t('text18')} />}
        columns={[
          { key: 'subject', header: t('text19'), render: item => (
            <Link className="pm-approval-link" to={`/approvals/${encodeURIComponent(item.id)}`} state={{ filters: params.toString() }}>
              {item.subject.label}
            </Link>
          ) },
          { key: 'status', header: t('text21'), render: item => <StatusBadge dot tone={tones[item.status]}>{labels[item.status]}</StatusBadge> },
          { key: 'created', header: t('text22'), render: item => new Date(item.createdAt).toLocaleDateString(intlLocale()) },
          { key: 'view', mobileLabel: t('text23'), header: <span className="dtx-sr">{t('view')}</span>, align: 'right', render: item => (
            <Link className="dtx-btn dtx-btn--secondary dtx-btn--sm" to={`/approvals/${encodeURIComponent(item.id)}`}
              state={{ filters: params.toString() }} aria-label={`${t('view')} · ${item.subject.label}`}>{t('view')}</Link>
          ) },
        ]}
      />
      {(cursors.length > 0 || data?.pageInfo?.hasNext) && (
        <div className="pm-tab-foot">
          <CursorPagination hasPrev={cursors.length > 0} hasNext={!!data?.pageInfo?.hasNext && !!next} loading={loading}
            onPrev={() => setCursors(s => s.slice(0, -1))} onNext={() => { if (next) setCursors(s => [...s, next]); }} />
        </div>
      )}
    </>
  );
}
