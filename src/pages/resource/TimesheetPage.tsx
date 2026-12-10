import { useCallback, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { errorMessage } from '../../api/errorMessage';
import { resourceApi, type Project, type Task } from '../../api/resourceApi';
import { timesheetApi, type Entry } from '../../api/timesheetApi';
import { Button } from '../../components/kit/Button';
import { PROJECT_STATUS_LABEL } from '../../components/resource/labels';
import { ProjectLockBanner } from '../../components/resource/ProjectLockBanner';
import { TimesheetStatusBadge, WeekSummary } from '../../components/resource/TimesheetParts';
import { useLoad } from '../../hooks/useLoad';
import { useIdempotencyKey } from '../../hooks/useIdempotencyKey';
import { useMeId } from '../../hooks/useMe';
import { addDays, formatDate, formatMinutes, today, weekDays, weekStartOf, weekdayLabel } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { memberCanEdit, totalFor, validHours } from './timesheet/logic';
import { usePickerPages } from './timesheet/usePickerPages';
import './timesheet/timesheet.css';

export const isEditableWeek = (status: string): boolean => status !== 'submitted';
export function TimesheetPage() {
  const { api } = usePermissions();
  const me = useMeId();
  const resource = useMemo(() => resourceApi(api), [api]);
  const sheets = useMemo(() => timesheetApi(api), [api]);
  const [searchParams] = useSearchParams();
  const initialProjectId = searchParams.get('projectId') ?? '';
  const weekParam = searchParams.get('week');
  const [projectId, setProjectId] = useState(initialProjectId);
  const [week, setWeek] = useState(() =>
    weekStartOf(weekParam && /^\d{4}-\d{2}-\d{2}$/.test(weekParam) ? weekParam : today()),
  );
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const createSignature = useRef('');
  const idempotency = useIdempotencyKey();
  const projects = usePickerPages<Project>(api, '/projects');
  // Trạng thái mới nhất của dự án bị khóa sau khi danh sách đã tải (lỗi ghi PROJECT_LOCKED/ARCHIVED).
  const [lockedProject, setLockedProject] = useState<Project | null>(null);
  const tasks = usePickerPages<Task>(api, projectId ? `/projects/${encodeURIComponent(projectId)}/tasks` : null);
  const load = useCallback(async () => {
    if (!projectId) return null;
    return { sheet: await sheets.week(projectId, week) };
  }, [projectId, week, sheets]);
  const { data, error, loading, reload } = useLoad(load);
  const entries = (data?.sheet.entries ?? []).filter(e => e.userId === me && !e.deletedAt);
  const daily = Object.fromEntries(weekDays(week).map(day => [day, totalFor(entries, undefined, day)]));
  const listedProject = projects.items.find(p => p.id === projectId);
  const selectedProject = lockedProject && lockedProject.id === projectId ? lockedProject : listedProject;
  const projectLocked = Boolean(selectedProject && selectedProject.status !== 'active');
  const canWrite = selectedProject?.myRole === 'member' && !projectLocked;
  async function save(taskId: string, day: string, cellEntries: Entry[], raw: string) {
    if (saving.current) return;
    const hours = Number(raw);
    if (cellEntries.length > 1 || cellEntries.some(e => !memberCanEdit(e))) return;
    if (raw !== '' && hours !== 0 && !validHours(hours)) { setActionError('Giờ phải từ 0,25 đến 24 và là bội số của 0,25.'); return; }
    saving.current = true; setBusy(true); setActionError('');
    try {
      const entry = cellEntries[0];
      if (!hours && entry) await resource.deleteEntry(entry.id);
      else if (hours && entry && entry.durationMinutes !== hours * 60) await resource.updateEntry(entry.id, { durationMinutes: hours * 60 });
      else if (hours && !entry) {
        const input = { projectId, taskId, workDate: day, durationMinutes: hours * 60, billable: false };
        const signature = JSON.stringify(input);
        if (createSignature.current !== signature) { idempotency.renew(); createSignature.current = signature; }
        await resource.createEntry(input, idempotency.key());
        idempotency.renew(); createSignature.current = '';
      }
      reload();
    } catch (failure) {
      idempotency.onError(failure); setActionError(errorMessage(failure)); reload();
      const code = failure instanceof ApiError ? failure.code : undefined;
      if (listedProject && (code === 'PROJECT_LOCKED' || code === 'PROJECT_ARCHIVED')) {
        const fallback: Project = { ...listedProject, status: code === 'PROJECT_ARCHIVED' ? 'archived' : 'submitted' };
        setLockedProject(fallback);
        resource.getProject(listedProject.id).then(fresh => { if (fresh.status !== 'active') setLockedProject(fresh); }).catch(() => undefined);
      }
    }
    finally { saving.current = false; setBusy(false); }
  }
  return <div className="pm-page">
    <div className="pm-page-head"><div><h1>Chấm công của tôi</h1><p className="hint">Ghi giờ theo công việc và tuần. Quản lý dự án gửi bảng công để duyệt.</p></div></div>
    <section className="card">
      <div className="row toolbar ts-toolbar"><label>Dự án<select value={projectId} onChange={e => { setProjectId(e.target.value); setLockedProject(null); setActionError(''); }}><option value="">Chọn dự án</option>{projects.items.filter(p => p.status !== 'archived').map(p => <option key={p.id} value={p.id}>{p.key} · {p.name}{p.status !== 'active' && ` (${PROJECT_STATUS_LABEL[p.status]})`}</option>)}</select></label>
        {projects.cursor && <Button variant="secondary" disabled={projects.loading} onClick={projects.loadMore}>Tải thêm dự án</Button>}
        <Button variant="secondary" onClick={() => setWeek(addDays(week, -7))}>Tuần trước</Button><strong>{formatDate(week)} – {formatDate(addDays(week, 6))}</strong><Button variant="secondary" onClick={() => setWeek(addDays(week, 7))}>Tuần sau</Button></div>
      {projects.error && <p role="alert">{projects.error} <Button onClick={projects.retry}>Thử lại</Button></p>}
      {!projectId && <p>Chọn dự án để xem bảng công.</p>}
      {loading && projectId && <p role="status">Đang tải…</p>}
      {error && <p role="alert">{error} <Button onClick={reload}>Thử lại</Button></p>}
      {actionError && <p role="alert">{actionError}</p>}
      {!loading && !error && data && <><div className="row"><TimesheetStatusBadge status={data.sheet.status} />{data.sheet.currentApprovalRequestId && <Link to={`/approvals/${data.sheet.currentApprovalRequestId}`}>Xem yêu cầu duyệt</Link>}</div>
        {selectedProject && projectLocked && <ProjectLockBanner status={selectedProject.status} context="timesheet" reviewRound={selectedProject.reviewRound} />}
        {data.sheet.reviewNote && <p className="notice">Lý do từ chối: {data.sheet.reviewNote}</p>}
        <WeekSummary weekStart={week} dailyMinutes={daily} totalMinutes={totalFor(entries)} />
        {selectedProject?.myRole !== 'member' && <p className="hint">Chỉ thành viên dự án được ghi giờ của mình.</p>}
        <p className="hint">Nhập giờ theo bước 0,25. Ô có nhiều bản ghi hoặc đã được duyệt chỉ hiển thị tổng.</p>
        {tasks.loading && <p role="status">Đang tải công việc…</p>}
        {tasks.error && <p role="alert">{tasks.error} <Button onClick={tasks.retry}>Thử lại</Button></p>}
        {!tasks.loading && !tasks.error && !tasks.items.length && <p>Chưa có công việc trong dự án.</p>}
        {tasks.cursor && <Button variant="secondary" disabled={tasks.loading} onClick={tasks.loadMore}>Tải thêm công việc</Button>}
        {entries.filter(entry => entries.filter(other => other.taskId === entry.taskId && other.workDate === entry.workDate).length > 1).map(entry => <form className="row" key={entry.id} onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget); void save(entry.taskId as string, entry.workDate, [entry], String(form.get('hours'))); }}><span>{tasks.items.find(task => task.id === entry.taskId)?.title ?? entry.taskId} · {formatDate(entry.workDate)}{entry.approval && ' · Đã duyệt'}</span><label>Giờ<input name="hours" type="number" min="0" max="24" step="0.25" defaultValue={entry.durationMinutes / 60} disabled={!canWrite || !isEditableWeek(data.sheet.status) || !memberCanEdit(entry) || busy} /></label>{canWrite && isEditableWeek(data.sheet.status) && memberCanEdit(entry) && <Button type="submit" disabled={busy}>Lưu bản ghi</Button>}</form>)}
        <div className="ts-grid">{tasks.items.map(task => <section className="ts-task" key={task.id}><h2>{task.key} · {task.title}</h2><p>Tổng: {formatMinutes(totalFor(entries, task.id))}</p><div className="ts-days">{weekDays(week).map(day => {
          const cell = entries.filter(e => e.taskId === task.id && e.workDate === day); const locked = cell.length > 1 || cell.some(e => !memberCanEdit(e));
          return <label key={day}>{weekdayLabel(day)} {formatDate(day)}<input key={`${task.id}-${day}-${totalFor(cell)}`} type="number" min="0" max="24" step="0.25" defaultValue={totalFor(cell) ? totalFor(cell) / 60 : ''} disabled={!canWrite || !isEditableWeek(data.sheet.status) || day > today() || busy || locked} onBlur={e => void save(task.id, day, cell, e.target.value)} aria-label={`${task.key}, ${formatDate(day)}, giờ`} />{cell.some(e => e.approval) && <small>Đã duyệt</small>}{cell.some(e => e.addedBySm || e.editedBySm) && <small>Chỉ quản lý cấp cao sửa</small>}</label>;
        })}</div></section>)}</div></>}
    </section>
  </div>;
}
