import { formatDay } from '../../i18n/format';
import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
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
import { usePendingApproval } from '../approvals/useWithdrawApproval';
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
  SETTLEMENT_FAILED: 'hintSettlement',
  APPROVAL_REJECTED: 'hintRejected',
  APPROVAL_EXPIRED: 'hintExpired',
  SELF_APPROVAL_NOT_ALLOWED: 'hintSelf',
};

/** Khung chi tiết dự án: tổng quan, ngân sách giờ (chỉ xem), hành động quản trị và các tab. */
export function ProjectDetailPage() {
  const { t } = useTranslation('projects');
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
  const earlySubmitted = project.data?.status === 'submitted';
  const earlyApprovalId =
    earlySubmitted && project.data && canViewProjectApproval(can, project.data, meId)
      ? project.data.currentApprovalRequestId
      : null;
  const pendingApproval = usePendingApproval(api, earlyApprovalId, earlySubmitted);

  const activeTab = useMemo(() => {
    const segments = pathname.split('/').filter(Boolean);
    return segments[2];
  }, [pathname]);

  const dynamicCrumbs = (project.data ? projectBreadcrumbs(project.data, activeTab) : null);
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
          title={t('projectError')}
          action={
            <div className="pm-alert-inline-actions">
              <Button variant="secondary" size="sm" onClick={reload}>
                {t('retry')}
              </Button>
              <LinkButton to="/projects" variant="ghost" size="sm">
                {t('backProjects')}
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
      <div className="pm-page" aria-busy="true" aria-label={t('loadingProject')}>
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
  const decisionHint = isActive && decisionReason ? t(DECISION_HINT[decisionReason]) : undefined;

  const tabs: TabItem[] = [
    { to: `${base}/tasks`, label: t('tasks') },
    { to: `${base}/members`, label: t('members') },
    ...(showTime ? [{ to: `${base}/time`, label: t('timesheet') }] : []),
    { to: `${base}/activities`, label: t('activity') },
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
              <Badge tone="neutral">{t('reviewRound', { number: current.reviewRound })}</Badge>
            )}
          </div>
          <h1>{current.name}</h1>
          {current.description && <p className="pm-head-desc">{current.description}</p>}
          <div className="pm-meta-strip">
            <span className="pm-meta-strip__item">
              <span>{t('managerLabel')}</span>
              <Avatar size="sm" shape="circle" name={managerName} title="" />
              <strong>{managerName}</strong>
            </span>
            <span className="pm-meta-strip__item">
              <span>{t('membersLabel')}</span>
              <strong className="dtx-num">{current.memberCount}</strong>
            </span>
            <span className="pm-meta-strip__item">
              <span>{t('timeLabel')}</span>
              <strong className="dtx-num">
                {current.startDate || current.endDate
                  ? `${formatDate(current.startDate)} → ${formatDate(current.endDate)}`
                  : t('createdAt', { date: formatDay(current.createdAt) })}
              </strong>
            </span>
          </div>
        </div>

        {hasActions && (
          <div className="actions" role="group" aria-label={t('actions')}>
            {canSubmit && (
              <Button size="sm" onClick={() => setDialog('submit')}>
                <IconSend aria-hidden="true" />
                {t('submit')}
              </Button>
            )}
            {canReviewLink && (
              <LinkButton
                to={`${base}/review`}
                variant={isSubmitted ? 'primary' : 'secondary'}
                size="sm"
              >
                {t('review')}
              </LinkButton>
            )}
            {canEditInfo && (
              <Button variant="secondary" size="sm" onClick={() => setDialog('edit')}>
                {t('edit')}
              </Button>
            )}
            {canAddMember && (
              <Button variant="secondary" size="sm" onClick={() => setDialog('addMember')}>
                {t('addMember')}
              </Button>
            )}
            {canChangeManager && (
              <Button variant="secondary" size="sm" onClick={() => setDialog('manager')}>
                {t('changeManager')}
              </Button>
            )}
            {canArchive && (
              <ConfirmButton
                variant="secondary"
                confirmLabel={t('archiveConfirm')}
                onConfirm={() => void runAction(() => resource.archiveProject(current.id), t('archivedNotice'))}
              >
                {t('archive')}
              </ConfirmButton>
            )}
            {canRestore && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void runAction(() => resource.restoreProject(current.id), t('restoredNotice'))}
              >
                {t('restore')}
              </Button>
            )}
            {canDeleteProject && (
              <ConfirmButton
                confirmLabel={t('deleteForever')}
                onConfirm={() =>
                  void runAction(
                    () => resource.deleteProject(current.id),
                    undefined,
                    () => navigate('/projects', { replace: true }),
                  )
                }
              >
                {t('deleteProject')}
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
              <span className="pm-alert-inline-actions">
                <LinkButton to={`/approvals/${encodeURIComponent(approvalRequestId)}`} variant="ghost" size="sm">
                  {t('viewApproval')}
                </LinkButton>
                {pendingApproval.canWithdraw && (
                  <ConfirmButton
                    variant="secondary"
                    confirmLabel={t('approvals:withdrawConfirm')}
                    onConfirm={() => void runAction(() => pendingApproval.withdraw(), t('approvals:withdrawn'))}
                  >
                    {t('approvals:withdraw')}
                  </ConfirmButton>
                )}
              </span>
            ) : undefined
          }
        >
          {isSubmitted && (current.submittedBy || current.submittedAt) && (
            <div className="pm-review-meta">
              {current.submittedBy && <span>{t('submittedBy', { name: nameOf(current.submittedBy) })}</span>}
              {current.submittedAt && <span>{t('submittedAt', { time: shortTime(current.submittedAt) })}</span>}
            </div>
          )}
          {isCompleted && current.decision && (
            <div className="pm-review-meta">
              <span>
                {t('latestApproved')}
                {(current.reviewRound ?? 0) > 0 ? t('reviewRoundSuffix', { number: current.reviewRound }) : ''}
              </span>
              <span>{t('decidedBy', { name: nameOf(current.decision.by) })}</span>
              <span>{t('timeValue', { time: shortTime(current.decision.at) })}</span>
              {decisionNote && <span>{t('note', { note: decisionNote })}</span>}
            </div>
          )}
        </ProjectLockBanner>
      )}
      {current.decision && !isCompleted && decisionOutcome && (
        <Alert
          tone={decisionOutcome === 'approved' ? 'ok' : 'err'}
          title={
            t(decisionOutcome === 'approved' ? 'latestReviewApproved' : 'latestReviewRejected')
          }
        >
          <div className="pm-review-meta">
            {decisionRound > 0 && <span>{t('roundLabel', { number: decisionRound })}</span>}
            <span>{t('decidedBy', { name: nameOf(current.decision.by) })}</span>
            <span>{t('timeValue', { time: shortTime(current.decision.at) })}</span>
            {decisionNote && <span>{t('reasonNote', { note: decisionNote })}</span>}
            {decisionHint && <span>{t('hint', { hint: decisionHint })}</span>}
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

      <section aria-label={t('budgetSection')} className="pm-kpi-grid">
        <KpiCard
          label={t('hoursBudget')}
          badge={<Badge tone={budget.hasBudget ? 'brand' : 'neutral'}>{t(budget.hasBudget ? 'fixed' : 'unlimited')}</Badge>}
          value={budget.hasBudget && budget.budgetMinutes !== null ? formatHoursValue(budget.budgetMinutes) : t('unlimited')}
          unit={budget.hasBudget ? t('hours') : undefined}
          tone={budget.hasBudget ? 'brand' : 'neutral'}
          viz={
            budget.hasBudget ? (
              <div
                className="pm-budget-bar"
                role="img"
                aria-label={t('allocatedAria', { percent: budget.utilizationPct ?? 0 })}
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
          caption={t(budget.hasBudget ? 'budgetFixed' : 'noBudget')}
        />

        <KpiCard
          label={t('used')}
          value={formatHoursValue(budget.consumedMinutes)}
          unit={t('hours')}
          tone="brand"
          caption={
            budget.hasBudget && budget.budgetMinutes && budget.budgetMinutes > 0
              ? t('budgetShare', { percent: Math.round((budget.consumedMinutes / budget.budgetMinutes) * 100) })
              : t('approvedHours')
          }
        />

        <KpiCard
          label={t('reserved')}
          badge={budget.reservedMinutes > 0 ? <Badge tone="warn">{t('pending')}</Badge> : undefined}
          value={formatHoursValue(budget.reservedMinutes)}
          unit={t('hours')}
          tone={budget.reservedMinutes > 0 ? 'warn' : 'neutral'}
          caption={t('reservedCaption')}
        />

        <KpiCard
          label={t('remaining')}
          badge={
            budget.overBudget ? (
              <Badge tone="err">{t('overBudget')}</Badge>
            ) : budget.nearLimit ? (
              <Badge tone="warn">{t('nearBudget')}</Badge>
            ) : undefined
          }
          value={budget.remainingMinutes !== null ? formatHoursValue(budget.remainingMinutes) : '—'}
          unit={budget.remainingMinutes !== null ? t('hours') : undefined}
          tone={remainingTone}
          caption={
            budget.remainingMinutes !== null
              ? budget.overBudget
                ? t('overBudgetCaption')
                : t('allocated', { percent: budget.utilizationPct ?? 0 })
              : t('unlimitedBudget')
          }
        />
      </section>

      <Card>
        <div className="pm-tab-wrap">
          <Tabs items={tabs} label={t('projects')} activePath={pathname}>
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
            setNotice(t('updatedNotice'));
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
            setNotice(t('managerNotice'));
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
            setNotice(t('memberNotice'));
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
            setNotice(t('submittedNotice'));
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
  const { t } = useTranslation('projects');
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

  const errors = validateEditProject(form);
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
      title={t('editTitle')}
      description={t('editBudgetHint')}
    >
      <form noValidate className="pm-dialog-form" aria-label={t('edit')} onSubmit={submit}>
        {error && <Alert tone="err">{error}</Alert>}
        <Field label={t('nameRequired')} error={submitted ? errors.name : undefined}>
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
        <Field label={t('descriptionLabel')} error={submitted ? errors.description : undefined}>
          <Textarea
            rows={3}
            maxLength={2000}
            value={form.description}
            onChange={(e) => setForm((c) => ({ ...c, description: e.target.value }))}
          />
        </Field>
        <div className="pm-form-grid">
          <Field label={t('startDate')} error={submitted ? errors.startDate : undefined}>
            <DatePicker
              aria-label={t('startDate')}
              value={form.startDate || null}
              onValueChange={(next) => setForm((c) => ({ ...c, startDate: next ?? '' }))}
            />
          </Field>
          <Field label={t('endDate')} error={submitted ? errors.endDate : undefined}>
            <DatePicker
              aria-label={t('endDate')}
              value={form.endDate || null}
              min={form.startDate || undefined}
              onValueChange={(next) => setForm((c) => ({ ...c, endDate: next ?? '' }))}
            />
          </Field>
        </div>
        <div className="dtx-dialog__foot">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            {t('cancel')}
          </Button>
          <Button type="submit" size="sm" disabled={busy}>
            {t(busy ? 'saving' : 'saveChanges')}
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
  const { t } = useTranslation('projects');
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
      title={t('changeManagerTitle')}
      description={t('changeManagerHint')}
    >
      <form className="pm-dialog-form" aria-label={t('changeManager')} onSubmit={submit}>
        {error && <Alert tone="err">{error}</Alert>}
        <UserPicker
          label={t('newManager')}
          required
          exclude={exclude}
          onChange={(user) => setUserId(user?.userId ?? '')}
        />
        <div className="dtx-dialog__foot">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            {t('cancel')}
          </Button>
          <Button type="submit" size="sm" disabled={!userId || busy}>
            {t(busy ? 'updating' : 'changeManager')}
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
  const { t } = useTranslation('projects');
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
      title={t('addMember')}
      description={t('memberHint')}
    >
      <form className="pm-dialog-form" aria-label={t('addMember')} onSubmit={submit}>
        {error && <Alert tone="err">{error}</Alert>}
        <UserPicker
          label={t('user')}
          required
          exclude={exclude}
          onChange={(user) => {
            idem.renew();
            setUserId(user?.userId ?? '');
          }}
        />
        <div className="dtx-dialog__foot">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            {t('cancel')}
          </Button>
          <Button type="submit" size="sm" disabled={!userId || busy}>
            {t(busy ? 'adding' : 'add')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
