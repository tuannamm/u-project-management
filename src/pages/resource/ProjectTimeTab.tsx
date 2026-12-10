import { useCallback, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { errorMessage } from '../../api/errorMessage';
import { timesheetApi } from '../../api/timesheetApi';
import { Button } from '../../components/kit/Button';
import { ProjectLockBanner } from '../../components/resource/ProjectLockBanner';
import { TimesheetStatusBadge } from '../../components/resource/TimesheetParts';
import { useLoad } from '../../hooks/useLoad';
import { useUserNames } from '../../hooks/useUserNames';
import { addDays, formatDate, formatMinutes, today, weekDays, weekStartOf, weekdayLabel } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { totalFor } from './timesheet/logic';
import { useProject } from './projectContext';
import './timesheet/timesheet.css';

export function ProjectTimeTab() {
  const { project, members, reload: reloadProject } = useProject();
  const { api } = usePermissions();
  const sheets = useMemo(() => timesheetApi(api), [api]);
  const [searchParams] = useSearchParams();
  const weekParam = searchParams.get('week');
  const [week, setWeek] = useState(() =>
    weekStartOf(weekParam && /^\d{4}-\d{2}-\d{2}$/.test(weekParam) ? weekParam : today()),
  );
  const [includeApproved, setIncludeApproved] = useState(false);
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const load = useCallback(() => sheets.week(project.id, week), [sheets, project.id, week]);
  const { data, error, loading, reload } = useLoad(load);
  const entries = (data?.entries ?? []).filter(e => !e.deletedAt);
  const userIds = Array.from(new Set([...members.map(m => m.userId), ...entries.map(e => e.userId)]));
  const nameOf = useUserNames(userIds);
  async function submit() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true); setActionError('');
    try { await sheets.submit(project.id, week, includeApproved); reload(); }
    catch (failure) {
      setActionError(errorMessage(failure));
      // Dự án vừa bị khóa: tải lại để hiện banner và ẩn thao tác gửi.
      if (failure instanceof ApiError && (failure.code === 'PROJECT_LOCKED' || failure.code === 'PROJECT_ARCHIVED')) reloadProject();
    }
    finally { submitting.current = false; setBusy(false); }
  }
  return <div><h2>Thời gian theo tuần</h2><div className="row toolbar"><Button variant="secondary" onClick={() => setWeek(addDays(week, -7))}>Tuần trước</Button><strong>{formatDate(week)} – {formatDate(addDays(week, 6))}</strong><Button variant="secondary" onClick={() => setWeek(addDays(week, 7))}>Tuần sau</Button></div>
    {loading && <p role="status">Đang tải…</p>}{error && <p role="alert">{error} <Button onClick={reload}>Thử lại</Button></p>}{actionError && <p role="alert">{actionError}</p>}
    {!loading && !error && data && <><div className="row"><TimesheetStatusBadge status={data.status} />{data.currentApprovalRequestId && <Link to={`/approvals/${data.currentApprovalRequestId}`}>Xem yêu cầu duyệt</Link>}</div>
      {data.reviewNote && <p className="notice">Lý do từ chối: {data.reviewNote}</p>}
      {project.status !== 'active' && <ProjectLockBanner status={project.status} context="timesheet" reviewRound={project.reviewRound} />}
      {project.myRole === 'manager' && project.status === 'active' && data.status !== 'submitted' && <div className="row"><label><input type="checkbox" checked={includeApproved} onChange={e => setIncludeApproved(e.target.checked)} /> Bao gồm bản ghi đã duyệt</label><Button disabled={busy} onClick={() => void submit()}>{data.status === 'draft' ? 'Gửi duyệt bảng công' : 'Gửi lại bảng công'}</Button></div>}
      <p className="hint">Trạng thái và gửi duyệt áp dụng cho toàn bộ dự án trong tuần.</p>
      <div className="ts-grid">{userIds.map(userId => { const own = entries.filter(e => e.userId === userId); return <section className="ts-task" key={userId}><h3>{nameOf(userId)}</h3><p>Tổng: {formatMinutes(totalFor(own))}</p><div className="ts-days">{weekDays(week).map(day => <div key={day}>{weekdayLabel(day)} {formatDate(day)}<br /><strong>{formatMinutes(totalFor(own, undefined, day))}</strong></div>)}</div>{own.some(e => e.approval) && <p>Gồm bản ghi đã duyệt</p>}</section>; })}</div>
      {!userIds.length && <p>Chưa có thành viên hoặc bản ghi.</p>}</>}
  </div>;
}
