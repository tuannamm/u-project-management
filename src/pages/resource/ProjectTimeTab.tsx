import { useTranslation } from 'react-i18next';
import { ExportButton } from '../../components/resource/ExportButton';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { errorMessage } from '../../api/errorMessage';
import { timesheetApi } from '../../api/timesheetApi';
import { Avatar } from '../../components/kit/Avatar';
import { IconChevronLeft, IconChevronRight } from '../../components/kit/icons';
import { Button } from '../../components/kit/Button';
import { Dialog } from '../../components/kit/Overlays';
import { ConfirmButton } from '../../components/resource/ConfirmButton';
import { ProjectLockBanner } from '../../components/resource/ProjectLockBanner';
import { TimesheetStatusBadge } from '../../components/resource/TimesheetParts';
import { useLoad } from '../../hooks/useLoad';
import { useUserNames } from '../../hooks/useUserNames';
import { addDays, formatDate, formatMinutes, today, weekDays, weekStartOf, weekdayLabel } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { usePendingApproval } from '../approvals/useWithdrawApproval';
import { totalFor } from './timesheet/logic';
import { useProject } from './projectContext';
import './timesheet/timesheet.css';

function displayMinutes(minutes: number) {
  return minutes === 0 ? '' : formatMinutes(minutes);
}

