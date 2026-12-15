import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../api/errorMessage';
import {
  resourceApi,
  type Project,
  type ProjectMember,
  type ProjectReviewEntry,
  type ProjectReviewEntryResult,
  type ProjectReviewResponse,
  type Task,
} from '../../api/resourceApi';
import { Alert } from '../../components/kit/Alert';
import { Avatar } from '../../components/kit/Avatar';
import { Badge } from '../../components/kit/Badge';
import { Button } from '../../components/kit/Button';
import { Card, CardBody, CardHeader } from '../../components/kit/Card';
import { DataTable, type Column } from '../../components/kit/DataTable';
import { DatePicker } from '../../components/kit/DatePicker';
import { EmptyState } from '../../components/kit/EmptyState';
import { Field, Input } from '../../components/kit/Field';
import { IconClock, IconPencil, IconPlus, IconRefresh, IconTrash } from '../../components/kit/icons';
import { KpiCard } from '../../components/kit/KpiCard';
import { Dialog } from '../../components/kit/Overlays';
import { CursorPagination } from '../../components/kit/Pagination';
import { Select, type SelectOption } from '../../components/kit/Select';
import { Skeleton, SkeletonText } from '../../components/kit/Skeleton';
import { projectBreadcrumbs, useBreadcrumbs } from '../../components/layout/breadcrumbs';
import { ConfirmButton } from '../../components/resource/ConfirmButton';
import { PROJECT_STATUS_LABEL } from '../../components/resource/labels';
import { LinkButton } from '../../components/resource/LinkButton';
import { ProjectLockBanner } from '../../components/resource/ProjectLockBanner';
import { PROJECT_STATUS_TONE, StatusBadge } from '../../components/resource/StatusBadge';
import { TaskLink } from '../../components/resource/TaskLink';
import { useIdempotencyKey } from '../../hooks/useIdempotencyKey';
import { useLoad } from '../../hooks/useLoad';
import { useMeId } from '../../hooks/useMe';
import { useUserNames } from '../../hooks/useUserNames';
import { addDays, formatDate, formatMinutes, today } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { usePendingApproval } from '../approvals/useWithdrawApproval';
import { formatHoursValue } from './project/budgetMath';
import {
  applyReviewEntryMutation,
  computeEntryApprovedMinutes,
  computeEntryDeltaMinutes,
  computeSettlementSummary,
  formatSignedHours,
  formatSignedMinutes,
  groupReviewEntries,
  isStaleReviewError,
  validateReviewEntryForm,
  type ReviewEntryFormErrors,
  type ReviewEntryFormState,
  type ReviewGroupBy,
} from './project/projectReviewLogic';
import { usePickerPages } from './timesheet/usePickerPages';
import './project/resource-pages.css';

const LIMIT = 50;

/**
 * Màn xem xét dự án dành cho Quản lý cấp cao (SM):
 * xem toàn bộ bản ghi chấm công mọi tuần, lọc/nhóm, sửa/thêm/xóa bản ghi và theo dõi quyết toán ngân sách.
 */
