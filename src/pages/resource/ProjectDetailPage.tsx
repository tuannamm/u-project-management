import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { resourceApi, type Project, type ProjectDecisionReasonCode } from '../../api/resourceApi';
import { Alert } from '../../components/kit/Alert';
import { Avatar } from '../../components/kit/Avatar';
import { Badge } from '../../components/kit/Badge';
import { Button } from '../../components/kit/Button';
import { Card, CardBody } from '../../components/kit/Card';
import { DatePicker } from '../../components/kit/DatePicker';
import { Field, Input, Textarea } from '../../components/kit/Field';
import { IconSend } from '../../components/kit/icons';
import { KpiCard } from '../../components/kit/KpiCard';
import { Dialog } from '../../components/kit/Overlays';
import { Skeleton, SkeletonText } from '../../components/kit/Skeleton';
import { Tabs, type TabItem } from '../../components/kit/Tabs';
import { shortTime } from '../../components/kit/time';
import { projectBreadcrumbs, useBreadcrumbs } from '../../components/layout/breadcrumbs';
import { ConfirmButton } from '../../components/resource/ConfirmButton';
import { PROJECT_STATUS_LABEL } from '../../components/resource/labels';
import { LinkButton } from '../../components/resource/LinkButton';
import { ProjectLockBanner } from '../../components/resource/ProjectLockBanner';
import { PROJECT_STATUS_TONE, StatusBadge } from '../../components/resource/StatusBadge';
import { TypeBadge } from '../../components/resource/TypeBadge';
import { STALE_TYPE_CODES, TypeSelect } from '../../components/resource/TypeSelect';
import { UserPicker } from '../../components/resource/UserPicker';
import { resourceErrorMessage } from '../../components/resource/resourceError';
import { useIdempotencyKey } from '../../hooks/useIdempotencyKey';
import { useLoad } from '../../hooks/useLoad';
import { useMeId } from '../../hooks/useMe';
import { useUserNames } from '../../hooks/useUserNames';
import {
  canArchiveProject,
  canDeleteArchivedProject,
  canManageProject,
  canSeeProjectTime,
  canSubmitProject,
  canViewProjectApproval,
} from '../../lib/projectPolicy';
import { formatDate } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { computeProjectBudget, formatHoursValue } from './project/budgetMath';
import { SubmitProjectDialog } from './project/SubmitProjectDialog';
import { validateEditProject, type EditProjectFormState } from './project/projectValidation';
import type { ProjectContext } from './projectContext';
import './project/resource-pages.css';

type DialogMode = 'edit' | 'manager' | 'addMember' | 'submit' | null;

const DECISION_HINT: Record<ProjectDecisionReasonCode, string> = {
  SETTLEMENT_FAILED: 'Điều chỉnh giờ chấm công cho vừa ngân sách trước khi nộp lại.',
  APPROVAL_REJECTED: 'Rà soát lại dự án rồi nộp lại.',
  APPROVAL_EXPIRED: 'Nộp lại để tạo yêu cầu duyệt mới.',
  SELF_APPROVAL_NOT_ALLOWED: 'Đổi quản lý dự án sang người không có quyền phê duyệt rồi nộp lại.',
};

