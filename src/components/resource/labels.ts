import i18n from '../../i18n';
import type { ProjectStatus, TaskPriority, TaskStatus, TimesheetStatus } from '../../api/resourceApi';

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  get todo() { return i18n.t('shared:todo'); },
  get in_progress() { return i18n.t('shared:inProgress'); },
  get in_review() { return i18n.t('shared:inReview'); },
  get done() { return i18n.t('shared:done'); },
};

export const PRIORITY_LABEL: Record<TaskPriority, string> = {
  get low() { return i18n.t('shared:low'); },
  get medium() { return i18n.t('shared:medium'); },
  get high() { return i18n.t('shared:high'); },
  get urgent() { return i18n.t('shared:urgent'); },
};

export const PRIORITY_TONE: Record<TaskPriority, 'neutral' | 'info' | 'warning' | 'danger'> = {
  low: 'neutral',
  medium: 'info',
  high: 'warning',
  urgent: 'danger',
};

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  get active() { return i18n.t('shared:active'); },
  get submitted() { return i18n.t('shared:inReview'); },
  get completed() { return i18n.t('shared:completed'); },
  get archived() { return i18n.t('shared:archived'); },
};

export const PROJECT_STATUSES: ProjectStatus[] = ['active', 'submitted', 'completed', 'archived'];

export const TIMESHEET_STATUS_LABEL: Record<TimesheetStatus, string> = {
  get draft() { return i18n.t('shared:draft'); },
  get submitted() { return i18n.t('shared:timesheetSubmitted'); },
  get approved() { return i18n.t('shared:approved'); },
  get rejected() { return i18n.t('shared:rejected'); },
};

export const TASK_STATUSES = Object.keys(TASK_STATUS_LABEL) as TaskStatus[];
export const PRIORITIES = Object.keys(PRIORITY_LABEL) as TaskPriority[];
