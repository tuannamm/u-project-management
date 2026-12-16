import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import {
  workflowApi,
  type WorkflowError,
  type WorkflowStatus,
  type WorkflowStep,
  type WorkflowStepStatus,
} from '../../api/workflowApi';
import { Alert, Button, Card, CardBody, SkeletonText } from '../../components/kit';
import { StatusBadge } from '../../components/resource/StatusBadge';
import { useLoad } from '../../hooks/useLoad';
import { useUserNames } from '../../hooks/useUserNames';
import { formatDateTime } from '../../i18n/format';
import { usePermissions } from '../../permissions/PermissionsProvider';

export const WORKFLOW_STATUS_TONE: Record<WorkflowStatus, 'neutral' | 'info' | 'success' | 'warning' | 'danger'> = {
  running: 'info',
  completed: 'success',
  compensating: 'warning',
  compensated: 'neutral',
  compensation_incomplete: 'danger',
};

const STEP_STATUS_TONE: Record<WorkflowStepStatus, 'neutral' | 'info' | 'success' | 'warning' | 'danger'> = {
  pending: 'neutral',
  running: 'info',
  succeeded: 'success',
  failed: 'danger',
  compensating: 'warning',
  compensated: 'neutral',
  skipped: 'neutral',
};

function formatError(err: WorkflowError | string | null | undefined): string | null {
  if (!err) return null;
  if (typeof err === 'string') return err;
  const parts = [err.code, err.message].filter(Boolean);
  return parts.length > 0 ? parts.join(': ') : null;
}

function formatResultValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.length > 0 ? value.map((v) => formatResultValue(v)).join(', ') : '[]';
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined);
    if (entries.length === 0) return null;
    return entries
      .map(([k, v]) => `${k}: ${typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)}`)
      .join(' · ');
  }
  return null;
}

function formatCompensation(step: WorkflowStep, t: (key: string) => string): string | null {
  const parts: string[] = [];
  if (typeof step.compensation === 'string') {
    parts.push(step.compensation);
  } else if (step.compensation && typeof step.compensation === 'object') {
    if (step.compensation.status) parts.push(step.compensation.status);
    if (typeof step.compensation.attempts === 'number') {
      parts.push(t('attempts').replace('{{count}}', String(step.compensation.attempts)));
    }
    if (typeof step.compensation.alreadyDone === 'boolean') {
      parts.push(`alreadyDone: ${String(step.compensation.alreadyDone)}`);
    }
    if (step.compensation.restored && step.compensation.restored.length > 0) {
      parts.push(`restored: ${step.compensation.restored.join(', ')}`);
    }
    if (step.compensation.skipped && step.compensation.skipped.length > 0) {
      const skippedText = step.compensation.skipped
        .map((item) => (typeof item === 'string' ? item : [item.taskId, item.reason].filter(Boolean).join(': ')))
        .join(', ');
      parts.push(`skipped: ${skippedText}`);
    }
    const compResult = formatResultValue(step.compensation.result);
    if (compResult) parts.push(compResult);
    const compErr = formatError(step.compensation.error);
    if (compErr) parts.push(compErr);
    if (step.compensation.warning) parts.push(step.compensation.warning);
  }
  if (step.warning) parts.push(step.warning);
  if (parts.length === 0) {
    if (step.status === 'compensated') return t('compensationAttempted');
    if (step.status === 'compensating') return t('compensationInProgress');
    return null;
  }
  return parts.join(' · ');
}

