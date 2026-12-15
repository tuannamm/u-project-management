import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { approvalApi, type ApprovalRequest, type ApprovalStatus, type ApprovalStepStatus } from '../../api/approvalApi';
import { useAuth } from '../../auth/AuthProvider';
import { ApiError } from '../../api/apiClient';
import { errorMessage } from '../../api/errorMessage';
import { resourceApi, type ProjectStatus } from '../../api/resourceApi';
import { timesheetApi } from '../../api/timesheetApi';
import { Alert, Button, Card, CardBody, Field, SkeletonText, Textarea } from '../../components/kit';
import { ConfirmButton } from '../../components/resource/ConfirmButton';
import { PROJECT_STATUS_LABEL } from '../../components/resource/labels';
import { TaskLink } from '../../components/resource/TaskLink';
import { useTaskMutationRefresh } from '../../components/resource/taskDrawerState';
import { useLoad } from '../../hooks/useLoad';
import { useUserNames } from '../../hooks/useUserNames';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { formatHoursValue } from '../resource/project/budgetMath';
import { computeSettlementSummary, formatSignedHours } from '../resource/project/projectReviewLogic';
import { formatTaskDate, formatTaskDateTime } from '../resource/task/taskDate';
import { StatusBadge } from '../../components/resource/StatusBadge';

export function decisionError(error: unknown): string {
  const outer = error instanceof ApiError && error.details && typeof error.details === 'object' ? error.details as Record<string, unknown> : {};
  if (error instanceof ApiError && error.code === 'APPROVAL_PRECHECK_REJECTED' && outer.reason === 'BUDGET_EXCEEDED') {
    const details = outer.details && typeof outer.details === 'object' ? outer.details as Record<string, unknown> : outer;
    const labels: Array<[string, string]> = [
      ['budgetMinutes', i18n.t('approvals:text26')],
      ['consumedMinutes', i18n.t('approvals:text27')],
      ['reservedMinutes', i18n.t('approvals:text28')],
      ['requestedMinutes', i18n.t('approvals:text19')],
      ['shortfallMinutes', i18n.t('approvals:text29')],
    ];
    const numbers = labels.filter(([key]) => typeof details[key] === 'number').map(([key, label]) => `${label}: ${i18n.t('approvals:hoursValue', { value: formatHoursValue(Number(details[key])) })}`);
    return `${i18n.t('approvals:budgetExceeded')}${numbers.length ? ' ' + numbers.join('; ') + '.' : ''}`;
  }
  if (error instanceof ApiError && (error.status === 403 || error.status === 409 || error.code === 'ALREADY_DECIDED')) return `${errorMessage(error)} ${i18n.t('approvals:reloadRequest')}`;
  return errorMessage(error);
}
export const APPROVAL_STATUS_TONE: Record<ApprovalStatus, 'neutral' | 'info' | 'success' | 'warning' | 'danger'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  changes_requested: 'warning',
  withdrawn: 'neutral',
};

const STEP_TONE: Record<ApprovalStepStatus, 'neutral' | 'info' | 'success' | 'warning' | 'danger'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  changes_requested: 'warning',
  skipped: 'neutral',
};

export function canDecide(request: ApprovalRequest, userId: string | undefined, hasPermission: boolean): boolean {
  if (request.status !== 'pending') return false;
  if (typeof request.canDecide === 'boolean') return request.canDecide;
  return Boolean(userId) && (hasPermission || (request.approvers ?? []).includes(userId!));
}

export const validReason = (reason: string) => {
  const trimmed = reason.trim();
  return trimmed.length > 0 && trimmed.length <= 1000;
};

type NameOf = (id: string | null | undefined) => string;

export function formatStepApprovers(approverIds: string[], approverPermission: string | undefined, nameOf: NameOf): string {
  const names = approverIds.map(nameOf).join(', ');
  if (approverIds.length > 0 && approverPermission) {
    return i18n.t('approvals:orAnyoneWithPermission', { names });
  }
  if (approverIds.length > 0) return names;
  if (approverPermission) return i18n.t('approvals:anyoneWithPermission');
  return '—';
}

