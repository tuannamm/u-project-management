import { memo, useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ExportButton } from '../../../components/resource/ExportButton';
import i18n from '../../../i18n';
import {
  dashboardApi,
  type DashboardProjectCard,
  type DashboardProjectsResponse,
  type DashboardReadinessReason,
} from '../../../api/dashboardApi';
import type { ProjectStatus } from '../../../api/resourceApi';
import { Alert } from '../../../components/kit/Alert';
import { Badge } from '../../../components/kit/Badge';
import { Button } from '../../../components/kit/Button';
import { Card, CardBody, CardHeader } from '../../../components/kit/Card';
import { CategoryBar } from '../../../components/kit/Charts';
import { EmptyState } from '../../../components/kit/EmptyState';
import { CursorPagination } from '../../../components/kit/Pagination';
import { Skeleton, SkeletonText } from '../../../components/kit/Skeleton';
import { LineChart } from '../../../components/kit/XYChart';
import { IconAlertTriangle, IconCheckCircle, IconFolderKanban } from '../../../components/kit/icons';
import { PROJECT_STATUS_TONE, StatusBadge, TIMESHEET_TONE } from '../../../components/resource/StatusBadge';
import {
  PROJECT_STATUS_LABEL,
  TASK_STATUS_LABEL,
  TIMESHEET_STATUS_LABEL,
} from '../../../components/resource/labels';
import { formatDate } from '../../../lib/week';
import { usePermissions } from '../../../permissions/PermissionsProvider';
import { BudgetLevelBadge, BudgetMeter } from '../BudgetIndicator';
import { ChartFrame, ChartViewToggle } from '../ChartFrame';
import {
  READINESS_REASON_LABEL,
  formatHours,
  formatShortDay,
  minutesToHours,
} from '../format';
import { useDashboardWidget } from '../useDashboardWidget';

const PAGE_LIMIT = 10;
const PROJECTS_SCOPES = ['projects'] as const;
const enc = encodeURIComponent;

const NON_ACTIVE_STATUS_HINT: Record<Exclude<ProjectStatus, 'active'>, string> = {
  submitted: 'pendingReview',
  completed: 'projectCompleted',
  archived: 'projectArchived',
};

function readinessLink(projectId: string, reason: DashboardReadinessReason): { to: string; label: string } {
  switch (reason) {
    case 'NO_TASKS':
    case 'TASK_NOT_DONE':
      return { to: `/projects/${enc(projectId)}/tasks`, label: i18n.t('dashboard:viewTasks') };
    case 'WEEK_NOT_APPROVED':
      return { to: `/projects/${enc(projectId)}/time`, label: i18n.t('dashboard:viewTimesheet') };
    case 'APPROVAL_PENDING':
      return { to: '/approvals', label: i18n.t('dashboard:viewApprovals') };
  }
}

