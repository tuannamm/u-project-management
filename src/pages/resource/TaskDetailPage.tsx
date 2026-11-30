import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { errorMessage } from '../../api/errorMessage';
import { resourceApi, type Task, type TaskPriority } from '../../api/resourceApi';
import { Button } from '../../components/kit/Button';
import { ConfirmButton } from '../../components/resource/ConfirmButton';
import { PRIORITIES, PRIORITY_LABEL, TASK_STATUS_LABEL } from '../../components/resource/labels';
import { StatusBadge, TASK_TONE } from '../../components/resource/StatusBadge';
import { assignRules, canEditTask, nextStatuses } from '../../components/resource/taskRules';
import { useLoad } from '../../hooks/useLoad';
import { useMeId } from '../../hooks/useMe';
import { useUserNames } from '../../hooks/useUserNames';
import { formatDate, formatMinutes } from '../../lib/week';
import { canManageProject } from '../../lib/projectPolicy';
import { usePermissions } from '../../permissions/PermissionsProvider';

/** Chi tiết công việc: sửa, đổi trạng thái (chỉ các bước hợp lệ), giao việc, xóa. */
export function TaskDetailPage() {
  const { taskId = '' } = useParams();
  const { api, can } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const navigate = useNavigate();
  const meId = useMeId();
  const [editing, setEditing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const task = await resource.getTask(taskId);
    const [project, members] = await Promise.all([resource.getProject(task.projectId), resource.listMembers(task.projectId)]);
    return { task, project, members: members.items };
  }, [resource, taskId]);
  const { data, error, reload } = useLoad(loadAll);
  const nameOf = useUserNames([data?.task.assigneeId, data?.task.reporterId, ...(data?.members.map((m) => m.userId) ?? [])]);

  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Đang tải công việc…</p>;

  const { task, project, members } = data;
  const isManager = canManageProject(can, project);
  const archived = project.status === 'archived';
  const mayEdit = !archived && canEditTask(task, meId, isManager);
  const assign = assignRules(task, meId, isManager);

  async function run(action: () => Promise<unknown>, after?: () => void) {
    setActionError(null);
    try {
      await action();
      if (after) after();
      else reload();
    } catch (failure) {
      setActionError(errorMessage(failure));
    }
  }

  return (
    <section className="card">
      <p className="eyebrow">
        <Link to={`/projects/${project.id}/tasks`}>{project.name}</Link> · {task.key}
      </p>
      <div className="row">
        <h1>{task.title}</h1>
        <StatusBadge tone={TASK_TONE[task.status]}>{TASK_STATUS_LABEL[task.status]}</StatusBadge>
      </div>
      {archived && <p className="notice">Dự án đã lưu trữ nên công việc chỉ xem được.</p>}
      {actionError && <p role="alert">{actionError}</p>}

      {mayEdit && nextStatuses(task.status, isManager).length > 0 && (
        <div className="actions" role="group" aria-label="Chuyển trạng thái">
          {nextStatuses(task.status, isManager).map((next) => (
            <Button key={next} variant="secondary" size="sm" onClick={() => void run(() => resource.changeStatus(task.id, next, task.version))}>
              {task.status === 'done' ? `Mở lại → ${TASK_STATUS_LABEL[next]}` : `→ ${TASK_STATUS_LABEL[next]}`}
            </Button>
          ))}
        </div>
      )}

      {editing ? (
        <EditTaskForm
          task={task}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            reload();
          }}
        />
      ) : (
        <dl className="details">
          <dt>Mô tả</dt>
          <dd>{task.description || '—'}</dd>
          <dt>Ưu tiên</dt>
          <dd>{PRIORITY_LABEL[task.priority]}</dd>
          <dt>Người thực hiện</dt>
          <dd>{task.assigneeId ? nameOf(task.assigneeId) : 'Chưa giao'}</dd>
          <dt>Người tạo</dt>
          <dd>{nameOf(task.reporterId)}</dd>
          <dt>Hạn</dt>
          <dd>{formatDate(task.dueDate)}</dd>
          <dt>Ước lượng</dt>
          <dd>{task.estimateMinutes ? formatMinutes(task.estimateMinutes) : '—'}</dd>
          <dt>Nhãn</dt>
          <dd>{task.labels.length ? task.labels.join(', ') : '—'}</dd>
        </dl>
      )}

      {!archived && (assign.pickAny || assign.canSelfAssign || assign.canUnassignSelf) && (
        <div className="row" role="group" aria-label="Giao việc">
          {assign.pickAny && (
            <label>
              Giao cho
              <select
                value={task.assigneeId ?? ''}
                onChange={(e) => void run(() => resource.assign(task.id, e.target.value || null))}
              >
                <option value="">Chưa giao</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {nameOf(m.userId)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {assign.canSelfAssign && (
            <Button variant="secondary" size="sm" onClick={() => void run(() => resource.assign(task.id, meId ?? null))}>
              Nhận việc này
            </Button>
          )}
          {assign.canUnassignSelf && (
            <Button variant="secondary" size="sm" onClick={() => void run(() => resource.assign(task.id, null))}>
              Bỏ nhận việc
            </Button>
          )}
        </div>
      )}

      <div className="actions">
        {mayEdit && !editing && (
          <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
            Sửa công việc
          </Button>
        )}
        {isManager && !archived && (
          <ConfirmButton confirmLabel="Xóa công việc" onConfirm={() => void run(() => resource.deleteTask(task.id), () => navigate(`/projects/${project.id}/tasks`, { replace: true }))}>
            Xóa
          </ConfirmButton>
        )}
      </div>
    </section>
  );
}

function EditTaskForm({ task, onSaved, onCancel }: { task: Task; onSaved: () => void; onCancel: () => void }) {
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
  const [error, setError] = useState<string | null>(null);
  const set = (field: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [field]: event.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await resource.updateTask(task.id, {
        title: form.title.trim(),
        ...(form.description.trim() && { description: form.description.trim() }),
        priority: form.priority,
        ...(form.dueDate && { dueDate: form.dueDate }),
        ...(form.estimate && { estimateMinutes: Number(form.estimate) }),
        labels: form.labels.split(',').map((label) => label.trim()).filter(Boolean),
        version: task.version,
      });
      onSaved();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return (
    <form className="form panel" aria-label="Sửa công việc" onSubmit={submit}>
      <label>
        Tiêu đề
        <input required maxLength={200} value={form.title} onChange={set('title')} />
      </label>
      <label>
        Mô tả
        <textarea maxLength={2000} rows={3} value={form.description} onChange={set('description')} />
      </label>
      <div className="row">
        <label>
          Ưu tiên
          <select value={form.priority} onChange={set('priority')}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Hạn
          <input type="date" value={form.dueDate} onChange={set('dueDate')} />
        </label>
        <label>
          Ước lượng (phút)
          <input type="number" min={1} max={100000} value={form.estimate} onChange={set('estimate')} />
        </label>
      </div>
      <label>
        Nhãn (cách nhau bằng dấu phẩy)
        <input value={form.labels} onChange={set('labels')} />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <Button type="submit" size="sm">
          Lưu
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Hủy
        </Button>
      </div>
    </form>
  );
}
