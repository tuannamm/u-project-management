import i18n from '../../../i18n';
import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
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
import { TaskLink } from '../../../components/resource/TaskLink';
import { activityTargetLink, describeActivity, typeLabel } from '../../activities/activityQuery';
import { activityDetailLabel } from '../../activities/activityDetail';
import { resolveActivityActor } from '../../resource/project/activityFormat';
import { ChartFrame, ChartViewToggle } from '../ChartFrame';
import { WidgetCard } from '../WidgetCard';
import { formatShortDay } from '../format';
import { useDashboardWidget } from '../useDashboardWidget';
import '../../resource/project/resource-pages.css';

const ADMIN_SCOPES = ['admin'] as const;
const enc = encodeURIComponent;

function UsersSummaryWidget({ refreshNonce }: { refreshNonce: number }) {
  const { t } = useTranslation('dashboard');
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
            { value: users.active, color: 'var(--dtx-tone-ok-solid)', label: t('active') },
            { value: users.disabled, color: 'var(--dtx-tone-err-solid)', label: t('disabled') },
          ]
        : [],
    [users, t],
  );

  return (
    <WidgetCard
      containerRef={containerRef}
      title={t('systemUsers')}
      asOf={data?.asOf}
      loading={loading}
      refetching={refetching}
      hasData={Boolean(users)}
      error={error}
      onRetry={retry}
      action={
        <Link className="pm-widget__link" to="/user-management/users">
          {t('manageUsers')}
        </Link>
      }
      skeleton={<SkeletonText lines={3} label={t('loadingUsers')} />}
    >
      {users && (
        <div className="pm-widget__stack">
          <div className="pm-stat-head">
            <span className="pm-stat-head__value dtx-num">{total}</span>
            <span className="pm-stat-head__label">{t('accounts')}</span>
          </div>
          <CategoryBar segments={segments} legend />
          <dl className="pm-stat-grid pm-stat-grid--2">
            <div className="pm-stat-cell">
              <dt>{t('active')}</dt>
              <dd className="dtx-num">{users.active}</dd>
            </div>
            <div className="pm-stat-cell">
              <dt>{t('disabled')}</dt>
              <dd className="dtx-num">{users.disabled}</dd>
            </div>
          </dl>
        </div>
      )}
    </WidgetCard>
  );
}

function ActivityByDayWidget({ refreshNonce }: { refreshNonce: number }) {
  const { t } = useTranslation('dashboard');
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
  const labels = (days ?? []).map((item) => formatShortDay(item.day));
  const series = useMemo(
    () => [
      {
        name: t('activity'),
        color: 'var(--dtx-primary)',
        data: (days ?? []).map((item) => item.count),
      },
    ],
    [days, t],
  );
  const tableRows = (days ?? []).map((item) => [formatDate(item.day), item.count]);

  return (
    <WidgetCard
      containerRef={containerRef}
      title={t('activity30')}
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
            <span className="pm-stat-head__label">{t('activity30Count')}</span>
          </div>
          <ChartFrame
            showTable={showTable}
            tableCaption={t('activity30Table')}
            columns={[t('day'), t('activityCount')]}
            rows={tableRows}
          >
            <AreaChart
              labels={labels}
              series={series}
              height={190}
              label={t('dailyActivity')}
              description={t('dailyActivityDescription')}
            />
          </ChartFrame>
        </div>
      )}
    </WidgetCard>
  );
}

function RecentActivitiesWidget({ refreshNonce }: { refreshNonce: number }) {
  const { t } = useTranslation('dashboard');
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
      title={t('recentActivity')}
      loading={loading}
      refetching={refetching}
      hasData={!canReadActivities || Boolean(data)}
      error={error}
      onRetry={retry}
      action={
        canReadActivities && (
          <Link className="pm-widget__link" to="/activities">
            {t('viewAll')}
          </Link>
        )
      }
      skeleton={<SkeletonText lines={5} label={t('loadingActivity')} />}
    >
      {!canReadActivities ? (
        <EmptyState
          size="sm"
          icon={<IconActivity />}
          title={t('activityPermission')}
        >
          {t('usersOnly')}
        </EmptyState>
      ) : data && data.items.length === 0 ? (
        <EmptyState size="sm" icon={<IconActivity />} title={t('noActivity')}>
          {t('activityAppears')}
        </EmptyState>
      ) : (
        data && (
          <ul className="pm-activity-list">
            {data.items.map((entry) => {
              const actor = resolveActivityActor(entry.actor, nameOf);
              const link = activityTargetLink(entry, canReadAllTimesheets);
              const label = activityDetailLabel(entry) || entry.target?.id;
              return (
                <li key={entry.id} className="pm-activity-item">
                  <Avatar size="sm" shape="circle" name={actor} title="" />
                  <div className="pm-activity-item__body">
                    <p className="pm-activity-item__line">
                      <strong>{actor}</strong> {describeActivity(entry)}
                      {label && <> {link && entry.target?.type === 'task' && entry.target.id ? <TaskLink taskId={entry.target.id}>{label}</TaskLink> : link ? <Link to={link}>{label}</Link> : <span>{label}</span>}{entry.type === 'user' && entry.action === 'password_reset' && i18n.t('activity:passwordResetSuffix')}</>}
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