export function ProjectTimeTab() {
  const { t } = useTranslation('timesheets');
  const { project, members, reload: reloadProject } = useProject();
  const { api } = usePermissions();
  const sheets = useMemo(() => timesheetApi(api), [api]);
  const [searchParams] = useSearchParams();
  const weekParam = searchParams.get('week');
  const [week, setWeek] = useState(() =>
    weekStartOf(weekParam && /^\d{4}-\d{2}-\d{2}$/.test(weekParam) ? weekParam : today()),
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [includeApproved, setIncludeApproved] = useState(false);
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const load = useCallback(() => sheets.week(project.id, week), [sheets, project.id, week]);
  const { data, error, loading, reload } = useLoad(load);
  const pendingApproval = usePendingApproval(api, data?.currentApprovalRequestId, data?.status === 'submitted');
  const entries = (data?.entries ?? []).filter(e => !e.deletedAt);
  const userIds = Array.from(new Set([...members.map(m => m.userId), ...entries.map(e => e.userId)]));
  const nameOf = useUserNames(userIds);
  function openConfirm() {
    setIncludeApproved(false);
    setConfirmOpen(true);
  }
  function closeConfirm() {
    if (busy) return;
    setConfirmOpen(false);
  }
  async function submit() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true); setActionError('');
    try {
      await sheets.submit(project.id, week, includeApproved);
      setConfirmOpen(false);
      reload();
    } catch (failure) {
      setActionError(errorMessage(failure));
      setConfirmOpen(false);
      // Dự án vừa bị khóa: tải lại để hiện banner và ẩn thao tác gửi.
      if (failure instanceof ApiError && (failure.code === 'PROJECT_LOCKED' || failure.code === 'PROJECT_ARCHIVED')) reloadProject();
    }
    finally { submitting.current = false; setBusy(false); }
  }
  const days = weekDays(week);
  const currentDay = today();
  const canSubmit = !loading && !error && Boolean(data) && project.myRole === 'manager' && project.status === 'active' && data?.status !== 'submitted';
  const submitLabel = data?.status === 'draft' ? t('reviewText54') : t('reviewText55');
  return (
    <div className="pm-week">
      <div className="pm-tab-head">
        <h2>{t('reviewText50')}</h2>
        {!loading && !error && data && <TimesheetStatusBadge status={data.status} />}
        <div className="pm-week-nav">
          <Button icon variant="secondary" aria-label={t('prevWeek')} onClick={() => setWeek(addDays(week, -7))}>
            <IconChevronLeft />
          </Button>
          <strong aria-live="polite">{formatDate(week)} – {formatDate(days[6])}</strong>
          <Button icon variant="secondary" aria-label={t('nextWeek')} onClick={() => setWeek(addDays(week, 7))}>
            <IconChevronRight />
          </Button>
          {week !== weekStartOf(currentDay) && (
            <Button variant="ghost" onClick={() => setWeek(weekStartOf(currentDay))}>{t('thisWeek')}</Button>
          )}
        </div>
        <div className="pm-tab-head__actions">
          {canSubmit && (
            <Button disabled={busy} onClick={openConfirm}>{submitLabel}</Button>
          )}
          <ExportButton align="end" type="project-time-entries" params={{ projectId: project.id }} filters={{ from: week, to: days[6] }} />
        </div>
      </div>
      {loading && <p role="status">{t('reviewText14')}</p>}
      {error && <p role="alert">{error} <Button onClick={reload}>{t('reviewText13')}</Button></p>}
      {actionError && <p role="alert">{actionError}</p>}
      {!loading && !error && data && <>
        {data.currentApprovalRequestId && <Link to={`/approvals/${data.currentApprovalRequestId}`}>{t('reviewText23')}</Link>}
        {data.status === 'submitted' && pendingApproval.canWithdraw && (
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
        {data.reviewNote && <p className="notice">{t('reviewText25')} {data.reviewNote}</p>}
        {project.status !== 'active' && <ProjectLockBanner status={project.status} context="timesheet" reviewRound={project.reviewRound} />}
        {userIds.length ? (
          <div className="pm-week-scroll" role="region" aria-label={t('week')} tabIndex={0}>
            <table aria-label={t('reviewText50')}>
              <thead>
                <tr>
                  <th scope="col">{t('member')}</th>
                  {days.map(day => (
                    <th scope="col" key={day} aria-current={day === currentDay ? 'date' : undefined}>
                      {weekdayLabel(day)}
                      <time dateTime={day} title={formatDate(day)}>{formatDate(day).slice(0, 5)}</time>
                    </th>
                  ))}
                  <th scope="col">{t('total')}</th>
                </tr>
              </thead>
              <tbody>
                {userIds.map(userId => {
                  const own = entries.filter(e => e.userId === userId);
                  const name = nameOf(userId);
                  return (
                    <tr key={userId}>
                      <th scope="row">
                        <div className="pm-week-member"><Avatar name={name} decorative size="sm" shape="circle" />{name}</div>
                        {own.some(e => e.approval) && <small>{t('reviewText58')}</small>}
                      </th>
                      {days.map(day => <td key={day}>{displayMinutes(totalFor(own, undefined, day))}</td>)}
                      <td>{displayMinutes(totalFor(own))}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{t('dayTotal')}</th>
                  {days.map(day => <td key={day}>{displayMinutes(totalFor(entries, undefined, day))}</td>)}
                  <td>{displayMinutes(totalFor(entries))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : <p>{t('reviewText59')}</p>}
        <p className="hint">{t('reviewText56')}</p>
      </>}
      {data && (
        <Dialog
          open={confirmOpen}
          onOpenChange={(next) => { if (!next) closeConfirm(); }}
          title={submitLabel}
          description={t('submitDialogSummary', { from: formatDate(week), to: formatDate(days[6]) })}
          footer={(
            <>
              <Button variant="ghost" size="sm" disabled={busy} onClick={closeConfirm}>{t('reviewText45')}</Button>
              <Button size="sm" disabled={busy} onClick={() => void submit()}>{t('submitConfirm')}</Button>
            </>
          )}
        >
          <div className="pm-dialog-form">
            <label className="pm-week-include-approved">
              <input
                type="checkbox"
                checked={includeApproved}
                onChange={e => setIncludeApproved(e.target.checked)}
              />
              <span>{t('reviewText53')}</span>
            </label>
            <p className="pm-week-include-hint">{t('includeApprovedHint')}</p>
          </div>
        </Dialog>
      )}
    </div>
  );
}
