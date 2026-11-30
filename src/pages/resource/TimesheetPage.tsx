import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { errorMessage } from '../../api/errorMessage';
import { resourceApi, type Project, type Task, type TimeEntry } from '../../api/resourceApi';
import { Button } from '../../components/kit/Button';
import { ConfirmButton } from '../../components/resource/ConfirmButton';
import { EntriesTable, TimesheetStatusBadge, WeekSummary } from '../../components/resource/TimesheetParts';
import { useEntryLabels } from '../../hooks/useEntryLabels';
import { useIdempotencyKey } from '../../hooks/useIdempotencyKey';
import { useLoad } from '../../hooks/useLoad';
import { addDays, formatDate, isFutureWeek, loggableWeekDays, today, weekStartOf, weekdayLabel } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';

/** Tuần có thể sửa: nháp hoặc bị từ chối. Đã gửi/đã duyệt thì khóa (CONTRACT: lock rule). */
export const isEditableWeek = (status: string): boolean => status === 'draft' || status === 'rejected';

/** Chấm công của tôi: xem theo tuần (bắt đầu thứ Hai), thêm/sửa/xóa bản ghi, gửi tuần. */
export function TimesheetPage() {
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [params, setParams] = useSearchParams();
  const requested = params.get('week');
  const todayDate = today();
  // Tham số tuần sai (không phải ngày hợp lệ) thì quay về tuần hiện tại; ngày bất kỳ được chuẩn hóa về thứ Hai.
  const weekStart = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? weekStartOf(requested) : weekStartOf(todayDate);
  const goTo = (week: string) => setParams({ week }, { replace: true });

  const [editing, setEditing] = useState<TimeEntry | 'new' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => resource.getMyTimesheet(weekStart), [resource, weekStart]);
  const { data: sheet, error, loading, reload } = useLoad(load);
  const entries = useMemo(() => sheet?.entries ?? [], [sheet]);
  const labels = useEntryLabels(entries);

  useEffect(() => {
    setEditing(null);
    setNotice(null);
    setActionError(null);
  }, [weekStart]);

  async function run(action: () => Promise<unknown>, success?: string) {
    setActionError(null);
    setNotice(null);
    try {
      await action();
      if (success) setNotice(success);
      reload();
    } catch (failure) {
      setActionError(errorMessage(failure));
    }
  }

  const editable = !!sheet && isEditableWeek(sheet.status);
  const futureWeek = isFutureWeek(weekStart, todayDate);

  return (
    <section className="card">
      <h1>Chấm công</h1>
      <div className="row toolbar">
        <Button variant="secondary" size="sm" onClick={() => goTo(addDays(weekStart, -7))}>
          ← Tuần trước
        </Button>
        <strong aria-live="polite">
          {formatDate(weekStart)} – {formatDate(addDays(weekStart, 6))}
        </strong>
        <Button variant="secondary" size="sm" onClick={() => goTo(addDays(weekStart, 7))}>
          Tuần sau →
        </Button>
        <Button variant="ghost" size="sm" disabled={weekStart === weekStartOf(todayDate)} onClick={() => goTo(weekStartOf(todayDate))}>
          Tuần này
        </Button>
        {sheet && <TimesheetStatusBadge status={sheet.status} />}
      </div>
      {error && (
        <p role="alert">
          {error}{' '}
          <Button variant="secondary" size="sm" onClick={reload}>
            Thử lại
          </Button>
        </p>
      )}
      {loading && !sheet && <p role="status">Đang tải…</p>}
      {actionError && <p role="alert">{actionError}</p>}
      {notice && <p role="status">{notice}</p>}
      {sheet && (
        <>
          {sheet.status === 'rejected' && (
            <p className="notice" role="note">
              Bảng chấm công bị từ chối{sheet.reviewNote ? `: ${sheet.reviewNote}` : '.'} Hãy chỉnh sửa rồi gửi lại.
            </p>
          )}
          {!editable && (
            <p className="hint" role="note">
              {sheet.status === 'approved'
                ? 'Tuần này đã được duyệt nên chỉ xem được. Người duyệt có thể mở lại nếu cần sửa.'
                : 'Tuần này đã gửi chờ duyệt nên chỉ xem được.'}
            </p>
          )}
          <WeekSummary weekStart={sheet.weekStart} dailyMinutes={sheet.dailyMinutes} totalMinutes={sheet.totalMinutes} />
          {editable && futureWeek && (
            <p className="hint" role="note">
              Chưa thể ghi giờ cho tuần tương lai
            </p>
          )}
          {editable && (
            <div className="actions">
              {!futureWeek && (
                <Button size="sm" onClick={() => setEditing('new')}>
                  Thêm bản ghi
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void run(() => resource.submitTimesheet(weekStart), 'Đã gửi bảng chấm công chờ duyệt.')}
              >
                Gửi duyệt tuần này
              </Button>
            </div>
          )}
          {editing && (editing !== 'new' || !futureWeek) && (
            <EntryForm
              key={editing === 'new' ? 'new' : editing.id}
              weekStart={weekStart}
              entry={editing === 'new' ? null : editing}
              onCancel={() => setEditing(null)}
              onSaved={() => {
                setEditing(null);
                reload();
              }}
            />
          )}
          <EntriesTable
            entries={entries}
            projectLabel={labels.project}
            taskLabel={labels.task}
            extra={
              editable
                ? [
                    {
                      key: 'actions',
                      header: <span className="dtx-sr">Thao tác</span>,
                      align: 'right',
                      render: (entry) => (
                        <span className="actions">
                          <Button variant="secondary" size="sm" aria-label={`Sửa bản ghi ${formatDate(entry.workDate)}`} onClick={() => setEditing(entry)}>
                            Sửa
                          </Button>
                          <ConfirmButton confirmLabel="Xóa bản ghi" onConfirm={() => void run(() => resource.deleteEntry(entry.id))}>
                            Xóa
                          </ConfirmButton>
                        </span>
                      ),
                    },
                  ]
                : []
            }
          />
        </>
      )}
    </section>
  );
}

