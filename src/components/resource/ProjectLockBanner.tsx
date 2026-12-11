import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import type { ProjectStatus } from '../../api/resourceApi';
import { Alert } from '../kit/Alert';

export type LockBannerContext = 'project' | 'task' | 'timesheet' | 'review';

const BANNER_COPY: Record<Exclude<ProjectStatus, 'active'>, { tone: 'warn' | 'ok'; title: string; body: Record<LockBannerContext, string> }> = {
  submitted: {
    tone: 'warn',
    title: 'lockSubmittedTitle',
    body: {
      project: 'lockSubmittedProject',
      task: 'lockSubmittedTask',
      timesheet: 'lockSubmittedTimesheet',
      review: 'lockSubmittedReview',
    },
  },
  completed: {
    tone: 'ok',
    title: 'lockCompletedTitle',
    body: {
      project: 'lockCompletedProject',
      task: 'lockCompletedTask',
      timesheet: 'lockCompletedTimesheet',
      review: 'lockCompletedProject',
    },
  },
  archived: {
    tone: 'warn',
    title: 'lockArchivedTitle',
    body: {
      project: 'lockArchivedProject',
      task: 'lockArchivedTask',
      timesheet: 'lockArchivedTimesheet',
      review: 'lockArchivedReview',
    },
  },
};

export function ProjectLockBanner({
  status,
  context = 'project',
  reviewRound,
  statusBeforeArchive,
  action,
  children,
}: {
  status: ProjectStatus;
  context?: LockBannerContext;
  reviewRound?: number;
  statusBeforeArchive?: 'active' | 'completed' | null;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation('shared');
  if (status === 'active') return null;
  const spec = BANNER_COPY[status];
  let message = spec.body[context];
  if (status === 'archived' && context === 'project' && statusBeforeArchive === 'completed') {
    message = 'lockArchivedCompleted';
  }
  const title = status === 'submitted' && reviewRound && reviewRound > 0
    ? t('lockRound', { title: t(spec.title), round: reviewRound }) : t(spec.title);

  return (
    <Alert tone={spec.tone} title={title} action={action}>
      <p style={{ margin: 0 }}>{t(message)}</p>
      {children}
    </Alert>
  );
}
