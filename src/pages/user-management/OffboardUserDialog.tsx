import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { errorMessage } from '../../api/errorMessage';
import type { UserAccount } from '../../api/identityApi';
import { workflowApi, type ManagedProject } from '../../api/workflowApi';
import { Alert } from '../../components/kit/Alert';
import { Button } from '../../components/kit/Button';
import { Field } from '../../components/kit/Field';
import { Dialog } from '../../components/kit/Overlays';
import { Select } from '../../components/kit/Select';
import { SkeletonText } from '../../components/kit/Skeleton';
import { formatPersonName } from '../../i18n/format';
import { usePermissions } from '../../permissions/PermissionsProvider';

function formatSubmitError(failure: unknown, t: (key: string) => string): string {
  if (failure instanceof ApiError) {
    const code = (failure.code ?? '').toUpperCase();
    const detail = failure.message && !failure.message.startsWith('Request failed') ? failure.message : '';
    const haystack = `${code} ${detail}`.toLowerCase();

    if (
      code === 'USER_NOT_ACTIVE' ||
      code === 'USER_INACTIVE' ||
      code === 'USER_DISABLED' ||
      (failure.status === 422 && /user.*(not active|inactive|disabled)/.test(haystack))
    ) {
      return t('offboard.errorUserNotActive');
    }
    if (
      code === 'MANAGER_INACTIVE' ||
      code === 'NEW_PM_INACTIVE' ||
      code === 'PM_INACTIVE' ||
      code === 'NEW_MANAGER_INACTIVE' ||
      (failure.status === 422 && /(new.*(pm|manager)|manager).*(not active|inactive)/.test(haystack))
    ) {
      return t('offboard.errorNewPmInactive');
    }
    if (
      code === 'LAST_ADMIN' ||
      code === 'LAST_ADMIN_RULE' ||
      code === 'CANNOT_REVOKE_LAST_ADMIN' ||
      (failure.status === 422 && /last.?admin/.test(haystack))
    ) {
      return t('offboard.errorLastAdmin');
    }
    if (failure.status === 422) {
      return detail ? `${t('offboard.error422')} (${detail})` : t('offboard.error422');
    }
    if (failure.status === 409) {
      return t('offboard.error409');
    }
  }
  return errorMessage(failure);
}

/** Dialog to start an offboarding workflow for an active user. */
export function OffboardUserDialog({
  user,
  onClose,
  onStarted,
}: {
  user: UserAccount;
  onClose: () => void;
  onStarted?: () => void;
}) {
  const { t } = useTranslation('workflows');
  const { api } = usePermissions();
  const service = useMemo(() => workflowApi(api), [api]);

  const [projects, setProjects] = useState<ManagedProject[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [newManagers, setNewManagers] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [startedId, setStartedId] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    setLoadError(null);
    setProjects(null);
    try {
      const response = await service.getManagedProjects(user.userId);
      setProjects(response.items ?? []);
    } catch (failure) {
      setLoadError(errorMessage(failure));
    }
  }, [service, user.userId]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const eligibleFor = (project: ManagedProject) =>
    project.members.filter((member) => member.active && member.userId !== user.userId);

  const hasMissingPm =
    projects !== null && projects.some((project) => !newManagers[project.projectId]);

  const hasUnassignableProject =
    projects !== null && projects.some((project) => eligibleFor(project).length === 0);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setSubmitError(null);
    if (!projects || hasMissingPm || hasUnassignableProject) return;

    setBusy(true);
    try {
      const result = await service.startOffboarding({
        userId: user.userId,
        newManagers,
      });
      setStartedId(result.id);
      onStarted?.();
    } catch (failure) {
      setSubmitError(formatSubmitError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  const displayName = formatPersonName(user) || user.username;
  const formId = 'um-offboard-form';

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title={t('offboard.dialogTitle', { name: displayName })}
      description={t('offboard.dialogDescription')}
      footer={
        startedId ? (
          <Button variant="primary" onClick={onClose}>
            {t('offboard.close')}
          </Button>
        ) : (
          <>
            <Button variant="secondary" disabled={busy} onClick={onClose}>
              {t('offboard.cancel')}
            </Button>
            <Button
              type="submit"
              form={formId}
              variant="danger"
              disabled={busy || projects === null || Boolean(loadError) || hasUnassignableProject}
            >
              {t('offboard.submit')}
            </Button>
          </>
        )
      }
    >
      {startedId ? (
        <div className="um-stack">
          <Alert tone="ok" title={t('offboard.successTitle')}>
            {t('offboard.successBody', { id: startedId })}
          </Alert>
          <p className="um-offboard-link-wrap">
            <Link className="um-offboard-link" to={`/workflows/${encodeURIComponent(startedId)}`} onClick={onClose}>
              {t('offboard.viewWorkflow')}
            </Link>
          </p>
        </div>
      ) : (
        <form id={formId} className="um-stack" noValidate onSubmit={(e) => void handleSubmit(e)}>
          <div className="um-offboard-effects">
            <strong>{t('offboard.effectsTitle')}</strong>
            <ul>
              <li>{t('offboard.effectDisableLogin')}</li>
              <li>{t('offboard.effectChangePm')}</li>
              <li>{t('offboard.effectMoveTasks')}</li>
              <li>{t('offboard.effectRevokeRole')}</li>
              <li>{t('offboard.effectWithdrawRequests')}</li>
              <li>{t('offboard.effectAutoRevert')}</li>
            </ul>
          </div>

          {loadError && (
            <Alert
              tone="err"
              title={t('offboard.loadProjectsError')}
              action={
                <Button variant="secondary" size="sm" onClick={() => void loadProjects()}>
                  {t('retry')}
                </Button>
              }
            >
              {loadError}
            </Alert>
          )}

          {projects === null && !loadError && (
            <SkeletonText lines={3} label={t('offboard.loadingProjects')} />
          )}

          {projects !== null && projects.length === 0 && (
            <p className="hint">{t('offboard.noManagedProjects')}</p>
          )}

          {projects !== null && projects.length > 0 && (
            <div className="um-offboard-projects">
              <strong className="um-offboard-projects__title">{t('offboard.managedProjectsTitle')}</strong>
              {projects.map((project) => {
                const eligible = eligibleFor(project);
                const selected = newManagers[project.projectId] ?? '';
                const fieldError =
                  eligible.length === 0
                    ? t('offboard.noEligibleMembers')
                    : submitted && !selected
                      ? t('offboard.pmRequired')
                      : undefined;
                return (
                  <Field
                    key={project.projectId}
                    label={t('offboard.newPmLabel', { key: project.key, name: project.name })}
                    error={fieldError}
                  >
                    <Select
                      aria-label={t('offboard.newPmLabel', { key: project.key, name: project.name })}
                      placeholder={t('offboard.selectNewPm')}
                      disabled={busy || eligible.length === 0}
                      value={selected}
                      items={eligible.map((member) => ({
                        value: member.userId,
                        label: member.name || member.userId,
                      }))}
                      onValueChange={(next) => {
                        setNewManagers((prev) => ({
                          ...prev,
                          [project.projectId]: next ?? '',
                        }));
                      }}
                    />
                  </Field>
                );
              })}
            </div>
          )}

          {submitError && (
            <Alert tone="err" title={t('offboard.errorTitle')}>
              {submitError}
            </Alert>
          )}
        </form>
      )}
    </Dialog>
  );
}
