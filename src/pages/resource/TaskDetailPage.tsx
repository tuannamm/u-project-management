import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { approvalApi, type ApprovalRequest } from '../../api/approvalApi';
import { resourceApi, type Task, type TaskPriority, type TaskStatus } from '../../api/resourceApi';
import { Alert } from '../../components/kit/Alert';
import { Avatar } from '../../components/kit/Avatar';
import { Badge } from '../../components/kit/Badge';
import { Button } from '../../components/kit/Button';
import { Card, CardBody, CardHeader } from '../../components/kit/Card';
import { DatePicker } from '../../components/kit/DatePicker';
import { Field, Input, Textarea } from '../../components/kit/Field';
import { Dialog } from '../../components/kit/Overlays';
import { Select, type SelectOption } from '../../components/kit/Select';
import { Skeleton, SkeletonText } from '../../components/kit/Skeleton';
import { shortTime } from '../../components/kit/time';
import { taskBreadcrumbs, useBreadcrumbs } from '../../components/layout/breadcrumbs';
import { ConfirmButton } from '../../components/resource/ConfirmButton';
import { LinkButton } from '../../components/resource/LinkButton';
import { PRIORITIES, PRIORITY_LABEL, PRIORITY_TONE, TASK_STATUS_LABEL } from '../../components/resource/labels';
import { ProjectLockBanner } from '../../components/resource/ProjectLockBanner';
import { StatusBadge, TASK_TONE } from '../../components/resource/StatusBadge';
import { resourceErrorMessage } from '../../components/resource/resourceError';
import { TypeBadge } from '../../components/resource/TypeBadge';
import { STALE_TYPE_CODES, TypeSelect } from '../../components/resource/TypeSelect';
import { assignRules, canEditTask, nextStatuses } from '../../components/resource/taskRules';
import { useLoad } from '../../hooks/useLoad';
import { useMeId } from '../../hooks/useMe';
import { useUserNames } from '../../hooks/useUserNames';
import { canManageProject } from '../../lib/projectPolicy';
import { formatDate, formatMinutes } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { parseTaskLabels, validateTaskForm } from './task/taskValidation';
import './project/resource-pages.css';

const TRANSITION_BUTTON_LABEL: Record<TaskStatus, string> = {
  todo: 'Đưa về Cần làm',
  in_progress: 'Bắt đầu làm',
  in_review: 'Gửi yêu cầu duyệt',
  done: 'Hoàn thành',
};

