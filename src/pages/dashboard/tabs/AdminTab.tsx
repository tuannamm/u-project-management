import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { activityApi } from '../../../api/activityApi';
import { dashboardApi } from '../../../api/dashboardApi';
import { Avatar } from '../../../components/kit/Avatar';
import { Badge } from '../../../components/kit/Badge';
import { CategoryBar } from '../../../components/kit/Charts';
import { EmptyState } from '../../../components/kit/EmptyState';
import { Skeleton, SkeletonText } from '../../../components/kit/Skeleton';
import { AreaChart } from '../../../components/kit/XYChart';
import { IconActivity } from '../../../components/kit/icons';
import { isoTime, relativeTime, shortTime } from '../../../components/kit/time';
import { useUserNames } from '../../../hooks/useUserNames';
import { formatDate } from '../../../lib/week';
import { usePermissions } from '../../../permissions/PermissionsProvider';
import { activityTargetLink, describeActivity, typeLabel } from '../../activities/activityQuery';
import { resolveActivityActor } from '../../resource/project/activityFormat';
import { ChartFrame, ChartViewToggle } from '../ChartFrame';
import { WidgetCard } from '../WidgetCard';
import { formatShortDay } from '../format';
import { useDashboardWidget } from '../useDashboardWidget';
import '../../resource/project/resource-pages.css';

const ADMIN_SCOPES = ['admin'] as const;
const enc = encodeURIComponent;

function UsersSummaryWidget({ refreshNonce }: { refreshNonce: number }) {
  const { api } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const load = useCallback(() => dashboard.getAdmin(['users']), [dashboard]);
  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes: ADMIN_SCOPES,
    refreshNonce,
  });

  const users = data?.users;
  const total = users ? users.active + users.disabled : 0;

  const segments = useMemo(
    () =>
      users
        ? [
            { value: users.active, color: 'var(--dtx-tone-ok-solid)', label: 'Đang hoạt động' },
            { value: users.disabled, color: 'var(--dtx-tone-err-solid)', label: 'Bị khóa' },
          ]
        : [],
    [users],
  );

  return (
    <WidgetCard
      containerRef={containerRef}
      title="Người dùng hệ thống"
      asOf={data?.asOf}
      loading={loading}
      refetching={refetching}
      hasData={Boolean(users)}
      error={error}
      onRetry={retry}
      action={
        <Link className="pm-widget__link" to="/user-management/users">
          Quản lý người dùng
        </Link>
      }
      skeleton={<SkeletonText lines={3} label="Đang tải thống kê người dùng" />}
    >
      {users && (
        <div className="pm-widget__stack">
          <div className="pm-stat-head">
            <span className="pm-stat-head__value dtx-num">{total}</span>
            <span className="pm-stat-head__label">tài khoản</span>
          </div>
          <CategoryBar segments={segments} legend />
          <dl className="pm-stat-grid pm-stat-grid--2">
            <div className="pm-stat-cell">
              <dt>Đang hoạt động</dt>
              <dd className="dtx-num">{users.active}</dd>
            </div>
            <div className="pm-stat-cell">
              <dt>Bị khóa</dt>
              <dd className="dtx-num">{users.disabled}</dd>
            </div>
          </dl>
        </div>
      )}
    </WidgetCard>
  );
}

function ActivityByDayWidget({ refreshNonce }: { refreshNonce: number }) {
  const { api } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const load = useCallback(() => dashboard.getAdmin(['activityByDay']), [dashboard]);
  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes: ADMIN_SCOPES,
    refreshNonce,
  });
  const [showTable, setShowTable] = useState(false);

  const days = data?.activityByDay;
  const totalCount = useMemo(
    () => (days ?? []).reduce((sum, item) => sum + item.count, 0),
    [days],
  );
  const labels = useMemo(() => (days ?? []).map((item) => formatShortDay(item.day)), [days]);
  const series = useMemo(
    () => [
      {
        name: 'Hoạt động',
        color: 'var(--dtx-primary)',
        data: (days ?? []).map((item) => item.count),
      },
    ],
    [days],
  );
  const tableRows = useMemo(
    () => (days ?? []).map((item) => [formatDate(item.day), item.count]),
    [days],
  );

  return (
    <WidgetCard
      containerRef={containerRef}
      title="Số hoạt động theo ngày (30 ngày)"
      asOf={data?.asOf}
      loading={loading}
      refetching={refetching}
      hasData={Boolean(days)}
      error={error}
      onRetry={retry}
      action={
        days &&
        days.length > 0 && (
          <ChartViewToggle showTable={showTable} onToggle={() => setShowTable((v) => !v)} />
        )
      }
      skeleton={<Skeleton height={220} />}
    >
      {days && (
        <div className="pm-widget__stack">
          <div className="pm-stat-head">
            <span className="pm-stat-head__value dtx-num">{totalCount}</span>
            <span className="pm-stat-head__label">hoạt động trong 30 ngày</span>
          </div>
          <ChartFrame
            showTable={showTable}
            tableCaption="Số hoạt động theo ngày trong 30 ngày gần nhất"
            columns={['Ngày', 'Số hoạt động']}
            rows={tableRows}
          >
            <AreaChart
              labels={labels}
              series={series}
              height={190}
              label="Số hoạt động theo ngày"
              description="Số lượng hoạt động hệ thống mỗi ngày trong 30 ngày gần nhất"
            />
          </ChartFrame>
        </div>
      )}
    </WidgetCard>
  );
}

