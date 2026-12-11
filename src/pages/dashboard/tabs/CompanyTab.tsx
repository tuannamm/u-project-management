import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { ApiClient } from '../../../api/apiClient';
import { dashboardApi } from '../../../api/dashboardApi';
import { typesApi, type TypeKind } from '../../../api/typesApi';
import { CategoryBar } from '../../../components/kit/Charts';
import { EmptyState } from '../../../components/kit/EmptyState';
import { Skeleton, SkeletonText } from '../../../components/kit/Skeleton';
import { LineChart } from '../../../components/kit/XYChart';
import { IconCheckCircle, IconStamp } from '../../../components/kit/icons';
import { isoTime, relativeTime, shortTime } from '../../../components/kit/time';
import { TASK_STATUSES, TASK_STATUS_LABEL } from '../../../components/resource/labels';
import i18n from '../../../i18n';
import { formatDate } from '../../../lib/week';
import { usePermissions } from '../../../permissions/PermissionsProvider';
import { BudgetLevelBadge, BudgetMeter } from '../BudgetIndicator';
import { ChartFrame, ChartViewToggle } from '../ChartFrame';
import { WidgetCard } from '../WidgetCard';
import {
  APPROVAL_AGE_LABEL,
  APPROVAL_TYPE_LABEL,
  formatHours,
  formatShortDay,
  minutesToHours,
} from '../format';
import { useDashboardWidget } from '../useDashboardWidget';

const COMPANY_SCOPES = ['company'] as const;
const enc = encodeURIComponent;

