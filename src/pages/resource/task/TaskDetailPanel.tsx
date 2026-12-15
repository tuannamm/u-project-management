import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../../api/apiClient';
import { typesApi, type FieldDefinition, type FieldValue } from '../../../api/typesApi';
import { approvalApi, type ApprovalRequest } from '../../../api/approvalApi';
import {
  resourceApi,
  type Project,
  type Task,
  type TaskPriority,
  type TaskStatus,
  type UpdateTaskInput,
} from '../../../api/resourceApi';
import { cx } from '../../../components/cx';
import { Alert } from '../../../components/kit/Alert';
import { Avatar } from '../../../components/kit/Avatar';
import { Badge } from '../../../components/kit/Badge';
import { Button } from '../../../components/kit/Button';
import { IconAlertTriangle, IconMoreHorizontal, IconTrash } from '../../../components/kit/icons';
import { Menu, type MenuEntry } from '../../../components/kit/Menu';
import { Dialog } from '../../../components/kit/Overlays';
import { Select, type SelectOption } from '../../../components/kit/Select';
import { Skeleton, SkeletonText } from '../../../components/kit/Skeleton';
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
import { formatMinutes } from '../../../lib/week';
import { usePermissions } from '../../../permissions/PermissionsProvider';
import { formatStepApprovers } from '../../approvals/ApprovalDetailPanel';
import { isTaskOverdue } from './attachmentFormat';
import { validateTaskForm } from './taskValidation';
import {
  InlineCheckboxField,
  InlineDateField,
  InlineDatetimeField,
  InlineLabelsField,
  InlineMultiselectField,
  InlineSelectField,
  InlineTextField,
  InlineTextareaField,
  type InlineSaveResult,
} from './InlineTaskFields';
import { TaskAttachments } from './TaskAttachments';
import { TaskComments } from './TaskComments';
import { formatTaskDate, formatTaskDateTime } from './taskDate';
import { serverFieldErrors, validateField, validateFields } from './customFields';
import '../project/resource-pages.css';
import './task-detail.css';

const TRANSITION_BUTTON_LABEL: Record<TaskStatus, string> = {
  todo: 'transitionTodo',
  in_progress: 'transitionProgress',
  in_review: 'transitionReview',
  done: 'transitionDone',
};

