import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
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

  const segments = useMemo(
    () =>
      counts
        ? [
            { value: counts.todo, color: 'var(--dtx-tone-neutral-solid)', label: TASK_STATUS_LABEL.todo },
            { value: counts.in_progress, color: 'var(--dtx-primary)', label: TASK_STATUS_LABEL.in_progress },
            { value: counts.in_review, color: 'var(--dtx-tone-warn-solid)', label: TASK_STATUS_LABEL.in_review },
            { value: counts.done, color: 'var(--dtx-tone-ok-solid)', label: TASK_STATUS_LABEL.done },
          ]
        : [],
    [counts],
  );

  return (
    <WidgetCard
      containerRef={containerRef}
      title="Công việc của tôi"
      asOf={data?.asOf}
      loading={loading}
      refetching={refetching}
      hasData={Boolean(counts)}
      error={error}
      onRetry={retry}
      action={
        <Link className="pm-widget__link" to="/my-tasks">
          Xem công việc
        </Link>
      }
      skeleton={<SkeletonText lines={4} label="Đang tải công việc của tôi" />}
    >
      {counts && (
        <div className="pm-widget__stack">
          <div className="pm-stat-head">
            <span className="pm-stat-head__value dtx-num">{total}</span>
            <span className="pm-stat-head__label">công việc được giao</span>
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
  const labels = useMemo(
    () => (days ?? []).map((item) => `${weekdayLabel(item.date)} ${formatShortDay(item.date)}`),
    [days],
  );
  const series = useMemo(
    () => [
      {
        name: 'Giờ đã ghi',
        color: 'var(--dtx-primary)',
        data: (days ?? []).map((item) => minutesToHours(item.minutes)),
      },
    ],
    [days],
  );
  const tableRows = useMemo(
    () =>
      (days ?? []).map((item) => [
        `${weekdayLabel(item.date)} (${formatDate(item.date)})`,
        formatHours(item.minutes),
      ]),
    [days],
  );

  return (
    <WidgetCard
      containerRef={containerRef}
      title="Giờ đã ghi tuần này"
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
            Chấm công
          </Link>
        </>
      }
      skeleton={<Skeleton height={220} />}
    >
      {days && (
        <div className="pm-widget__stack">
          <div className="pm-stat-head">
            <span className="pm-stat-head__value dtx-num">{formatHours(totalMinutes)}</span>
            <span className="pm-stat-head__label">tổng tuần hiện tại</span>
          </div>
          <ChartFrame
            showTable={showTable}
            tableCaption="Giờ đã ghi tuần này theo ngày"
            columns={['Ngày', 'Thời gian']}
            rows={tableRows}
          >
            <StackedBarChart
              labels={labels}
              series={series}
              height={190}
              label="Giờ đã ghi tuần này theo ngày"
              description="Biểu đồ cột số giờ bạn đã ghi từng ngày trong tuần hiện tại"
              format={{ maximumFractionDigits: 2 }}
            />
          </ChartFrame>
        </div>
      )}
    </WidgetCard>
  );
}

function MyRejectedTimesheetsWidget({ refreshNonce }: { refreshNonce: number }) {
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
      title="Bảng chấm công bị từ chối"
      asOf={data?.asOf}
      loading={loading}
      refetching={refetching}
      hasData={Boolean(rejected)}
      error={error}
      onRetry={retry}
      action={
        <Link className="pm-widget__link" to="/timesheet">
          Mở chấm công
        </Link>
      }
      skeleton={<SkeletonText lines={3} label="Đang tải bảng chấm công bị từ chối" />}
    >
      {rejected &&
        (rejected.length === 0 ? (
          <EmptyState
            size="sm"
            icon={<IconCheckCircle />}
            title="Không có bảng chấm công bị từ chối"
          >
            Các bảng chấm công của bạn hiện không cần chỉnh sửa.
          </EmptyState>
        ) : (
          <ul className="pm-dash-list">
            {rejected.map((item) => (
              <li key={item.timesheetId} className="pm-dash-list__item">
                <div className="pm-dash-list__main">
                  <Link className="pm-dash-list__title" to={`/projects/${enc(item.projectId)}`}>
                    {item.projectName}
                  </Link>
                  <span className="pm-dash-list__meta">Tuần {formatDate(item.weekStart)}</span>
                </div>
                <Link
                  className="pm-widget__link"
                  to={`/timesheet?projectId=${enc(item.projectId)}&week=${enc(item.weekStart)}`}
                >
                  Sửa chấm công
                </Link>
              </li>
            ))}
          </ul>
        ))}
    </WidgetCard>
  );
}

function MyTrendWidget({ refreshNonce }: { refreshNonce: number }) {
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

  const labels = useMemo(
    () => (trend ?? []).map((point) => formatShortDay(point.weekStart)),
    [trend],
  );
  const series = useMemo(
    () => [
      {
        name: 'Đã ghi (giờ)',
        color: 'var(--dtx-primary)',
        data: (trend ?? []).map((point) => minutesToHours(point.loggedMinutes)),
      },
      {
        name: 'Đã duyệt (giờ)',
        color: 'var(--dtx-tone-ok)',
        data: (trend ?? []).map((point) => minutesToHours(point.approvedMinutes)),
      },
    ],
    [trend],
  );
  const tableRows = useMemo(
    () =>
      (trend ?? []).map((point) => [
        `Tuần ${formatDate(point.weekStart)}`,
        formatHours(point.loggedMinutes),
        formatHours(point.approvedMinutes),
      ]),
    [trend],
  );

  return (
    <WidgetCard
      containerRef={containerRef}
      className="pm-widget--wide"
      title="Giờ của tôi 12 tuần"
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
            Tổng đã ghi: <strong className="dtx-num">{formatHours(totals.logged)}</strong> · Đã duyệt:{' '}
            <strong className="dtx-num">{formatHours(totals.approved)}</strong>
          </p>
          <ChartFrame
            showTable={showTable}
            tableCaption="Xu hướng giờ làm việc 12 tuần"
            columns={['Tuần', 'Đã ghi', 'Đã duyệt']}
            rows={tableRows}
          >
            <LineChart
              labels={labels}
              series={series}
              height={220}
              label="Giờ của tôi 12 tuần"
              description="So sánh số giờ đã ghi và số giờ đã duyệt của bạn trong 12 tuần gần nhất"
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