function RecentActivitiesWidget({ refreshNonce }: { refreshNonce: number }) {
  const { api, can } = usePermissions();
  const activity = useMemo(() => activityApi(api), [api]);
  const canReadActivities = can('activities:read') || can('activities:read-all');
  const canReadAllTimesheets = can('timesheets:read-all');

  const load = useCallback(() => activity.list({ kind: 'defined', limit: 10 }), [activity]);
  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes: ADMIN_SCOPES,
    enabled: canReadActivities,
    refreshNonce,
  });

  const missingActorIds = useMemo(
    () =>
      (data?.items ?? [])
        .filter((e) => e.actor.type === 'user' && !e.actor.label?.trim() && !e.actor.username?.trim())
        .map((e) => e.actor.id),
    [data?.items],
  );
  const nameOf = useUserNames(missingActorIds);

  return (
    <WidgetCard
      containerRef={containerRef}
      className="pm-widget--wide"
      title="Hoạt động gần đây"
      loading={loading}
      refetching={refetching}
      hasData={!canReadActivities || Boolean(data)}
      error={error}
      onRetry={retry}
      action={
        canReadActivities && (
          <Link className="pm-widget__link" to="/activities">
            Xem tất cả
          </Link>
        )
      }
      skeleton={<SkeletonText lines={5} label="Đang tải hoạt động gần đây" />}
    >
      {!canReadActivities ? (
        <EmptyState
          size="sm"
          icon={<IconActivity />}
          title="Cần quyền activities:read hoặc activities:read-all để xem nhật ký hoạt động"
        >
          Tài khoản của bạn hiện chỉ có quyền xem thống kê người dùng.
        </EmptyState>
      ) : data && data.items.length === 0 ? (
        <EmptyState size="sm" icon={<IconActivity />} title="Chưa có hoạt động nào">
          Các thay đổi mới trên hệ thống sẽ hiển thị tại đây.
        </EmptyState>
      ) : (
        data && (
          <ul className="pm-activity-list">
            {data.items.map((entry) => {
              const actor = resolveActivityActor(entry.actor, nameOf);
              const link = activityTargetLink(entry, canReadAllTimesheets);
              const label = entry.target?.label || entry.target?.id;
              return (
                <li key={entry.id} className="pm-activity-item">
                  <Avatar size="sm" shape="circle" name={actor} title="" />
                  <div className="pm-activity-item__body">
                    <p className="pm-activity-item__line">
                      <strong>{actor}</strong> {describeActivity(entry)}
                      {label && <> {link ? <Link to={link}>{label}</Link> : <span>{label}</span>}</>}
                    </p>
                    <div className="pm-activity-item__meta">
                      <time dateTime={isoTime(entry.occurredAt)} title={shortTime(entry.occurredAt)}>
                        {relativeTime(entry.occurredAt)}
                      </time>
                      {entry.scope && (
                        <Link to={`/projects/${enc(entry.scope.projectId)}`}>{entry.scope.label}</Link>
                      )}
                      <Badge size="sm" tone="neutral">
                        {typeLabel(entry.type)}
                      </Badge>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )
      )}
    </WidgetCard>
  );
}

export function AdminTab({ refreshNonce }: { refreshNonce: number }) {
  return (
    <div className="pm-dash-grid">
      <UsersSummaryWidget refreshNonce={refreshNonce} />
      <ActivityByDayWidget refreshNonce={refreshNonce} />
      <RecentActivitiesWidget refreshNonce={refreshNonce} />
    </div>
  );
}
