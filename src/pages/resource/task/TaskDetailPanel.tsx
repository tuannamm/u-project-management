import { useCallback, useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../../api/apiClient';
import { typesApi, type FieldDefinition, type FieldValue } from '../../../api/typesApi';
import { approvalApi, type ApprovalRequest } from '../../../api/approvalApi';
import { resourceApi, type Project, type Task, type TaskPriority, type TaskStatus } from '../../../api/resourceApi';
import { cx } from '../../../components/cx';
import { Alert } from '../../../components/kit/Alert';
import { Avatar } from '../../../components/kit/Avatar';
import { Badge } from '../../../components/kit/Badge';
import { Button } from '../../../components/kit/Button';
import { DatePicker } from '../../../components/kit/DatePicker';
import { Field, Input, Textarea } from '../../../components/kit/Field';
import { IconAlertTriangle, IconMoreHorizontal, IconPencil, IconTrash } from '../../../components/kit/icons';
import { Menu, type MenuEntry } from '../../../components/kit/Menu';
import { Dialog } from '../../../components/kit/Overlays';
import { Select, type SelectOption } from '../../../components/kit/Select';
import { Skeleton, SkeletonText } from '../../../components/kit/Skeleton';
import { LinkButton } from '../../../components/resource/LinkButton';
import { PRIORITIES, PRIORITY_LABEL, PRIORITY_TONE, TASK_STATUS_LABEL } from '../../../components/resource/labels';
import { ProjectLockBanner } from '../../../components/resource/ProjectLockBanner';
import { StatusBadge, TASK_TONE } from '../../../components/resource/StatusBadge';
import { resourceErrorMessage } from '../../../components/resource/resourceError';
import { TypeBadge } from '../../../components/resource/TypeBadge';
import { assignRules, canEditTask, nextStatuses } from '../../../components/resource/taskRules';
import { notifyTaskMutated } from '../../../components/resource/taskDrawerState';
import { useLoad } from '../../../hooks/useLoad';
import { useMeId } from '../../../hooks/useMe';
import { useUserNames } from '../../../hooks/useUserNames';
import { canManageProject } from '../../../lib/projectPolicy';
import { formatMinutes } from '../../../lib/week';
import { usePermissions } from '../../../permissions/PermissionsProvider';
import { isTaskOverdue } from './attachmentFormat';
import { parseTaskLabels, validateTaskForm } from './taskValidation';
import { CustomFieldInput } from './CustomFieldInput';
import { TaskAttachments } from './TaskAttachments';
import { TaskComments } from './TaskComments';
import { formatTaskDate, formatTaskDateTime } from './taskDate';
import { serverFieldErrors, validateFields, type FieldValues } from './customFields';
import '../project/resource-pages.css';
import './task-detail.css';

const TRANSITION_BUTTON_LABEL: Record<TaskStatus, string> = {
  todo: 'transitionTodo',
  in_progress: 'transitionProgress',
  in_review: 'transitionReview',
  done: 'transitionDone',
};

export type TaskDetailPanelProps = {
  taskId: string;
  mode?: 'page' | 'drawer';
  onLoaded?: (loaded: { project: Project; task: Task } | null) => void;
  onDeleted?: (projectId: string) => void;
};

/** Chi tiết công việc: dùng chung cho trang `/tasks/:taskId` và drawer `?task=`. */
export function TaskDetailPanel({ taskId, mode = 'page', onLoaded, onDeleted }: TaskDetailPanelProps) {
  const { t } = useTranslation('tasks');
  const { api, can } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const approvals = useMemo(() => approvalApi(api), [api]);
  const meId = useMeId();
  const descHeadingId = useId();
  const customHeadingId = useId();

  const [editing, setEditing] = useState(false);
  const [reviewConfirmOpen, setReviewConfirmOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [approval, setApproval] = useState<ApprovalRequest | null>(null);

  const loadAll = useCallback(async () => {
    const task = await resource.getTask(taskId);
    const [project, members, types] = await Promise.all([
      resource.getProject(task.projectId),
      resource.listMembers(task.projectId),
      task.schemaVersion != null ? typesApi(api, 'task').list().catch(() => null) : Promise.resolve(null),
    ]);
    return { task, project, members: members.items, currentType: types?.items.find((type) => type.id === task.type?.id) };
  }, [resource, taskId, api]);
  const { data, error, reload } = useLoad(loadAll);

  useEffect(() => {
    onLoaded?.(data ? { project: data.project, task: data.task } : null);
  }, [data, onLoaded]);

  // Tải thông tin yêu cầu phê duyệt liên quan khi công việc đang chờ duyệt hoặc đã qua bước duyệt.
  useEffect(() => {
    const currentTask = data?.task;
    if (!currentTask || (currentTask.status !== 'in_review' && !currentTask.reviewedBy && !currentTask.reviewedAt)) {
      setApproval(null);
      return undefined;
    }

    let active = true;
    const params = { subjectType: 'task', projectId: currentTask.projectId, limit: 50 };
    const fetchCandidates = can('approvals:read-all')
      ? approvals.listAll(params).then((page) => page.items)
      : Promise.all([
          approvals.listInbox(params).then((page) => page.items).catch(() => [] as ApprovalRequest[]),
          approvals.listMine(params).then((page) => page.items).catch(() => [] as ApprovalRequest[]),
        ]).then(([inbox, mine]) => [...inbox, ...mine]);

    fetchCandidates
      .then((items) => {
        if (!active) return;
        const matching = items.filter(
          (item) => item.subject.type === 'task' && item.subject.id === currentTask.id,
        );
        if (matching.length === 0) {
          setApproval(null);
          return;
        }
        matching.sort((a, b) => {
          if (currentTask.status === 'in_review') {
            if (a.status === 'pending' && b.status !== 'pending') return -1;
            if (b.status === 'pending' && a.status !== 'pending') return 1;
          }
          return b.createdAt.localeCompare(a.createdAt);
        });
        setApproval(matching[0]);
      })
      .catch(() => {
        if (active) setApproval(null);
      });

    return () => {
      active = false;
    };
  }, [data?.task, approvals, can]);

  const customUserIds = useMemo(
    () =>
      (data?.task.fields ?? [])
        .filter((f) => f.type === 'user')
        .map((f) => data?.task.customFields?.[f.key])
        .filter((v): v is string => typeof v === 'string' && v.length > 0),
    [data?.task.fields, data?.task.customFields],
  );

  const nameOf = useUserNames([
    data?.task.assigneeId,
    data?.task.reporterId,
    data?.task.reviewedBy,
    approval?.decision?.by,
    ...(approval?.approvers ?? []),
    ...(data?.members.map((m) => m.userId) ?? []),
    ...customUserIds,
  ]);

  const wrapClass = mode === 'drawer' ? 'pm-task-panel pm-task-panel--drawer' : 'pm-page pm-task-page';

  if (error) {
    return (
      <div className={wrapClass}>
        <Alert
          tone="err"
          title={t('taskError')}
          action={
            <div className="pm-alert-inline-actions">
              <Button variant="secondary" size="sm" onClick={reload}>
                {t('retry')}
              </Button>
              {mode === 'page' && (
                <LinkButton to="/my-tasks" variant="ghost" size="sm">
                  {t('myTasks')}
                </LinkButton>
              )}
            </div>
          }
        >
          {error}
        </Alert>
      </div>
    );
  }

  if (!data) {
    const skeletonBody = (
      <>
        <Skeleton width={140} height={18} />
        <Skeleton width="60%" height={28} />
        <div className="pm-task-meta">
          <SkeletonText lines={4} />
        </div>
        <div className="pm-task-section">
          <SkeletonText lines={4} />
        </div>
      </>
    );
    return (
      <div className={wrapClass} aria-busy="true" aria-label={t('loadingTask')}>
        {mode === 'page' ? <div className="pm-task-sheet">{skeletonBody}</div> : skeletonBody}
      </div>
    );
  }

  const { task, project, members } = data;
  const isManager = canManageProject(can, project);
  const locked = project.status !== 'active';
  const mayEdit = !locked && canEditTask(task, meId, isManager);
  const canDelete = isManager && !locked;
  const hasHeaderActions = mayEdit || canDelete;
  const assign = assignRules(task, meId, isManager);
  const allowedNext = mayEdit ? nextStatuses(task.status) : [];
  const overdue = isTaskOverdue(task.dueDate, task.status);
  const sortedFields = (task.fields ?? []).slice().sort((a, b) => a.order - b.order);

  const assigneeOptions: SelectOption[] = [
    { value: '', label: t('unassigned') },
    ...members.map((m) => ({ value: m.userId, label: nameOf(m.userId) })),
  ];

  const overflowItems: MenuEntry[] = canDelete
    ? [
        {
          label: t('delete'),
          icon: <IconTrash aria-hidden="true" />,
          danger: true,
          disabled: busyAction,
          onSelect: () => setDeleteConfirmOpen(true),
        },
      ]
    : [];

  async function run(action: () => Promise<unknown>, successNotice?: string, after?: () => void) {
    setActionError(null);
    setNotice(null);
    setBusyAction(true);
    try {
      await action();
      notifyTaskMutated(task.id);
      if (after) {
        after();
      } else {
        if (successNotice) setNotice(successNotice);
        reload();
      }
    } catch (failure) {
      setActionError(resourceErrorMessage(failure));
    } finally {
      setBusyAction(false);
    }
  }

  const reviewerId = task.reviewedBy ?? approval?.decision?.by;
  const reviewedAt = task.reviewedAt ?? approval?.decision?.at;
  const reviewNote = task.reviewNote ?? approval?.decision?.note;

  function renderCustomValue(field: FieldDefinition, raw: FieldValue | undefined): ReactNode {
    if (raw === undefined || raw === null || raw === '' || (Array.isArray(raw) && raw.length === 0)) {
      return <span className="pm-task-empty-val">—</span>;
    }
    const current = data?.currentType?.fields?.find((item) => item.key === field.key);
    const optionLabel = (value: string) => {
      const option = field.options.find((item) => item.value === value);
      const now = current?.options.find((item) => item.value === value);
      const inactive = option && (!option.active || (now && !now.active));
      return `${option?.label ?? value}${inactive ? ` ${t('customInactive')}` : ''}`;
    };
    if (Array.isArray(raw)) return raw.map(optionLabel).join(', ');
    if (field.type === 'select') return optionLabel(String(raw));
    if (field.type === 'user') return nameOf(String(raw));
    if (typeof raw === 'boolean') return t(raw ? 'customYes' : 'customNo');
    if (field.type === 'date') return <span className="dtx-num">{formatTaskDate(String(raw))}</span>;
    if (field.type === 'datetime') return <span className="dtx-num">{formatTaskDateTime(String(raw))}</span>;
    if (field.type === 'url') {
      const href = String(raw);
      return /^https?:\/\//i.test(href) ? (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {href}
        </a>
      ) : (
        href
      );
    }
    if (field.type === 'email') {
      const address = String(raw);
      return <a href={`mailto:${address}`}>{address}</a>;
    }
    if (field.type === 'textarea') return <span className="pm-task-desc">{String(raw)}</span>;
    return String(raw);
  }

  const headerActions = hasHeaderActions && (
    <div className="pm-task-head__actions">
      {mayEdit && (
        <Button size="sm" variant="secondary" disabled={busyAction} onClick={() => setEditing(true)}>
          <IconPencil size={14} aria-hidden="true" />
          <span>{t('edit')}</span>
        </Button>
      )}
      {overflowItems.length > 0 && (
        <Menu
          align="end"
          items={overflowItems}
          trigger={
            <Button size="sm" variant="ghost" icon aria-label={t('moreActions')}>
              <IconMoreHorizontal size={16} />
            </Button>
          }
        />
      )}
    </div>
  );

  const content = (
    <>
      {mode === 'page' ? (
        <header className="pm-task-head">
          <div className="pm-task-head__title">
            <div className="pm-task-head__key">
              <Badge tone="brand" size="sm">
                {task.key}
              </Badge>
            </div>
            <h1>{task.title}</h1>
          </div>
          {headerActions}
        </header>
      ) : (
        hasHeaderActions && (
          <div className="pm-task-head pm-task-head--drawer">
            <span className="pm-task-section__title">{t('details')}</span>
            {headerActions}
          </div>
        )
      )}

      {locked && (
        <ProjectLockBanner status={project.status} context="task" reviewRound={project.reviewRound} />
      )}
      {notice && (
        <Alert tone="ok" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}
      {actionError && (
        <Alert tone="err" onClose={() => setActionError(null)}>
          {actionError}
        </Alert>
      )}

      {task.status === 'in_review' && (
        <Alert
          tone="warn"
          title={t('pendingApproval')}
          action={
            <div className="pm-alert-inline-actions">
              {approval ? (
                <LinkButton to={`/approvals/${encodeURIComponent(approval.id)}`} variant="secondary" size="sm">
                  {t('openApproval')}
                </LinkButton>
              ) : (
                <LinkButton to="/approvals" variant="secondary" size="sm">
                  {t('goToApprovals')}
                </LinkButton>
              )}
              <Button variant="ghost" size="sm" onClick={reload}>
                {t('checkAgain')}
              </Button>
            </div>
          }
        >
          <div>{t('pendingExplanation')}</div>
          {approval?.approvers?.length ? (
            <div className="pm-review-meta">
              <span>{t('reviewer', { name: approval.approvers.map((id) => nameOf(id)).join(', ') })}</span>
            </div>
          ) : null}
        </Alert>
      )}

      {task.status === 'done' && (reviewerId || reviewedAt || approval) && (
        <Alert
          tone="ok"
          title={t('reviewComplete')}
          action={
            approval ? (
              <LinkButton to={`/approvals/${encodeURIComponent(approval.id)}`} variant="secondary" size="sm">
                {t('viewApproval')}
              </LinkButton>
            ) : undefined
          }
        >
          <div className="pm-review-meta">
            {reviewerId && <span>{t('reviewer', { name: nameOf(reviewerId) })}</span>}
            {reviewedAt && <span>{t('timeLabel', { time: formatTaskDateTime(reviewedAt) })}</span>}
            {reviewNote && <span>{t('noteLabel', { note: reviewNote })}</span>}
          </div>
        </Alert>
      )}

      {task.status === 'in_progress' && (reviewerId || reviewedAt || reviewNote) && (
        <Alert
          tone="err"
          title={t('reviewRejected')}
          action={
            approval ? (
              <LinkButton to={`/approvals/${encodeURIComponent(approval.id)}`} variant="secondary" size="sm">
                {t('viewApproval')}
              </LinkButton>
            ) : undefined
          }
        >
          <div className="pm-review-meta">
            {reviewerId && <span>{t('rejectedBy', { name: nameOf(reviewerId) })}</span>}
            {reviewedAt && <span>{t('timeLabel', { time: formatTaskDateTime(reviewedAt) })}</span>}
            {reviewNote && <span>{t('reasonLabel', { reason: reviewNote })}</span>}
          </div>
        </Alert>
      )}

      <div className="pm-task-meta">
        <dl className="pm-task-meta__grid">
          <div className="pm-task-meta__item">
            <dt>{t('status')}</dt>
            <dd>
              <StatusBadge tone={TASK_TONE[task.status]} dot>
                {TASK_STATUS_LABEL[task.status]}
              </StatusBadge>
            </dd>
          </div>
          <div className="pm-task-meta__item">
            <dt>{t('priority')}</dt>
            <dd>
              <StatusBadge tone={PRIORITY_TONE[task.priority]}>
                {PRIORITY_LABEL[task.priority]}
              </StatusBadge>
            </dd>
          </div>
          <div className="pm-task-meta__item">
            <dt>{t('type')}</dt>
            <dd>
              <TypeBadge type={task.type} />
            </dd>
          </div>
          <div className="pm-task-meta__item">
            <dt>{t('project')}</dt>
            <dd>
              <Link className="pm-task-meta__link" to={`/projects/${project.id}/tasks`}>
                {project.key} · {project.name}
              </Link>
            </dd>
          </div>
          <div className="pm-task-meta__item">
            <dt>{t('assignee')}</dt>
            <dd role="group" aria-label={t('assignTask')}>
              {!locked && assign.pickAny ? (
                <div className="pm-task-meta__select">
                  <Select
                    size="sm"
                    aria-label={t('assignTo')}
                    searchable={members.length > 6}
                    searchPlaceholder={t('searchMembers')}
                    items={assigneeOptions}
                    value={task.assigneeId ?? ''}
                    disabled={busyAction}
                    onValueChange={(next) =>
                      void run(
                        () => resource.assign(task.id, next || null),
                        t(next ? 'assigneeUpdated' : 'assigneeRemoved'),
                      )
                    }
                  />
                </div>
              ) : (
                <>
                  <div className="pm-user-cell">
                    {task.assigneeId ? (
                      <>
                        <Avatar size="sm" shape="circle" name={nameOf(task.assigneeId)} title="" />
                        <span className="pm-user-cell__name">{nameOf(task.assigneeId)}</span>
                      </>
                    ) : (
                      <span className="hint">{t('unassigned')}</span>
                    )}
                  </div>
                  {!locked && assign.canSelfAssign && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busyAction}
                      onClick={() =>
                        void run(() => resource.assign(task.id, meId ?? null), t('selfAssigned'))
                      }
                    >
                      {t('claim')}
                    </Button>
                  )}
                  {!locked && assign.canUnassignSelf && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busyAction}
                      onClick={() => void run(() => resource.assign(task.id, null), t('selfUnassigned'))}
                    >
                      {t('unclaim')}
                    </Button>
                  )}
                </>
              )}
            </dd>
          </div>
          <div className="pm-task-meta__item">
            <dt>{t('dueDate')}</dt>
            <dd>
              <span className={cx('dtx-num', overdue && 'pm-task-due--overdue')}>
                {formatTaskDate(task.dueDate)}
              </span>
              {overdue && (
                <Badge tone="err" size="sm" icon={<IconAlertTriangle size={12} />}>
                  {t('overdue')}
                </Badge>
              )}
            </dd>
          </div>
          <div className="pm-task-meta__item">
            <dt>{t('estimateLabel')}</dt>
            <dd className="dtx-num">{task.estimateMinutes ? formatMinutes(task.estimateMinutes) : '—'}</dd>
          </div>
          <div className="pm-task-meta__item">
            <dt>{t('creator')}</dt>
            <dd>
              <span className="pm-user-cell">
                <Avatar size="sm" shape="circle" name={nameOf(task.reporterId)} title="" />
                <span className="pm-user-cell__name">{nameOf(task.reporterId)}</span>
              </span>
            </dd>
          </div>
          <div className="pm-task-meta__item">
            <dt>{t('created')}</dt>
            <dd className="dtx-num pm-task-meta__time">{formatTaskDateTime(task.createdAt)}</dd>
          </div>
          <div className="pm-task-meta__item">
            <dt>{t('updated')}</dt>
            <dd className="dtx-num pm-task-meta__time">{task.updatedAt ? formatTaskDateTime(task.updatedAt) : '—'}</dd>
          </div>
          <div className="pm-task-meta__item pm-task-meta__item--full">
            <dt>{t('labels')}</dt>
            <dd>
              {task.labels.length ? (
                task.labels.map((label) => (
                  <Badge key={label} size="sm" tone="neutral">
                    {label}
                  </Badge>
                ))
              ) : (
                <span className="pm-task-empty-val">—</span>
              )}
            </dd>
          </div>
        </dl>
      </div>

      {allowedNext.length > 0 && (
        <div className="pm-task-status-bar">
          <h2 className="pm-task-section__title">{t('changeStatus')}</h2>
          <div className="actions" role="group" aria-label={t('changeStatus')}>
            {allowedNext.map((next) =>
              next === 'in_review' ? (
                <Button
                  key={next}
                  size="sm"
                  disabled={busyAction}
                  onClick={() => setReviewConfirmOpen(true)}
                >
                  {t(TRANSITION_BUTTON_LABEL[next])}
                </Button>
              ) : (
                <Button
                  key={next}
                  variant="secondary"
                  size="sm"
                  disabled={busyAction}
                  onClick={() =>
                    void run(
                      () => resource.changeStatus(task.id, next, task.version),
                      t('statusChanged', { status: TASK_STATUS_LABEL[next] }),
                    )
                  }
                >
                  {t(TRANSITION_BUTTON_LABEL[next])}
                </Button>
              ),
            )}
          </div>
        </div>
      )}

      <section className="pm-task-section" aria-labelledby={descHeadingId}>
        <h2 id={descHeadingId} className="pm-task-section__title">
          {t('taskDescription')}
        </h2>
        {task.description?.trim() ? (
          <p className="pm-task-desc">{task.description}</p>
        ) : (
          <p className="pm-task-empty">{t('noDescription')}</p>
        )}
      </section>

      {sortedFields.length > 0 && (
        <section
          className="pm-task-section"
          aria-labelledby={customHeadingId}
          data-schema-version={task.schemaVersion ?? undefined}
        >
          <h2 id={customHeadingId} className="pm-task-section__title">
            {t('customTitle')}
          </h2>
          <dl className="pm-task-fields-grid">
            {sortedFields.map((field) => {
              const current = data.currentType?.fields?.find((item) => item.key === field.key);
              const inactive = !field.active || (current && !current.active);
              const raw = task.customFields?.[field.key];
              return (
                <div
                  key={field.key}
                  className={cx('pm-task-field-item', field.type === 'textarea' && 'pm-task-field-item--wide')}
                >
                  <dt>
                    {field.label}
                    {inactive ? ` ${t('customInactive')}` : ''}
                  </dt>
                  <dd>{renderCustomValue(field, raw)}</dd>
                </div>
              );
            })}
          </dl>
        </section>
      )}

      <TaskAttachments taskId={task.id} mayEdit={mayEdit} isManager={canDelete} meId={meId} />

      <TaskComments taskId={task.id} />
    </>
  );

  return (
    <div className={wrapClass}>
      {mode === 'page' ? <div className="pm-task-sheet">{content}</div> : content}

      <Dialog
        open={reviewConfirmOpen}
        onOpenChange={setReviewConfirmOpen}
        title={t('requestReview')}
        description={t('reviewExplanation')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setReviewConfirmOpen(false)}>
              {t('cancel')}
            </Button>
            <Button
              size="sm"
              disabled={busyAction}
              onClick={() => {
                setReviewConfirmOpen(false);
                void run(
                  () => resource.changeStatus(task.id, 'in_review', task.version),
                  t('reviewRequested'),
                );
              }}
            >
              {t('confirmReview')}
            </Button>
          </>
        }
      />

      <Dialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        title={t('deleteConfirmTitle')}
        description={t('deleteConfirmDescription', { key: task.key, title: task.title })}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setDeleteConfirmOpen(false)}>
              {t('cancel')}
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={busyAction}
              onClick={() => {
                setDeleteConfirmOpen(false);
                void run(
                  () => resource.deleteTask(task.id),
                  undefined,
                  () => onDeleted?.(project.id),
                );
              }}
            >
              {t('delete')}
            </Button>
          </>
        }
      />

      {editing && (
        <EditTaskDialog
          task={task}
          currentFields={data.currentType?.fields}
          participants={Array.from(new Set([project.managerId, ...members.map((m) => m.userId)])).map((id) => ({ value: id, label: nameOf(id) }))}
          onConflict={() => { setEditing(false); setActionError(t('customConflict')); reload(); }}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            setNotice(t('saved'));
            notifyTaskMutated(task.id);
            reload();
          }}
        />
      )}
    </div>
  );
}