export function WorkflowDetailPanel({ id }: { id: string }) {
  const { t } = useTranslation('workflows');
  const { api } = usePermissions();
  const service = useMemo(() => workflowApi(api), [api]);
  const load = useCallback(() => service.get(id), [service, id]);
  const { data: workflow, error, loading, reload } = useLoad(load);

  const userIds = useMemo(() => {
    if (!workflow) return [];
    const managerIds = workflow.context?.newManagers ? Object.values(workflow.context.newManagers) : [];
    return [workflow.startedBy, workflow.context?.userId, ...managerIds];
  }, [workflow]);
  const nameOf = useUserNames(userIds);

  if (error) {
    return (
      <Alert
        tone="err"
        title={t('detailLoadError')}
        action={
          <Button variant="secondary" size="sm" onClick={reload}>
            {t('retry')}
          </Button>
        }
      >
        {error}
      </Alert>
    );
  }

  if (loading || !workflow) {
    return (
      <Card className="pm-workflow-detail-card">
        <CardBody>
          <SkeletonText lines={6} label={t('loading')} />
        </CardBody>
      </Card>
    );
  }

  const typeLabel = i18n.exists(`workflows:type.${workflow.type}`) ? t(`type.${workflow.type}`) : workflow.type;
  const statusLabel = i18n.exists(`workflows:status.${workflow.status}`) ? t(`status.${workflow.status}`) : workflow.status;
  const targetUser =
    workflow.context?.userName ||
    (workflow.context?.userId ? nameOf(workflow.context.userId) : '—');
  const instanceError = formatError(workflow.error);
  const newManagers = workflow.context?.newManagers ? Object.entries(workflow.context.newManagers) : [];
  const steps = workflow.steps ?? [];
  const unreverted = workflow.unreverted ?? [];
  const withdrawnRequestIds = workflow.withdrawnRequestIds ?? workflow.context?.withdrawnRequestIds ?? [];

  return (
    <Card className="pm-workflow-detail-card">
      <CardBody className="pm-workflow-detail-body">
        <div className="pm-workflow-detail-content">
          <div className="pm-workflow-detail-heading">
            <div>
              <h2>{typeLabel}</h2>
              <p className="pm-workflow-id">{workflow.id}</p>
            </div>
            <StatusBadge dot tone={WORKFLOW_STATUS_TONE[workflow.status] ?? 'neutral'}>
              {statusLabel}
            </StatusBadge>
          </div>

          {instanceError && (
            <div style={{ marginTop: 16 }}>
              <Alert tone="err" title={t('instanceError')}>
                {instanceError}
              </Alert>
            </div>
          )}

          {unreverted.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <Alert tone="err" title={t('unrevertedTitle')}>
                <ul className="pm-workflow-inline-list">
                  {unreverted.map((entry, idx) => (
                    <li key={`${entry.step}-${entry.item}-${idx}`}>
                      <strong>{entry.step}</strong> ({entry.item}): {entry.reason}
                    </li>
                  ))}
                </ul>
              </Alert>
            </div>
          )}

          {withdrawnRequestIds.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <Alert tone="warn" title={t('withdrawnRequestsTitle')}>
                <ul className="pm-workflow-inline-list">
                  {withdrawnRequestIds.map((reqId) => (
                    <li key={reqId}>{reqId}</li>
                  ))}
                </ul>
              </Alert>
            </div>
          )}

          <dl className="pm-workflow-meta">
            <div>
              <dt>{t('targetUser')}</dt>
              <dd>{targetUser}</dd>
            </div>
            <div>
              <dt>{t('startedBy')}</dt>
              <dd>{workflow.startedBy ? nameOf(workflow.startedBy) : '—'}</dd>
            </div>
            <div>
              <dt>{t('startedAt')}</dt>
              <dd>
                <time dateTime={workflow.startedAt}>{formatDateTime(workflow.startedAt)}</time>
              </dd>
            </div>
            <div>
              <dt>{t('finishedAt')}</dt>
              <dd>
                {workflow.finishedAt ? (
                  <time dateTime={workflow.finishedAt}>{formatDateTime(workflow.finishedAt)}</time>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            {newManagers.length > 0 && (
              <div style={{ gridColumn: '1 / -1' }}>
                <dt>{t('newManagers')}</dt>
                <dd>
                  {newManagers
                    .map(([projectId, userId]) => `${projectId}: ${nameOf(userId)}`)
                    .join(', ')}
                </dd>
              </div>
            )}
          </dl>

          <div className="pm-workflow-timeline">
            <h3>{t('timeline')}</h3>
            {steps.length === 0 ? (
              <p className="hint">{t('noSteps')}</p>
            ) : (
              <ol aria-label={t('timeline')}>
                {steps.map((step) => (
                  <WorkflowStepItem key={step.key} step={step} />
                ))}
              </ol>
            )}
          </div>
        </div>
      </CardBody>
    </Card>
  );
}

function WorkflowStepItem({ step }: { step: WorkflowStep }) {
  const { t } = useTranslation('workflows');
  const statusLabel = i18n.exists(`workflows:stepStatus.${step.status}`)
    ? t(`stepStatus.${step.status}`)
    : step.status;
  const stepError = formatError(step.error);
  const forwardResult = formatResultValue(step.result);
  const compensationText = formatCompensation(step, t);

  return (
    <li>
      <div className="pm-workflow-step-head">
        <strong>{step.key}</strong>
        <StatusBadge dot tone={STEP_STATUS_TONE[step.status] ?? 'neutral'}>
          {statusLabel}
        </StatusBadge>
      </div>
      <span className="pm-workflow-step-meta">
        {t('attempts', { count: step.attempts })}
        {step.startedAt ? ` · ${formatDateTime(step.startedAt)}` : ''}
        {step.finishedAt ? ` → ${formatDateTime(step.finishedAt)}` : ''}
      </span>
      {forwardResult && (
        <div className="pm-workflow-step-box">
          <strong>{t('forwardResult')}:</strong> {forwardResult}
        </div>
      )}
      {stepError && (
        <div className="pm-workflow-step-box is-error">
          <strong>{t('stepError')}:</strong> {stepError}
        </div>
      )}
      {compensationText && (
        <div className="pm-workflow-step-box">
          <strong>{t('compensationLabel')}:</strong> {compensationText}
        </div>
      )}
    </li>
  );
}
