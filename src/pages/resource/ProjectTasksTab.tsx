import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '../../api/errorMessage';
import { resourceApi, type TaskPriority, type TaskStatus } from '../../api/resourceApi';
import { Button } from '../../components/kit/Button';
import { DataTable } from '../../components/kit/DataTable';
import { Pager } from '../../components/resource/Pager';
import { PRIORITIES, PRIORITY_LABEL, TASK_STATUSES, TASK_STATUS_LABEL } from '../../components/resource/labels';
import { StatusBadge, TASK_TONE } from '../../components/resource/StatusBadge';
import { useIdempotencyKey } from '../../hooks/useIdempotencyKey';
import { useLoad } from '../../hooks/useLoad';
import { useMeId } from '../../hooks/useMe';
import { useUserNames } from '../../hooks/useUserNames';
import { formatDate } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { useProject } from './projectContext';

const LIMIT = 10;

/** Tab Công việc của dự án: bộ lọc, danh sách và form tạo. */
export function ProjectTasksTab() {
  const { project, members, canManage } = useProject();
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [priority, setPriority] = useState<TaskPriority | ''>('');
  const [assigneeId, setAssigneeId] = useState('');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  const load = useCallback(
    () =>
      resource.listTasks(project.id, {
        status: status || undefined,
        priority: priority || undefined,
        assigneeId: assigneeId || undefined,
        search: search || undefined,
        page,
        limit: LIMIT,
      }),
    [resource, project.id, status, priority, assigneeId, search, page],
  );
  const { data, error, loading, reload } = useLoad(load);
  const nameOf = useUserNames([...members.map((m) => m.userId), ...(data?.items.map((t) => t.assigneeId) ?? [])]);
  const filter = <T,>(setter: (value: T) => void) => (event: { target: { value: string } }) => {
    setPage(1);
    setter(event.target.value as unknown as T);
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(draft.trim());
  }

  return (
    <div>
      <div className="row">
        <h2>Công việc</h2>
        {project.status === 'active' && (
          <Button size="sm" onClick={() => setCreating((open) => !open)} aria-expanded={creating}>
            Thêm công việc
          </Button>
        )}
      </div>
      {creating && (
        <CreateTaskForm
          onDone={() => {
            setCreating(false);
            reload();
          }}
          canAssignAny={canManage}
        />
      )}
      <form className="row toolbar" role="search" onSubmit={submit}>
        <input aria-label="Tìm công việc" placeholder="Tiêu đề, mã công việc…" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <select aria-label="Lọc theo trạng thái" value={status} onChange={filter<TaskStatus | ''>(setStatus)}>
          <option value="">Mọi trạng thái</option>
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {TASK_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <select aria-label="Lọc theo độ ưu tiên" value={priority} onChange={filter<TaskPriority | ''>(setPriority)}>
          <option value="">Mọi mức ưu tiên</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABEL[p]}
            </option>
          ))}
        </select>
        <select aria-label="Lọc theo người thực hiện" value={assigneeId} onChange={filter<string>(setAssigneeId)}>
          <option value="">Mọi người thực hiện</option>
          {members.map((m) => (
            <option key={m.userId} value={m.userId}>
              {nameOf(m.userId)}
            </option>
          ))}
        </select>
        <Button type="submit" variant="secondary">
          Tìm
        </Button>
      </form>
      {error && (
        <p role="alert">
          {error}{' '}
          <Button variant="secondary" size="sm" onClick={reload}>
            Thử lại
          </Button>
        </p>
      )}
      {loading && !data && <p role="status">Đang tải…</p>}
      {data && (
        <>
          <DataTable
            caption="Danh sách công việc"
            rows={data.items}
            rowKey={(task) => task.id}
            empty="Chưa có công việc nào."
            columns={[
              { key: 'key', header: 'Mã', render: (task) => <strong>{task.key}</strong> },
              { key: 'title', header: 'Tiêu đề', render: (task) => <Link to={`/tasks/${task.id}`}>{task.title}</Link> },
              { key: 'status', header: 'Trạng thái', render: (task) => <StatusBadge tone={TASK_TONE[task.status]}>{TASK_STATUS_LABEL[task.status]}</StatusBadge> },
              { key: 'priority', header: 'Ưu tiên', render: (task) => PRIORITY_LABEL[task.priority] },
              { key: 'assignee', header: 'Thực hiện', render: (task) => (task.assigneeId ? nameOf(task.assigneeId) : 'Chưa giao') },
              { key: 'due', header: 'Hạn', render: (task) => formatDate(task.dueDate) },
            ]}
          />
          <Pager page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
        </>
      )}
    </div>
  );
}

function CreateTaskForm({ onDone, canAssignAny }: { onDone: () => void; canAssignAny: boolean }) {
  const { project, members } = useProject();
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const meId = useMeId();
  const idem = useIdempotencyKey();
  const nameOf = useUserNames(members.map((m) => m.userId));
  const [form, setForm] = useState({ title: '', description: '', priority: 'medium' as TaskPriority, assigneeId: '', dueDate: '', estimate: '', labels: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (field: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [field]: event.target.value }));
  // Thành viên thường chỉ được để trống hoặc giao cho chính mình (CONTRACT mục 4).
  const assignable = canAssignAny ? members : members.filter((m) => m.userId === meId);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const labels = form.labels.split(',').map((label) => label.trim()).filter(Boolean);
    try {
      await resource.createTask(project.id, {
        title: form.title.trim(),
        priority: form.priority,
        ...(form.description.trim() && { description: form.description.trim() }),
        ...(form.assigneeId && { assigneeId: form.assigneeId }),
        ...(form.dueDate && { dueDate: form.dueDate }),
        ...(form.estimate && { estimateMinutes: Number(form.estimate) }),
        ...(labels.length > 0 && { labels }),
      }, idem.key());
      idem.renew();
      onDone();
    } catch (failure) {
      idem.onError(failure);
      setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <form className="form panel" aria-label="Thêm công việc" onSubmit={submit}>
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
          Người thực hiện
          <select value={form.assigneeId} onChange={set('assigneeId')}>
            <option value="">Chưa giao</option>
            {assignable.map((m) => (
              <option key={m.userId} value={m.userId}>
                {nameOf(m.userId)}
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
        Nhãn (cách nhau bằng dấu phẩy, tối đa 10)
        <input value={form.labels} onChange={set('labels')} />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? 'Đang tạo…' : 'Tạo công việc'}
        </Button>
        <Button variant="ghost" size="sm" onClick={onDone}>
          Hủy
        </Button>
      </div>
    </form>
  );
}