/** Form thêm/sửa một bản ghi. Ngày chỉ chọn trong tuần đang xem và không quá hôm nay. */
function EntryForm({ weekStart, entry, onSaved, onCancel }: { weekStart: string; entry: TimeEntry | null; onSaved: () => void; onCancel: () => void }) {
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const idem = useIdempotencyKey();
  const todayDate = today();
  const days = loggableWeekDays(weekStart, todayDate);
  const [form, setForm] = useState({
    projectId: entry?.projectId ?? '',
    taskId: entry?.taskId ?? '',
    workDate: entry && days.includes(entry.workDate) ? entry.workDate : (days.includes(todayDate) ? todayDate : (days[days.length - 1] ?? '')),
    hours: entry ? String(Math.floor(entry.durationMinutes / 60)) : '',
    minutes: entry ? String(entry.durationMinutes % 60) : '',
    note: entry?.note ?? '',
    billable: entry?.billable ?? false,
  });
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (field: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [field]: event.target.value }));

  // Chỉ dự án đang hoạt động mới chấm công được (khác PROJECT_ARCHIVED).
  useEffect(() => {
    let active = true;
    resource
      .listProjects({ status: 'active', limit: 100 })
      .then((page) => active && setProjects(page.items))
      .catch((failure: unknown) => active && setError(errorMessage(failure)));
    return () => {
      active = false;
    };
  }, [resource]);

  useEffect(() => {
    if (!form.projectId) {
      setTasks([]);
      return undefined;
    }
    let active = true;
    resource
      .listTasks(form.projectId, { limit: 100 })
      .then((page) => active && setTasks(page.items))
      .catch(() => active && setTasks([]));
    return () => {
      active = false;
    };
  }, [resource, form.projectId]);

  const duration = (Number(form.hours) || 0) * 60 + (Number(form.minutes) || 0);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (duration < 1 || duration > 1440) return setError('Thời lượng phải từ 1 phút đến 24 giờ.');
    setBusy(true);
    setError(null);
    const body = {
      projectId: form.projectId,
      workDate: form.workDate,
      durationMinutes: duration,
      billable: form.billable,
      ...(form.taskId && { taskId: form.taskId }),
      ...(form.note.trim() && { note: form.note.trim() }),
    };
    try {
      if (entry) await resource.updateEntry(entry.id, body);
      else {
        await resource.createEntry(body, idem.key());
        idem.renew();
      }
      onSaved();
    } catch (failure) {
      idem.onError(failure);
      setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <form className="form panel" aria-label={entry ? 'Sửa bản ghi' : 'Thêm bản ghi'} onSubmit={submit}>
      <div className="row">
        <label>
          Ngày
          <select value={form.workDate} onChange={set('workDate')}>
            {days.map((day) => (
              <option key={day} value={day}>
                {weekdayLabel(day)} {formatDate(day)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Dự án
          <select
            required
            value={form.projectId}
            onChange={(e) => setForm((current) => ({ ...current, projectId: e.target.value, taskId: '' }))}
          >
            <option value="">— Chọn dự án —</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.key} · {project.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Công việc (tùy chọn)
          <select value={form.taskId} disabled={!form.projectId} onChange={set('taskId')}>
            <option value="">Không gắn công việc</option>
            {tasks.map((task) => (
              <option key={task.id} value={task.id}>
                {task.key} {task.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="row">
        <label>
          Giờ
          <input type="number" min={0} max={24} value={form.hours} onChange={set('hours')} />
        </label>
        <label>
          Phút
          <input type="number" min={0} max={59} value={form.minutes} onChange={set('minutes')} />
        </label>
        <label className="check">
          <input type="checkbox" checked={form.billable} onChange={(e) => setForm((c) => ({ ...c, billable: e.target.checked }))} />
          Tính phí
        </label>
      </div>
      <label>
        Ghi chú
        <input maxLength={500} value={form.note} onChange={set('note')} />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <Button type="submit" size="sm" disabled={busy}>
          {entry ? 'Lưu' : 'Thêm'}
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Hủy
        </Button>
      </div>
    </form>
  );
}
