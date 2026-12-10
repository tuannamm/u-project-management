import { useCallback, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../../api/errorMessage';
import { resourceApi, type Project, type Task } from '../../api/resourceApi';
import { timesheetApi, type Entry } from '../../api/timesheetApi';
import { Button } from '../../components/kit/Button';
import { LinkButton } from '../../components/resource/LinkButton';
import { ProjectLockBanner } from '../../components/resource/ProjectLockBanner';
import { TimesheetStatusBadge, WeekSummary } from '../../components/resource/TimesheetParts';
import { useEntryLabels } from '../../hooks/useEntryLabels';
import { useLoad } from '../../hooks/useLoad';
import { useMeId } from '../../hooks/useMe';
import { useUserNames } from '../../hooks/useUserNames';
import { formatDate, formatMinutes, loggableWeekDays, today, weekStartOf } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { validHours } from './timesheet/logic';
import { usePickerPages } from './timesheet/usePickerPages';
import './timesheet/timesheet.css';

export function TimesheetReviewListPage() {
  const { api, can } = usePermissions();
  const sheets = useMemo(() => timesheetApi(api), [api]);
  const [projectId, setProjectId] = useState('');
  const [week, setWeek] = useState('');
  const [status, setStatus] = useState('');
  const [cursor, setCursor] = useState('');
  const projects = usePickerPages<Project>(api, '/projects');
  const selectedProject = projects.items.find(p => p.id === projectId);
  const load = useCallback(() => projectId ? sheets.list(projectId, { status, weekStart: week ? weekStartOf(week) : undefined, cursor }) : Promise.resolve(null), [sheets, projectId, status, week, cursor]);
  const { data, error, loading, reload } = useLoad(load);
  return <div className="pm-page"><div className="pm-page-head"><div><h1>Bảng chấm công</h1><p className="hint">Xem bảng công dự án và ảnh hưởng ngân sách.</p></div></div><section className="card">
    <div className="row toolbar ts-toolbar"><label>Dự án<select value={projectId} onChange={e => { setProjectId(e.target.value); setCursor(''); }}><option value="">Chọn dự án</option>{projects.items.map(p => <option key={p.id} value={p.id}>{p.key} · {p.name}</option>)}</select></label>{projects.cursor && <Button variant="secondary" disabled={projects.loading} onClick={projects.loadMore}>Tải thêm dự án</Button>}<label>Tuần chứa ngày<input type="date" value={week} onChange={e => { setWeek(e.target.value); setCursor(''); }} /></label><label>Trạng thái<select value={status} onChange={e => { setStatus(e.target.value); setCursor(''); }}><option value="">Tất cả</option><option value="draft">Nháp</option><option value="submitted">Đã gửi</option><option value="approved">Đã duyệt</option><option value="rejected">Từ chối</option></select></label></div>
    {selectedProject && selectedProject.status !== 'active' && <ProjectLockBanner status={selectedProject.status} context="timesheet" reviewRound={selectedProject.reviewRound} action={selectedProject.status === 'submitted' && can('approvals:decide') ? <LinkButton to={`/projects/${encodeURIComponent(selectedProject.id)}/review`} variant="secondary" size="sm">Xem xét dự án</LinkButton> : undefined} />}
    {projects.error && <p role="alert">{projects.error} <Button onClick={projects.retry}>Thử lại</Button></p>}{error && <p role="alert">{error} <Button onClick={reload}>Thử lại</Button></p>}{loading && projectId && <p role="status">Đang tải…</p>}{!projectId && <p>Chọn dự án để xem bảng công.</p>}
    {!loading && !error && data && <><div className="ts-grid">{data.items.map(sheet => <div className="ts-task" key={sheet.id ?? sheet.weekStart}><Link to={`/timesheet-review/${sheet.id}`}>{formatDate(sheet.weekStart)} – {formatDate(sheet.weekEnd)}</Link><div className="row"><TimesheetStatusBadge status={sheet.status} /><span>{formatMinutes(sheet.totalMinutes)}</span></div></div>)}</div>{!data.items.length && <p>Không có bảng công phù hợp.</p>}<div className="row">{cursor && <Button variant="secondary" onClick={() => setCursor('')}>Trang đầu</Button>}{data.pageInfo.hasNext && data.pageInfo.nextCursor && <Button variant="secondary" onClick={() => setCursor(data.pageInfo.nextCursor || '')}>Trang tiếp</Button>}</div></>}
  </section></div>;
}

export function TimesheetReviewDetailPage() {
  const { timesheetId = '' } = useParams();
  const { api, can } = usePermissions();
  const me = useMeId();
  const resource = useMemo(() => resourceApi(api), [api]);
  const sheets = useMemo(() => timesheetApi(api), [api]);
  const [editing, setEditing] = useState<Entry | 'new' | null>(null);
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const load = useCallback(async () => { const sheet = await sheets.get(timesheetId); const [budget, project, members] = await Promise.all([sheets.budget(timesheetId), resource.getProject(sheet.projectId), resource.listMembers(sheet.projectId)]); return { sheet, budget, project, members: members.items }; }, [sheets, timesheetId, resource]);
  const { data, error, loading, reload } = useLoad(load);
  const tasks = usePickerPages<Task>(api, data ? `/projects/${encodeURIComponent(data.sheet.projectId)}/tasks` : null);
  const labels = useEntryLabels(data?.sheet.entries ?? []);
  const nameOf = useUserNames((data?.sheet.entries ?? []).map(entry => entry.userId));
  const mayEdit = !!data && data.project.status === 'active' && can('timesheets:read-all') && can('approvals:decide') && data.sheet.status === 'submitted' && data.project.managerId !== me && !data.members.some(m => m.userId === me);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!data || !editing || saving.current) return;
    const form = new FormData(event.currentTarget); const hours = Number(form.get('hours'));
    if (!validHours(hours)) { setActionError('Giờ phải từ 0,25 đến 24 và là bội số của 0,25.'); return; }
    const input = { taskId: String(form.get('taskId')), workDate: String(form.get('workDate')), durationMinutes: hours * 60, note: String(form.get('note') || ''), billable: form.get('billable') === 'on' };
    saving.current = true; setBusy(true); setActionError('');
    try { if (editing === 'new') await sheets.add(timesheetId, input); else await sheets.update(timesheetId, editing.id, input); setEditing(null); reload(); }
    catch (failure) { setActionError(errorMessage(failure)); }
    finally { saving.current = false; setBusy(false); }
  }
  return <div className="pm-page"><div className="pm-page-head"><div><p><Link to="/timesheet-review">← Bảng chấm công</Link></p><h1>Chi tiết bảng công</h1><p className="hint">Kiểm tra giờ và ngân sách trước khi xử lý yêu cầu duyệt.</p></div></div><section className="card">
    {loading && <p role="status">Đang tải…</p>}{error && <p role="alert">{error} <Button onClick={reload}>Thử lại</Button></p>}
    {!loading && !error && data && <><h2>{data.project.name} · {formatDate(data.sheet.weekStart)} – {formatDate(data.sheet.weekEnd)}</h2><div className="row"><TimesheetStatusBadge status={data.sheet.status} />{data.sheet.currentApprovalRequestId && <Link to={`/approvals/${data.sheet.currentApprovalRequestId}`}>Xem yêu cầu duyệt</Link>}</div>
      {data.project.status !== 'active' && <ProjectLockBanner status={data.project.status} context="timesheet" reviewRound={data.project.reviewRound} action={data.project.status === 'submitted' && can('approvals:decide') ? <LinkButton to={`/projects/${encodeURIComponent(data.project.id)}/review`} variant="secondary" size="sm">Đi tới màn xem xét dự án</LinkButton> : undefined} />}
      {data.sheet.reviewNote && <p className="notice">Lý do từ chối: {data.sheet.reviewNote}</p>}
      <div className="notice" role={data.budget.exceedsBudget ? 'alert' : 'status'}><strong>{data.budget.exceedsBudget ? 'Vượt ngân sách' : 'Ảnh hưởng ngân sách'}</strong><p>Ngân sách: {data.budget.budgetMinutes === null ? 'Không giới hạn' : formatMinutes(data.budget.budgetMinutes)} · Đã dùng: {formatMinutes(data.budget.consumedMinutes)} · Đang giữ: {formatMinutes(data.budget.reservedMinutes)} · Còn lại: {data.budget.remainingMinutes === null ? 'Không giới hạn' : formatMinutes(data.budget.remainingMinutes)}{data.budget.exceedsBudget && ` · Thiếu: ${formatMinutes(data.budget.shortfallMinutes)}`}</p></div>
      <WeekSummary weekStart={data.sheet.weekStart} dailyMinutes={data.sheet.dailyMinutes} totalMinutes={data.sheet.totalMinutes} />
      {mayEdit && <Button disabled={busy} onClick={() => setEditing('new')}>Thêm bản ghi</Button>}
      {actionError && <p role="alert">{actionError}</p>}
      {editing && mayEdit && <form className="form panel" onSubmit={e => void save(e)} key={editing === 'new' ? 'new' : editing.id}><h2>{editing === 'new' ? 'Thêm bản ghi của bạn' : 'Điều chỉnh bản ghi'}</h2><label>Công việc<select name="taskId" required defaultValue={editing === 'new' ? '' : editing.taskId ?? ''}><option value="">Chọn công việc</option>{editing !== "new" && editing.taskId && !tasks.items.some(t => t.id === editing.taskId) && <option value={editing.taskId}>{labels.task(editing.taskId)}</option>}{tasks.items.map(t => <option key={t.id} value={t.id}>{t.key} · {t.title}</option>)}</select></label>{tasks.cursor && <Button type="button" variant="secondary" disabled={tasks.loading} onClick={tasks.loadMore}>Tải thêm công việc</Button>}{tasks.error && <p role="alert">{tasks.error} <Button type="button" onClick={tasks.retry}>Thử lại</Button></p>}<label>Ngày<select name="workDate" required defaultValue={editing === 'new' ? '' : editing.workDate}><option value="">Chọn ngày</option>{loggableWeekDays(data.sheet.weekStart, today()).map(d => <option key={d} value={d}>{formatDate(d)}</option>)}</select></label><label>Giờ<input name="hours" type="number" required min="0.25" max="24" step="0.25" defaultValue={editing === 'new' ? '' : editing.durationMinutes / 60} /></label><label>Ghi chú<input name="note" maxLength={500} defaultValue={editing === 'new' ? '' : editing.note} /></label><label><input name="billable" type="checkbox" defaultChecked={editing === 'new' ? false : editing.billable} /> Tính phí</label><div className="actions"><Button type="submit" disabled={busy}>Lưu</Button><Button type="button" variant="secondary" disabled={busy} onClick={() => setEditing(null)}>Hủy</Button></div></form>}
      <div className="ts-grid">{(data.sheet.entries ?? []).filter(entry => !entry.deletedAt).map(entry => <section className="ts-task" key={entry.id}><h3>{nameOf(entry.userId)} · {labels.task(entry.taskId)}</h3><p>{formatDate(entry.workDate)} · {formatMinutes(entry.durationMinutes)} · {entry.billable ? 'Tính phí' : 'Không tính phí'}</p><p>{entry.approval ? 'Đã duyệt' : 'Chưa duyệt'}{(entry.addedBySm || entry.editedBySm) && ' · Quản lý cấp cao'}{entry.note && (' · ' + entry.note)}</p>{mayEdit && <Button variant="secondary" disabled={busy} onClick={() => setEditing(entry)}>Điều chỉnh</Button>}</section>)}</div>

    </>}
  </section></div>;
}