function isVersionConflict(failure: unknown): boolean {
  return (
    failure instanceof ApiError &&
    (failure.code === 'CONCURRENT_UPDATE' ||
      failure.code === 'CONFLICT' ||
      (failure.status === 409 && !failure.code))
  );
}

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

  const [reviewConfirmOpen, setReviewConfirmOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [approval, setApproval] = useState<ApprovalRequest | null>(null);
  const [taskOverride, setTaskOverride] = useState<Task | null>(null);

  const aliveRef = useRef(true);
  const saveQueueRef = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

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
    setTaskOverride(null);
  }, [data]);

  const task = taskOverride && data && taskOverride.id === data.task.id ? taskOverride : data?.task;
  const taskRef = useRef<Task | undefined>(task);
  taskRef.current = task;

  useEffect(() => {
    onLoaded?.(data && task ? { project: data.project, task } : null);
  }, [data, task, onLoaded]);

  // Tải thông tin yêu cầu phê duyệt liên quan khi công việc đang chờ duyệt hoặc đã qua bước duyệt.
  useEffect(() => {
    const currentTask = data?.task;
    if (!currentTask || (currentTask.status !== 'in_review' && !currentTask.reviewedBy && !currentTask.reviewedAt)) {
      setApproval(null);
      return undefined;
    }

    let active = true;
    const params = { subjectType: 'task', subjectId: currentTask.id, limit: 50 };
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
      (task?.fields ?? [])
        .filter((f) => f.type === 'user')
        .map((f) => task?.customFields?.[f.key])
        .filter((v): v is string => typeof v === 'string' && v.length > 0),
    [task?.fields, task?.customFields],
  );

  const nameOf = useUserNames([
    task?.assigneeId,
    task?.reporterId,
    task?.reviewedBy,
    approval?.decision?.by,
    ...(approval?.approvers ?? []),
    ...(data?.members.map((m) => m.userId) ?? []),
    ...customUserIds,
  ]);

  const refreshTask = useCallback(async () => {
    try {
      const latest = await resource.getTask(taskId);
      if (aliveRef.current) {
        taskRef.current = latest;
        setTaskOverride(latest);
      }
      return latest;
    } catch {
      if (aliveRef.current) reload();
      return null;
    }
  }, [resource, taskId, reload]);

  const patchTask = useCallback(
    (
      buildPatch: (latest: Task) => UpdateTaskInput | null,
      opts?: { customFieldKey?: string },
    ): Promise<InlineSaveResult> => {
      const runOp = async (): Promise<InlineSaveResult> => {
        const current = taskRef.current;
        if (!current) return { ok: false, message: t('taskError'), retryable: false };
        const patch = buildPatch(current);
        if (!patch) return { ok: true };
        try {
          const updated = await resource.updateTask(current.id, patch);
          if (!aliveRef.current) return { ok: true };
          const merged: Task = { ...current, ...updated };
          taskRef.current = merged;
          setTaskOverride(merged);
          notifyTaskMutated(current.id);
          return { ok: true };
        } catch (failure) {
          if (!aliveRef.current) {
            return { ok: false, message: resourceErrorMessage(failure), retryable: false };
          }
          if (isVersionConflict(failure)) {
            await refreshTask();
            return { ok: false, message: t('inlineVersionConflict'), retryable: true };
          }
          if (failure instanceof ApiError && failure.code === 'SCHEMA_VERSION_CONFLICT') {
            await refreshTask();
            return { ok: false, message: t('customConflict'), retryable: true };
          }
          if (opts?.customFieldKey) {
            const fieldErrs = serverFieldErrors(failure);
            const rule = fieldErrs[opts.customFieldKey];
            if (rule) {
              return {
                ok: false,
                message: t(rule === 'required' ? 'customRequired' : 'customInvalid'),
                retryable: false,
              };
            }
          }
          return { ok: false, message: resourceErrorMessage(failure), retryable: true };
        }
      };
      const next = saveQueueRef.current.then(runOp, runOp);
      saveQueueRef.current = next;
      return next;
    },
    [resource, refreshTask, t],
  );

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

  if (!data || !task) {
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

  const { project, members } = data;
  const isManager = canManageProject(can, project);
  const locked = project.status !== 'active';
  const mayEdit = !locked && canEditTask(task, meId, isManager);
  const canDelete = isManager && !locked;
  const assign = assignRules(task, meId, isManager);
  const allowedNext = mayEdit ? nextStatuses(task.status) : [];
  const overdue = isTaskOverdue(task.dueDate, task.status);
  const sortedFields = (task.fields ?? []).slice().sort((a, b) => a.order - b.order);

  const participantIds = Array.from(new Set([project.managerId, ...members.map((m) => m.userId)]));
  const participantOptions: SelectOption[] = participantIds.map((id) => ({
    value: id,
    label: nameOf(id),
  }));

  const priorityOptions: SelectOption[] = PRIORITIES.map((p) => ({
    value: p,
    label: PRIORITY_LABEL[p],
  }));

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
      notifyTaskMutated(task!.id);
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

  const approvalStep = approval?.steps?.length
    ? (approval.steps[approval.currentStepIndex ?? 0] ?? approval.steps[0])
    : undefined;
  const approvalApproversText = approvalStep
    ? formatStepApprovers(approvalStep.approverIds, approvalStep.approverPermission, nameOf)
    : (approval?.approvers?.length ? approval.approvers.map((id) => nameOf(id)).join(', ') : '');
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

  function mapCustomError(field: FieldDefinition, nextVal: FieldValue | null): string | undefined {
    const err = validateField(field, nextVal, participantIds);
    if (err) return t(err === 'required' ? 'customRequired' : 'customInvalid');
    const latestCustom = { ...(taskRef.current?.customFields ?? {}), [field.key]: nextVal };
    const sizeErrors = validateFields([], latestCustom, participantIds);
    if (sizeErrors.$size) return t('customTooLarge');
    return undefined;
  }

  function saveCustomValue(field: FieldDefinition, nextVal: FieldValue | null): Promise<InlineSaveResult> {
    return patchTask(
      (latest) => {
        const prev = latest.customFields?.[field.key] ?? null;
        if (JSON.stringify(nextVal) === JSON.stringify(prev)) return null;
        return {
          ...(latest.schemaVersion != null && { schemaVersion: latest.schemaVersion }),
          customFields: { [field.key]: nextVal },
          version: latest.version,
        };
      },
      { customFieldKey: field.key },
    );
  }

  function renderCustomField(field: FieldDefinition, raw: FieldValue | undefined): ReactNode {
    const current = data?.currentType?.fields?.find((item) => item.key === field.key);
    const inactiveInLatest = Boolean(current && !current.active);
    const fieldEditable = mayEdit && task!.schemaVersion != null && field.active;
    const display = renderCustomValue(field, raw);
    const label = `${field.label}${inactiveInLatest ? ` ${t('customInactive')}` : ''}${field.required ? ' *' : ''}`;
    const fieldOptions: SelectOption[] = field.options.map((option) => {
      const inactiveOption =
        !option.active || Boolean(current?.options.some((item) => item.value === option.value && !item.active));
      return {
        value: option.value,
        label: `${option.label}${inactiveOption ? ` ${t('customInactive')}` : ''}`,
        disabled: !option.active,
      };
    });

    switch (field.type) {
      case 'textarea':
        return (
          <InlineTextareaField
            fieldId={`custom-${field.key}`}
            label={label}
            value={typeof raw === 'string' ? raw : ''}
            display={display}
            editable={fieldEditable}
            validate={(nextRaw) => mapCustomError(field, nextRaw || null)}
            onSave={(nextRaw) => saveCustomValue(field, nextRaw || null)}
          />
        );
      case 'date':
        return (
          <InlineDateField
            fieldId={`custom-${field.key}`}
            label={label}
            value={typeof raw === 'string' ? raw : null}
            display={display}
            editable={fieldEditable}
            validate={(nextVal) => mapCustomError(field, nextVal)}
            onSave={(nextVal) => saveCustomValue(field, nextVal)}
          />
        );
      case 'datetime':
        return (
          <InlineDatetimeField
            field={field}
            value={raw}
            display={display}
            editable={fieldEditable}
            validate={(nextVal) => mapCustomError(field, nextVal)}
            onSave={(nextVal) => saveCustomValue(field, nextVal)}
          />
        );
      case 'select':
      case 'user': {
        const items: SelectOption[] = [
          { value: '', label: t('customNone') },
          ...(field.type === 'user' ? participantOptions : fieldOptions),
        ];
        return (
          <InlineSelectField
            fieldId={`custom-${field.key}`}
            label={label}
            value={typeof raw === 'string' ? raw : ''}
            display={display}
            editable={fieldEditable}
            items={items}
            searchable={field.type === 'user' && participantOptions.length > 6}
            validate={(next) => mapCustomError(field, next || null)}
            onSave={(next) => saveCustomValue(field, next || null)}
          />
        );
      }
      case 'checkbox':
        return (
          <InlineCheckboxField
            field={field}
            value={raw}
            display={display}
            editable={fieldEditable}
            onSave={(nextVal) => saveCustomValue(field, nextVal)}
          />
        );
      case 'multiselect':
        return (
          <InlineMultiselectField
            field={field}
            options={fieldOptions}
            value={raw}
            display={display}
            editable={fieldEditable}
            validate={(nextVal) => mapCustomError(field, nextVal)}
            onSave={(nextVal) => saveCustomValue(field, nextVal)}
          />
        );
      default: {
        const inputType =
          field.type === 'number'
            ? 'number'
            : field.type === 'email'
              ? 'email'
              : field.type === 'url'
                ? 'url'
                : 'text';
        const parseTextVal = (nextRaw: string): FieldValue | null => {
          if (nextRaw === '') return null;
          if (field.type === 'number') {
            const parsed = Number(nextRaw);
            return Number.isNaN(parsed) ? nextRaw : parsed;
          }
          return nextRaw;
        };
        const hasExternalLink = Boolean(
          (field.type === 'url' && typeof raw === 'string' && /^https?:\/\//i.test(raw)) ||
            (field.type === 'email' && typeof raw === 'string' && raw.length > 0),
        );
        return (
          <InlineTextField
            fieldId={`custom-${field.key}`}
            label={label}
            value={typeof raw === 'string' || typeof raw === 'number' ? String(raw) : ''}
            display={display}
            editable={fieldEditable}
            inputType={inputType}
            hasExternalLink={hasExternalLink}
            inputProps={{
              min: field.config.min,
              max: field.config.max,
              step: field.type === 'number' ? 10 ** -(field.config.decimals ?? 0) : undefined,
            }}
            validate={(nextRaw) => mapCustomError(field, parseTextVal(nextRaw))}
            onSave={(nextRaw) => saveCustomValue(field, parseTextVal(nextRaw))}
          />
        );
      }
    }
  }

  const headerActions = overflowItems.length > 0 && (
    <div className="pm-task-head__actions">
      <Menu
        align="end"
        items={overflowItems}
        trigger={
          <Button size="sm" variant="ghost" icon aria-label={t('moreActions')}>
            <IconMoreHorizontal size={16} />
          </Button>
        }
      />
    </div>
  );

  const inlineTitle = (
    <InlineTextField
      fieldId="title"
      label={t('title')}
      value={task.title}
      display={task.title}
      editable={mayEdit}
      preserveHeadingName
      triggerClassName="pm-inline-trigger--title"
      inputClassName="pm-inline-title-input"
      inputProps={{ placeholder: t('enterTitle') }}
      validate={(raw) =>
        validateTaskForm({ title: raw, description: '', estimate: '', labels: '' }).title
      }
      onSave={(raw) =>
        patchTask((latest) => {
          const trimmed = raw.trim();
          return trimmed === latest.title.trim()
            ? null
            : { title: trimmed, version: latest.version };
        })
      }
    />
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
            <h1>{inlineTitle}</h1>
          </div>
          {headerActions}
        </header>
      ) : (
        <header className="pm-task-head pm-task-head--drawer">
          <h3 className="pm-task-drawer-title">{inlineTitle}</h3>
          {headerActions}
        </header>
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
              {approval?.status === 'pending' && approval?.canWithdraw && (
                <ConfirmButton
                  variant="secondary"
                  disabled={busyAction}
                  confirmLabel={t('approvals:withdrawConfirm')}
                  onConfirm={() => void run(() => approvals.withdraw(approval.id), t('approvals:withdrawn'))}
                >
                  {t('approvals:withdraw')}
                </ConfirmButton>
              )}
              <Button variant="ghost" size="sm" onClick={reload}>
                {t('checkAgain')}
              </Button>
            </div>
          }
        >
          <div>{t('pendingExplanation')}</div>
          {approvalApproversText && approvalApproversText !== '—' ? (
            <div className="pm-review-meta">
              <span>{t('reviewer', { name: approvalApproversText })}</span>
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
          tone={approval?.status === 'withdrawn' || approval?.status === 'changes_requested' ? 'warn' : 'err'}
          title={
            approval?.status === 'changes_requested'
              ? t('approvals:changesRequested')
              : approval?.status === 'withdrawn'
                ? t('approvals:withdrawn')
                : t('reviewRejected')
          }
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
              <InlineSelectField
                fieldId="priority"
                label={t('priority')}
                value={task.priority}
                editable={mayEdit}
                items={priorityOptions}
                display={
                  <StatusBadge tone={PRIORITY_TONE[task.priority]}>
                    {PRIORITY_LABEL[task.priority]}
                  </StatusBadge>
                }
                onSave={(next) =>
                  patchTask((latest) =>
                    next === latest.priority
                      ? null
                      : { priority: next as TaskPriority, version: latest.version },
                  )
                }
              />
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
              <InlineDateField
                fieldId="dueDate"
                label={t('dueDate')}
                value={task.dueDate ?? null}
                editable={mayEdit}
                display={
                  <span className="pm-inline-due">
                    <span className={cx('dtx-num', overdue && 'pm-task-due--overdue')}>
                      {formatTaskDate(task.dueDate)}
                    </span>
                    {overdue && (
                      <Badge tone="err" size="sm" icon={<IconAlertTriangle size={12} />}>
                        {t('overdue')}
                      </Badge>
                    )}
                  </span>
                }
                validate={(next) =>
                  next === null && taskRef.current?.dueDate ? t('dueDateCannotClear') : undefined
                }
                onSave={(next) =>
                  patchTask((latest) =>
                    !next || next === latest.dueDate
                      ? null
                      : { dueDate: next, version: latest.version },
                  )
                }
              />
            </dd>
          </div>
          <div className="pm-task-meta__item">
            <dt>{t('estimateLabel')}</dt>
            <dd>
              <InlineTextField
                fieldId="estimate"
                label={t('estimate')}
                value={task.estimateMinutes ? String(task.estimateMinutes) : ''}
                display={
                  <span className="dtx-num">
                    {task.estimateMinutes ? formatMinutes(task.estimateMinutes) : '—'}
                  </span>
                }
                editable={mayEdit}
                inputType="number"
                inputClassName="pm-inline-estimate-input"
                inputProps={{ min: 1, max: 100000, placeholder: t('exampleMinutes') }}
                validate={(raw) => {
                  if (raw.trim() === '') {
                    return taskRef.current?.estimateMinutes ? t('estimateInvalid') : undefined;
                  }
                  return validateTaskForm({
                    title: 'x',
                    description: '',
                    estimate: raw,
                    labels: '',
                  }).estimate;
                }}
                onSave={(raw) =>
                  patchTask((latest) => {
                    if (!raw.trim()) return null;
                    const mins = Number(raw);
                    return mins === latest.estimateMinutes
                      ? null
                      : { estimateMinutes: mins, version: latest.version };
                  })
                }
              />
            </dd>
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
            <dd className="dtx-num pm-task-meta__time">
              {task.updatedAt ? formatTaskDateTime(task.updatedAt) : '—'}
            </dd>
          </div>
          <div className="pm-task-meta__item pm-task-meta__item--full">
            <dt>{t('labels')}</dt>
            <dd>
              <InlineLabelsField
                labels={task.labels}
                editable={mayEdit}
                onSave={(nextLabels) =>
                  patchTask((latest) =>
                    JSON.stringify(nextLabels) === JSON.stringify(latest.labels)
                      ? null
                      : { labels: nextLabels, version: latest.version },
                  )
                }
              />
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
        <InlineTextareaField
          fieldId="description"
          label={t('description')}
          value={task.description ?? ''}
          editable={mayEdit}
          placeholder={t('descriptionPlaceholder')}
          display={
            task.description?.trim() ? (
              <span className="pm-task-desc">{task.description}</span>
            ) : (
              <span className="pm-task-empty">{t('noDescription')}</span>
            )
          }
          validate={(raw) =>
            validateTaskForm({ title: 'x', description: raw, estimate: '', labels: '' }).description
          }
          onSave={(raw) =>
            patchTask((latest) => {
              const trimmed = raw.trim();
              return trimmed === (latest.description ?? '').trim()
                ? null
                : { description: trimmed, version: latest.version };
            })
          }
        />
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
                  <dd>{renderCustomField(field, raw)}</dd>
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
    </div>
  );
}
