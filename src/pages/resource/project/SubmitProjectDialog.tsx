import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../../api/apiClient';
import { errorMessage } from '../../../api/errorMessage';
import { resourceApi, type Project, type TaskStatus, type TimesheetStatus } from '../../../api/resourceApi';
import { timesheetApi } from '../../../api/timesheetApi';
import { Alert } from '../../../components/kit/Alert';
import { Badge } from '../../../components/kit/Badge';
import { Button } from '../../../components/kit/Button';
import { IconCheckCircle, IconCircleAlert } from '../../../components/kit/icons';
import { Dialog } from '../../../components/kit/Overlays';
import { SkeletonText } from '../../../components/kit/Skeleton';
import { TASK_STATUS_LABEL, TIMESHEET_STATUS_LABEL } from '../../../components/resource/labels';
import { TaskLink } from '../../../components/resource/TaskLink';
import { formatDate } from '../../../lib/week';
import { usePermissions } from '../../../permissions/PermissionsProvider';
import { buildReadinessChecklist, extractNotReadyReasons, type ReadinessChecklist } from './projectReviewLogic';

type DialogStep = 'checklist' | 'confirm';

/**
 * Hộp thoại nộp dự án: kiểm tra điều kiện readiness (kèm liên kết tới mục chưa đạt),
 * xác nhận nộp và xử lý lỗi PROJECT_NOT_READY.
 */