function PendingApprovalsWidget({ refreshNonce }: { refreshNonce: number }) {
  const { t } = useTranslation('dashboard');
  const { api } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const load = useCallback(() => dashboard.getCompany(['pendingApprovals']), [dashboard]);
  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes: COMPANY_SCOPES,
    refreshNonce,
  });

  const pending = data?.pendingApprovals;

  return (
    <WidgetCard
      containerRef={containerRef}
      title={t('pendingApprovals')}
      asOf={data?.asOf}
      loading={loading}
      refetching={refetching}
      hasData={Boolean(pending)}
      error={error}
      onRetry={retry}
      action={
        <Link className="pm-widget__link" to="/approvals">
          {t('viewApprovals')}
        </Link>
      }
      skeleton={<SkeletonText lines={4} label={t('loadingApprovals')} />}
    >
      {pending &&
        (pending.total === 0 ? (
          <EmptyState size="sm" icon={<IconStamp />} title={t('noApprovals')}>
            {t('approvalsHandled')}
          </EmptyState>
        ) : (
          <div className="pm-widget__stack">
            <div className="pm-stat-head">
              <span className="pm-stat-head__value dtx-num">{pending.total}</span>
              <span className="pm-stat-head__label">{t('pendingCount')}</span>
            </div>
            <div className="pm-split-cols">
              <div>
                <h3 className="pm-subhead">{t('byType')}</h3>
                <ul className="pm-kv-compact">
                  {pending.byType.map((row) => (
                    <li key={row.type}>
                      <span>{APPROVAL_TYPE_LABEL[row.type] ?? row.type}</span>
                      <strong className="dtx-num">{row.count}</strong>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="pm-subhead">{t('byAge')}</h3>
                <ul className="pm-kv-compact">
                  {pending.byAge.map((row) => (
                    <li key={row.bucket}>
                      <span>{APPROVAL_AGE_LABEL[row.bucket]}</span>
                      <strong className="dtx-num">{row.count}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ))}
    </WidgetCard>
  );
}

function BudgetAlertsWidget({ refreshNonce }: { refreshNonce: number }) {
  const { t } = useTranslation('dashboard');
  const { api } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const load = useCallback(() => dashboard.getCompany(['budgetAlerts']), [dashboard]);
  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes: COMPANY_SCOPES,
    refreshNonce,
  });

  const alerts = data?.budgetAlerts;

  return (
    <WidgetCard
      containerRef={containerRef}
      title={t('budgetAlerts')}
      asOf={data?.asOf}
      loading={loading}
      refetching={refetching}
      hasData={Boolean(alerts)}
      error={error}
      onRetry={retry}
      action={
        <Link className="pm-widget__link" to="/projects">
          {t('projectList')}
        </Link>
      }
      skeleton={<SkeletonText lines={4} label={t('loadingBudgetAlerts')} />}
    >
      {alerts &&
        (alerts.length === 0 ? (
          <EmptyState
            size="sm"
            icon={<IconCheckCircle />}
            title={t('noBudgetAlerts')}
          >
            {t('budgetsSafe')}
          </EmptyState>
        ) : (
          <ul className="pm-dash-list">
            {alerts.map((item) => (
              <li key={item.projectId} className="pm-dash-list__item pm-dash-list__item--stack">
                <div className="pm-dash-list__row">
                  <Link className="pm-dash-list__title" to={`/projects/${enc(item.projectId)}`}>
                    {item.projectName}
                  </Link>
                  <BudgetLevelBadge level={item.level} ratio={item.usageRatio} />
                </div>
                <BudgetMeter
                  level={item.level}
                  ratio={item.usageRatio}
                  label={t('budgetFor', { name: item.projectName })}
                />
              </li>
            ))}
          </ul>
        ))}
    </WidgetCard>
  );
}

function AwaitingReviewWidget({ refreshNonce }: { refreshNonce: number }) {
  const { t } = useTranslation('dashboard');
  const { api, can } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const load = useCallback(() => dashboard.getCompany(['awaitingReview']), [dashboard]);
  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes: COMPANY_SCOPES,
    refreshNonce,
  });

  const items = data?.awaitingReview;
  const canDecide = can('approvals:decide');

  return (
    <WidgetCard
      containerRef={containerRef}
      title={t('awaitingReview')}
      asOf={data?.asOf}
      loading={loading}
      refetching={refetching}
      hasData={Boolean(items)}
      error={error}
      onRetry={retry}
      action={
        <Link className="pm-widget__link" to="/approvals">
          {t('approvals')}
        </Link>
      }
      skeleton={<SkeletonText lines={4} label={t('loadingReview')} />}
    >
      {items &&
        (items.length === 0 ? (
          <EmptyState size="sm" icon={<IconCheckCircle />} title={t('noReview')}>
            {t('allReviewed')}
          </EmptyState>
        ) : (
          <ul className="pm-dash-list">
            {items.map((item) => (
              <li key={item.projectId} className="pm-dash-list__item">
                <div className="pm-dash-list__main">
                  <Link className="pm-dash-list__title" to={`/projects/${enc(item.projectId)}`}>
                    {item.projectName}
                  </Link>
                  <time
                    className="pm-dash-list__meta"
                    dateTime={isoTime(item.submittedAt)}
                    title={shortTime(item.submittedAt)}
                  >
                    {t('submittedAt', { time: relativeTime(item.submittedAt) })}
                  </time>
                </div>
                <Link
                  className="pm-widget__link"
                  to={
                    canDecide
                      ? `/projects/${enc(item.projectId)}/review`
                      : `/projects/${enc(item.projectId)}`
                  }
                >
                  {t(canDecide ? 'review' : 'details')}
                </Link>
              </li>
            ))}
          </ul>
        ))}
    </WidgetCard>
  );
}

function CompanyTrendWidget({ refreshNonce }: { refreshNonce: number }) {
  const { t } = useTranslation('dashboard');
  const { api } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const load = useCallback(() => dashboard.getCompany(['trend']), [dashboard]);
  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes: COMPANY_SCOPES,
    refreshNonce,
  });
  const [showTable, setShowTable] = useState(false);

  const trend = data?.trend;
  const totals = useMemo(() => {
    const items = trend ?? [];
    return items.reduce(
      (acc, point) => ({
        logged: acc.logged + point.loggedMinutes,
        approved: acc.approved + point.approvedMinutes,
      }),
      { logged: 0, approved: 0 },
    );
  }, [trend]);

  const labels = (trend ?? []).map((point) => formatShortDay(point.weekStart));
  const series = useMemo(
    () => [
      {
        name: t('loggedHours'),
        color: 'var(--dtx-primary)',
        data: (trend ?? []).map((point) => minutesToHours(point.loggedMinutes)),
      },
      {
        name: t('approvedHours'),
        color: 'var(--dtx-tone-ok)',
        data: (trend ?? []).map((point) => minutesToHours(point.approvedMinutes)),
      },
    ],
    [trend, t],
  );
  const tableRows = useMemo(
    () =>
      (trend ?? []).map((point) => [
        t('week', { date: formatDate(point.weekStart) }),
        formatHours(point.loggedMinutes),
        formatHours(point.approvedMinutes),
      ]),
    [trend, t],
  );

  return (
    <WidgetCard
      containerRef={containerRef}
      className="pm-widget--wide"
      title={t('companyHours12')}
      asOf={data?.asOf}
      loading={loading}
      refetching={refetching}
      hasData={Boolean(trend)}
      error={error}
      onRetry={retry}
      action={
        trend &&
        trend.length > 0 && (
          <ChartViewToggle showTable={showTable} onToggle={() => setShowTable((v) => !v)} />
        )
      }
      skeleton={<Skeleton height={240} />}
    >
      {trend && (
        <div className="pm-widget__stack">
          <p className="pm-widget__summary">
            {t('totalLogged')} <strong className="dtx-num">{formatHours(totals.logged)}</strong> {t('approvedTotal')}{' '}
            <strong className="dtx-num">{formatHours(totals.approved)}</strong>
          </p>
          <ChartFrame
            showTable={showTable}
            tableCaption={t('companyHours12')}
            columns={[t('weekColumn'), t('logged'), t('approved')]}
            rows={tableRows}
          >
            <LineChart
              labels={labels}
              series={series}
              height={220}
              label={t('companyHours12')}
              description={t('companyTrendDescription')}
              format={{ maximumFractionDigits: 2 }}
            />
          </ChartFrame>
        </div>
      )}
    </WidgetCard>
  );
}