function statusLabels(): Record<ApprovalStatus, string> {
  return {
    pending: i18n.t('approvals:text13'),
    approved: i18n.t('approvals:text14'),
    rejected: i18n.t('approvals:text15'),
    changes_requested: i18n.t('approvals:changesRequested'),
    withdrawn: i18n.t('approvals:withdrawn'),
  };
}

function stepStatusLabel(status: ApprovalStepStatus): string {
  const map: Record<ApprovalStepStatus, string> = {
    pending: i18n.t('approvals:stepPending'),
    approved: i18n.t('approvals:stepApproved'),
    rejected: i18n.t('approvals:stepRejected'),
    changes_requested: i18n.t('approvals:stepChangesRequested'),
    skipped: i18n.t('approvals:stepSkipped'),
  };
  return map[status];
}
type SubjectSummary =
  | { type: 'task'; text: string }
  | { type: 'timesheet'; project: string; people: string[]; week: string; hours: number }
  | {
      type: 'project';
      key: string;
      name: string;
      status: ProjectStatus;
      managerId: string;
      memberCount: number;
      reviewRound: number;
      budgetMinutes: number | null;
      consumedMinutes: number;
      reservedMinutes: number;
      deltaMinutes?: number;
      overBudget?: boolean;
      shortfallMinutes?: number;
    };

function ApprovalSummary({ request, subject, nameOf, canReview }: { request: ApprovalRequest; subject: SubjectSummary | null; nameOf: NameOf; canReview: boolean }) {
  useTranslation('approvals');
  const path = request.subject.type === 'task'
    ? `/tasks/${encodeURIComponent(request.subject.id)}`
    : request.subject.type === 'timesheet'
      ? `/timesheet-review/${encodeURIComponent(request.subject.id)}`
      : request.subject.type === 'project'
        ? `/projects/${encodeURIComponent(request.subject.id)}`
        : undefined;
  const reviewPath = request.subject.type === 'project' && canReview
    ? `/projects/${encodeURIComponent(request.subject.id)}/review`
    : undefined;
  const description = subject?.type === 'task' ? subject.text : subject?.type === 'timesheet'
    ? i18n.t('approvals:timesheetSummary', { project: subject.project, people: subject.people.map(nameOf).join(', ') || i18n.t('approvals:text30'), week: formatTaskDate(subject.week), hours: formatHoursValue(subject.hours * 60) })
    : subject?.type === 'project'
      ? i18n.t('approvals:projectSummary', { key: subject.key, name: subject.name, status: PROJECT_STATUS_LABEL[subject.status], round: subject.reviewRound > 0 ? i18n.t('approvals:round', { number: subject.reviewRound }) : '', manager: nameOf(subject.managerId), members: subject.memberCount })
      : request.scope?.label;
  const requester = request.requestedBy.type === 'system' ? i18n.t('approvals:text31') : nameOf(request.requestedBy.id);
  const status = statusLabels();
  const currentStep = request.steps?.length
    ? (request.steps[request.currentStepIndex ?? 0] ?? request.steps[0])
    : undefined;
  const approversText = currentStep
    ? formatStepApprovers(currentStep.approverIds, currentStep.approverPermission, nameOf)
    : formatStepApprovers(request.approvers ?? [], undefined, nameOf);
  return <>
    <div className="pm-approval-detail-heading"><h2>{request.subject.label}</h2><StatusBadge dot tone={APPROVAL_STATUS_TONE[request.status]}>{status[request.status]}</StatusBadge></div>
    <p className="pm-approval-subject">{description}</p>
    {subject?.type === 'project' && (
      <div className="notice" role={subject.overBudget ? 'alert' : 'status'}>
        <strong>{subject.overBudget ? i18n.t('approvals:text32') : i18n.t('approvals:text33')}</strong>
        <p style={{ margin: '4px 0 0' }}>
          {i18n.t('approvals:text34')} {subject.budgetMinutes !== null ? i18n.t('approvals:hoursValue', { value: formatHoursValue(subject.budgetMinutes) }) : i18n.t('approvals:text35')} {i18n.t('approvals:text36')} {formatHoursValue(subject.consumedMinutes)} {i18n.t('approvals:text37')} {formatHoursValue(subject.reservedMinutes)} {i18n.t('approvals:text38')}
          {subject.deltaMinutes !== undefined && i18n.t('approvals:settlementDelta', { hours: formatSignedHours(subject.deltaMinutes) })}
          {subject.overBudget && subject.shortfallMinutes !== undefined && i18n.t('approvals:shortfall', { hours: formatHoursValue(subject.shortfallMinutes) })}
        </p>
      </div>
    )}
    {reviewPath && <p><Link to={reviewPath}>{i18n.t('approvals:text39')}</Link></p>}
    {path && (
      <p>
        {request.subject.type === 'task' ? (
          <TaskLink className="dtx-btn dtx-btn--secondary dtx-btn--sm" taskId={request.subject.id}>{i18n.t('approvals:viewTask')}</TaskLink>
        ) : (
          <Link to={path}>{i18n.t('approvals:text40')} {request.subject.type === 'project' ? i18n.t('approvals:text42') : i18n.t('approvals:text43')}</Link>
        )}
      </p>
    )}
    <dl className="pm-approval-meta">
      <div><dt>{i18n.t('approvals:requester')}</dt><dd>{requester}</dd></div>
      <div><dt>{i18n.t('approvals:text8')}</dt><dd>{request.scope?.label || (subject?.type === 'project' ? subject.name : subject?.type === 'timesheet' ? subject.project : '—')}</dd></div>
      <div><dt>{i18n.t('approvals:text22')}</dt><dd>{formatTaskDateTime(request.createdAt)}</dd></div>
      <div><dt>{i18n.t('approvals:approvers')}</dt><dd>{approversText}</dd></div>
    </dl>
  </>;
}

