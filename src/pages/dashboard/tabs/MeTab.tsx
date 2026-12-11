import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { dashboardApi } from '../../../api/dashboardApi';
import { EmptyState } from '../../../components/kit/EmptyState';
import { CategoryBar, StackedBarChart } from '../../../components/kit/Charts';
import { LineChart } from '../../../components/kit/XYChart';
import { Skeleton, SkeletonText } from '../../../components/kit/Skeleton';
import { IconCheckCircle } from '../../../components/kit/icons';
import { TASK_STATUS_LABEL } from '../../../components/resource/labels';
import { formatDate, weekdayLabel } from '../../../lib/week';
import { usePermissions } from '../../../permissions/PermissionsProvider';
import { ChartFrame, ChartViewToggle } from '../ChartFrame';
import { WidgetCard } from '../WidgetCard';
import { formatHours, formatShortDay, minutesToHours } from '../format';
import { useDashboardWidget } from '../useDashboardWidget';

const ME_SCOPES = ['me'] as const;
const enc = encodeURIComponent;

function MyTasksWidget({ refreshNonce }: { refreshNonce: number }) {
  const { t } = useTranslation('dashboard');
  const { api } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const load = useCallback(() => dashboard.getMe(['tasksByStatus']), [dashboard]);
  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes: ME_SCOPES,
    refreshNonce,
  });

  const counts = data?.tasksByStatus;
  const total = counts ? counts.todo + counts.in_progress + counts.in_review + counts.done : 0;

  const segments = counts
        ? [
            { value: counts.todo, color: 'var(--dtx-tone-neutral-solid)', label: TASK_STATUS_LABEL.todo },
            { value: counts.in_progress, color: 'var(--dtx-primary)', label: TASK_STATUS_LABEL.in_progress },
            { value: counts.in_review, color: 'var(--dtx-tone-warn-solid)', label: TASK_STATUS_LABEL.in_review },
            { value: counts.done, color: 'var(--dtx-tone-ok-solid)', label: TASK_STATUS_LABEL.done },
          ]
        : [];

  return (
    <WidgetCard
      containerRef={containerRef}
      title={t('myTasks')}
      asOf={data?.asOf}
      loading={loading}
      refetching={refetching}
      hasData={Boolean(counts)}
      error={error}
      onRetry={retry}
      action={
        <Link className="pm-widget__link" to="/my-tasks">
          {t('viewTasks')}
        </Link>
      }
      skeleton={<SkeletonText lines={4} label={t('loadingMyTasks')} />}
    >
      {counts && (
        <div className="pm-widget__stack">
          <div className="pm-stat-head">
            <span className="pm-stat-head__value dtx-num">{total}</span>
            <span className="pm-stat-head__label">{t('tasksAssigned')}</span>
          </div>
          <CategoryBar segments={segments} legend />
          <dl className="pm-stat-grid">
            <div className="pm-stat-cell">
              <dt>{TASK_STATUS_LABEL.todo}</dt>
              <dd className="dtx-num">{counts.todo}</dd>
            </div>
            <div className="pm-stat-cell">
              <dt>{TASK_STATUS_LABEL.in_progress}</dt>
              <dd className="dtx-num">{counts.in_progress}</dd>
            </div>
            <div className="pm-stat-cell">
              <dt>{TASK_STATUS_LABEL.in_review}</dt>
              <dd className="dtx-num">{counts.in_review}</dd>
            </div>
            <div className="pm-stat-cell">
              <dt>{TASK_STATUS_LABEL.done}</dt>
              <dd className="dtx-num">{counts.done}</dd>
            </div>
          </dl>
        </div>
      )}
    </WidgetCard>
  );
}