function TopProjectsWidget({ refreshNonce }: { refreshNonce: number }) {
  const { t } = useTranslation('dashboard');
  const { api } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const load = useCallback(() => dashboard.getCompany(['topProjects']), [dashboard]);
  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes: COMPANY_SCOPES,
    refreshNonce,
  });

  const projects = data?.topProjects;
  const maxMinutes = useMemo(
    () => Math.max(1, ...(projects ?? []).map((p) => p.minutes)),
    [projects],
  );

  return (
    <WidgetCard
      containerRef={containerRef}
      className="pm-widget--wide"
      title={t('topProjects')}
      asOf={data?.asOf}
      loading={loading}
      refetching={refetching}
      hasData={Boolean(projects)}
      error={error}
      onRetry={retry}
      action={
        <Link className="pm-widget__link" to="/projects">
          {t('viewAllProjects')}
        </Link>
      }
      skeleton={<SkeletonText lines={5} label={t('loadingTopProjects')} />}
    >
      {projects &&
        (projects.length === 0 ? (
          <EmptyState size="sm" title={t('noProjectHours')} />
        ) : (
          <ol className="pm-top-projects">
            {projects.map((item, idx) => {
              const widthPct = Math.max(2, Math.round((item.minutes / maxMinutes) * 100));
              return (
                <li key={item.projectId} className="pm-top-projects__row">
                  <span className="pm-top-projects__rank dtx-num">{idx + 1}</span>
                  <div className="pm-top-projects__info">
                    <div className="pm-top-projects__head">
                      <Link className="pm-dash-list__title" to={`/projects/${enc(item.projectId)}`}>
                        {item.projectName}
                      </Link>
                      <span className="dtx-num pm-top-projects__hours">{formatHours(item.minutes)}</span>
                    </div>
                    <div className="pm-top-projects__bar" aria-hidden="true">
                      <span style={{ width: `${widthPct}%` }} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        ))}
    </WidgetCard>
  );
}

const STATUS_COLOR = {
  todo: 'var(--dtx-tone-neutral-solid)',
  in_progress: 'var(--dtx-primary)',
  in_review: 'var(--dtx-tone-warn-solid)',
  done: 'var(--dtx-tone-ok-solid)',
};

/** Tên loại không bắt buộc là duy nhất: đánh số tên trùng để hàng bảng phân biệt được. */
function typeNames(rows: Array<{ typeId: string | null; name: string | null }>, inactive?: Set<string | null>): string[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const name = `${row.name ?? i18n.t('shared:untyped')}${inactive?.has(row.typeId) ? i18n.t('shared:inactiveSuffix') : ''}`;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return n > 1 ? `${name} (${n})` : name;
  });
}

/** Số liệu theo loại không kèm trạng thái loại nên đối chiếu với danh mục; lỗi danh mục thì chỉ mất nhãn. */
function inactiveTypeIds(api: ApiClient, kind: TypeKind): Promise<Set<string | null>> {
  return typesApi(api, kind)
    .list()
    .then(({ items }) => new Set<string | null>(items.filter((type) => !type.active).map((type) => type.id)))
    .catch(() => new Set<string | null>());
}

function ProjectsByTypeWidget({ refreshNonce }: { refreshNonce: number }) {
  const { t } = useTranslation('dashboard');
  const { api } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const load = useCallback(
    () =>
      Promise.all([dashboard.getCompany(['projectsByType']), inactiveTypeIds(api, 'project')]).then(
        ([company, inactive]) => ({ ...company, inactive }),
      ),
    [api, dashboard],
  );
  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes: COMPANY_SCOPES,
    refreshNonce,
  });
  const [showTable, setShowTable] = useState(false);

  const items = data?.projectsByType;
  const names = typeNames(items ?? [], data?.inactive);
  const max = Math.max(1, ...(items ?? []).map((item) => item.count));

  return (
    <WidgetCard
      containerRef={containerRef}
      title={t('projectsByType')}
      asOf={data?.asOf}
      loading={loading}
      refetching={refetching}
      hasData={Boolean(items)}
      error={error}
      onRetry={retry}
      action={
        items &&
        items.length > 0 && <ChartViewToggle showTable={showTable} onToggle={() => setShowTable((v) => !v)} />
      }
      skeleton={<SkeletonText lines={4} label={t('loadingProjectsByType')} />}
    >
      {items &&
        (items.length === 0 ? (
          <EmptyState size="sm" title={t('noProjectStats')} />
        ) : (
          <ChartFrame
            showTable={showTable}
            tableCaption={t('projectsByType')}
            columns={[t('projectType'), t('projectTotal')]}
            rows={items.map((item, i) => [names[i], item.count])}
          >
            <ul className="pm-type-bars">
              {items.map((item, i) => (
                <li key={item.typeId ?? 'none'}>
                  <div className="pm-type-bars__head">
                    <span>{names[i]}</span>
                    <strong className="dtx-num">{item.count}</strong>
                  </div>
                  <div className={`pm-type-bars__bar dtx-tone-${item.color ?? 'neutral'}`} aria-hidden="true">
                    <span style={{ width: `${(item.count / max) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </ChartFrame>
        ))}
    </WidgetCard>
  );
}

function TasksByTypeWidget({ refreshNonce }: { refreshNonce: number }) {
  const { t } = useTranslation('dashboard');
  const { api } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const load = useCallback(
    () =>
      Promise.all([dashboard.getCompany(['tasksByType']), inactiveTypeIds(api, 'task')]).then(
        ([company, inactive]) => ({ ...company, inactive }),
      ),
    [api, dashboard],
  );
  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes: COMPANY_SCOPES,
    refreshNonce,
  });
  const [showTable, setShowTable] = useState(false);

  const items = data?.tasksByType;
  const names = typeNames(items ?? [], data?.inactive);

  return (
    <WidgetCard
      containerRef={containerRef}
      title={t('tasksByType')}
      asOf={data?.asOf}
      loading={loading}
      refetching={refetching}
      hasData={Boolean(items)}
      error={error}
      onRetry={retry}
      action={
        items &&
        items.length > 0 && <ChartViewToggle showTable={showTable} onToggle={() => setShowTable((v) => !v)} />
      }
      skeleton={<SkeletonText lines={4} label={t('loadingTasksByType')} />}
    >
      {items &&
        (items.length === 0 ? (
          <EmptyState size="sm" title={t('noTaskStats')} />
        ) : (
          <ChartFrame
            showTable={showTable}
            tableCaption={t('tasksByType')}
            columns={[t('taskType'), ...TASK_STATUSES.map((s) => TASK_STATUS_LABEL[s])]}
            rows={items.map((item, i) => [names[i], ...TASK_STATUSES.map((s) => item[s])])}
          >
            <ul className="pm-type-bars">
              {items.map((item, i) => (
                <li key={item.typeId ?? 'none'}>
                  <div className="pm-type-bars__head">
                    <span>{names[i]}</span>
                    <strong className="dtx-num">{TASK_STATUSES.reduce((sum, s) => sum + item[s], 0)}</strong>
                  </div>
                  <CategoryBar
                    segments={TASK_STATUSES.map((s) => ({
                      value: item[s],
                      color: STATUS_COLOR[s],
                      label: TASK_STATUS_LABEL[s],
                    }))}
                    legend={i === items.length - 1}
                  />
                </li>
              ))}
            </ul>
          </ChartFrame>
        ))}
    </WidgetCard>
  );
}

export function CompanyTab({ refreshNonce }: { refreshNonce: number }) {
  return (
    <div className="pm-dash-grid">
      <PendingApprovalsWidget refreshNonce={refreshNonce} />
      <BudgetAlertsWidget refreshNonce={refreshNonce} />
      <AwaitingReviewWidget refreshNonce={refreshNonce} />
      <CompanyTrendWidget refreshNonce={refreshNonce} />
      <TopProjectsWidget refreshNonce={refreshNonce} />
      <ProjectsByTypeWidget refreshNonce={refreshNonce} />
      <TasksByTypeWidget refreshNonce={refreshNonce} />
    </div>
  );
}