function ProjectTrendWidget({
  projectId,
  projectName,
  refreshNonce,
}: {
  projectId: string;
  projectName: string;
  refreshNonce: number;
}) {
  const { t } = useTranslation('dashboard');
  const { api } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const scopes = useMemo(() => [`project:${projectId}` as const], [projectId]);
  const load = useCallback(() => dashboard.getProject(projectId, ['trend']), [dashboard, projectId]);
  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes,
    refreshNonce,
  });
  const [showTable, setShowTable] = useState(false);

  const trend = data?.trend;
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
    <div ref={containerRef} className="pm-project-trend" aria-busy={loading || refetching || undefined}>
      <div className="pm-project-trend__head">
        <span className="pm-project-section__title">{t('projectHours12')}</span>
        <div className="pm-project-trend__actions">
          {refetching && (
            <Badge size="sm" tone="brand" live>
              {t('refreshing')}
            </Badge>
          )}
          {trend && trend.length > 0 && (
            <ChartViewToggle showTable={showTable} onToggle={() => setShowTable((v) => !v)} />
          )}
        </div>
      </div>

      {error && (
        <Alert
          tone="err"
          title={t('projectTrendError')}
          action={
            <Button variant="secondary" size="sm" onClick={retry}>
              {t('retry')}
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      {loading && !trend && <Skeleton height={160} />}

      {trend && (
        <ChartFrame
          showTable={showTable}
          tableCaption={t('projectTrendCaption', { name: projectName })}
          columns={[t('weekColumn'), t('logged'), t('approved')]}
          rows={tableRows}
        >
          <LineChart
            labels={labels}
            series={series}
            height={170}
            label={t('projectHoursLabel', { name: projectName })}
            description={t('projectTrendDescription', { name: projectName })}
            format={{ maximumFractionDigits: 2 }}
          />
        </ChartFrame>
      )}
    </div>
  );
}

const ProjectDashboardCard = memo(function ProjectDashboardCard({
  card,
  refreshNonce,
}: {
  card: DashboardProjectCard;
  refreshNonce: number;
}) {
  const { t } = useTranslation('dashboard');
  const { taskCounts, budget } = card;
  const isActive = card.status === 'active';
  const totalTasks =
    taskCounts.todo + taskCounts.in_progress + taskCounts.in_review + taskCounts.done;

  const taskSegments = [
      { value: taskCounts.todo, color: 'var(--dtx-tone-neutral-solid)', label: TASK_STATUS_LABEL.todo },
      { value: taskCounts.in_progress, color: 'var(--dtx-primary)', label: TASK_STATUS_LABEL.in_progress },
      { value: taskCounts.in_review, color: 'var(--dtx-tone-warn-solid)', label: TASK_STATUS_LABEL.in_review },
      { value: taskCounts.done, color: 'var(--dtx-tone-ok-solid)', label: TASK_STATUS_LABEL.done },
    ];

  return (
    <Card className="pm-project-card">
      <CardHeader
        title={
          <span className="pm-project-card__title">
            <Link className="dtx-id" to={`/projects/${enc(card.projectId)}`}>
              {card.key}
            </Link>
            <Link to={`/projects/${enc(card.projectId)}`}>{card.projectName}</Link>
          </span>
        }
        action={
          <>
            <StatusBadge tone={PROJECT_STATUS_TONE[card.status]} dot>
              {PROJECT_STATUS_LABEL[card.status]}
            </StatusBadge>
            {isActive && (
              <Badge
                size="sm"
                tone={card.submitReady ? 'ok' : 'warn'}
                icon={
                  card.submitReady ? (
                    <IconCheckCircle aria-hidden="true" />
                  ) : (
                    <IconAlertTriangle aria-hidden="true" />
                  )
                }
              >
                {t(card.submitReady ? 'ready' : 'notReady')}
              </Badge>
            )}
          </>
        }
      />
      <CardBody className="pm-project-card__body">
        <div className="pm-project-card__cols">
          <section className="pm-project-section">
            <div className="pm-project-section__head">
              <span className="pm-project-section__title">{t('taskProgress', { count: totalTasks })}</span>
              <Link className="pm-widget__link" to={`/projects/${enc(card.projectId)}/tasks`}>
                {t('tasks')}
              </Link>
            </div>
            <CategoryBar segments={taskSegments} legend />
            <div className="pm-mini-counts">
              <span>
                {TASK_STATUS_LABEL.todo}: <strong className="dtx-num">{taskCounts.todo}</strong>
              </span>
              <span>
                {TASK_STATUS_LABEL.in_progress}:{' '}
                <strong className="dtx-num">{taskCounts.in_progress}</strong>
              </span>
              <span>
                {TASK_STATUS_LABEL.in_review}:{' '}
                <strong className="dtx-num">{taskCounts.in_review}</strong>
              </span>
              <span>
                {TASK_STATUS_LABEL.done}: <strong className="dtx-num">{taskCounts.done}</strong>
              </span>
            </div>
          </section>

          <section className="pm-project-section">
            <div className="pm-project-section__head">
              <span className="pm-project-section__title">{t('hoursBudget')}</span>
              <BudgetLevelBadge level={budget.level} ratio={budget.usageRatio} />
            </div>
            <BudgetMeter
              level={budget.level}
              ratio={budget.usageRatio}
              label={t('projectBudget', { name: card.projectName })}
            />
            <div className="pm-mini-counts">
              <span>
                {t('used')} <strong className="dtx-num">{formatHours(budget.consumedMinutes)}</strong>
              </span>
              <span>
                {t('reserved')} <strong className="dtx-num">{formatHours(budget.reservedMinutes)}</strong>
              </span>
              {budget.remainingMinutes !== null && (
                <span>
                  {t(budget.remainingMinutes >= 0 ? 'remaining' : 'over')}{' '}
                  <strong className="dtx-num">
                    {formatHours(Math.abs(budget.remainingMinutes))}
                  </strong>
                </span>
              )}
              {budget.budgetMinutes !== null && (
                <span>
                  {t('budget')} <strong className="dtx-num">{formatHours(budget.budgetMinutes)}</strong>
                </span>
              )}
            </div>
          </section>

          <section className="pm-project-section">
            <div className="pm-project-section__head">
              <span className="pm-project-section__title">{t('weeksNeedAction')}</span>
              <Link className="pm-widget__link" to={`/projects/${enc(card.projectId)}/time`}>
                {t('projectTimesheet')}
              </Link>
            </div>
            {card.weeksNeedingAction.length === 0 ? (
              <p className="hint pm-project-empty">{t('noWeeksNeedAction')}</p>
            ) : (
              <ul className="pm-dash-list pm-dash-list--compact">
                {card.weeksNeedingAction.map((week) => (
                  <li key={week.weekStart} className="pm-dash-list__item">
                    <Link
                      className="pm-dash-list__title"
                      to={`/projects/${enc(card.projectId)}/time?week=${enc(week.weekStart)}`}
                    >
                      {t('week', { date: formatDate(week.weekStart) })}
                    </Link>
                    <StatusBadge tone={TIMESHEET_TONE[week.status]}>
                      {TIMESHEET_STATUS_LABEL[week.status]}
                    </StatusBadge>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="pm-project-section">
            <div className="pm-project-section__head">
              <span className="pm-project-section__title">
                {t(isActive ? 'submissionRequirements' : 'projectStatus')}
              </span>
              <Link className="pm-widget__link" to={`/projects/${enc(card.projectId)}`}>
                {t('projectDetails')}
              </Link>
            </div>
            {!isActive ? (
              <div className="pm-widget__stack">
                <div>
                  <StatusBadge tone={PROJECT_STATUS_TONE[card.status]} dot>
                    {PROJECT_STATUS_LABEL[card.status]}
                  </StatusBadge>
                </div>
                <p className="hint pm-project-empty">
                  {t(NON_ACTIVE_STATUS_HINT[card.status as Exclude<ProjectStatus, 'active'>])}
                </p>
              </div>
            ) : card.submitReady || card.readinessReasons.length === 0 ? (
              <p className="hint pm-project-empty">
                {t(card.submitReady ? 'readyForReview' : 'noBlockers')}
              </p>
            ) : (
              <ul className="pm-dash-list pm-dash-list--compact">
                {card.readinessReasons.map((reason) => {
                  const target = readinessLink(card.projectId, reason);
                  return (
                    <li key={reason} className="pm-dash-list__item">
                      <span>{READINESS_REASON_LABEL[reason]}</span>
                      <Link className="pm-widget__link" to={target.to}>
                        {target.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <ProjectTrendWidget
          projectId={card.projectId}
          projectName={card.projectName}
          refreshNonce={refreshNonce}
        />
      </CardBody>
    </Card>
  );
});

export function ProjectsTab({
  initialPage,
  refreshNonce,
}: {
  initialPage: DashboardProjectsResponse | null;
  refreshNonce: number;
}) {
  const { t } = useTranslation('dashboard');
  const { api } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [trendRefreshNonce, setTrendRefreshNonce] = useState(0);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const isFirstPage = cursorStack.length === 0;

  const load = useCallback(
    () => dashboard.listProjects({ limit: PAGE_LIMIT, cursor: currentCursor }),
    [dashboard, currentCursor],
  );

  const { containerRef, data, error, loading, refetching, retry } = useDashboardWidget({
    load,
    scopes: PROJECTS_SCOPES,
    initialData: isFirstPage ? initialPage : null,
    refreshNonce,
  });

  // Khi người dùng bấm Làm mới ở trang chính, đồng bộ luôn các biểu đồ xu hướng dự án con.
  const combinedTrendNonce = refreshNonce + trendRefreshNonce;
  const hasNext = Boolean(data?.pageInfo.nextCursor && (data.pageInfo.hasNext ?? true));

  // Cho phép kiểm tra làm mới riêng khi bấm Thử lại danh sách.
  const handleRetry = useCallback(() => {
    retry();
    setTrendRefreshNonce((n) => n + 1);
  }, [retry]);

  return (
    <div ref={containerRef} className="pm-dash-projects" aria-busy={loading || refetching || undefined}>
      <ExportButton type="dashboard-projects" />
      {error && (
        <Alert
          tone="err"
          title={t('projectsError')}
          action={
            <Button variant="secondary" size="sm" onClick={handleRetry}>
              {t('retry')}
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      {loading && !data && (
        <div className="pm-dash-projects__list">
          <Card>
            <CardBody>
              <SkeletonText lines={5} label={t('loadingProjects')} />
            </CardBody>
          </Card>
        </div>
      )}

      {data && data.items.length === 0 && (
        <Card>
          <CardBody>
            <EmptyState
              icon={<IconFolderKanban />}
              title={t('noManagedProjects')}
              action={
                <Link className="pm-widget__link" to="/projects">
                  {t('viewAllProjects')}
                </Link>
              }
            >
              {t('managedProjectsAppear')}
            </EmptyState>
          </CardBody>
        </Card>
      )}

      {data && data.items.length > 0 && (
        <>
          <div className="pm-dash-projects__list">
            {data.items.map((card) => (
              <ProjectDashboardCard
                key={card.projectId}
                card={card}
                refreshNonce={combinedTrendNonce}
              />
            ))}
          </div>

          {(cursorStack.length > 0 || hasNext) && (
            <Card>
              <div className="pm-card-foot">
                <CursorPagination
                  hasPrev={cursorStack.length > 0}
                  hasNext={hasNext}
                  loading={loading || refetching}
                  pageLabel={t('page', { number: cursorStack.length + 1 })}
                  summary={t('projectCount', { count: data.items.length })}
                  onPrev={() => setCursorStack((stack) => stack.slice(0, -1))}
                  onNext={() => {
                    const next = data.pageInfo.nextCursor;
                    if (next) setCursorStack((stack) => [...stack, next]);
                  }}
                />
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