function MyWeekHoursWidget({ refreshNonce }: { refreshNonce: number }) {
  const { t } = useTranslation('dashboard');
  const { api } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const load = useCallback(() => dashboard.getMe(['weekDays']), [dashboard]);
  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes: ME_SCOPES,
    refreshNonce,
  });
  const [showTable, setShowTable] = useState(false);

  const days = data?.weekDays;
  const totalMinutes = useMemo(
    () => (days ?? []).reduce((sum, item) => sum + item.minutes, 0),
    [days],
  );
  const labels = (days ?? []).map((item) => `${weekdayLabel(item.date)} ${formatShortDay(item.date)}`);
  const series = useMemo(
    () => [
      {
        name: t('hoursLogged'),
        color: 'var(--dtx-primary)',
        data: (days ?? []).map((item) => minutesToHours(item.minutes)),
      },
    ],
    [days, t],
  );
  const tableRows = (days ?? []).map((item) => [
        `${weekdayLabel(item.date)} (${formatDate(item.date)})`,
        formatHours(item.minutes),
      ]);

  return (
    <WidgetCard
      containerRef={containerRef}
      title={t('weekHours')}
      asOf={data?.asOf}
      loading={loading}
      refetching={refetching}
      hasData={Boolean(days)}
      error={error}
      onRetry={retry}
      action={
        <>
          {days && days.length > 0 && (
            <ChartViewToggle showTable={showTable} onToggle={() => setShowTable((v) => !v)} />
          )}
          <Link className="pm-widget__link" to="/timesheet">
            {t('timesheet')}
          </Link>
        </>
      }
      skeleton={<Skeleton height={220} />}
    >
      {days && (
        <div className="pm-widget__stack">
          <div className="pm-stat-head">
            <span className="pm-stat-head__value dtx-num">{formatHours(totalMinutes)}</span>
            <span className="pm-stat-head__label">{t('currentWeekTotal')}</span>
          </div>
          <ChartFrame
            showTable={showTable}
            tableCaption={t('weekHoursDaily')}
            columns={[t('day'), t('time')]}
            rows={tableRows}
          >
            <StackedBarChart
              labels={labels}
              series={series}
              height={190}
              label={t('weekHoursDaily')}
              description={t('weekChartDescription')}
              format={{ maximumFractionDigits: 2 }}
            />
          </ChartFrame>
        </div>
      )}
    </WidgetCard>
  );
}

function MyRejectedTimesheetsWidget({ refreshNonce }: { refreshNonce: number }) {
  const { t } = useTranslation('dashboard');
  const { api } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const load = useCallback(() => dashboard.getMe(['rejectedTimesheets']), [dashboard]);
  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes: ME_SCOPES,
    refreshNonce,
  });

  const rejected = data?.rejectedTimesheets;

  return (
    <WidgetCard
      containerRef={containerRef}
      title={t('rejectedTimesheets')}
      asOf={data?.asOf}
      loading={loading}
      refetching={refetching}
      hasData={Boolean(rejected)}
      error={error}
      onRetry={retry}
      action={
        <Link className="pm-widget__link" to="/timesheet">
          {t('openTimesheet')}
        </Link>
      }
      skeleton={<SkeletonText lines={3} label={t('loadingRejected')} />}
    >
      {rejected &&
        (rejected.length === 0 ? (
          <EmptyState
            size="sm"
            icon={<IconCheckCircle />}
            title={t('noRejected')}
          >
            {t('noCorrections')}
          </EmptyState>
        ) : (
          <ul className="pm-dash-list">
            {rejected.map((item) => (
              <li key={item.timesheetId} className="pm-dash-list__item">
                <div className="pm-dash-list__main">
                  <Link className="pm-dash-list__title" to={`/projects/${enc(item.projectId)}`}>
                    {item.projectName}
                  </Link>
                  <span className="pm-dash-list__meta">{t('week', { date: formatDate(item.weekStart) })}</span>
                </div>
                <Link
                  className="pm-widget__link"
                  to={`/timesheet?projectId=${enc(item.projectId)}&week=${enc(item.weekStart)}`}
                >
                  {t('editTimesheet')}
                </Link>
              </li>
            ))}
          </ul>
        ))}
    </WidgetCard>
  );
}

function MyTrendWidget({ refreshNonce }: { refreshNonce: number }) {
  const { t } = useTranslation('dashboard');
  const { api } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const load = useCallback(() => dashboard.getMe(['trend']), [dashboard]);
  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes: ME_SCOPES,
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
      title={t('myHours12Weeks')}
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
            tableCaption={t('hoursTrend')}
            columns={[t('weekColumn'), t('logged'), t('approved')]}
            rows={tableRows}
          >
            <LineChart
              labels={labels}
              series={series}
              height={220}
              label={t('myHours12Weeks')}
              description={t('myTrendDescription')}
              format={{ maximumFractionDigits: 2 }}
            />
          </ChartFrame>
        </div>
      )}
    </WidgetCard>
  );
}

export function MeTab({ refreshNonce }: { refreshNonce: number }) {
  return (
    <div className="pm-dash-grid">
      <MyTasksWidget refreshNonce={refreshNonce} />
      <MyWeekHoursWidget refreshNonce={refreshNonce} />
      <MyRejectedTimesheetsWidget refreshNonce={refreshNonce} />
      <MyTrendWidget refreshNonce={refreshNonce} />
    </div>
  );
}