/** Chi tiết công việc: đổi trạng thái hợp lệ, gửi duyệt qua approvals, giao việc, sửa và xóa. */
export function TaskDetailPage() {
  const { taskId = '' } = useParams();
  const { api, can } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const approvals = useMemo(() => approvalApi(api), [api]);
  const navigate = useNavigate();
  const meId = useMeId();

  const [editing, setEditing] = useState(false);
  const [reviewConfirmOpen, setReviewConfirmOpen] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [approval, setApproval] = useState<ApprovalRequest | null>(null);

  const loadAll = useCallback(async () => {
    const task = await resource.getTask(taskId);
    const [project, members] = await Promise.all([
      resource.getProject(task.projectId),
      resource.listMembers(task.projectId),
    ]);
    return { task, project, members: members.items };
  }, [resource, taskId]);
  const { data, error, reload } = useLoad(loadAll);

  const dynamicCrumbs = useMemo(
    () => (data ? taskBreadcrumbs(data.project, data.task) : null),
    [data],
  );
  useBreadcrumbs(dynamicCrumbs);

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

  if (error) {
    return (
      <div className="pm-page">
        <Alert
          tone="err"
          title="Không tải được công việc"
          action={
            <div className="pm-alert-inline-actions">
              <Button variant="secondary" size="sm" onClick={reload}>
                Thử lại
              </Button>
              <LinkButton to="/my-tasks" variant="ghost" size="sm">
                Công việc của tôi
              </LinkButton>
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
      <div className="pm-page" aria-busy="true" aria-label="Đang tải công việc">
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
    { value: '', label: 'Chưa giao' },
    ...members.map((m) => ({ value: m.userId, label: nameOf(m.userId) })),
  ];

  async function run(action: () => Promise<unknown>, successNotice?: string, after?: () => void) {
    setActionError(null);
    setNotice(null);
    setBusyAction(true);
    try {
      await action();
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
    <div className="pm-page">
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
          <h1>{task.title}</h1>
          <div className="pm-meta-strip">
            <span className="pm-meta-strip__item">
              <span>Dự án:</span>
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
                Sửa công việc
              </Button>
            )}
            {isManager && !locked && (
              <ConfirmButton
                confirmLabel="Xóa công việc"
                onConfirm={() =>
                  void run(
                    () => resource.deleteTask(task.id),
                    undefined,
                    () => navigate(`/projects/${project.id}/tasks`, { replace: true }),
                  )
                }
              >
                Xóa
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
              title="Đang chờ phê duyệt"
              action={
                <div className="pm-alert-inline-actions">
                  {approval ? (
                    <LinkButton to={`/approvals/${encodeURIComponent(approval.id)}`} variant="secondary" size="sm">
                      Mở yêu cầu phê duyệt
                    </LinkButton>
                  ) : (
                    <LinkButton to="/approvals" variant="secondary" size="sm">
                      Đến trang phê duyệt
                    </LinkButton>
                  )}
                  <Button variant="ghost" size="sm" onClick={reload}>
                    Kiểm tra lại
                  </Button>
                </div>
              }
            >
              <div>
                Công việc đang chờ quản lý dự án quyết định qua quy trình Phê duyệt nên không thể đổi trạng thái thủ
                công.
              </div>
              {approval?.approvers?.length ? (
                <div className="pm-review-meta">
                  <span>Người duyệt: {approval.approvers.map((id) => nameOf(id)).join(', ')}</span>
                </div>
              ) : null}
            </Alert>
          )}

          {task.status === 'done' && (reviewerId || reviewedAt || approval) && (
            <Alert
              tone="ok"
              title="Đã phê duyệt hoàn thành"
              action={
                approval ? (
                  <LinkButton to={`/approvals/${encodeURIComponent(approval.id)}`} variant="secondary" size="sm">
                    Xem yêu cầu phê duyệt
                  </LinkButton>
                ) : undefined
              }
            >
              <div className="pm-review-meta">
                {reviewerId && <span>Người duyệt: {nameOf(reviewerId)}</span>}
                {reviewedAt && <span>Thời gian: {shortTime(reviewedAt)}</span>}
                {reviewNote && <span>Ghi chú: {reviewNote}</span>}
              </div>
            </Alert>
          )}

          {task.status === 'in_progress' && (reviewerId || reviewedAt || reviewNote) && (
            <Alert
              tone="err"
              title="Yêu cầu duyệt trước đó bị từ chối"
              action={
                approval ? (
                  <LinkButton to={`/approvals/${encodeURIComponent(approval.id)}`} variant="secondary" size="sm">
                    Xem yêu cầu phê duyệt
                  </LinkButton>
                ) : undefined
              }
            >
              <div className="pm-review-meta">
                {reviewerId && <span>Người từ chối: {nameOf(reviewerId)}</span>}
                {reviewedAt && <span>Thời gian: {shortTime(reviewedAt)}</span>}
                {reviewNote && <span>Lý do: {reviewNote}</span>}
              </div>
            </Alert>
          )}

          <Card>
            <CardHeader title="Mô tả công việc" />
            <CardBody>
              {task.description ? (
                <p className="pm-task-desc">{task.description}</p>
              ) : (
                <p className="hint" style={{ margin: 0 }}>
                  Chưa có mô tả cho công việc này.
                </p>
              )}
            </CardBody>
          </Card>
        </div>

        <aside className="pm-task-side" aria-label="Thông tin và thao tác công việc">
          <Card>
            {allowedNext.length > 0 && (
              <div className="pm-side-section">
                <h2 className="pm-side-section__title">Chuyển trạng thái</h2>
                <div className="actions" role="group" aria-label="Chuyển trạng thái">
                  {allowedNext.map((next) =>
                    next === 'in_review' ? (
                      <Button
                        key={next}
                        size="sm"
                        disabled={busyAction}
                        onClick={() => setReviewConfirmOpen(true)}
                      >
                        {TRANSITION_BUTTON_LABEL[next]}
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
                            `Đã chuyển trạng thái sang ${TASK_STATUS_LABEL[next]}.`,
                          )
                        }
                      >
                        {TRANSITION_BUTTON_LABEL[next]}
                      </Button>
                    ),
                  )}
                </div>
              </div>
            )}

            <div className="pm-side-section" role="group" aria-label="Giao việc">
              <h2 className="pm-side-section__title">Phân công</h2>
              {!locked && assign.pickAny ? (
                <Field label="Người thực hiện">
                  <Select
                    aria-label="Giao cho"
                    searchable={members.length > 6}
                    searchPlaceholder="Tìm thành viên…"
                    items={assigneeOptions}
                    value={task.assigneeId ?? ''}
                    disabled={busyAction}
                    onValueChange={(next) =>
                      void run(
                        () => resource.assign(task.id, next || null),
                        next ? 'Đã cập nhật người thực hiện.' : 'Đã bỏ giao công việc.',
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
                      <span className="hint">Chưa giao</span>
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
                            void run(() => resource.assign(task.id, meId ?? null), 'Bạn đã nhận công việc này.')
                          }
                        >
                          Nhận việc này
                        </Button>
                      )}
                      {assign.canUnassignSelf && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busyAction}
                          onClick={() => void run(() => resource.assign(task.id, null), 'Đã bỏ nhận công việc.')}
                        >
                          Bỏ nhận việc
                        </Button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="pm-side-section">
              <h2 className="pm-side-section__title">Chi tiết</h2>
              <dl className="pm-kv-list">
                <div className="pm-kv-row">
                  <dt>Người tạo</dt>
                  <dd>
                    <span className="pm-user-cell">
                      <Avatar size="sm" shape="circle" name={nameOf(task.reporterId)} title="" />
                      <span>{nameOf(task.reporterId)}</span>
                    </span>
                  </dd>
                </div>
                <div className="pm-kv-row">
                  <dt>Hạn hoàn thành</dt>
                  <dd className="dtx-num">{formatDate(task.dueDate)}</dd>
                </div>
                <div className="pm-kv-row">
                  <dt>Ước lượng</dt>
                  <dd className="dtx-num">{task.estimateMinutes ? formatMinutes(task.estimateMinutes) : '—'}</dd>
                </div>
                <div className="pm-kv-row">
                  <dt>Nhãn</dt>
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
                    <dt>Cập nhật</dt>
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
        title="Gửi yêu cầu duyệt công việc"
        description="Sau khi gửi duyệt, công việc chuyển sang trạng thái Chờ duyệt và tạo yêu cầu phê duyệt cho quản lý dự án. Bạn sẽ không thể tự chuyển trạng thái cho đến khi có kết quả."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setReviewConfirmOpen(false)}>
              Hủy
            </Button>
            <Button
              size="sm"
              disabled={busyAction}
              onClick={() => {
                setReviewConfirmOpen(false);
                void run(
                  () => resource.changeStatus(task.id, 'in_review', task.version),
                  'Đã gửi yêu cầu duyệt công việc.',
                );
              }}
            >
              Xác nhận gửi duyệt
            </Button>
          </>
        }
      />

      {editing && (
        <EditTaskDialog
          task={task}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            setNotice('Đã lưu thông tin công việc.');
            reload();
          }}
        />
      )}
    </div>
  );
}