function ApprovalHistory({ request, nameOf }: { request: ApprovalRequest; nameOf: NameOf }) {
  useTranslation('approvals');
  const decision = request.decision;
  const requester = request.requestedBy.type === 'system' ? i18n.t('approvals:text31') : nameOf(request.requestedBy.id);
  const steps = request.steps ?? [];
  const decisionLabels: Record<string, string> = {
    approved: i18n.t('approvals:text14'),
    rejected: i18n.t('approvals:text15'),
    changes_requested: i18n.t('approvals:changesRequested'),
  };
  return <section className="pm-approval-history">
    <h3>{steps.length > 0 ? i18n.t('approvals:stepsHeading') : i18n.t('approvals:text46')}</h3>
    <ol>
      <li><strong>{i18n.t('approvals:submittedEvent')}</strong><span>{requester} · {formatTaskDateTime(request.createdAt)}</span></li>
      {steps.length > 0 ? (
        <>
          {steps.map(step => (
            <li key={`${step.index}-${step.key}`}>
              <div className="pm-approval-step-head">
                <strong>{i18n.t('approvals:stepLabel', { number: step.index + 1, key: step.key })}</strong>
                <StatusBadge tone={STEP_TONE[step.status]}>{stepStatusLabel(step.status)}</StatusBadge>
              </div>
              <span>{i18n.t('approvals:approvers')}: {formatStepApprovers(step.approverIds, step.approverPermission, nameOf)}</span>
              <span>{i18n.t('approvals:quorumProgress', { approved: step.approvedCount, required: step.requiredCount })}</span>
              {step.dueAt && <span>{i18n.t('approvals:dueAt', { time: formatTaskDateTime(step.dueAt) })}</span>}
              {step.decisions.map((d, idx) => (
                <span key={`${d.by}-${d.at}-${idx}`} className="pm-approval-step-decision">
                  <strong>{d.auto ? i18n.t('approvals:text48') : (decisionLabels[d.decision] ?? d.decision)}</strong>
                  {' · '}
                  {d.auto ? i18n.t('approvals:text31') : nameOf(d.by)}
                  {' · '}
                  {formatTaskDateTime(d.at)}
                  {' · '}
                  {d.note || i18n.t('approvals:text49')}
                </span>
              ))}
            </li>
          ))}
          {request.status === 'withdrawn' && (
            <li><strong>{i18n.t('approvals:withdrawnEvent')}</strong><span>{requester} · {formatTaskDateTime(request.updatedAt)}</span></li>
          )}
        </>
      ) : (
        <>
          {decision && <li><strong>{decision.auto ? i18n.t('approvals:text48') : request.status === 'approved' ? i18n.t('approvals:text14') : request.status === 'changes_requested' ? i18n.t('approvals:changesRequested') : i18n.t('approvals:text15')}</strong><span>{decision.auto ? i18n.t('approvals:text31') : nameOf(decision.by)} · {formatTaskDateTime(decision.at)} · {decision.note || i18n.t('approvals:text49')}</span></li>}
          {request.status === 'withdrawn' && (
            <li><strong>{i18n.t('approvals:withdrawnEvent')}</strong><span>{requester} · {formatTaskDateTime(request.updatedAt)}</span></li>
          )}
        </>
      )}
    </ol>
  </section>;
}