export function SubmitProjectDialog({
  open,
  project,
  onOpenChange,
  onSubmitted,
}: {
  open: boolean;
  project: Project;
  onOpenChange: (open: boolean) => void;
  onSubmitted: (updated: Project) => void;
}) {
  const { t } = useTranslation('projects');
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [step, setStep] = useState<DialogStep>('checklist');
  const [checklist, setChecklist] = useState<ReadinessChecklist | null>(null);
  const [loading, setLoading] = useState(false);
  const [readinessError, setReadinessError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const submitting = useRef(false);
  const sheets = useMemo(() => timesheetApi(api), [api]);
  const [approvalLabels, setApprovalLabels] = useState<Record<string, string>>({});

  // Tên công việc / tuần cho các yêu cầu đang chờ; không tra được thì giữ nhãn chung, không hiện id.
  useEffect(() => {
    let active = true;
    (checklist?.pendingApprovals ?? []).forEach((item) => {
      const label =
        item.subjectType === 'task'
          ? resource.getTask(item.subjectId).then((task) => t('approvalTask', { key: task.key, title: task.title }))
          : sheets.get(item.subjectId).then((sheet) => t('approvalWeek', { date: formatDate(sheet.weekStart) }));
      label
        .then((text) => {
          if (active) setApprovalLabels((current) => ({ ...current, [item.subjectId]: text }));
        })
        .catch(() => undefined);
    });
    return () => {
      active = false;
    };
  }, [checklist, resource, sheets, t]);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setStep('checklist');
    setReadinessError(null);
    setSubmitError(null);
    setLoading(true);
    resource
      .submitReadiness(project.id)
      .then((res) => {
        if (!active) return;
        setChecklist(buildReadinessChecklist(res.ready, res.reasons));
      })
      .catch((failure) => {
        if (!active) return;
        setReadinessError(errorMessage(failure));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, project.id, resource, reloadCount]);

  function close() {
    if (busy) return;
    onOpenChange(false);
  }

  async function handleConfirmSubmit() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setSubmitError(null);
    try {
      const updated = await resource.submitProject(project.id);
      onSubmitted(updated);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'PROJECT_NOT_READY') {
        const nextChecklist = buildReadinessChecklist(false, extractNotReadyReasons(failure.details));
        setChecklist(nextChecklist);
        setStep('checklist');
        setSubmitError(errorMessage(failure));
      } else {
        setSubmitError(errorMessage(failure));
      }
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const projectTasksUrl = `/projects/${encodeURIComponent(project.id)}/tasks`;

  const footer =
    step === 'checklist' ? (
      <>
        <Button variant="ghost" size="sm" onClick={close} disabled={busy}>
          {t('close')}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={loading || busy}
          onClick={() => setReloadCount((c) => c + 1)}
        >
          {t('checkAgain')}
        </Button>
        <Button
          size="sm"
          disabled={!checklist?.ready || loading || busy}
          onClick={() => {
            setSubmitError(null);
            setStep('confirm');
          }}
        >
          {t('continueSubmit')}
        </Button>
      </>
    ) : (
      <>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => {
            setSubmitError(null);
            setStep('checklist');
          }}
        >
          {t('back')}
        </Button>
        <Button size="sm" disabled={busy} onClick={() => void handleConfirmSubmit()}>
          {t(busy ? 'submitting' : 'confirmSubmit')}
        </Button>
      </>
    );

  const tasksPassed = Boolean(checklist && !checklist.noTasks && checklist.incompleteTasks.length === 0);
  const weeksPassed = Boolean(checklist && checklist.unapprovedWeeks.length === 0);
  const approvalsPassed = Boolean(checklist && checklist.pendingApprovals.length === 0);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title={t('submit')}
      description={t('submitDescription', { key: project.key })}
      footer={footer}
    >
      {step === 'checklist' && (
        <div className="pm-dialog-form">
          {submitError && <Alert tone="err">{submitError}</Alert>}
          {readinessError && (
            <Alert
              tone="err"
              title={t('readinessError')}
              action={
                <Button variant="secondary" size="sm" onClick={() => setReloadCount((c) => c + 1)}>
                  {t('retry')}
                </Button>
              }
            >
              {readinessError}
            </Alert>
          )}

          {loading && !checklist && <SkeletonText lines={4} />}

          {checklist && (
            <>
              {checklist.ready && !submitError && (
                <Alert tone="ok" title={t('readyTitle')}>
                  {t('readyDescription')}
                </Alert>
              )}

              <ul className="pm-readiness-list" aria-label={t('readinessChecklist')}>
                <li className="pm-readiness-item">
                  <span
                    className={`pm-readiness-icon ${checklist.noTasks ? 'dtx-tone-err' : 'dtx-tone-ok'}`}
                    aria-hidden="true"
                  >
                    {checklist.noTasks ? <IconCircleAlert size={18} /> : <IconCheckCircle size={18} />}
                  </span>
                  <div className="pm-readiness-body">
                    <div className="pm-readiness-title">
                      <span>{t('oneTask')}</span>
                      <Badge size="sm" tone={checklist.noTasks ? 'err' : 'ok'}>
                        {t(checklist.noTasks ? 'notPassed' : 'passed')}
                      </Badge>
                    </div>
                    {checklist.noTasks && (
                      <div className="pm-readiness-links">
                        <Link to={projectTasksUrl} onClick={close}>
                          {t('goTasks')}
                        </Link>
                      </div>
                    )}
                  </div>
                </li>

                <li className="pm-readiness-item">
                  <span
                    className={`pm-readiness-icon ${
                      tasksPassed ? 'dtx-tone-ok' : checklist.noTasks ? 'dtx-tone-neutral' : 'dtx-tone-err'
                    }`}
                    aria-hidden="true"
                  >
                    {tasksPassed ? <IconCheckCircle size={18} /> : <IconCircleAlert size={18} />}
                  </span>
                  <div className="pm-readiness-body">
                    <div className="pm-readiness-title">
                      <span>{t('allTasksDone')}</span>
                      <Badge size="sm" tone={tasksPassed ? 'ok' : checklist.noTasks ? 'neutral' : 'err'}>
                        {tasksPassed
                          ? t('passed')
                          : checklist.noTasks
                            ? t('noTasks')
                            : t('tasksRemaining', { count: checklist.incompleteTasks.length })}
                      </Badge>
                    </div>
                    {checklist.incompleteTasks.length > 0 && (
                      <ul className="pm-readiness-sublist">
                        {checklist.incompleteTasks.map((task) => {
                          const statusLabel = TASK_STATUS_LABEL[task.status as TaskStatus] ?? task.status;
                          return (
                            <li key={task.taskId}>
                              <TaskLink taskId={task.taskId} onClick={close}>
                                {task.key}
                              </TaskLink>
                              <Badge size="sm" tone="warn">
                                {statusLabel}
                              </Badge>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </li>

                <li className="pm-readiness-item">
                  <span
                    className={`pm-readiness-icon ${weeksPassed ? 'dtx-tone-ok' : 'dtx-tone-err'}`}
                    aria-hidden="true"
                  >
                    {weeksPassed ? <IconCheckCircle size={18} /> : <IconCircleAlert size={18} />}
                  </span>
                  <div className="pm-readiness-body">
                    <div className="pm-readiness-title">
                      <span>{t('allWeeksApproved')}</span>
                      <Badge size="sm" tone={weeksPassed ? 'ok' : 'err'}>
                        {weeksPassed ? t('passed') : t('weeksRemaining', { count: checklist.unapprovedWeeks.length })}
                      </Badge>
                    </div>
                    {checklist.unapprovedWeeks.length > 0 && (
                      <ul className="pm-readiness-sublist">
                        {checklist.unapprovedWeeks.map((week) => {
                          const target = `/projects/${encodeURIComponent(project.id)}/time?week=${encodeURIComponent(week.weekStart)}`;
                          const statusLabel = TIMESHEET_STATUS_LABEL[week.status as TimesheetStatus] ?? week.status;
                          return (
                            <li key={week.weekStart}>
                              <Link to={target} onClick={close}>
                                {t('week', { date: formatDate(week.weekStart) })}
                              </Link>
                              <Badge size="sm" tone="warn">
                                {statusLabel}
                              </Badge>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </li>

                <li className="pm-readiness-item">
                  <span
                    className={`pm-readiness-icon ${approvalsPassed ? 'dtx-tone-ok' : 'dtx-tone-err'}`}
                    aria-hidden="true"
                  >
                    {approvalsPassed ? <IconCheckCircle size={18} /> : <IconCircleAlert size={18} />}
                  </span>
                  <div className="pm-readiness-body">
                    <div className="pm-readiness-title">
                      <span>{t('noPendingApprovals')}</span>
                      <Badge size="sm" tone={approvalsPassed ? 'ok' : 'err'}>
                        {approvalsPassed ? t('passed') : t('approvalsRemaining', { count: checklist.pendingApprovals.length })}
                      </Badge>
                    </div>
                    {checklist.pendingApprovals.length > 0 && (
                      <ul className="pm-readiness-sublist">
                        {checklist.pendingApprovals.map((item, index) => {
                          const target = item.requestId
                            ? `/approvals/${encodeURIComponent(item.requestId)}`
                            : item.subjectType === 'task'
                              ? `/tasks/${encodeURIComponent(item.subjectId)}`
                              : `/projects/${encodeURIComponent(project.id)}/time`;
                          const text =
                            approvalLabels[item.subjectId] ??
                            t(item.subjectType === 'task' ? 'taskApproval' : 'timesheetApproval');
                          return (
                            <li key={item.requestId || `${item.subjectType}-${item.subjectId}-${index}`}>
                              {!item.requestId && item.subjectType === 'task' ? (
                                <TaskLink taskId={item.subjectId} onClick={close}>
                                  {text}
                                </TaskLink>
                              ) : (
                                <Link to={target} onClick={close}>
                                  {text}
                                </Link>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </li>
              </ul>
            </>
          )}
        </div>
      )}

      {step === 'confirm' && (
        <div className="pm-dialog-form">
          {submitError && <Alert tone="err">{submitError}</Alert>}
          <Alert tone="warn" title={t('confirmSubmit')}>
            {t('submitWarningBefore')} <strong>{t('submitWarningStatus')}</strong>{t('submitWarningAfter')}
          </Alert>
        </div>
      )}
    </Dialog>
  );
}