function EditTaskDialog({
  task,
  onSaved,
  onClose,
}: {
  task: Task;
  onSaved: () => void;
  onClose: () => void;
}) {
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

  const errors = useMemo(
    () =>
      validateTaskForm({
        title: form.title,
        description: form.description,
        estimate: form.estimate,
        labels: form.labels,
      }),
    [form.title, form.description, form.estimate, form.labels],
  );

  const [typeId, setTypeId] = useState(task.type?.id ?? '');
  const [typesVersion, setTypesVersion] = useState(0);

  const priorityOptions = useMemo<SelectOption[]>(
    () => PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] })),
    [],
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (Object.keys(errors).length > 0) return;

    setBusy(true);
    try {
      await resource.updateTask(task.id, {
        title: form.title.trim(),
        ...(form.description.trim() && { description: form.description.trim() }),
        priority: form.priority,
        ...(form.dueDate && { dueDate: form.dueDate }),
        ...(form.estimate.trim() && { estimateMinutes: Number(form.estimate) }),
        labels: parseTaskLabels(form.labels),
        ...(typeId && typeId !== task.type?.id && { typeId }),
        version: task.version,
      });
      onSaved();
    } catch (failure) {
      setError(resourceErrorMessage(failure));
      if (failure instanceof ApiError && STALE_TYPE_CODES.includes(failure.code ?? '')) {
        setTypeId(task.type?.id ?? '');
        setTypesVersion((v) => v + 1);
      }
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
      title="Sửa công việc"
    >
      <form noValidate className="pm-dialog-form" aria-label="Sửa công việc" onSubmit={submit}>
        {error && <Alert tone="err">{error}</Alert>}

        <Field label="Tiêu đề *" error={submitted ? errors.title : undefined}>
          <Input
            required
            maxLength={200}
            value={form.title}
            onChange={(e) => setForm((c) => ({ ...c, title: e.target.value }))}
          />
        </Field>

        <TypeSelect key={typesVersion} kind="task" value={typeId} current={task.type} onChange={setTypeId} />

        <Field label="Mô tả" error={submitted ? errors.description : undefined}>
          <Textarea
            rows={3}
            maxLength={2000}
            value={form.description}
            onChange={(e) => setForm((c) => ({ ...c, description: e.target.value }))}
          />
        </Field>

        <div className="pm-form-grid">
          <Field label="Ưu tiên">
            <Select
              aria-label="Ưu tiên"
              items={priorityOptions}
              value={form.priority}
              onValueChange={(next) => setForm((c) => ({ ...c, priority: (next ?? 'medium') as TaskPriority }))}
            />
          </Field>

          <Field label="Hạn hoàn thành">
            <DatePicker
              aria-label="Hạn hoàn thành"
              value={form.dueDate || null}
              onValueChange={(next) => setForm((c) => ({ ...c, dueDate: next ?? '' }))}
            />
          </Field>

          <Field label="Ước lượng (phút)" error={submitted ? errors.estimate : undefined}>
            <Input
              type="number"
              min={1}
              max={100000}
              value={form.estimate}
              onChange={(e) => setForm((c) => ({ ...c, estimate: e.target.value }))}
            />
          </Field>
        </div>

        <Field label="Nhãn" description="Cách nhau bằng dấu phẩy, tối đa 10 nhãn." error={submitted ? errors.labels : undefined}>
          <Input value={form.labels} onChange={(e) => setForm((c) => ({ ...c, labels: e.target.value }))} />
        </Field>

        <div className="dtx-dialog__foot">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? 'Đang lưu…' : 'Lưu'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
