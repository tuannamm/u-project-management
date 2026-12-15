import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { approvalApi, type ApprovalRequest, type ApprovalStatus } from '../../api/approvalApi';
import { Alert, Button, Card, CursorPagination, EmptyState, Select, Tabs } from '../../components/kit';
import { StatusBadge } from '../../components/resource/StatusBadge';
import { useLoad } from '../../hooks/useLoad';
import { useUserNames } from '../../hooks/useUserNames';
import { formatDay } from '../../i18n/format';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { TimesheetReviewListPage } from '../resource/TimesheetReviewPages';
import { APPROVAL_STATUS_TONE, ApprovalDetailPanel } from './ApprovalDetailPanel';
import './approvals.css';

export function ApprovalsPage() {
  const { t } = useTranslation('approvals');
  const { can } = usePermissions();
  const [params, setParams] = useSearchParams();
  const { id } = useParams();
  const navigate = useNavigate();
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
  const status = value === 'pending' || value === 'approved' || value === 'rejected' || value === 'changes_requested' || value === 'withdrawn' ? value : undefined;
  const labels: Record<ApprovalStatus, string> = {
    pending: t('text13'),
    approved: t('text14'),
    rejected: t('text15'),
    changes_requested: t('changesRequested'),
    withdrawn: t('withdrawn'),
  };
  const tabs = [
    { to: '/approvals?type=task', label: t('text10') },
    { to: '/approvals?type=timesheet', label: t('text9') },
    { to: '/approvals?type=project', label: t('text8') },
  ];
  const select = useCallback((next?: string) => navigate({ pathname: next ? `/approvals/${encodeURIComponent(next)}` : '/approvals', search: params.toString() }), [navigate, params]);
  const onLoaded = useCallback((request: ApprovalRequest) => {
    if (!params.has('type') && ['task', 'timesheet', 'project'].includes(request.subject.type)) {
      const next = new URLSearchParams(params);
      next.set('type', request.subject.type);
      setParams(next, { replace: true });
    }
  }, [params, setParams]);

  if (id && scope === 'weeks') return <Navigate replace to={{ pathname: '/approvals', search: params.toString() }} />;

  return (
    <div className={`pm-page pm-approvals-page${id ? ' has-selection' : ''}`}>
      <div className="pm-page-head"><div><h1>{t('text0')}</h1><p className="hint">{t('text1')}</p></div></div>
      <div className="pm-approvals-split">
        <Card className="pm-tab-wrap pm-approvals pm-approvals-list-pane">
          <Tabs items={tabs} label={t('text6')} activePath={`/approvals?type=${type}`}>
            <div className="pm-approval-filters">
              <Select aria-label={t('scope')} value={scope} items={scopes}
                onValueChange={next => navigate({ pathname: '/approvals', search: new URLSearchParams({ type, scope: next || 'inbox' }).toString() })} />
              {scope !== 'weeks' && <Select aria-label={t('text11')} value={status || ''}
                onValueChange={next => setParams({ type, scope, status: next || '' })}
                items={[{ value: '', label: t('text12') }, ...Object.entries(labels).map(([value, label]) => ({ value, label }))]} />}
            </div>
            {scope === 'weeks' ? <TimesheetReviewListPage /> : (
              <Requests key={`${type}-${scope}-${status}`} type={type} scope={scope} status={status} labels={labels} selected={id} select={select} onLoaded={onLoaded} />
            )}
          </Tabs>
        </Card>
        {scope === 'weeks' && <div className="pm-approval-detail-pane"><EmptyState title={t('selectRequest')} /></div>}
      </div>
    </div>
  );
}

function Requests({ type, scope, status, labels, selected, select, onLoaded }: {
  type: string; scope: string; status?: ApprovalStatus; labels: Record<ApprovalStatus, string>;
  selected?: string; select: (id?: string) => void; onLoaded: (request: ApprovalRequest) => void;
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
  const items = data?.items || [];
  const nameOf = useUserNames(items.map(item => item.requestedBy.type === 'user' ? item.requestedBy.id : undefined));
  const next = data?.pageInfo?.nextCursor;
  const decided = () => {
    const index = items.findIndex(item => item.id === selected);
    reload();
    if (index >= 0) select(items[index + 1]?.id || items[index - 1]?.id);
  };
  return <>
    {error && <Alert tone="err" title={t('text16')} action={<Button variant="secondary" onClick={reload}>{t('text17')}</Button>}>{error}</Alert>}
    {loading && !data && <p>{t('loading')}</p>}
    {!loading && !error && items.length === 0 && <EmptyState title={t('text18')} />}
    <div className="pm-approval-list" onKeyDown={event => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const index = items.findIndex(item => item.id === selected);
      const target = Math.max(0, Math.min(items.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
      if (!items[target]) return;
      event.preventDefault();
      select(items[target].id);
      (event.currentTarget.querySelectorAll<HTMLAnchorElement>('a')[target])?.focus();
    }}>
      {items.map(item => <Link key={item.id} className={`pm-approval-row${selected === item.id ? ' is-selected' : ''}`}
        to={{ pathname: `/approvals/${encodeURIComponent(item.id)}`, search: params.toString() }} aria-current={selected === item.id ? 'true' : undefined}>
        <span className="pm-approval-row-top"><strong>{item.subject.label}</strong><StatusBadge dot tone={APPROVAL_STATUS_TONE[item.status]}>{labels[item.status]}</StatusBadge></span>
        <span className="pm-approval-row-meta">{item.scope?.label || '—'} · {item.requestedBy.type === 'system' ? t('text31') : nameOf(item.requestedBy.id)} · <time dateTime={item.createdAt}>{formatDay(item.createdAt)}</time></span>
      </Link>)}
    </div>
    {(cursors.length > 0 || data?.pageInfo?.hasNext) && <div className="pm-tab-foot">
      <CursorPagination hasPrev={cursors.length > 0} hasNext={!!data?.pageInfo?.hasNext && !!next} loading={loading}
        onPrev={() => setCursors(s => s.slice(0, -1))} onNext={() => { if (next) setCursors(s => [...s, next]); }} />
    </div>}
    <div className="pm-approval-detail-pane">
      {selected ? <><Button className="pm-approval-back" variant="secondary" onClick={() => select()}>{t('text54')}</Button><ApprovalDetailPanel key={selected} id={selected} onDecided={decided} onLoaded={onLoaded} /></> : <EmptyState title={t('selectRequest')} />}
    </div>
  </>;
}