/** Khung chi tiết dự án: tổng quan, ngân sách giờ (chỉ xem), hành động quản trị và các tab. */
export function ProjectDetailPage() {
  const { projectId = '' } = useParams();
  const { api, can } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const { pathname } = useLocation();
  const meId = useMeId();
  const navigate = useNavigate();
  const base = `/projects/${encodeURIComponent(projectId)}`;

  const loadProject = useCallback(() => resource.getProject(projectId), [resource, projectId]);
  const loadMembers = useCallback(() => resource.listMembers(projectId), [resource, projectId]);
  const project = useLoad(loadProject);
  const members = useLoad(loadMembers);
  const nameOf = useUserNames([
    project.data?.managerId,
    project.data?.submittedBy,
    project.data?.decision?.by,
  ]);

  const [dialog, setDialog] = useState<DialogMode>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const activeTab = useMemo(() => {
    const segments = pathname.split('/').filter(Boolean);
    return segments[2];
  }, [pathname]);

  const dynamicCrumbs = useMemo(
    () => (project.data ? projectBreadcrumbs(project.data, activeTab) : null),
    [project.data, activeTab],
  );
  useBreadcrumbs(dynamicCrumbs);

  const reload = useCallback(() => {
    project.reload();
    members.reload();
  }, [project, members]);

  if (project.error || members.error) {
    return (
      <div className="pm-page">
        <Alert
          tone="err"
          title="Không tải được dự án"
          action={
            <div className="pm-alert-inline-actions">
              <Button variant="secondary" size="sm" onClick={reload}>
                Thử lại
              </Button>
              <LinkButton to="/projects" variant="ghost" size="sm">
                Về danh sách dự án
              </LinkButton>
            </div>
          }
        >
          {project.error ?? members.error}
        </Alert>
      </div>
    );
  }

  if (!project.data || !members.data) {
    return (
      <div className="pm-page" aria-busy="true" aria-label="Đang tải dự án">
        <div className="pm-page-head">
          <div style={{ flex: 1 }}>
            <Skeleton width={120} height={18} />
            <div style={{ marginTop: 8 }}>
              <Skeleton width="45%" height={28} />
            </div>
          </div>
        </div>
        <div className="pm-kpi-grid">
          {Array.from({ length: 4 }, (_, i) => (
            <Card key={i}>
              <CardBody>
                <SkeletonText lines={3} />
              </CardBody>
            </Card>
          ))}
        </div>
        <Card>
          <CardBody>
            <SkeletonText lines={5} />
          </CardBody>
        </Card>
      </div>
    );
  }

  const current = project.data;
  const isActive = current.status === 'active';
  const isSubmitted = current.status === 'submitted';
  const isCompleted = current.status === 'completed';
  const archived = current.status === 'archived';
  const canManageAll = can('projects:manage-all');
  const canManage = canManageProject(can, current);
  const canSubmit = canSubmitProject(can, current);
  const canReviewLink = can('approvals:decide') && (isSubmitted || isCompleted);
  const canEditInfo = canManage && isActive;
  const canAddMember = canManage && isActive;
  const canChangeManager = canManageAll && isActive;
  const canArchive = canArchiveProject(can, current);
  const canRestore = canManageAll && archived;
  const canDeleteProject = canDeleteArchivedProject(can, current);
  const hasActions =
    canSubmit ||
    canReviewLink ||
    canEditInfo ||
    canAddMember ||
    canChangeManager ||
    canArchive ||
    canRestore ||
    canDeleteProject;
  const showTime = canSeeProjectTime(can, current);
  const managerName = nameOf(current.managerId);
  const budget = computeProjectBudget(current);
  const decisionOutcome = current.decision?.decision ?? null;
  const decisionNote = current.decision?.note;
  // Đang chờ vòng mới thì quyết định hiện có thuộc vòng trước.
  const decisionRound = current.decision?.reviewRound ?? (current.reviewRound ?? 0) - (isSubmitted ? 1 : 0);
  const approvalRequestId =
    isSubmitted && canViewProjectApproval(can, current, meId) ? current.currentApprovalRequestId : null;
  const decisionReason = current.decision?.reasonCode;
  const decisionHint = isActive && decisionReason ? DECISION_HINT[decisionReason] : undefined;

  const tabs: TabItem[] = [
    { to: `${base}/tasks`, label: 'Công việc' },
    { to: `${base}/members`, label: 'Thành viên' },
    ...(showTime ? [{ to: `${base}/time`, label: 'Chấm công' }] : []),
    { to: `${base}/activities`, label: 'Hoạt động' },
  ];
  const context: ProjectContext = { project: current, members: members.data.items, canManage, reload };

  async function runAction(action: () => Promise<unknown>, successNotice?: string, after?: () => void) {
    setActionError(null);
    setNotice(null);
    try {
      await action();
      if (after) {
        after();
      } else {
        if (successNotice) setNotice(successNotice);
        reload();
      }
    } catch (failure) {
      setActionError(resourceErrorMessage(failure));
    }
  }

  const remainingTone = !budget.hasBudget
    ? 'neutral'
    : budget.overBudget
      ? 'err'
      : budget.nearLimit
        ? 'warn'
        : 'ok';

  return (
    <div className="pm-page">
      <div className="pm-page-head">
        <div>
          <div className="pm-head-badges">
            <Badge tone="brand">{current.key}</Badge>
            <StatusBadge tone={PROJECT_STATUS_TONE[current.status]} dot>
              {PROJECT_STATUS_LABEL[current.status]}
            </StatusBadge>
            <TypeBadge type={current.type} />
            {(current.reviewRound ?? 0) > 0 && (
              <Badge tone="neutral">Vòng duyệt {current.reviewRound}</Badge>
            )}
          </div>
          <h1>{current.name}</h1>
          {current.description && <p className="pm-head-desc">{current.description}</p>}
          <div className="pm-meta-strip">
            <span className="pm-meta-strip__item">
              <span>Quản lý:</span>
              <Avatar size="sm" shape="circle" name={managerName} title="" />
              <strong>{managerName}</strong>
            </span>
            <span className="pm-meta-strip__item">
              <span>Thành viên:</span>
              <strong className="dtx-num">{current.memberCount}</strong>
            </span>
            <span className="pm-meta-strip__item">
              <span>Thời gian:</span>
              <strong className="dtx-num">
                {current.startDate || current.endDate
                  ? `${formatDate(current.startDate)} → ${formatDate(current.endDate)}`
                  : `Tạo ${formatDate(current.createdAt.slice(0, 10))}`}
              </strong>
            </span>
          </div>
        </div>

        {hasActions && (
          <div className="actions" role="group" aria-label="Thao tác dự án">
            {canSubmit && (
              <Button size="sm" onClick={() => setDialog('submit')}>
                <IconSend aria-hidden="true" />
                Nộp dự án
              </Button>
            )}
            {canReviewLink && (
              <LinkButton
                to={`${base}/review`}
                variant={isSubmitted ? 'primary' : 'secondary'}
                size="sm"
              >
                Xem xét dự án
              </LinkButton>
            )}
            {canEditInfo && (
              <Button variant="secondary" size="sm" onClick={() => setDialog('edit')}>
                Sửa dự án
              </Button>
            )}
            {canAddMember && (
              <Button variant="secondary" size="sm" onClick={() => setDialog('addMember')}>
                Thêm thành viên
              </Button>
            )}
            {canChangeManager && (
              <Button variant="secondary" size="sm" onClick={() => setDialog('manager')}>
                Đổi quản lý
              </Button>
            )}
            {canArchive && (
              <ConfirmButton
                variant="secondary"
                confirmLabel="Lưu trữ dự án"
                onConfirm={() => void runAction(() => resource.archiveProject(current.id), 'Đã lưu trữ dự án.')}
              >
                Lưu trữ
              </ConfirmButton>
            )}
            {canRestore && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void runAction(() => resource.restoreProject(current.id), 'Đã khôi phục dự án.')}
              >
                Khôi phục
              </Button>
            )}
            {canDeleteProject && (
              <ConfirmButton
                confirmLabel="Xóa vĩnh viễn"
                onConfirm={() =>
                  void runAction(
                    () => resource.deleteProject(current.id),
                    undefined,
                    () => navigate('/projects', { replace: true }),
                  )
                }
              >
                Xóa dự án
              </ConfirmButton>
            )}
          </div>
        )}
      </div>

      {current.status !== 'active' && (
        <ProjectLockBanner
          status={current.status}
          context="project"
          reviewRound={current.reviewRound}
          statusBeforeArchive={current.statusBeforeArchive}
          action={
            approvalRequestId ? (
              <LinkButton to={`/approvals/${encodeURIComponent(approvalRequestId)}`} variant="ghost" size="sm">
                Xem yêu cầu duyệt
              </LinkButton>
            ) : undefined
          }
        >
          {isSubmitted && (current.submittedBy || current.submittedAt) && (
            <div className="pm-review-meta">
              {current.submittedBy && <span>Người nộp: {nameOf(current.submittedBy)}</span>}
              {current.submittedAt && <span>Thời gian nộp: {shortTime(current.submittedAt)}</span>}
            </div>
          )}
          {isCompleted && current.decision && (
            <div className="pm-review-meta">
              <span>
                Quyết định gần nhất: Đã phê duyệt
                {(current.reviewRound ?? 0) > 0 ? ` · Vòng duyệt ${current.reviewRound}` : ''}
              </span>
              <span>Người quyết định: {nameOf(current.decision.by)}</span>
              <span>Thời gian: {shortTime(current.decision.at)}</span>
              {decisionNote && <span>Ghi chú: {decisionNote}</span>}
            </div>
          )}
        </ProjectLockBanner>
      )}
      {current.decision && !isCompleted && decisionOutcome && (
        <Alert
          tone={decisionOutcome === 'approved' ? 'ok' : 'err'}
          title={
            decisionOutcome === 'approved'
              ? 'Quyết định xem xét gần nhất: Đã phê duyệt'
              : 'Quyết định xem xét gần nhất: Đã từ chối'
          }
        >
          <div className="pm-review-meta">
            {decisionRound > 0 && <span>Vòng duyệt: {decisionRound}</span>}
            <span>Người quyết định: {nameOf(current.decision.by)}</span>
            <span>Thời gian: {shortTime(current.decision.at)}</span>
            {decisionNote && <span>Lý do / ghi chú: {decisionNote}</span>}
            {decisionHint && <span>Gợi ý: {decisionHint}</span>}
          </div>
        </Alert>
      )}
      {notice && (
        <Alert tone="ok" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}
      {actionError && (
        <Alert tone="err" onClose={() => setActionError(null)}>
          {actionError}
        </Alert>
      )}

      <section aria-label="Ngân sách giờ dự án" className="pm-kpi-grid">
        <KpiCard
          label="Ngân sách giờ"
          badge={<Badge tone={budget.hasBudget ? 'brand' : 'neutral'}>{budget.hasBudget ? 'Cố định' : 'Không giới hạn'}</Badge>}
          value={budget.hasBudget && budget.budgetMinutes !== null ? formatHoursValue(budget.budgetMinutes) : 'Không giới hạn'}
          unit={budget.hasBudget ? 'giờ' : undefined}
          tone={budget.hasBudget ? 'brand' : 'neutral'}
          viz={
            budget.hasBudget ? (
              <div
                className="pm-budget-bar"
                role="img"
                aria-label={`Đã phân bổ ${budget.utilizationPct ?? 0}% ngân sách giờ`}
              >
                {budget.overBudget ? (
                  <div className="pm-budget-bar__over" />
                ) : (
                  <>
                    <div className="pm-budget-bar__used" style={{ width: `${budget.consumedPct}%` }} />
                    <div className="pm-budget-bar__reserved" style={{ width: `${budget.reservedPct}%` }} />
                  </>
                )}
              </div>
            ) : undefined
          }
          caption={budget.hasBudget ? 'Chỉ xem · cố định khi tạo dự án' : 'Dự án không thiết lập giới hạn giờ'}
        />

        <KpiCard
          label="Đã sử dụng"
          value={formatHoursValue(budget.consumedMinutes)}
          unit="giờ"
          tone="brand"
          caption={
            budget.hasBudget && budget.budgetMinutes && budget.budgetMinutes > 0
              ? `Chiếm ${Math.round((budget.consumedMinutes / budget.budgetMinutes) * 100)}% ngân sách`
              : 'Tổng giờ đã được phê duyệt'
          }
        />

        <KpiCard
          label="Đang giữ chỗ"
          badge={budget.reservedMinutes > 0 ? <Badge tone="warn">Chờ duyệt</Badge> : undefined}
          value={formatHoursValue(budget.reservedMinutes)}
          unit="giờ"
          tone={budget.reservedMinutes > 0 ? 'warn' : 'neutral'}
          caption="Giờ trong bảng chấm công đang chờ duyệt"
        />

        <KpiCard
          label="Còn lại"
          badge={
            budget.overBudget ? (
              <Badge tone="err">Vượt ngân sách</Badge>
            ) : budget.nearLimit ? (
              <Badge tone="warn">Sắp chạm ngưỡng</Badge>
            ) : undefined
          }
          value={budget.remainingMinutes !== null ? formatHoursValue(budget.remainingMinutes) : '—'}
          unit={budget.remainingMinutes !== null ? 'giờ' : undefined}
          tone={remainingTone}
          caption={
            budget.remainingMinutes !== null
              ? budget.overBudget
                ? 'Đã vượt quá ngân sách cho phép'
                : `Đã phân bổ ${budget.utilizationPct ?? 0}% ngân sách`
              : 'Không giới hạn ngân sách giờ'
          }
        />
      </section>

      <Card>
        <div className="pm-tab-wrap">
          <Tabs items={tabs} label="Dự án" activePath={pathname}>
            <Outlet context={context} />
          </Tabs>
        </div>
      </Card>

      {dialog === 'edit' && (
        <EditProjectDialog
          open
          project={current}
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          onDone={() => {
            setDialog(null);
            setNotice('Đã cập nhật thông tin dự án.');
            reload();
          }}
        />
      )}

      {dialog === 'manager' && (
        <SetManagerDialog
          open
          project={current}
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          onDone={() => {
            setDialog(null);
            setNotice('Đã đổi quản lý dự án.');
            reload();
          }}
        />
      )}

      {dialog === 'addMember' && (
        <AddMemberQuickDialog
          open
          project={current}
          excludeIds={members.data.items.map((m) => m.userId)}
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          onDone={() => {
            setDialog(null);
            setNotice('Đã thêm thành viên vào dự án.');
            reload();
          }}
        />
      )}

      {dialog === 'submit' && (
        <SubmitProjectDialog
          open
          project={current}
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          onSubmitted={() => {
            setDialog(null);
            setNotice('Đã nộp dự án để Quản lý cấp cao xem xét.');
            reload();
          }}
        />
      )}
    </div>
  );
}