function EditTaskDialog({
  task,
  currentFields,
  participants,
  onConflict,
  onSaved,
  onClose,
}: {
  task: Task;
  currentFields?: FieldDefinition[];
  participants: SelectOption[];
  onConflict: () => void;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('tasks');
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [form, setForm] = useState({
    title: task.title,
    description: task.description ?? '',
    priority: task.priority as TaskPriority,
    dueDate: task.dueDate ?? '',
    estimate: task.estimateMinutes ? String(task.estimateMinutes) : '',
    labels: task.labels.join(', '),
  });
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customValues, setCustomValues] = useState<FieldValues>(task.customFields ?? {});
  const [customErrors, setCustomErrors] = useState<Record<string, string>>({});

  const errors = validateTaskForm({
    title: form.title,
    description: form.description,
    estimate: form.estimate,
    labels: form.labels,
  });

  const priorityOptions = (PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] })) as SelectOption[]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    const fields = (task.fields ?? []).filter((field) => field.active);
    const fieldErrors = validateFields(fields, customValues, participants.map((item) => item.value));
    setCustomErrors(fieldErrors);
    if (fieldErrors.$size) setError(t('customTooLarge'));
    if (Object.keys(errors).length > 0 || Object.keys(fieldErrors).length) return;

    setBusy(true);
    try {
      await resource.updateTask(task.id, {
        title: form.title.trim(),
        ...(form.description.trim() && { description: form.description.trim() }),
        priority: form.priority,
        ...(form.dueDate && { dueDate: form.dueDate }),
        ...(form.estimate.trim() && { estimateMinutes: Number(form.estimate) }),
        labels: parseTaskLabels(form.labels),
        ...(task.schemaVersion != null && { schemaVersion: task.schemaVersion, customFields: Object.fromEntries(Object.entries(customValues).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(task.customFields?.[key] ?? null))) }),
        version: task.version,
      });
      onSaved();
    } catch (failure) {
      setError(resourceErrorMessage(failure));
      setCustomErrors(serverFieldErrors(failure));
      if (failure instanceof ApiError && failure.code === 'SCHEMA_VERSION_CONFLICT') onConflict();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t('edit')}
    >
      <form noValidate className="pm-dialog-form" aria-label={t('edit')} onSubmit={submit}>
        {error && <Alert tone="err">{error}</Alert>}

        <Field label={t('titleRequired')} error={submitted ? errors.title : undefined}>
          <Input
            required
            maxLength={200}
            value={form.title}
            onChange={(e) => setForm((c) => ({ ...c, title: e.target.value }))}
          />
        </Field>

        <div className="dtx-field"><span className="dtx-field__label">{t('typeLabel')}</span><TypeBadge type={task.type} /></div>

        {task.schemaVersion != null && (task.fields ?? []).filter((field) => field.active).slice().sort((a, b) => a.order - b.order).map((field) => {
          const current = currentFields?.find((item) => item.key === field.key);
          const displayField = { ...field, label: field.label + (current && !current.active ? ` ${t('customInactive')}` : ''), options: field.options.map((option) => ({ ...option, label: option.label + (option.active && current?.options.some((item) => item.value === option.value && !item.active) ? ` ${t('customInactive')}` : '') })) };
          return <CustomFieldInput key={field.key} field={displayField} value={customValues[field.key]} participants={participants} error={customErrors[field.key] ? t(customErrors[field.key] === 'required' ? 'customRequired' : 'customInvalid') : undefined} onChange={(value) => { setCustomValues((currentValues) => ({ ...currentValues, [field.key]: value })); setCustomErrors((currentErrors) => { const next = { ...currentErrors }; delete next[field.key]; return next; }); }} />;
        })}

        <Field label={t('description')} error={submitted ? errors.description : undefined}>
          <Textarea
            rows={3}
            maxLength={2000}
            value={form.description}
            onChange={(e) => setForm((c) => ({ ...c, description: e.target.value }))}
          />
        </Field>

        <div className="pm-form-grid">
          <Field label={t('priority')}>
            <Select
              aria-label={t('priority')}
              items={priorityOptions}
              value={form.priority}
              onValueChange={(next) => setForm((c) => ({ ...c, priority: (next ?? 'medium') as TaskPriority }))}
            />
          </Field>

          <Field label={t('dueDate')}>
            <DatePicker
              aria-label={t('dueDate')}
              value={form.dueDate || null}
              onValueChange={(next) => setForm((c) => ({ ...c, dueDate: next ?? '' }))}
            />
          </Field>

          <Field label={t('estimate')} error={submitted ? errors.estimate : undefined}>
            <Input
              type="number"
              min={1}
              max={100000}
              value={form.estimate}
              onChange={(e) => setForm((c) => ({ ...c, estimate: e.target.value }))}
            />
          </Field>
        </div>

        <Field label={t('labels')} description={t('labelsHelp')} error={submitted ? errors.labels : undefined}>
          <Input value={form.labels} onChange={(e) => setForm((c) => ({ ...c, labels: e.target.value }))} />
        </Field>

        <div className="dtx-dialog__foot">
          <Button variant="ghost" size="sm" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button type="submit" size="sm" disabled={busy}>
            {t(busy ? 'saving' : 'save')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
