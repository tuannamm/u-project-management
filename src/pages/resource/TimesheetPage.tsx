import { useTranslation } from 'react-i18next';
import { ExportButton } from '../../components/resource/ExportButton';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { errorMessage } from '../../api/errorMessage';
import { resourceApi, type Project, type Task } from '../../api/resourceApi';
import { timesheetApi, type Entry } from '../../api/timesheetApi';
import { Alert, Button, Card, CardBody, EmptyState, Field, IconCheckSquare, IconChevronLeft, IconChevronRight, IconClock, IconFolderKanban, Input, Select, SkeletonText } from '../../components/kit';
import { ConfirmButton } from '../../components/resource/ConfirmButton';
import { LinkButton } from '../../components/resource/LinkButton';
import { PROJECT_STATUS_LABEL } from '../../components/resource/labels';
import { ProjectLockBanner } from '../../components/resource/ProjectLockBanner';
import { TimesheetStatusBadge } from '../../components/resource/TimesheetParts';
import { useLoad } from '../../hooks/useLoad';
import { useIdempotencyKey } from '../../hooks/useIdempotencyKey';
import { useMeId } from '../../hooks/useMe';
import { addDays, formatDate, formatMinutes, today, weekDays, weekStartOf, weekdayLabel } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { usePendingApproval } from '../approvals/useWithdrawApproval';
import { memberCanEdit, totalFor, validHours } from './timesheet/logic';
import { usePickerPages } from './timesheet/usePickerPages';
import './project/resource-pages.css';
import './timesheet/timesheet.css';

