import { useTranslation } from 'react-i18next';
import { useCallback, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../../api/errorMessage';
import { resourceApi, type Project, type Task } from '../../api/resourceApi';
import { timesheetApi, type Entry } from '../../api/timesheetApi';
import { Button, DataTable, DatePicker, Field, Select } from '../../components/kit';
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
  const { t } = useTranslation('timesheets');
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
  return <section>
    <p className="hint">{t('reviewText1')}</p>
    <div className="ts-toolbar pm-review-picker">
      <Field label={t('reviewText2')}>
        <Select value={projectId} onValueChange={id => { setProjectId(id || ''); setCursor(''); }}
          items={[{ value: '', label: t('reviewText3') }, ...projects.items.map(p => ({ value: p.id, label: `${p.key} · ${p.name}` }))]} />
      </Field>
      {projects.cursor && <Button variant="secondary" disabled={projects.loading} onClick={projects.loadMore}>{t('reviewText4')}</Button>}
      <Field label={t('reviewText5')}>
        <DatePicker value={week || null} onValueChange={value => { setWeek(value || ''); setCursor(''); }} />
      </Field>
      <Field label={t('reviewText6')}>
        <Select value={status} onValueChange={value => { setStatus(value || ''); setCursor(''); }}
          items={[
            { value: '', label: t('reviewText7') },
            { value: 'draft', label: t('reviewText8') },
            { value: 'submitted', label: t('reviewText9') },
            { value: 'approved', label: t('reviewText10') },
            { value: 'rejected', label: t('reviewText11') },
          ]} />
      </Field>
    </div>
    {selectedProject && selectedProject.status !== 'active' && <ProjectLockBanner status={selectedProject.status} context="timesheet" reviewRound={selectedProject.reviewRound} action={selectedProject.status === 'submitted' && can('approvals:decide') ? <LinkButton to={`/projects/${encodeURIComponent(selectedProject.id)}/review`} variant="secondary" size="sm">{t('reviewText12')}</LinkButton> : undefined} />}
    {projects.error && <p role="alert">{projects.error} <Button onClick={projects.retry}>{t('reviewText13')}</Button></p>}{error && <p role="alert">{error} <Button onClick={reload}>{t('reviewText13')}</Button></p>}{loading && projectId && <p role="status">{t('reviewText14')}</p>}{!projectId && <p>{t('reviewText15')}</p>}
    {!loading && !error && data && <>
      <DataTable rows={data.items} rowKey={sheet => sheet.id ?? sheet.weekStart}
        caption={t('reviewText0')} empty={<p>{t('reviewText16')}</p>}
        columns={[
          { key: 'week', header: t('week'), render: sheet => {
            const range = `${formatDate(sheet.weekStart)} – ${formatDate(sheet.weekEnd)}`;
            return sheet.id ? <Link className="pm-approval-link" to={`/timesheet-review/${encodeURIComponent(sheet.id)}`}>{range}</Link> : range;
          } },
          { key: 'status', header: t('reviewText6'), render: sheet => <TimesheetStatusBadge status={sheet.status} /> },
          { key: 'total', header: t('weekTotal'), render: sheet => sheet.totalMinutes ? formatMinutes(sheet.totalMinutes) : null },
        ]}
      />
      <div className="row">
        {cursor && <Button variant="secondary" onClick={() => setCursor('')}>{t('reviewText17')}</Button>}
        {data.pageInfo.hasNext && data.pageInfo.nextCursor && <Button variant="secondary" onClick={() => setCursor(data.pageInfo.nextCursor || '')}>{t('reviewText18')}</Button>}
      </div>
    </>}
  </section>;
}

