import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { approvalApi, type ApprovalRequest } from '../../api/approvalApi';
import { useAuth } from '../../auth/AuthProvider';
import { ApiError } from '../../api/apiClient';
import { errorMessage } from '../../api/errorMessage';
import { resourceApi, type ProjectStatus } from '../../api/resourceApi';
import { timesheetApi } from '../../api/timesheetApi';
import { Alert, Button, Card, CardBody, Field, SkeletonText, Textarea } from '../../components/kit';
import { PROJECT_STATUS_LABEL } from '../../components/resource/labels';
import { useLoad } from '../../hooks/useLoad';
import { useUserNames } from '../../hooks/useUserNames';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { formatHoursValue } from '../resource/project/budgetMath';
import { computeSettlementSummary, formatSignedHours } from '../resource/project/projectReviewLogic';

export function decisionError(error: unknown): string {
  const outer = error instanceof ApiError && error.details && typeof error.details === 'object' ? error.details as Record<string, unknown> : {};
  if (error instanceof ApiError && error.code === 'APPROVAL_PRECHECK_REJECTED' && outer.reason === 'BUDGET_EXCEEDED') {
    const details = outer.details && typeof outer.details === 'object' ? outer.details as Record<string, unknown> : outer;
    const labels: Array<[string, string]> = [
      ['budgetMinutes', 'Ngân sách'],
      ['consumedMinutes', 'Đã dùng'],
      ['reservedMinutes', 'Đang giữ'],
      ['requestedMinutes', 'Yêu cầu'],
      ['shortfallMinutes', 'Vượt'],
    ];
    const numbers = labels.filter(([key]) => typeof details[key] === 'number').map(([key, label]) => `${label}: ${formatHoursValue(Number(details[key]))} giờ`);
    return `Vượt quá ngân sách giờ của dự án.${numbers.length ? ' ' + numbers.join('; ') + '.' : ''}`;
  }
  if (error instanceof ApiError && (error.status === 403 || error.status === 409 || error.code === 'ALREADY_DECIDED')) return `${errorMessage(error)} Hãy tải lại yêu cầu.`;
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
    ? `Dự án: ${subject.project}; người: ${subject.people.map(nameOf).join(', ') || 'Không có bản ghi'}; tuần: ${subject.week}; tổng: ${formatHoursValue(subject.hours * 60)} giờ`
    : subject?.type === 'project'
      ? `Dự án: ${subject.key} · ${subject.name} · Trạng thái: ${PROJECT_STATUS_LABEL[subject.status]}${subject.reviewRound > 0 ? ` · Vòng duyệt ${subject.reviewRound}` : ''} · Quản lý: ${nameOf(subject.managerId)} · Thành viên: ${subject.memberCount}`
      : request.scope?.label;
  const requester = request.requestedBy.type === 'system' ? 'Hệ thống' : nameOf(request.requestedBy.id);
  return <>
    <h2>{request.subject.label}</h2>
    <p>{description}</p>
    {subject?.type === 'project' && (
      <div className="notice" role={subject.overBudget ? 'alert' : 'status'}>
        <strong>{subject.overBudget ? 'Cảnh báo vượt ngân sách' : 'Thông tin ngân sách dự án'}</strong>
        <p style={{ margin: '4px 0 0' }}>
          Ngân sách: {subject.budgetMinutes !== null ? `${formatHoursValue(subject.budgetMinutes)} giờ` : 'Không giới hạn'} ·
          Đã dùng: {formatHoursValue(subject.consumedMinutes)} giờ ·
          Đang giữ: {formatHoursValue(subject.reservedMinutes)} giờ
          {subject.deltaMinutes !== undefined && ` · Chênh lệch quyết toán: ${formatSignedHours(subject.deltaMinutes)} giờ`}
          {subject.overBudget && subject.shortfallMinutes !== undefined && ` · Vượt: ${formatHoursValue(subject.shortfallMinutes)} giờ`}
        </p>
      </div>
    )}
    {reviewPath && <p><Link to={reviewPath}>Xem xét bản ghi và quyết toán dự án</Link></p>}
    {path && <p><Link to={path}>Xem chi tiết {request.subject.type === 'task' ? 'công việc' : request.subject.type === 'project' ? 'dự án' : 'bảng chấm công'}</Link></p>}
    <p>Người gửi: {requester}</p>
    <p>Trạng thái: {({ pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Đã từ chối' })[request.status]}</p>
  </>;
}

function ApprovalHistory({ request, nameOf }: { request: ApprovalRequest; nameOf: NameOf }) {
  const decision = request.decision;
  return <>
    <h3>Lịch sử</h3>
    <p>Đã gửi: {new Date(request.createdAt).toLocaleString('vi-VN')}</p>
    {decision && <p>{decision.auto ? 'Tự động duyệt' : nameOf(decision.by)} · {new Date(decision.at).toLocaleString('vi-VN')} · {decision.note || 'Không có ghi chú'}</p>}
  </>;
}

function DecisionForm({ note, invalid, busy, onNoteChange, onDecide }: {
  note: string; invalid: boolean; busy: boolean;
  onNoteChange: (value: string) => void; onDecide: (reject: boolean) => void;
}) {
  return <>
    <Field label="Ghi chú hoặc lý do từ chối" error={invalid ? 'Vui lòng nhập lý do từ chối.' : undefined}>
      <Textarea value={note} onChange={event => onNoteChange(event.target.value)} />
    </Field>
    <p><Button disabled={busy} onClick={() => onDecide(false)}>Phê duyệt</Button>{' '}
      <Button variant="danger" disabled={busy} onClick={() => onDecide(true)}>Từ chối</Button>
    </p>
  </>;
}

export function ApprovalDetailPage() {
  const { id = '' } = useParams();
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
      <h1>Chi tiết phê duyệt</h1>
      <p className="hint"><Link to="/approvals">Quay lại phê duyệt</Link></p>
    </div></div>
    <Card><CardBody>
      {loading && !data && <SkeletonText lines={3} />}
      {error && <Alert tone="err" title="Không tải được yêu cầu" action={<Button onClick={reload}>Thử lại</Button>}>{error}</Alert>}
      {data && <>
        <ApprovalSummary request={data} subject={subject.data} nameOf={nameOf} canReview={can('approvals:decide')} />
        <ApprovalHistory request={data} nameOf={nameOf} />
        {failure && <Alert tone="err" title="Không thể xử lý yêu cầu" action={<Button variant="secondary" onClick={reload}>Tải lại</Button>}>{failure}</Alert>}
        {canDecide(data, user?.id, can('approvals:decide')) && <DecisionForm
          note={note} invalid={invalid} busy={busy}
          onNoteChange={value => { setNote(value); setInvalid(false); }}
          onDecide={reject => void decide(reject)}
        />}
      </>}
    </CardBody></Card>
  </div>;
}