export const isEditableWeek = (status: string): boolean => status !== 'submitted';
export function TimesheetPage() {
  const { t } = useTranslation('timesheets');
  const T = {
    title: t('title'),
    intro: t('intro'),
    project: t('project'),
    chooseProject: t('chooseProject'),
    searchProject: t('searchProject'),
    loadMoreProjects: t('loadMoreProjects'),
    prevWeek: t('prevWeek'),
    nextWeek: t('nextWeek'),
    thisWeek: t('thisWeek'),
    week: t('week'),
    pickTitle: t('pickTitle'),
    pickText: t('pickText'),
    noProjectTitle: t('noProjectTitle'),
    noProjectText: t('noProjectText'),
    noTaskTitle: t('noTaskTitle'),
    noTaskText: t('noTaskText'),
    loading: t('loading'),
    loadingTasks: t('loadingTasks'),
    retry: t('retry'),
    loadError: t('loadError'),
    saveError: t('saveError'),
    invalidHours: t('invalidHours'),
    approvalLink: t('approvalLink'),
    rejected: t('rejected'),
    membersOnly: t('membersOnly'),
    help: t('help'),
    caption: t('caption'),
    task: t('task'),
    total: t('total'),
    dayTotal: t('dayTotal'),
    weekTotal: t('weekTotal'),
    loadMoreTasks: t('loadMoreTasks'),
    approved: t('approved'),
    smOnly: t('smOnly'),
    hours: t('hours'),
    multiTitle: t('multiTitle'),
    saveEntry: t('saveEntry'),
    hoursLabel: (key: string, date: string) => t('hoursLabel', { key, date }),
  };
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
    return { key: `${projectId}|${week}`, sheet: await sheets.week(projectId, week) };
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
    if (raw !== '' && hours !== 0 && !validHours(hours)) { setActionError(T.invalidHours); return; }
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
  const shown = !error && data && data.key === `${projectId}|${week}` ? data.sheet : null;
  const pendingApproval = usePendingApproval(api, shown?.currentApprovalRequestId, shown?.status === 'submitted');
  const days = weekDays(week);
  const thisWeek = weekStartOf(today());
  const choices = projects.items.filter(p => p.status !== 'archived').map(p => ({ value: p.id, label: `${p.key} · ${p.name}${p.status !== 'active' ? ` (${PROJECT_STATUS_LABEL[p.status]})` : ''}` }));
  const editable = Boolean(shown && canWrite && isEditableWeek(shown.status));
  const multi = entries.filter(entry => entries.filter(other => other.taskId === entry.taskId && other.workDate === entry.workDate).length > 1);
  const retry = (action: () => void) => <Button variant="secondary" size="sm" onClick={action}>{T.retry}</Button>;
  return (
    <div className="pm-page">
      <div className="pm-page-head pm-page-head--actions">
        <h1>{T.title}</h1>
        <p className="hint">{T.intro}</p>
        <div className="pm-toolbar__actions">
          <ExportButton align="end" type="my-time-entries" filters={{ from: week, to: addDays(week, 6) }} />
        </div>
      </div>

      <Card>
        <CardBody className="ts-toolbar">
          <div className="ts-project">
            <Field label={T.project}>
              <Select
                searchable
                searchPlaceholder={T.searchProject}
                placeholder={T.chooseProject}
                items={choices}
                value={projectId || null}
                onValueChange={value => { setProjectId(value ?? ''); setLockedProject(null); setActionError(''); }}
              />
            </Field>
            {projects.cursor && <Button variant="ghost" disabled={projects.loading} onClick={projects.loadMore}>{T.loadMoreProjects}</Button>}
          </div>
          <div className="ts-week" role="group" aria-label={T.week}>
            <Button variant="secondary" icon aria-label={T.prevWeek} onClick={() => setWeek(addDays(week, -7))}><IconChevronLeft aria-hidden="true" /></Button>
            <strong aria-live="polite">{formatDate(week)} – {formatDate(addDays(week, 6))}</strong>
            <Button variant="secondary" icon aria-label={T.nextWeek} onClick={() => setWeek(addDays(week, 7))}><IconChevronRight aria-hidden="true" /></Button>
            <Button variant="ghost" disabled={week === thisWeek} onClick={() => setWeek(thisWeek)}>{T.thisWeek}</Button>
          </div>
        </CardBody>
      </Card>

      {projects.error && <Alert tone="err" title={T.loadError} action={retry(projects.retry)}>{projects.error}</Alert>}
      {error && <Alert tone="err" title={T.loadError} action={retry(reload)}>{error}</Alert>}
      {actionError && <Alert tone="err" title={T.saveError}>{actionError}</Alert>}

      {!projectId && !projects.error && (
        <Card>
          {!projects.loading && !projects.cursor && choices.length === 0
            ? <EmptyState icon={<IconFolderKanban />} title={T.noProjectTitle}>{T.noProjectText}</EmptyState>
            : <EmptyState icon={<IconClock />} title={T.pickTitle}>{T.pickText}</EmptyState>}
        </Card>
      )}
      {projectId && loading && !shown && <SkeletonText lines={5} label={T.loading} />}

      {shown && (
        <>
          <div className="ts-status">
            <TimesheetStatusBadge status={shown.status} />
            <span>{T.weekTotal}: <strong>{formatMinutes(totalFor(entries))}</strong></span>
            {shown.currentApprovalRequestId && <LinkButton to={`/approvals/${shown.currentApprovalRequestId}`} variant="ghost" size="sm">{T.approvalLink}</LinkButton>}
            {shown.status === 'submitted' && pendingApproval.canWithdraw && (
              <ConfirmButton
                variant="secondary"
                disabled={busy}
                confirmLabel={t('approvals:withdrawConfirm')}
                onConfirm={async () => {
                  setBusy(true); setActionError('');
                  try {
                    await pendingApproval.withdraw();
                    reload();
                  } catch (failure) {
                    setActionError(errorMessage(failure));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t('approvals:withdraw')}
              </ConfirmButton>
            )}
          </div>
          {selectedProject && projectLocked && <ProjectLockBanner status={selectedProject.status} context="timesheet" reviewRound={selectedProject.reviewRound} />}
          {shown.reviewNote && <Alert tone="warn" title={`${T.rejected}${shown.reviewNote}`} />}
          {selectedProject?.myRole !== 'member' && <p className="hint">{T.membersOnly}</p>}

          <Card>
            {tasks.error && <div className="pm-alert-wrap"><Alert tone="err" title={T.loadError} action={retry(tasks.retry)}>{tasks.error}</Alert></div>}
            {tasks.loading && !tasks.items.length && <CardBody><SkeletonText lines={4} label={T.loadingTasks} /></CardBody>}
            {!tasks.loading && !tasks.error && !tasks.items.length && <EmptyState icon={<IconCheckSquare />} title={T.noTaskTitle}>{T.noTaskText}</EmptyState>}
            {tasks.items.length > 0 && (
              <div className="ts-scroll">
                <table className="ts-table">
                  <caption className="dtx-sr">{T.caption}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{T.task}</th>
                      {days.map(day => <th scope="col" key={day} data-today={day === today() ? '' : undefined}>{weekdayLabel(day)}<small>{formatDate(day).slice(0, 5)}</small></th>)}
                      <th scope="col">{T.total}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.items.map(task => (
                      <tr key={task.id}>
                        <th scope="row">{task.key} · {task.title}</th>
                        {days.map(day => {
                          const cell = entries.filter(e => e.taskId === task.id && e.workDate === day);
                          const locked = cell.length > 1 || cell.some(e => !memberCanEdit(e));
                          return (
                            <td key={day}>
                              <Input key={`${task.id}-${day}-${totalFor(cell)}`} type="number" inputMode="decimal" min="0" max="24" step="0.25" defaultValue={totalFor(cell) ? totalFor(cell) / 60 : ''} disabled={!editable || day > today() || busy || locked} onBlur={e => void save(task.id, day, cell, e.target.value)} aria-label={T.hoursLabel(task.key, formatDate(day))} />
                              {cell.some(e => e.approval) && <small>{T.approved}</small>}
                              {cell.some(e => e.addedBySm || e.editedBySm) && <small>{T.smOnly}</small>}
                            </td>
                          );
                        })}
                        <td className="ts-total">{formatMinutes(totalFor(entries, task.id))}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row">{T.dayTotal}</th>
                      {days.map(day => <td key={day}>{formatMinutes(daily[day])}</td>)}
                      <td className="ts-total">{formatMinutes(totalFor(entries))}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
            {(tasks.items.length > 0 || tasks.cursor) && (
              <div className="pm-card-foot ts-foot">
                <span className="hint">{T.help}</span>
                {tasks.cursor && <Button variant="secondary" size="sm" disabled={tasks.loading} onClick={tasks.loadMore}>{T.loadMoreTasks}</Button>}
              </div>
            )}
          </Card>

          {multi.length > 0 && (
            <Card aria-label={T.multiTitle}>
              <CardBody>
                <h2 className="ts-multi-title">{T.multiTitle}</h2>
                {multi.map(entry => (
                  <form className="ts-multi" key={entry.id} onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget); void save(entry.taskId as string, entry.workDate, [entry], String(form.get('hours'))); }}>
                    <span>{tasks.items.find(task => task.id === entry.taskId)?.title ?? entry.taskId} · {formatDate(entry.workDate)}{entry.approval && ` · ${T.approved}`}</span>
                    <Field label={T.hours}><Input name="hours" type="number" min="0" max="24" step="0.25" defaultValue={entry.durationMinutes / 60} disabled={!editable || !memberCanEdit(entry) || busy} /></Field>
                    {editable && memberCanEdit(entry) && <Button type="submit" variant="secondary" disabled={busy}>{T.saveEntry}</Button>}
                  </form>
                ))}
              </CardBody>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