function DecisionForm({ note, noteError, busy, showDecide, showRequestChanges, showWithdraw, onNoteChange, onApprove, onReject, onRequestChanges, onWithdraw }: {
  note: string; noteError?: string; busy: boolean;
  showDecide: boolean; showRequestChanges: boolean; showWithdraw: boolean;
  onNoteChange: (value: string) => void;
  onApprove: () => void; onReject: () => void; onRequestChanges: () => void; onWithdraw: () => void;
}) {
  useTranslation('approvals');
  return <>
    {showDecide && (
      <Field label={i18n.t('approvals:text50')} error={noteError}>
        <Textarea value={note} onChange={event => onNoteChange(event.target.value)} />
      </Field>
    )}
    <div className="pm-approval-actions">
      {showDecide && (
        <>
          <Button disabled={busy} onClick={onApprove}>{i18n.t('approvals:approve')}</Button>
          {showRequestChanges && (
            <Button variant="secondary" disabled={busy} onClick={onRequestChanges}>{i18n.t('approvals:requestChanges')}</Button>
          )}
          <Button variant="danger" disabled={busy} onClick={onReject}>{i18n.t('approvals:text52')}</Button>
        </>
      )}
      {showWithdraw && (
        <ConfirmButton variant="secondary" disabled={busy} confirmLabel={i18n.t('approvals:withdrawConfirm')} onConfirm={onWithdraw}>
          {i18n.t('approvals:withdraw')}
        </ConfirmButton>
      )}
    </div>
  </>;
}