export function ProjectReviewPage() {
  const { t } = useTranslation('projects');
  const groupOptions: SelectOption[] = [
    { value: 'none', label: t('reviewText0') },
    { value: 'member', label: t('reviewText1') },
    { value: 'task', label: t('reviewText2') },
    { value: 'week', label: t('reviewText3') },
  ];
  const { projectId = '' } = useParams();
  const { api, can } = usePermissions();
  const meId = useMeId();
  const resource = useMemo(() => resourceApi(api), [api]);

  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [memberFilter, setMemberFilter] = useState('');
  const [taskFilter, setTaskFilter] = useState('');
  const [weekFilter, setWeekFilter] = useState('');
  const [groupBy, setGroupBy] = useState<ReviewGroupBy>('none');
  const [entryModal, setEntryModal] = useState<{ mode: 'add' } | { mode: 'edit'; entry: ProjectReviewEntry } | null>(null);
  const [deleting, setDeleting] = useState<ProjectReviewEntry | null>(null);
  const [overlay, setOverlay] = useState<{ base: ProjectReviewResponse; review: ProjectReviewResponse } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  // Nút đã mở hộp thoại xóa biến mất sau khi xóa: trả focus cho dòng kế tiếp, hết dòng thì cho tiêu đề danh sách.
  // Không đặt tabindex lên caption/bảng (axe: aria-required-children).
  const listHeading = useRef<HTMLHeadingElement>(null);
  const [focusAfterDelete, setFocusAfterDelete] = useState<{ nextId: string | null } | null>(null);

  useEffect(() => {
    if (!focusAfterDelete) return;
    const next = focusAfterDelete.nextId
      ? document.querySelector<HTMLElement>(`[data-entry-actions="${focusAfterDelete.nextId}"] button`)
      : null;
    (next ?? listHeading.current)?.focus();
    setFocusAfterDelete(null);
  }, [focusAfterDelete]);

  const currentCursor = cursorStack[cursorStack.length - 1];

  const load = useCallback(async () => {
    const [reviewRes, membersRes] = await Promise.all([
      resource.getProjectReview(projectId, {
        limit: LIMIT,
        cursor: currentCursor,
        userId: memberFilter,
        taskId: taskFilter,
        weekStart: weekFilter,
      }),
      resource.listMembers(projectId).catch(() => ({ items: [] as ProjectMember[] })),
    ]);
    return {
      review: reviewRes,
      members: membersRes.items,
    };
  }, [resource, projectId, currentCursor, memberFilter, taskFilter, weekFilter]);

  const { data, error, loading, reload } = useLoad(load);
  const tasks = usePickerPages<Task>(api, projectId ? `/projects/${encodeURIComponent(projectId)}/tasks` : null);
  const review = overlay && overlay.base === data?.review ? overlay.review : (data?.review ?? null);
  const pendingApproval = usePendingApproval(
    api,
    review?.project.currentApprovalRequestId ?? null,
    review?.project.status === 'submitted',
  );

  const dynamicCrumbs = useMemo(
    () => (review?.project ? projectBreadcrumbs(review.project, 'review') : null),
    [review?.project],
  );
  useBreadcrumbs(dynamicCrumbs);

  const taskMap = useMemo(() => {
    const map = new Map<string, Task>();
    for (const t of tasks.items) map.set(t.id, t);
    return map;
  }, [tasks.items]);

  const taskLabel = useCallback(
    (taskId: string | null) => {
      if (!taskId) return '—';
      const task = taskMap.get(taskId);
      return task ? `${task.key} · ${task.title}` : `${taskId.slice(0, 8)}…`;
    },
    [taskMap],
  );

  const allUserIds = useMemo(() => {
    const ids: Array<string | null | undefined> = [];
    if (review?.project) {
      ids.push(review.project.managerId, review.project.submittedBy, review.project.decision?.by);
    }
    for (const m of data?.members ?? []) ids.push(m.userId);
    for (const e of review?.entries.items ?? []) ids.push(e.userId);
    for (const item of review?.totals.byMember ?? []) ids.push(item.userId);
    return ids;
  }, [review, data?.members]);
  const nameOf = useUserNames(allUserIds);

  const memberOptions = useMemo<SelectOption[]>(() => {
    const ids = new Set<string>();
    for (const m of data?.members ?? []) ids.add(m.userId);
    for (const item of review?.totals.byMember ?? []) if (item.userId) ids.add(item.userId);
    for (const e of review?.entries.items ?? []) ids.add(e.userId);
    if (memberFilter) ids.add(memberFilter);
    return [
      { value: '', label: t('reviewText4') },
      ...[...ids].map((id) => ({ value: id, label: nameOf(id) })),
    ];
  }, [data?.members, review?.totals.byMember, review?.entries.items, memberFilter, nameOf, t]);

  const taskFilterOptions = useMemo<SelectOption[]>(() => {
    const ids = new Set<string>();
    for (const t of tasks.items) ids.add(t.id);
    for (const item of review?.totals.byTask ?? []) if (item.taskId) ids.add(item.taskId);
    for (const e of review?.entries.items ?? []) if (e.taskId) ids.add(e.taskId);
    if (taskFilter) ids.add(taskFilter);
    return [
      { value: '', label: t('reviewText5') },
      ...[...ids].map((id) => ({ value: id, label: taskLabel(id) })),
    ];
  }, [tasks.items, review?.totals.byTask, review?.entries.items, taskFilter, taskLabel, t]);

  const weekFilterOptions = useMemo<SelectOption[]>(() => {
    const weeks = new Set<string>();
    for (const item of review?.totals.byWeek ?? []) if (item.weekStart) weeks.add(item.weekStart);
    for (const e of review?.entries.items ?? []) weeks.add(e.weekStart);
    if (weekFilter) weeks.add(weekFilter);
    const sorted = [...weeks].sort((a, b) => b.localeCompare(a));
    return [
      { value: '', label: t('reviewText6') },
      ...sorted.map((weekStart) => ({
        value: weekStart,
        label: `${formatDate(weekStart)} – ${formatDate(addDays(weekStart, 6))}`,
      })),
    ];
  }, [review?.totals.byWeek, review?.entries.items, weekFilter, t]);

  const groupedEntries = useMemo(
    () => groupReviewEntries(review?.entries.items ?? [], groupBy),
    [review?.entries.items, groupBy],
  );

  if (error) {
    return (
      <div className="pm-page">
        <Alert
          tone="err"
          title={t('reviewText7')}
          action={
            <div className="pm-alert-inline-actions">
              <Button variant="secondary" size="sm" onClick={reload}>
                {t('reviewText8')}
              </Button>
              <LinkButton to={`/projects/${encodeURIComponent(projectId)}/tasks`} variant="ghost" size="sm">
                {t('reviewText9')}
              </LinkButton>
            </div>
          }
        >
          {error}
        </Alert>
      </div>
    );
  }

  if (!data || !review) {
    return (
      <div className="pm-page" aria-busy="true" aria-label={t('reviewText10')}>
        <Skeleton width={220} height={24} />
        <div className="pm-kpi-grid">
          {Array.from({ length: 4 }, (_, i) => (
            <Card key={i}>
              <CardBody>
                <SkeletonText lines={3} />
              </CardBody>
            </Card>
          ))}
        </div>
        <Card>
          <CardBody>
            <SkeletonText lines={6} />
          </CardBody>
        </Card>
      </div>
    );
  }

  const { members } = data;
  const { project, totals, reviewRound } = review;
  const { items: entries, pageInfo } = review.entries;
  const settlement = computeSettlementSummary(review.budget);
  const approvalRequestId = project.currentApprovalRequestId ?? null;
  const isParticipant = Boolean(
    meId && (project.managerId === meId || members.some((member) => member.userId === meId)),
  );
  const canDecide = can('approvals:decide');
  const filtering = Boolean(memberFilter || taskFilter || weekFilter);
  const awaitingDecision = project.status === 'submitted';
  const canEditEntries = project.status === 'submitted' && canDecide && !isParticipant;
  const hasFilters = Boolean(memberFilter || taskFilter || weekFilter || groupBy !== 'none');

  function handleMutationSuccess(
    mode: 'add' | 'edit' | 'delete',
    message: string,
    result: ProjectReviewEntryResult,
  ) {
    if (memberFilter || taskFilter || weekFilter) {
      // filteredTotals và việc bản ghi còn khớp bộ lọc hay không do server quyết định.
      reload();
    } else if (data?.review) {
      const base = data.review;
      setOverlay((current) => {
        const target = current && current.base === base ? current.review : base;
        return { base, review: applyReviewEntryMutation(target, mode, result) };
      });
    }
    setNotice(message);
  }

  /** Cursor gắn với bộ lọc (dùng lại với bộ lọc khác là 400), nên đổi bộ lọc là về trang 1. */
  function changeFilter(setFilter: (value: string) => void, value: string) {
    setFilter(value);
    setCursorStack([]);
  }

  function clearFilters() {
    if (filtering) setCursorStack([]);
    setMemberFilter('');
    setTaskFilter('');
    setWeekFilter('');
    setGroupBy('none');
  }

  const multiPage = cursorStack.length > 0 || Boolean(pageInfo.hasNext);
  const serverTotals: Record<'member' | 'task' | 'week', Map<string, number>> = {
    member: new Map(totals.byMember.map((item) => [item.userId, item.durationMinutes])),
    task: new Map(totals.byTask.map((item) => [item.taskId, item.durationMinutes])),
    week: new Map(totals.byWeek.map((item) => [item.weekStart, item.durationMinutes])),
  };
  const emptyTitle = filtering ? t('reviewText11') : t('reviewText12');

  /** Tổng nhóm: lấy từ tổng toàn dự án của server; đang lọc thì chỉ tính được trên trang. */
  function groupTotalLabel(key: string, pageMinutes: number): string {
    if (!filtering && groupBy !== 'none') {
      return t('reviewProjectTotal', { time: formatMinutes(serverTotals[groupBy].get(key) ?? 0) });
    }
    return `${multiPage ? t('reviewText13') : t('reviewText14')}: ${formatMinutes(pageMinutes)}`;
  }

  function groupHeadingLabel(key: string): string {
    if (groupBy === 'member') return nameOf(key);
    if (groupBy === 'task') return taskLabel(key || null);
    if (groupBy === 'week') return t('reviewWeekRange', { from: formatDate(key), to: formatDate(addDays(key, 6)) });
    return t('reviewText15');
  }

  const columns: Column<ProjectReviewEntry>[] = [
    {
      key: 'member',
      header: t('reviewText16'),
      render: (entry) => {
        const display = nameOf(entry.userId);
        return (
          <span className="pm-user-cell">
            <Avatar size="sm" shape="circle" name={display} title="" />
            <span className="pm-user-cell__name">{display}</span>
          </span>
        );
      },
    },
    {
      key: 'task',
      header: t('reviewText17'),
      render: (entry) =>
        entry.taskId ? (
          <TaskLink taskId={entry.taskId}>{taskLabel(entry.taskId)}</TaskLink>
        ) : (
          '—'
        ),
    },
    {
      key: 'date',
      header: t('reviewText18'),
      render: (entry) => (
        <span className="dtx-num">
          {formatDate(entry.workDate)}
          <span className="hint"> {t('reviewText19')} {formatDate(entry.weekStart)}</span>
        </span>
      ),
    },
    {
      key: 'duration',
      header: t('reviewText20'),
      align: 'right',
      render: (entry) => {
        const approved = computeEntryApprovedMinutes(entry);
        const delta = computeEntryDeltaMinutes(entry);
        return (
          <div className={entry.deletedAt ? 'pm-entry-deleted' : undefined}>
            <strong className="dtx-num">{formatMinutes(entry.durationMinutes)}</strong>
            {(approved > 0 || entry.deletedAt) && (
              <div className="hint dtx-num">
                {t('reviewText21')} {formatMinutes(approved)} {t('reviewText22')} {formatSignedMinutes(delta)}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'meta',
      header: t('reviewText23'),
      render: (entry) => (
        <div className="pm-entry-meta">
          {entry.note && <span>{entry.note}</span>}
          {entry.original && (
            <div className="pm-entry-original">
              {t('reviewText24')} {taskLabel(entry.original.taskId)} ·{' '}
              <span className="dtx-num">{formatDate(entry.original.workDate)}</span> ·{' '}
              <span className="dtx-num">{formatMinutes(entry.original.durationMinutes)}</span>
            </div>
          )}
          <div className="pm-entry-badges">
            {entry.addedBySm && (
              <Badge size="sm" tone="violet">
                {t('reviewText25')}
              </Badge>
            )}
            {entry.editedBySm && (
              <Badge size="sm" tone="brand">
                {t('reviewText26')}
              </Badge>
            )}
            {entry.approval && (
              <Badge size="sm" tone="ok">
                {t('reviewText27')}
              </Badge>
            )}
            {entry.deletedAt && (
              <Badge size="sm" tone="err">
                {t('reviewText28')}
              </Badge>
            )}
            {entry.billable && (
              <Badge size="sm" tone="neutral">
                {t('reviewText29')}
              </Badge>
            )}
          </div>
        </div>
      ),
    },
    ...(canEditEntries
      ? [
          {
            key: 'actions',
            header: <span className="dtx-sr">{t('reviewText30')}</span>,
            mobileLabel: t('reviewText30'),
            align: 'right' as const,
            render: (entry: ProjectReviewEntry) =>
              entry.deletedAt ? null : (
                <div className="pm-alert-inline-actions" data-entry-actions={entry.id}>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setNotice(null);
                      setEntryModal({ mode: 'edit', entry });
                    }}
                  >
                    <IconPencil aria-hidden="true" />
                    {t('reviewText31')}
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      setNotice(null);
                      setDeleting(entry);
                    }}
                  >
                    <IconTrash aria-hidden="true" />
                    {t('reviewText32')}
                  </Button>
                </div>
              ),
          },
        ]
      : []),
  ];

  const approvalPath = approvalRequestId ? `/approvals/${encodeURIComponent(approvalRequestId)}` : '/approvals';
  const deltaTone = settlement.overBudget ? 'err' : settlement.deltaMinutes > 0 ? 'warn' : 'ok';

  return (
    <div className="pm-page">
      <div className="pm-page-head">
        <div>
          <p className="hint" style={{ margin: '0 0 6px' }}>
            <Link to={`/projects/${encodeURIComponent(project.id)}/tasks`}>{t('reviewText33')}</Link>
          </p>
          <div className="pm-head-badges">
            <Badge tone="brand">{project.key}</Badge>
            <StatusBadge tone={PROJECT_STATUS_TONE[project.status]} dot>
              {PROJECT_STATUS_LABEL[project.status]}
            </StatusBadge>
            {reviewRound > 0 && <Badge tone="neutral">{t('reviewText34')} {reviewRound}</Badge>}
          </div>
          <h1>{t('reviewText35')} {project.name}</h1>
          <p className="hint">
            {awaitingDecision
              ? t('reviewText36')
              : t('reviewText37')}
          </p>
        </div>

        <div className="actions" role="group" aria-label={t('reviewText38')}>
          <Button variant="secondary" size="sm" onClick={reload} disabled={loading}>
            <IconRefresh aria-hidden="true" />
            {t('reviewText39')}
          </Button>
          {canEditEntries && (
            <Button
              size="sm"
              onClick={() => {
                setNotice(null);
                setEntryModal({ mode: 'add' });
              }}
            >
              <IconPlus aria-hidden="true" />
              {t('reviewText40')}
            </Button>
          )}
          {awaitingDecision && (
            <>
              <LinkButton to={approvalPath} variant="secondary" size="sm">
                {approvalRequestId ? t('reviewText41') : t('reviewText42')}
              </LinkButton>
              {pendingApproval.canWithdraw && (
                <ConfirmButton
                  variant="secondary"
                  disabled={withdrawing}
                  confirmLabel={t('approvals:withdrawConfirm')}
                  onConfirm={async () => {
                    setWithdrawing(true);
                    try {
                      await pendingApproval.withdraw();
                      setNotice(t('approvals:withdrawn'));
                      reload();
                    } catch (failure) {
                      setNotice(errorMessage(failure));
                    } finally {
                      setWithdrawing(false);
                    }
                  }}
                >
                  {t('approvals:withdraw')}
                </ConfirmButton>
              )}
            </>
          )}
        </div>
      </div>

      {project.status !== 'submitted' && (
        <ProjectLockBanner
          status={project.status}
          context="review"
          reviewRound={reviewRound}
          statusBeforeArchive={project.statusBeforeArchive}
        />
      )}

      {project.status === 'submitted' && isParticipant && (
        <Alert tone="warn" title={t('reviewText43')}>
          {t('reviewText44')}
        </Alert>
      )}

      {notice && (
        <Alert tone="ok" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}

      <section aria-label={t('reviewText45')} className="pm-page" style={{ gap: 12 }}>
        <div className="pm-kpi-grid">
          <KpiCard
            label={t('reviewText46')}
            badge={
              <Badge tone={settlement.hasBudget ? 'brand' : 'neutral'}>
                {settlement.hasBudget ? t('reviewText47') : t('reviewText48')}
              </Badge>
            }
            value={
              settlement.hasBudget && settlement.budgetMinutes !== null
                ? formatHoursValue(settlement.budgetMinutes)
                : t('reviewText48')
            }
            unit={settlement.hasBudget ? t('reviewText49') : undefined}
            tone={settlement.hasBudget ? 'brand' : 'neutral'}
            viz={
              settlement.hasBudget ? (
                <div className="pm-budget-bar" role="img" aria-label={t('reviewText50')}>
                  {settlement.overBudget ? (
                    <div className="pm-budget-bar__over" />
                  ) : (
                    <>
                      <div className="pm-budget-bar__used" style={{ width: `${settlement.consumedPct}%` }} />
                      <div className="pm-budget-bar__reserved" style={{ width: `${settlement.reservedPct}%` }} />
                      <div className="pm-budget-bar__delta" style={{ width: `${settlement.deltaPct}%` }} />
                    </>
                  )}
                </div>
              ) : undefined
            }
            caption={settlement.hasBudget ? t('reviewText51') : t('reviewText52')}
          />

          <KpiCard
            label={t('reviewText53')}
            value={formatHoursValue(settlement.consumedMinutes)}
            unit={t('reviewText49')}
            tone="brand"
            caption={t('reviewText54')}
          />

          <KpiCard
            label={t('reviewText55')}
            value={formatHoursValue(settlement.reservedMinutes)}
            unit={t('reviewText49')}
            tone={settlement.reservedMinutes > 0 ? 'warn' : 'neutral'}
            caption={t('reviewText56')}
          />

          <KpiCard
            label={t('reviewText57')}
            badge={
              settlement.overBudget ? (
                <Badge tone="err">{t('reviewText58')}</Badge>
              ) : settlement.deltaMinutes < 0 ? (
                <Badge tone="ok">{t('reviewText59')}</Badge>
              ) : undefined
            }
            value={formatSignedHours(settlement.deltaMinutes)}
            unit={t('reviewText49')}
            tone={deltaTone}
            caption={
              settlement.hasBudget
                ? settlement.overBudget
                  ? t('reviewShortfall', { hours: formatHoursValue(settlement.shortfallMinutes) })
                  : t('reviewRemaining', { hours: formatHoursValue(settlement.remainingAfterMinutes ?? 0) })
                : t('reviewText60')
            }
          />
        </div>

        {awaitingDecision && settlement.overBudget && (
          <Alert
            tone="err"
            title={t('reviewText61')}
            action={
              <LinkButton to={approvalPath} variant="secondary" size="sm">
                {t('reviewText62')}
              </LinkButton>
            }
          >
            {t('reviewText63')} {settlement.budgetMinutes !== null ? t('reviewHours', { hours: formatHoursValue(settlement.budgetMinutes) }) : t('reviewText48')} {t('reviewText64')} {formatHoursValue(settlement.consumedMinutes)} {t('reviewText65')}{' '}
            {formatHoursValue(settlement.reservedMinutes)} {t('reviewText66')}{' '}
            {formatSignedHours(settlement.deltaMinutes)} {t('reviewText67')} {formatHoursValue(settlement.shortfallMinutes)} {t('reviewText68')}
          </Alert>
        )}

        {awaitingDecision && settlement.hasBudget && !settlement.overBudget && (
          <Alert
            tone="ok"
            title={t('reviewText69')}
            action={
              <LinkButton to={approvalPath} variant="secondary" size="sm">
                {approvalRequestId ? t('reviewText70') : t('reviewText71')}
              </LinkButton>
            }
          >
            {t('reviewText72')}{' '}
            <strong>{formatHoursValue(settlement.remainingAfterMinutes ?? 0)} {t('reviewText49')}</strong>{t('reviewText73')}
          </Alert>
        )}
      </section>

      <Card>
        <CardHeader
          title={t('reviewText74')}
          action={
            <div className="pm-entry-badges">
              <Badge tone="brand">{t('reviewText75')} {formatMinutes(totals.totalMinutes)}</Badge>
              {filtering && review.filteredTotals && (
                <Badge tone="violet">{t('reviewText76')} {formatMinutes(review.filteredTotals.totalMinutes)}</Badge>
              )}
            </div>
          }
        />
        <CardBody>
          <div className="pm-review-totals-grid">
            <div className="pm-review-totals-card">
              <h3>{t('reviewText1')}</h3>
              {totals.byMember.length === 0 ? (
                <p className="hint" style={{ margin: 0 }}>
                  {t('reviewText77')}
                </p>
              ) : (
                <ul className="pm-review-totals-list">
                  {totals.byMember.map((item) => (
                    <li key={item.userId}>
                      <span>{nameOf(item.userId)}</span>
                      <strong className="dtx-num">{formatMinutes(item.durationMinutes)}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pm-review-totals-card">
              <h3>{t('reviewText2')}</h3>
              {totals.byTask.length === 0 ? (
                <p className="hint" style={{ margin: 0 }}>
                  {t('reviewText77')}
                </p>
              ) : (
                <ul className="pm-review-totals-list">
                  {totals.byTask.map((item) => (
                    <li key={item.taskId || 'none'}>
                      <span>{taskLabel(item.taskId || null)}</span>
                      <strong className="dtx-num">{formatMinutes(item.durationMinutes)}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pm-review-totals-card">
              <h3>{t('reviewText3')}</h3>
              {totals.byWeek.length === 0 ? (
                <p className="hint" style={{ margin: 0 }}>
                  {t('reviewText77')}
                </p>
              ) : (
                <ul className="pm-review-totals-list">
                  {[...totals.byWeek]
                    .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
                    .map((item) => (
                    <li key={item.weekStart}>
                      <span className="dtx-num">
                        {formatDate(item.weekStart)} – {formatDate(addDays(item.weekStart, 6))}
                      </span>
                      <strong className="dtx-num">{formatMinutes(item.durationMinutes)}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </CardBody>
      </Card>

      <Card>
        <div className="dtx-card__head">
          <h2 className="dtx-card__title" ref={listHeading} tabIndex={-1}>
            {t('reviewText78')}
          </h2>
        </div>
        <div className="pm-toolbar" role="search" aria-label={t('reviewText79')}>
          <div className="pm-toolbar__select">
            <Select
              aria-label={t('reviewText80')}
              items={memberOptions}
              value={memberFilter}
              onValueChange={(next) => changeFilter(setMemberFilter, next ?? '')}
            />
          </div>
          <div className="pm-toolbar__select">
            <Select
              aria-label={t('reviewText81')}
              items={taskFilterOptions}
              value={taskFilter}
              onValueChange={(next) => changeFilter(setTaskFilter, next ?? '')}
            />
          </div>
          <div className="pm-toolbar__select">
            <Select
              aria-label={t('reviewText82')}
              items={weekFilterOptions}
              value={weekFilter}
              onValueChange={(next) => changeFilter(setWeekFilter, next ?? '')}
            />
          </div>
          <div className="pm-toolbar__select">
            <Select
              aria-label={t('reviewText83')}
              items={groupOptions}
              value={groupBy}
              onValueChange={(next) => setGroupBy((next ?? 'none') as ReviewGroupBy)}
            />
          </div>
          {hasFilters && (
            <div className="pm-toolbar__actions">
              <Button variant="ghost" onClick={clearFilters}>
                {t('reviewText84')}
              </Button>
            </div>
          )}
        </div>

        {groupBy === 'none' ? (
          <DataTable
            caption={t('reviewText85')}
            loading={loading && entries.length === 0}
            loadingRows={5}
            rows={entries}
            rowKey={(entry) => entry.id}
            empty={
              <EmptyState
                icon={<IconClock />}
                title={emptyTitle}
                action={
                  hasFilters ? (
                    <Button variant="secondary" size="sm" onClick={clearFilters}>
                      {t('reviewText84')}
                    </Button>
                  ) : undefined
                }
              >
                {hasFilters
                  ? t('reviewText86')
                  : t('reviewText87')}
              </EmptyState>
            }
            columns={columns}
          />
        ) : groupedEntries.length === 0 ? (
          <div className="pm-alert-wrap">
            <EmptyState
              icon={<IconClock />}
              title={emptyTitle}
              action={
                hasFilters ? (
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    {t('reviewText84')}
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="pm-review-groups">
            {groupedEntries.map((group) => (
              <section key={group.key || 'ungrouped'} className="pm-review-group">
                <div className="pm-review-group-head">
                  <h3>{groupHeadingLabel(group.key)}</h3>
                  <div className="pm-entry-badges">
                    <Badge size="sm" tone="neutral">
                      {group.entries.length} {t('reviewText88')}{multiPage && t('reviewOnPage')}
                    </Badge>
                    <Badge size="sm" tone="brand">
                      {groupTotalLabel(group.key, group.totalMinutes)}
                    </Badge>
                    {group.deltaMinutes !== 0 && (
                      <Badge size="sm" tone={group.deltaMinutes > 0 ? 'warn' : 'ok'}>
                        {multiPage ? t('reviewText90') : t('reviewText91')}: {formatSignedMinutes(group.deltaMinutes)}
                      </Badge>
                    )}
                  </div>
                </div>
                <DataTable
                  caption={t('reviewGroupCaption', { name: groupHeadingLabel(group.key) })}
                  rows={group.entries}
                  rowKey={(entry) => entry.id}
                  columns={columns}
                />
              </section>
            ))}
          </div>
        )}

        {(entries.length > 0 || cursorStack.length > 0) && (
          <div className="pm-card-foot">
            <CursorPagination
              hasPrev={cursorStack.length > 0}
              hasNext={Boolean(pageInfo.hasNext && pageInfo.nextCursor)}
              loading={loading}
              pageLabel={`Trang ${cursorStack.length + 1}`}
              summary={t('reviewCount', { count: entries.length })}
              onPrev={() => setCursorStack((stack) => stack.slice(0, -1))}
              onNext={() => {
                const next = pageInfo.nextCursor;
                if (next) setCursorStack((stack) => [...stack, next]);
              }}
            />
          </div>
        )}
      </Card>

      {entryModal && (
        <ReviewEntryDialog
          project={project}
          reviewRound={reviewRound}
          mode={entryModal.mode}
          entry={entryModal.mode === 'edit' ? entryModal.entry : undefined}
          tasks={tasks.items}
          tasksCursor={tasks.cursor}
          tasksLoading={tasks.loading}
          onLoadMoreTasks={tasks.loadMore}
          taskLabel={taskLabel}
          onClose={() => setEntryModal(null)}
          onRefresh={() => {
            setEntryModal(null);
            reload();
          }}
          onSaved={(msg, result) => {
            setEntryModal(null);
            handleMutationSuccess(entryModal.mode, msg, result);
          }}
        />
      )}

      {deleting && (
        <DeleteReviewEntryDialog
          project={project}
          reviewRound={reviewRound}
          entry={deleting}
          ownerName={nameOf(deleting.userId)}
          taskName={taskLabel(deleting.taskId)}
          onClose={() => setDeleting(null)}
          onRefresh={() => {
            setDeleting(null);
            reload();
          }}
          onDeleted={(result) => {
            const shown =
              groupBy === 'none' ? entries : groupedEntries.flatMap((group) => group.entries);
            const after = shown.slice(shown.findIndex((item) => item.id === deleting.id) + 1);
            setFocusAfterDelete({ nextId: after.find((item) => !item.deletedAt)?.id ?? null });
            setDeleting(null);
            handleMutationSuccess(
              'delete',
              t('reviewText92'),
              result,
            );
          }}
        />
      )}
    </div>
  );
}

function ReviewEntryDialog({
  project,
  reviewRound,
  mode,
  entry,
  tasks,
  tasksCursor,
  tasksLoading,
  onLoadMoreTasks,
  taskLabel,
  onClose,
  onRefresh,
  onSaved,
}: {
  project: Project;
  reviewRound: number;
  mode: 'add' | 'edit';
  entry?: ProjectReviewEntry;
  tasks: Task[];
  tasksCursor: string | null;
  tasksLoading: boolean;
  onLoadMoreTasks: () => void;
  taskLabel: (id: string | null) => string;
  onClose: () => void;
  onRefresh: () => void;
  onSaved: (message: string, result: ProjectReviewEntryResult) => void;
}) {
  const { t } = useTranslation('projects');
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const todayDate = today();

  const [form, setForm] = useState<ReviewEntryFormState>(() =>
    mode === 'edit' && entry
      ? {
          taskId: entry.taskId ?? '',
          workDate: entry.workDate,
          hours: String(entry.durationMinutes / 60),
          note: entry.note ?? '',
          billable: entry.billable,
        }
      : {
          taskId: '',
          workDate: '',
          hours: '',
          note: '',
          billable: false,
        },
  );
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const saving = useRef(false);
  const idem = useIdempotencyKey();
  // Chữ ký của nội dung người dùng nhập; version/reviewRound không tính để thử lại vẫn cùng một key.
  const addSignature = useRef('');

  const errors: ReviewEntryFormErrors = validateReviewEntryForm(form, todayDate);

  const taskOptions = useMemo<SelectOption[]>(() => {
    const items = tasks.map((t) => ({ value: t.id, label: `${t.key} · ${t.title}` }));
    if (entry?.taskId && !tasks.some((t) => t.id === entry.taskId)) {
      items.unshift({ value: entry.taskId, label: taskLabel(entry.taskId) });
    }
    return items;
  }, [tasks, entry?.taskId, taskLabel]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    setSubmitted(true);
    setSubmitError(null);
    if (Object.keys(errors).length > 0) return;

    saving.current = true;
    setBusy(true);
    const durationMinutes = Math.round(Number(form.hours) * 60);
    try {
      if (mode === 'add') {
        const input = {
          taskId: form.taskId,
          workDate: form.workDate,
          durationMinutes,
          ...(form.note.trim() && { note: form.note.trim() }),
          billable: form.billable,
        };
        const signature = JSON.stringify(input);
        if (addSignature.current !== signature) {
          idem.renew();
          addSignature.current = signature;
        }
        const result = await resource.addProjectReviewEntry(
          project.id,
          { reviewRound, version: project.version ?? 1, ...input },
          idem.key(),
        );
        idem.renew();
        onSaved(t('reviewText93'), result);
      } else if (entry) {
        const result = await resource.updateProjectReviewEntry(project.id, entry.id, {
          reviewRound,
          version: entry.version,
          taskId: form.taskId,
          workDate: form.workDate,
          durationMinutes,
          note: form.note.trim(),
          billable: form.billable,
        });
        onSaved(t('reviewText94'), result);
      }
    } catch (failure) {
      idem.onError(failure);
      setSubmitError(failure);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={mode === 'add' ? t('reviewText95') : t('reviewText96')}
      description={t('reviewText97')}
    >
      <form
        noValidate
        className="pm-dialog-form"
        aria-label={mode === 'add' ? t('reviewText95') : t('reviewText96')}
        onSubmit={(e) => void submit(e)}
      >
        {Boolean(submitError) &&
          (isStaleReviewError(submitError) ? (
            <Alert
              tone="err"
              title={t('reviewText98')}
              action={
                <Button type="button" variant="secondary" size="sm" onClick={onRefresh}>
                  {t('reviewText99')}
                </Button>
              }
            >
              {errorMessage(submitError)} {t('reviewText100')}
            </Alert>
          ) : (
            <Alert tone="err">{errorMessage(submitError)}</Alert>
          ))}

        <Field label={t('reviewText101')} error={submitted ? errors.taskId : undefined}>
          <Select
            aria-label={t('reviewText17')}
            placeholder={t('reviewText102')}
            items={taskOptions}
            value={form.taskId || null}
            onValueChange={(next) => setForm((c) => ({ ...c, taskId: next ?? '' }))}
          />
        </Field>
        {tasksCursor && (
          <div>
            <Button type="button" variant="ghost" size="sm" disabled={tasksLoading} onClick={onLoadMoreTasks}>
              {tasksLoading ? t('reviewText103') : t('reviewText104')}
            </Button>
          </div>
        )}

        <div className="pm-form-grid">
          <Field label={t('reviewText105')} error={submitted ? errors.workDate : undefined}>
            <DatePicker
              aria-label={t('reviewText106')}
              value={form.workDate || null}
              max={todayDate}
              onValueChange={(next) => setForm((c) => ({ ...c, workDate: next ?? '' }))}
              onOutOfRange={(next) => setForm((c) => ({ ...c, workDate: next }))}
            />
          </Field>

          <Field
            label={t('reviewText107')}
            description={t('reviewText108')}
            error={submitted ? errors.hours : undefined}
          >
            <Input
              aria-label={t('reviewText109')}
              type="number"
              min={0.25}
              max={24}
              step={0.25}
              placeholder={t('reviewText110')}
              value={form.hours}
              onChange={(e) => setForm((c) => ({ ...c, hours: e.target.value }))}
            />
          </Field>
        </div>

        <Field label={t('reviewText111')} error={submitted ? errors.note : undefined}>
          <Input
            aria-label={t('reviewText111')}
            maxLength={500}
            placeholder={t('reviewText112')}
            value={form.note}
            onChange={(e) => setForm((c) => ({ ...c, note: e.target.value }))}
          />
        </Field>

        <label className="pm-checkbox-row">
          <input
            type="checkbox"
            checked={form.billable}
            onChange={(e) => setForm((c) => ({ ...c, billable: e.target.checked }))}
          />
          <span>{t('reviewText29')}</span>
        </label>

        <div className="dtx-dialog__foot">
          <Button variant="ghost" size="sm" disabled={busy} onClick={onClose}>
            {t('reviewText113')}
          </Button>
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? t('reviewText114') : t('reviewText115')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function DeleteReviewEntryDialog({
  project,
  reviewRound,
  entry,
  ownerName,
  taskName,
  onClose,
  onRefresh,
  onDeleted,
}: {
  project: Project;
  reviewRound: number;
  entry: ProjectReviewEntry;
  ownerName: string;
  taskName: string;
  onClose: () => void;
  onRefresh: () => void;
  onDeleted: (result: ProjectReviewEntryResult) => void;
}) {
  const { t } = useTranslation('projects');
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const deletingRef = useRef(false);

  const approvedMinutes = computeEntryApprovedMinutes(entry);

  async function confirmDelete() {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await resource.deleteProjectReviewEntry(project.id, entry.id, {
        version: entry.version,
        reviewRound,
      });
      onDeleted(result);
    } catch (failure) {
      setError(failure);
    } finally {
      deletingRef.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={t('reviewText116')}
      description={t('reviewText117')}
      footer={
        <>
          <Button variant="ghost" size="sm" disabled={busy} onClick={onClose}>
            {t('reviewText113')}
          </Button>
          <Button variant="danger" size="sm" disabled={busy} onClick={() => void confirmDelete()}>
            {busy ? t('reviewText118') : t('reviewText119')}
          </Button>
        </>
      }
    >
      <div className="pm-dialog-form">
        {Boolean(error) &&
          (isStaleReviewError(error) ? (
            <Alert
              tone="err"
              title={t('reviewText98')}
              action={
                <Button type="button" variant="secondary" size="sm" onClick={onRefresh}>
                  {t('reviewText99')}
                </Button>
              }
            >
              {errorMessage(error)} {t('reviewText100')}
            </Alert>
          ) : (
            <Alert tone="err">{errorMessage(error)}</Alert>
          ))}
        <p style={{ margin: 0 }}>
          {t('reviewText120')} <strong>{ownerName}</strong>
        </p>
        <p style={{ margin: 0 }}>
          {t('reviewText121')} <strong>{taskName}</strong> {t('reviewText122')} <strong>{formatDate(entry.workDate)}</strong> {t('reviewText123')}{' '}
          <strong>{formatMinutes(entry.durationMinutes)}</strong>
        </p>
        {approvedMinutes > 0 && (
          <Alert tone="warn">
            {t('reviewText124')} {formatMinutes(approvedMinutes)}{t('reviewText125')}{' '}
            {formatMinutes(approvedMinutes)}.
          </Alert>
        )}
      </div>
    </Dialog>
  );
}