export function TimesheetReviewDetailPage() {
  const { t } = useTranslation('timesheets');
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
    if (!validHours(hours)) { setActionError(t('reviewText19')); return; }
    const input = { taskId: String(form.get('taskId')), workDate: String(form.get('workDate')), durationMinutes: hours * 60, note: String(form.get('note') || ''), billable: form.get('billable') === 'on' };
    saving.current = true; setBusy(true); setActionError('');
    try { if (editing === 'new') await sheets.add(timesheetId, input); else await sheets.update(timesheetId, editing.id, input); setEditing(null); reload(); }
    catch (failure) { setActionError(errorMessage(failure)); }
    finally { saving.current = false; setBusy(false); }
  }
  return <div className="pm-page"><div className="pm-page-head"><div><p><Link to="/timesheet-review">{t('reviewText20')}</Link></p><h1>{t('reviewText21')}</h1><p className="hint">{t('reviewText22')}</p></div></div><section className="card">
    {loading && <p role="status">{t('reviewText14')}</p>}{error && <p role="alert">{error} <Button onClick={reload}>{t('reviewText13')}</Button></p>}
    {!loading && !error && data && <><h2>{data.project.name} · {formatDate(data.sheet.weekStart)} – {formatDate(data.sheet.weekEnd)}</h2><div className="row"><TimesheetStatusBadge status={data.sheet.status} />{data.sheet.currentApprovalRequestId && <Link to={`/approvals/${data.sheet.currentApprovalRequestId}`}>{t('reviewText23')}</Link>}</div>
      {data.project.status !== 'active' && <ProjectLockBanner status={data.project.status} context="timesheet" reviewRound={data.project.reviewRound} action={data.project.status === 'submitted' && can('approvals:decide') ? <LinkButton to={`/projects/${encodeURIComponent(data.project.id)}/review`} variant="secondary" size="sm">{t('reviewText24')}</LinkButton> : undefined} />}
      {data.sheet.reviewNote && <p className="notice">{t('reviewText25')} {data.sheet.reviewNote}</p>}
      <div className="notice" role={data.budget.exceedsBudget ? 'alert' : 'status'}><strong>{data.budget.exceedsBudget ? t('reviewText26') : t('reviewText27')}</strong><p>{t('reviewText28')} {data.budget.budgetMinutes === null ? t('reviewText29') : formatMinutes(data.budget.budgetMinutes)} {t('reviewText30')} {formatMinutes(data.budget.consumedMinutes)} {t('reviewText31')} {formatMinutes(data.budget.reservedMinutes)} {t('reviewText32')} {data.budget.remainingMinutes === null ? t('reviewText29') : formatMinutes(data.budget.remainingMinutes)}{data.budget.exceedsBudget && t('shortfall', { time: formatMinutes(data.budget.shortfallMinutes) })}</p></div>
      <WeekSummary weekStart={data.sheet.weekStart} dailyMinutes={data.sheet.dailyMinutes} totalMinutes={data.sheet.totalMinutes} />
      {mayEdit && <Button disabled={busy} onClick={() => setEditing('new')}>{t('reviewText33')}</Button>}
      {actionError && <p role="alert">{actionError}</p>}
      {editing && mayEdit && <form className="form panel" onSubmit={e => void save(e)} key={editing === 'new' ? 'new' : editing.id}><h2>{editing === 'new' ? t('reviewText34') : t('reviewText35')}</h2><label>{t('reviewText36')}<select name="taskId" required defaultValue={editing === 'new' ? '' : editing.taskId ?? ''}><option value="">{t('reviewText37')}</option>{editing !== "new" && editing.taskId && !tasks.items.some(t => t.id === editing.taskId) && <option value={editing.taskId}>{labels.task(editing.taskId)}</option>}{tasks.items.map(t => <option key={t.id} value={t.id}>{t.key} · {t.title}</option>)}</select></label>{tasks.cursor && <Button type="button" variant="secondary" disabled={tasks.loading} onClick={tasks.loadMore}>{t('reviewText38')}</Button>}{tasks.error && <p role="alert">{tasks.error} <Button type="button" onClick={tasks.retry}>{t('reviewText13')}</Button></p>}<label>{t('reviewText39')}<select name="workDate" required defaultValue={editing === 'new' ? '' : editing.workDate}><option value="">{t('reviewText40')}</option>{loggableWeekDays(data.sheet.weekStart, today()).map(d => <option key={d} value={d}>{formatDate(d)}</option>)}</select></label><label>{t('reviewText41')}<input name="hours" type="number" required min="0.25" max="24" step="0.25" defaultValue={editing === 'new' ? '' : editing.durationMinutes / 60} /></label><label>{t('reviewText42')}<input name="note" maxLength={500} defaultValue={editing === 'new' ? '' : editing.note} /></label><label><input name="billable" type="checkbox" defaultChecked={editing === 'new' ? false : editing.billable} /> {t('reviewText43')}</label><div className="actions"><Button type="submit" disabled={busy}>{t('reviewText44')}</Button><Button type="button" variant="secondary" disabled={busy} onClick={() => setEditing(null)}>{t('reviewText45')}</Button></div></form>}
      <div className="ts-grid">{(data.sheet.entries ?? []).filter(entry => !entry.deletedAt).map(entry => <section className="ts-task" key={entry.id}><h3>{nameOf(entry.userId)} · {labels.task(entry.taskId)}</h3><p>{formatDate(entry.workDate)} · {formatMinutes(entry.durationMinutes)} · {entry.billable ? t('reviewText43') : t('reviewText46')}</p><p>{entry.approval ? t('reviewText10') : t('reviewText47')}{(entry.addedBySm || entry.editedBySm) && ' · ' + t('reviewText48').replace(/^·\s*/, '')}{entry.note && (' · ' + entry.note)}</p>{mayEdit && <Button variant="secondary" disabled={busy} onClick={() => setEditing(entry)}>{t('reviewText49')}</Button>}</section>)}</div>

    </>}
  </section></div>;
}