export function ApprovalDetailPanel({ id, onDecided, onLoaded }: { id: string; onDecided?: () => void; onLoaded?: (request: ApprovalRequest) => void }) {
  useTranslation('approvals');
  const { api, can } = usePermissions();
  const { user } = useAuth();
  const service = useMemo(() => approvalApi(api), [api]);
  const resource = useMemo(() => resourceApi(api), [api]);
  const sheets = useMemo(() => timesheetApi(api), [api]);
  const load = useCallback(() => service.get(id), [service, id]);
  const { data, error, loading, reload } = useLoad(load);
  const subjectLoad = useCallback(async (): Promise<SubjectSummary | null> => {
    if (!data) return null;
    if (data.subject.type === 'task') {
      const task = await resource.getTask(data.subject.id);
      return { type: 'task', text: `${task.key} — ${task.title}` };
    }
    if (data.subject.type === 'timesheet') {
      const sheet = await sheets.get(data.subject.id);
      const project = await resource.getProject(sheet.projectId).catch(() => null);
      return { type: 'timesheet', project: project?.name || sheet.projectId, people: [...new Set((sheet.entries || []).map(entry => entry.userId))], week: sheet.weekStart, hours: sheet.totalMinutes / 60 };
    }
    if (data.subject.type === 'project') {
      const [project, reviewRaw] = await Promise.all([
        resource.getProject(data.subject.id),
        can('approvals:decide')
          ? resource.getProjectReview(data.subject.id, { limit: 1 }).catch(() => null)
          : Promise.resolve(null),
      ]);
      const settlement = reviewRaw ? computeSettlementSummary(reviewRaw.budget) : null;
      return {
        type: 'project',
        key: project.key,
        name: project.name,
        status: project.status,
        managerId: project.managerId,
        memberCount: project.memberCount,
        reviewRound: reviewRaw?.reviewRound ?? project.reviewRound ?? 1,
        budgetMinutes: settlement?.budgetMinutes ?? project.budgetMinutes ?? null,
        consumedMinutes: settlement?.consumedMinutes ?? project.consumedMinutes ?? 0,
        reservedMinutes: settlement?.reservedMinutes ?? project.reservedMinutes ?? 0,
        deltaMinutes: settlement?.deltaMinutes,
        overBudget: settlement?.overBudget,
        shortfallMinutes: settlement?.shortfallMinutes,
      };
    }
    return null;
  }, [data, resource, sheets, can]);
  const subject = useLoad(subjectLoad);
  useEffect(() => { if (data) onLoaded?.(data); }, [data, onLoaded]);
  const nameOf = useUserNames([
    data?.requestedBy.type === 'user' ? data.requestedBy.id : undefined,
    data?.decision && !data.decision.auto ? data.decision.by : undefined,
    ...(data?.approvers || []),
    ...(data?.steps?.flatMap(s => [...s.approverIds, ...s.decisions.map(d => d.by)]) || []),
    ...(subject.data?.type === 'timesheet' ? subject.data.people : []),
    ...(subject.data?.type === 'project' ? [subject.data.managerId] : []),
  ]);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | undefined>(undefined);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  // Dự án được chuyển trạng thái bất đồng bộ sau quyết định: tải lại vài lần tới khi hết "Chờ duyệt".
  const settleAttempts = useRef(0);
  const reloadSubject = subject.reload;
  useTaskMutationRefresh((mutatedId) => {
    if (data?.subject.type === 'task' && data.subject.id === mutatedId) {
      reload();
      reloadSubject();
    }
  });
  useEffect(() => {
    const settling =
      data && data.status !== 'pending' && subject.data?.type === 'project' && subject.data.status === 'submitted';
    if (!settling || settleAttempts.current >= 5) return undefined;
    const timer = setTimeout(() => {
      settleAttempts.current += 1;
      reloadSubject();
    }, 1000);
    return () => clearTimeout(timer);
  }, [data, subject.data, reloadSubject]);
  const runDecision = async (action: 'approve' | 'reject' | 'request_changes' | 'withdraw') => {
    const trimmed = note.trim();
    if ((action === 'reject' || action === 'request_changes') && trimmed.length === 0) {
      setNoteError(i18n.t(action === 'reject' ? 'approvals:text51' : 'approvals:reasonRequired'));
      return;
    }
    if (action !== 'withdraw' && trimmed.length > 1000) {
      setNoteError(i18n.t('approvals:noteTooLong'));
      return;
    }
    setNoteError(undefined); setBusy(true); setFailure('');
    try {
      if (action === 'approve') await service.approve(id, note);
      else if (action === 'reject') await service.reject(id, note);
      else if (action === 'request_changes') await service.requestChanges(id, note);
      else await service.withdraw(id);
      reload();
      onDecided?.();
    } catch (e) {
      setFailure(decisionError(e));
      reload();
    } finally {
      setBusy(false);
    }
  };
  const showDecide = Boolean(data && canDecide(data, user?.id, can('approvals:decide')));
  const showRequestChanges = Boolean(showDecide && data?.canRequestChanges);
  const showWithdraw = Boolean(data && data.status === 'pending' && data.canWithdraw);
  return <Card className="pm-approval-detail-card"><CardBody className="pm-approval-detail-body">
      {loading && !data && <SkeletonText lines={3} />}
      {error && <Alert tone="err" title={i18n.t('approvals:text16')} action={<Button onClick={reload}>{i18n.t('approvals:text17')}</Button>}>{error}</Alert>}
      {data && <>
        <div className="pm-approval-detail-content"><ApprovalSummary request={data} subject={subject.data} nameOf={nameOf} canReview={can('approvals:decide')} />
        <ApprovalHistory request={data} nameOf={nameOf} /></div>
        {failure && <Alert tone="err" title={i18n.t('approvals:text55')} action={<Button variant="secondary" onClick={reload}>{i18n.t('approvals:text56')}</Button>}>{failure}</Alert>}
        {(showDecide || showWithdraw) && <div className="pm-approval-decision"><DecisionForm
          note={note} noteError={noteError} busy={busy}
          showDecide={showDecide} showRequestChanges={showRequestChanges} showWithdraw={showWithdraw}
          onNoteChange={value => { setNote(value); setNoteError(undefined); }}
          onApprove={() => void runDecision('approve')}
          onReject={() => void runDecision('reject')}
          onRequestChanges={() => void runDecision('request_changes')}
          onWithdraw={() => void runDecision('withdraw')}
        /></div>}
      </>}
    </CardBody></Card>;
}