function EditProjectDialog({
  open,
  project,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  project: Project;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [form, setForm] = useState<EditProjectFormState>({
    name: project.name,
    description: project.description ?? '',
    startDate: project.startDate ?? '',
    endDate: project.endDate ?? '',
  });
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errors = useMemo(() => validateEditProject(form), [form]);
  const [typeId, setTypeId] = useState(project.type?.id ?? '');
  const [typesVersion, setTypesVersion] = useState(0);

  function handleOpenChange(next: boolean) {
    if (next) {
      setForm({
        name: project.name,
        description: project.description ?? '',
        startDate: project.startDate ?? '',
        endDate: project.endDate ?? '',
      });
      setSubmitted(false);
      setError(null);
    }
    onOpenChange(next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (Object.keys(errors).length > 0) return;

    setBusy(true);
    try {
      await resource.updateProject(project.id, {
        name: form.name.trim(),
        ...(form.description.trim() && { description: form.description.trim() }),
        ...(form.startDate && { startDate: form.startDate }),
        ...(form.endDate && { endDate: form.endDate }),
        // Chỉ gửi khi đổi: giữ nguyên loại đã ngừng dùng là hợp lệ.
        ...(typeId && typeId !== project.type?.id && { typeId }),
        version: project.version,
      });
      onDone();
    } catch (failure) {
      setError(resourceErrorMessage(failure));
      if (failure instanceof ApiError && STALE_TYPE_CODES.includes(failure.code ?? '')) {
        setTypeId(project.type?.id ?? '');
        setTypesVersion((v) => v + 1);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Sửa thông tin dự án"
      description="Ngân sách giờ cố định sau khi tạo nên không chỉnh sửa được."
    >
      <form noValidate className="pm-dialog-form" aria-label="Sửa dự án" onSubmit={submit}>
        {error && <Alert tone="err">{error}</Alert>}
        <Field label="Tên dự án *" error={submitted ? errors.name : undefined}>
          <Input
            required
            maxLength={100}
            value={form.name}
            onChange={(e) => setForm((c) => ({ ...c, name: e.target.value }))}
          />
        </Field>
        <TypeSelect
          key={typesVersion}
          kind="project"
          value={typeId}
          current={project.type}
          onChange={setTypeId}
        />
        <Field label="Mô tả" error={submitted ? errors.description : undefined}>
          <Textarea
            rows={3}
            maxLength={2000}
            value={form.description}
            onChange={(e) => setForm((c) => ({ ...c, description: e.target.value }))}
          />
        </Field>
        <div className="pm-form-grid">
          <Field label="Ngày bắt đầu" error={submitted ? errors.startDate : undefined}>
            <DatePicker
              aria-label="Ngày bắt đầu"
              value={form.startDate || null}
              onValueChange={(next) => setForm((c) => ({ ...c, startDate: next ?? '' }))}
            />
          </Field>
          <Field label="Ngày kết thúc" error={submitted ? errors.endDate : undefined}>
            <DatePicker
              aria-label="Ngày kết thúc"
              value={form.endDate || null}
              min={form.startDate || undefined}
              onValueChange={(next) => setForm((c) => ({ ...c, endDate: next ?? '' }))}
            />
          </Field>
        </div>
        <div className="dtx-dialog__foot">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? 'Đang lưu…' : 'Lưu thay đổi'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function SetManagerDialog({
  open,
  project,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  project: Project;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const { api, can } = usePermissions();
  const meId = useMeId();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [userId, setUserId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exclude = useMemo(
    () => (can('approvals:decide') && meId ? [project.managerId, meId] : [project.managerId]),
    [can, meId, project.managerId],
  );

  function handleOpenChange(next: boolean) {
    if (next) {
      setUserId('');
      setError(null);
    }
    onOpenChange(next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!userId) return;
    setBusy(true);
    setError(null);
    try {
      await resource.setManager(project.id, userId);
      onDone();
    } catch (failure) {
      setError(resourceErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Đổi quản lý dự án"
      description="Quản lý hiện tại sẽ trở thành thành viên thường. Quản lý cấp cao không thể làm quản lý dự án."
    >
      <form className="pm-dialog-form" aria-label="Đổi quản lý" onSubmit={submit}>
        {error && <Alert tone="err">{error}</Alert>}
        <UserPicker
          label="Quản lý mới"
          required
          exclude={exclude}
          onChange={(user) => setUserId(user?.userId ?? '')}
        />
        <div className="dtx-dialog__foot">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button type="submit" size="sm" disabled={!userId || busy}>
            {busy ? 'Đang cập nhật…' : 'Đổi quản lý'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function AddMemberQuickDialog({
  open,
  project,
  excludeIds,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  project: Project;
  excludeIds: string[];
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const { api, can } = usePermissions();
  const meId = useMeId();
  const resource = useMemo(() => resourceApi(api), [api]);
  const idem = useIdempotencyKey();
  const [userId, setUserId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exclude = useMemo(
    () => (can('approvals:decide') && meId ? [...excludeIds, meId] : excludeIds),
    [can, meId, excludeIds],
  );

  function handleOpenChange(next: boolean) {
    if (next) {
      setUserId('');
      setError(null);
      idem.renew();
    }
    onOpenChange(next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!userId) return;
    setBusy(true);
    setError(null);
    try {
      await resource.addMember(project.id, userId, idem.key());
      idem.renew();
      onDone();
    } catch (failure) {
      idem.onError(failure);
      setError(resourceErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Thêm thành viên"
      description="Quản lý cấp cao không thể tham gia với tư cách thành viên hoặc quản lý dự án."
    >
      <form className="pm-dialog-form" aria-label="Thêm thành viên" onSubmit={submit}>
        {error && <Alert tone="err">{error}</Alert>}
        <UserPicker
          label="Người dùng"
          required
          exclude={exclude}
          onChange={(user) => {
            idem.renew();
            setUserId(user?.userId ?? '');
          }}
        />
        <div className="dtx-dialog__foot">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button type="submit" size="sm" disabled={!userId || busy}>
            {busy ? 'Đang thêm…' : 'Thêm'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
