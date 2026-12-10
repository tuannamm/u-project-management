import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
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
          ? resource.getTask(item.subjectId).then((task) => `Duyệt công việc ${task.key} · ${task.title}`)
          : sheets.get(item.subjectId).then((sheet) => `Duyệt bảng chấm công tuần ${formatDate(sheet.weekStart)}`);
      label
        .then((text) => {
          if (active) setApprovalLabels((current) => ({ ...current, [item.subjectId]: text }));
        })
        .catch(() => undefined);
    });
    return () => {
      active = false;
    };
  }, [checklist, resource, sheets]);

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
          Đóng
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={loading || busy}
          onClick={() => setReloadCount((c) => c + 1)}
        >
          Kiểm tra lại
        </Button>
        <Button
          size="sm"
          disabled={!checklist?.ready || loading || busy}
          onClick={() => {
            setSubmitError(null);
            setStep('confirm');
          }}
        >
          Tiếp tục nộp dự án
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
          Quay lại
        </Button>
        <Button size="sm" disabled={busy} onClick={() => void handleConfirmSubmit()}>
          {busy ? 'Đang nộp…' : 'Xác nhận nộp dự án'}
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
      title="Nộp dự án"
      description={`Kiểm tra điều kiện sẵn sàng của dự án ${project.key} trước khi gửi Quản lý cấp cao xem xét.`}
      footer={footer}
    >
      {step === 'checklist' && (
        <div className="pm-dialog-form">
          {submitError && <Alert tone="err">{submitError}</Alert>}
          {readinessError && (
            <Alert
              tone="err"
              title="Không kiểm tra được điều kiện nộp dự án"
              action={
                <Button variant="secondary" size="sm" onClick={() => setReloadCount((c) => c + 1)}>
                  Thử lại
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
                <Alert tone="ok" title="Đủ điều kiện nộp dự án">
                  Tất cả điều kiện kiểm tra đã đạt. Bấm Tiếp tục nộp dự án để xác nhận.
                </Alert>
              )}

              <ul className="pm-readiness-list" aria-label="Danh sách kiểm tra điều kiện nộp dự án">
                <li className="pm-readiness-item">
                  <span
                    className={`pm-readiness-icon ${checklist.noTasks ? 'dtx-tone-err' : 'dtx-tone-ok'}`}
                    aria-hidden="true"
                  >
                    {checklist.noTasks ? <IconCircleAlert size={18} /> : <IconCheckCircle size={18} />}
                  </span>
                  <div className="pm-readiness-body">
                    <div className="pm-readiness-title">
                      <span>Dự án có ít nhất 1 công việc</span>
                      <Badge size="sm" tone={checklist.noTasks ? 'err' : 'ok'}>
                        {checklist.noTasks ? 'Chưa đạt' : 'Đạt'}
                      </Badge>
                    </div>
                    {checklist.noTasks && (
                      <div className="pm-readiness-links">
                        <Link to={projectTasksUrl} onClick={close}>
                          Đi tới danh sách công việc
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
                      <span>Tất cả công việc đã hoàn thành</span>
                      <Badge size="sm" tone={tasksPassed ? 'ok' : checklist.noTasks ? 'neutral' : 'err'}>
                        {tasksPassed
                          ? 'Đạt'
                          : checklist.noTasks
                            ? 'Chưa có công việc'
                            : `Còn ${checklist.incompleteTasks.length} việc`}
                      </Badge>
                    </div>
                    {checklist.incompleteTasks.length > 0 && (
                      <ul className="pm-readiness-sublist">
                        {checklist.incompleteTasks.map((task) => {
                          const target = `/tasks/${encodeURIComponent(task.taskId)}`;
                          const statusLabel = TASK_STATUS_LABEL[task.status as TaskStatus] ?? task.status;
                          return (
                            <li key={task.taskId}>
                              <Link to={target} onClick={close}>
                                {task.key}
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
                    className={`pm-readiness-icon ${weeksPassed ? 'dtx-tone-ok' : 'dtx-tone-err'}`}
                    aria-hidden="true"
                  >
                    {weeksPassed ? <IconCheckCircle size={18} /> : <IconCircleAlert size={18} />}
                  </span>
                  <div className="pm-readiness-body">
                    <div className="pm-readiness-title">
                      <span>Mọi tuần có giờ đều đã được duyệt</span>
                      <Badge size="sm" tone={weeksPassed ? 'ok' : 'err'}>
                        {weeksPassed ? 'Đạt' : `Còn ${checklist.unapprovedWeeks.length} tuần`}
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
                                Tuần {formatDate(week.weekStart)}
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
                      <span>Không còn yêu cầu phê duyệt đang chờ</span>
                      <Badge size="sm" tone={approvalsPassed ? 'ok' : 'err'}>
                        {approvalsPassed ? 'Đạt' : `Còn ${checklist.pendingApprovals.length} yêu cầu`}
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
                            `Yêu cầu duyệt ${item.subjectType === 'task' ? 'công việc' : 'bảng chấm công'}`;
                          return (
                            <li key={item.requestId || `${item.subjectType}-${item.subjectId}-${index}`}>
                              <Link to={target} onClick={close}>
                                {text}
                              </Link>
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
          <Alert tone="warn" title="Xác nhận nộp dự án">
            Sau khi nộp, dự án sẽ chuyển sang trạng thái <strong>Chờ duyệt</strong>. Mọi thao tác chỉnh sửa dự án, công
            việc, thành viên và chấm công sẽ bị khóa cho đến khi Quản lý cấp cao phê duyệt hoặc từ chối.
          </Alert>
        </div>
      )}
    </Dialog>
  );
}
