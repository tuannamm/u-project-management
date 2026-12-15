import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../../api/apiClient';
import { typesApi, type FieldDefinition } from '../../../api/typesApi';
import { approvalApi, type ApprovalRequest } from '../../../api/approvalApi';
import { resourceApi, type Project, type Task, type TaskPriority, type TaskStatus } from '../../../api/resourceApi';
import { Alert } from '../../../components/kit/Alert';
import { Avatar } from '../../../components/kit/Avatar';
import { Badge } from '../../../components/kit/Badge';
import { Button } from '../../../components/kit/Button';
import { Card, CardBody, CardHeader } from '../../../components/kit/Card';
import { DatePicker } from '../../../components/kit/DatePicker';
import { Field, Input, Textarea } from '../../../components/kit/Field';
import { Dialog } from '../../../components/kit/Overlays';
import { Select, type SelectOption } from '../../../components/kit/Select';
import { Skeleton, SkeletonText } from '../../../components/kit/Skeleton';
import { shortTime } from '../../../components/kit/time';
import { ConfirmButton } from '../../../components/resource/ConfirmButton';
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
import { formatDate, formatMinutes } from '../../../lib/week';
import { usePermissions } from '../../../permissions/PermissionsProvider';
import { parseTaskLabels, validateTaskForm } from './taskValidation';
import { CustomFieldInput } from './CustomFieldInput';
import { TaskAttachments } from './TaskAttachments';
import { serverFieldErrors, validateFields, type FieldValues } from './customFields';
import '../project/resource-pages.css';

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

  const [editing, setEditing] = useState(false);
  const [reviewConfirmOpen, setReviewConfirmOpen] = useState(false);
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

  const nameOf = useUserNames([
    data?.task.assigneeId,
    data?.task.reporterId,
    data?.task.reviewedBy,
    approval?.decision?.by,
    ...(approval?.approvers ?? []),
    ...(data?.members.map((m) => m.userId) ?? []),
  ]);

  const wrapClass = mode === 'drawer' ? 'pm-task-panel pm-task-panel--drawer' : 'pm-page';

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
    return (
      <div className={wrapClass} aria-busy="true" aria-label={t('loadingTask')}>
        <Skeleton width={160} height={18} />
        <Skeleton width="55%" height={28} />
        <div className="pm-task-layout">
          <Card>
            <CardBody>
              <SkeletonText lines={5} />
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <SkeletonText lines={6} />
            </CardBody>
          </Card>
        </div>
      </div>
    );
  }

  const { task, project, members } = data;
  const isManager = canManageProject(can, project);
  const locked = project.status !== 'active';
  const mayEdit = !locked && canEditTask(task, meId, isManager);
  const assign = assignRules(task, meId, isManager);
  const allowedNext = mayEdit ? nextStatuses(task.status) : [];

  const assigneeOptions: SelectOption[] = [
    { value: '', label: t('unassigned') },
    ...members.map((m) => ({ value: m.userId, label: nameOf(m.userId) })),
  ];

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

  return (
    <div className={wrapClass}>
      <div className="pm-page-head">
        <div>
          <div className="pm-head-badges">
            <Badge tone="brand">{task.key}</Badge>
            <StatusBadge tone={TASK_TONE[task.status]} dot>
              {TASK_STATUS_LABEL[task.status]}
            </StatusBadge>
            <StatusBadge tone={PRIORITY_TONE[task.priority]}>
              {PRIORITY_LABEL[task.priority]}
            </StatusBadge>
            <TypeBadge type={task.type} />
          </div>
          {mode === 'page' && <h1>{task.title}</h1>}
          <div className="pm-meta-strip">
            <span className="pm-meta-strip__item">
              <span>{t('projectLabel')}</span>
              <Link to={`/projects/${project.id}/tasks`}>
                {project.key} · {project.name}
              </Link>
            </span>
          </div>
        </div>

        {(mayEdit || (isManager && !locked)) && (
          <div className="actions">
            {mayEdit && (
              <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
                {t('edit')}
              </Button>
            )}
            {isManager && !locked && (
              <ConfirmButton
                confirmLabel={t('delete')}
                onConfirm={() =>
                  void run(
                    () => resource.deleteTask(task.id),
                    undefined,
                    () => onDeleted?.(project.id),
                  )
                }
              >
                {t('deleteButton')}
              </ConfirmButton>
            )}
          </div>
        )}
      </div>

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

      <div className="pm-task-layout">
        <div className="pm-task-main">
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
              <div>
                {t('pendingExplanation')}
              </div>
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
                {reviewedAt && <span>{t('timeLabel', { time: shortTime(reviewedAt) })}</span>}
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
                {reviewedAt && <span>{t('timeLabel', { time: shortTime(reviewedAt) })}</span>}
                {reviewNote && <span>{t('reasonLabel', { reason: reviewNote })}</span>}
              </div>
            </Alert>
          )}

          {task.schemaVersion != null && <Card>
            <CardHeader title={t('customTitle')} />
            <CardBody>
              <p className="hint">{t('customSchemaVersion', { version: task.schemaVersion })}</p>
              <dl className="pm-kv-list">{(task.fields ?? []).slice().sort((a, b) => a.order - b.order).map((field) => {
                const current = data.currentType?.fields?.find((item) => item.key === field.key);
                const inactive = !field.active || (current && !current.active);
                const value = task.customFields?.[field.key];
                const optionLabel = (v: string) => { const option = field.options.find((item) => item.value === v); const now = current?.options.find((item) => item.value === v); return `${option?.label ?? v}${option && (!option.active || (now && !now.active)) ? ` ${t('customInactive')}` : ''}`; };
                const display = value == null ? '—' : Array.isArray(value) ? value.map(optionLabel).join(', ') : field.type === 'select' ? optionLabel(String(value)) : field.type === 'user' ? nameOf(String(value)) : typeof value === 'boolean' ? t(value ? 'customYes' : 'customNo') : String(value);
                return <div className="pm-kv-row" key={field.key}><dt>{field.label}{inactive ? ` ${t('customInactive')}` : ''}</dt><dd>{display}</dd></div>;
              })}</dl>
            </CardBody>
          </Card>}
          <Card>
            <CardHeader title={t('taskDescription')} />
            <CardBody>
              {task.description ? (
                <p className="pm-task-desc">{task.description}</p>
              ) : (
                <p className="hint" style={{ margin: 0 }}>
                  {t('noDescription')}
                </p>
              )}
            </CardBody>
          </Card>
          <TaskAttachments taskId={task.id} mayEdit={mayEdit} isManager={isManager && !locked} meId={meId} />
        </div>

        <aside className="pm-task-side" aria-label={t('taskDetailsActions')}>
          <Card>
            {allowedNext.length > 0 && (
              <div className="pm-side-section">
                <h2 className="pm-side-section__title">{t('changeStatus')}</h2>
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

            <div className="pm-side-section" role="group" aria-label={t('assignTask')}>
              <h2 className="pm-side-section__title">{t('assignment')}</h2>
              {!locked && assign.pickAny ? (
                <Field label={t('assigneeLabel')}>
                  <Select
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
                </Field>
              ) : (
                <>
                  <div className="pm-user-cell">
                    {task.assigneeId ? (
                      <>
                        <Avatar size="sm" shape="circle" name={nameOf(task.assigneeId)} title="" />
                        <span>{nameOf(task.assigneeId)}</span>
                      </>
                    ) : (
                      <span className="hint">{t('unassigned')}</span>
                    )}
                  </div>
                  {!locked && (assign.canSelfAssign || assign.canUnassignSelf) && (
                    <div className="actions">
                      {assign.canSelfAssign && (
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
                      {assign.canUnassignSelf && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busyAction}
                          onClick={() => void run(() => resource.assign(task.id, null), t('selfUnassigned'))}
                        >
                          {t('unclaim')}
                        </Button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="pm-side-section">
              <h2 className="pm-side-section__title">{t('details')}</h2>
              <dl className="pm-kv-list">
                <div className="pm-kv-row">
                  <dt>{t('creator')}</dt>
                  <dd>
                    <span className="pm-user-cell">
                      <Avatar size="sm" shape="circle" name={nameOf(task.reporterId)} title="" />
                      <span>{nameOf(task.reporterId)}</span>
                    </span>
                  </dd>
                </div>
                <div className="pm-kv-row">
                  <dt>{t('dueDate')}</dt>
                  <dd className="dtx-num">{formatDate(task.dueDate)}</dd>
                </div>
                <div className="pm-kv-row">
                  <dt>{t('estimateLabel')}</dt>
                  <dd className="dtx-num">{task.estimateMinutes ? formatMinutes(task.estimateMinutes) : '—'}</dd>
                </div>
                <div className="pm-kv-row">
                  <dt>{t('labels')}</dt>
                  <dd>
                    {task.labels.length ? (
                      <div className="pm-tag-list">
                        {task.labels.map((label) => (
                          <Badge key={label} size="sm" tone="neutral">
                            {label}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      '—'
                    )}
                  </dd>
                </div>
                {task.updatedAt && (
                  <div className="pm-kv-row">
                    <dt>{t('updated')}</dt>
                    <dd className="dtx-num">{shortTime(task.updatedAt)}</dd>
                  </div>
                )}
              </dl>
            </div>
          </Card>
        </aside>
      </div>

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
