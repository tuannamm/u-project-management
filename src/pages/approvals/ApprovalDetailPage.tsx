import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { approvalApi, type ApprovalRequest } from '../../api/approvalApi';
import { useAuth } from '../../auth/AuthProvider';
import { ApiError } from '../../api/apiClient';
import { errorMessage } from '../../api/errorMessage';
import { resourceApi, type ProjectStatus } from '../../api/resourceApi';
import { timesheetApi } from '../../api/timesheetApi';
import { Alert, Button, Card, CardBody, Field, SkeletonText, Textarea } from '../../components/kit';
import { PROJECT_STATUS_LABEL } from '../../components/resource/labels';
import { TaskLink } from '../../components/resource/TaskLink';
import { useTaskMutationRefresh } from '../../components/resource/taskDrawerState';
import { useLoad } from '../../hooks/useLoad';
import { useUserNames } from '../../hooks/useUserNames';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { formatHoursValue } from '../resource/project/budgetMath';
import { computeSettlementSummary, formatSignedHours } from '../resource/project/projectReviewLogic';
import { intlLocale } from '../../i18n/format';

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
export function canDecide(request: ApprovalRequest, userId: string | undefined, hasPermission: boolean): boolean {
  return request.status === 'pending' && Boolean(userId) && (hasPermission || request.approvers.includes(userId!));
}
export const validReason = (reason: string) => reason.trim().length > 0;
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

type NameOf = (id: string | null | undefined) => string;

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
    ? i18n.t('approvals:timesheetSummary', { project: subject.project, people: subject.people.map(nameOf).join(', ') || i18n.t('approvals:text30'), week: subject.week, hours: formatHoursValue(subject.hours * 60) })
    : subject?.type === 'project'
      ? i18n.t('approvals:projectSummary', { key: subject.key, name: subject.name, status: PROJECT_STATUS_LABEL[subject.status], round: subject.reviewRound > 0 ? i18n.t('approvals:round', { number: subject.reviewRound }) : '', manager: nameOf(subject.managerId), members: subject.memberCount })
      : request.scope?.label;
  const requester = request.requestedBy.type === 'system' ? i18n.t('approvals:text31') : nameOf(request.requestedBy.id);
  return <>
    <h2>{request.subject.label}</h2>
    <p>{description}</p>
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
          <TaskLink taskId={request.subject.id}>{i18n.t('approvals:text40')} {i18n.t('approvals:text41')}</TaskLink>
        ) : (
          <Link to={path}>{i18n.t('approvals:text40')} {request.subject.type === 'project' ? i18n.t('approvals:text42') : i18n.t('approvals:text43')}</Link>
        )}
      </p>
    )}
    <p>{i18n.t('approvals:text44')} {requester}</p>
    <p>{i18n.t('approvals:text45')} {({ pending: i18n.t('approvals:text13'), approved: i18n.t('approvals:text14'), rejected: i18n.t('approvals:text15') })[request.status]}</p>
  </>;
}

function ApprovalHistory({ request, nameOf }: { request: ApprovalRequest; nameOf: NameOf }) {
  useTranslation('approvals');
  const decision = request.decision;
  return <>
    <h3>{i18n.t('approvals:text46')}</h3>
    <p>{i18n.t('approvals:text47')} {new Date(request.createdAt).toLocaleString(intlLocale())}</p>
    {decision && <p>{decision.auto ? i18n.t('approvals:text48') : nameOf(decision.by)} · {new Date(decision.at).toLocaleString(intlLocale())} · {decision.note || i18n.t('approvals:text49')}</p>}
  </>;
}

function DecisionForm({ note, invalid, busy, onNoteChange, onDecide }: {
  note: string; invalid: boolean; busy: boolean;
  onNoteChange: (value: string) => void; onDecide: (reject: boolean) => void;
}) {
  useTranslation('approvals');
  return <>
    <Field label={i18n.t('approvals:text50')} error={invalid ? i18n.t('approvals:text51') : undefined}>
      <Textarea value={note} onChange={event => onNoteChange(event.target.value)} />
    </Field>
    <p><Button disabled={busy} onClick={() => onDecide(false)}>{i18n.t('approvals:text0')}</Button>{' '}
      <Button variant="danger" disabled={busy} onClick={() => onDecide(true)}>{i18n.t('approvals:text52')}</Button>
    </p>
  </>;
}

export function ApprovalDetailPage() {
  useTranslation('approvals');
  const { id = '' } = useParams();
  const { state } = useLocation();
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
  const nameOf = useUserNames([
    data?.requestedBy.type === 'user' ? data.requestedBy.id : undefined,
    data?.decision && !data.decision.auto ? data.decision.by : undefined,
    ...(subject.data?.type === 'timesheet' ? subject.data.people : []),
    ...(subject.data?.type === 'project' ? [subject.data.managerId] : []),
  ]);
  const [note, setNote] = useState('');
  const [invalid, setInvalid] = useState(false);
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
  const decide = async (reject: boolean) => {
    if (reject && !validReason(note)) { setInvalid(true); return; }
    setInvalid(false); setBusy(true); setFailure('');
    try { if (reject) await service.reject(id, note); else await service.approve(id, note); reload(); }
    catch (e) { setFailure(decisionError(e)); reload(); }
    finally { setBusy(false); }
  };
  return <div className="pm-page">
    <div className="pm-page-head"><div>
      <h1>{i18n.t('approvals:text53')}</h1>
      <p className="hint"><Link to={{ pathname: '/approvals', search: state?.filters || (data ? `type=${encodeURIComponent(data.subject.type)}` : '') }}>{i18n.t('approvals:text54')}</Link></p>
    </div></div>
    <Card><CardBody>
      {loading && !data && <SkeletonText lines={3} />}
      {error && <Alert tone="err" title={i18n.t('approvals:text16')} action={<Button onClick={reload}>{i18n.t('approvals:text17')}</Button>}>{error}</Alert>}
      {data && <>
        <ApprovalSummary request={data} subject={subject.data} nameOf={nameOf} canReview={can('approvals:decide')} />
        <ApprovalHistory request={data} nameOf={nameOf} />
        {failure && <Alert tone="err" title={i18n.t('approvals:text55')} action={<Button variant="secondary" onClick={reload}>{i18n.t('approvals:text56')}</Button>}>{failure}</Alert>}
        {canDecide(data, user?.id, can('approvals:decide')) && <DecisionForm
          note={note} invalid={invalid} busy={busy}
          onNoteChange={value => { setNote(value); setInvalid(false); }}
          onDecide={reject => void decide(reject)}
        />}
      </>}
    </CardBody></Card>
  </div>;
}
