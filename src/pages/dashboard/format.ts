import type { ApprovalAgeBucket, BudgetLevel, DashboardReadinessReason } from '../../api/dashboardApi';
import type { Tone } from '../../components/kit/Badge';
import { formatHoursValue } from '../resource/project/budgetMath';
import i18n from '../../i18n';
import { intlLocale } from '../../i18n/format';

/** Định dạng phút sang giờ tiếng Việt có đơn vị (vd. 90 -> "1,5 giờ"). */
export function formatHours(minutes: number): string {
  return i18n.t('dashboard:hours', { value: formatHoursValue(minutes) });
}

/** Đổi phút sang số giờ làm tròn 2 chữ số thập phân để vẽ biểu đồ. */
export function minutesToHours(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

export function formatPercent(ratio: number): string {
  return new Intl.NumberFormat(intlLocale(), { style: 'percent', maximumFractionDigits: 0 }).format(ratio);
}

/** "2026-12-07" -> "07/12". */
export function formatShortDay(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  return new Intl.DateTimeFormat(intlLocale(), { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${isoDate}T00:00:00Z`));
}

export const BUDGET_LEVEL_LABEL: Record<BudgetLevel, string> = {
  get none() { return i18n.t('dashboard:budgetNone'); },
  get ok() { return i18n.t('dashboard:budgetOk'); },
  get warn() { return i18n.t('dashboard:budgetWarn'); },
  get over() { return i18n.t('dashboard:budgetOver'); },
};

export const BUDGET_LEVEL_TONE: Record<BudgetLevel, Tone> = {
  none: 'neutral',
  ok: 'ok',
  warn: 'warn',
  over: 'err',
};

export const APPROVAL_TYPE_LABEL: Record<string, string> = {
  get project() { return i18n.t('dashboard:approvalProject'); },
  get timesheet() { return i18n.t('dashboard:approvalTimesheet'); },
  get task() { return i18n.t('dashboard:approvalTask'); },
};

export const APPROVAL_AGE_LABEL: Record<ApprovalAgeBucket, string> = {
  get lt1d() { return i18n.t('dashboard:ageLt1'); },
  get '1to3d'() { return i18n.t('dashboard:age1to3'); },
  get '3to7d'() { return i18n.t('dashboard:age3to7'); },
  get gt7d() { return i18n.t('dashboard:ageGt7'); },
};

export const READINESS_REASON_LABEL: Record<DashboardReadinessReason, string> = {
  get NO_TASKS() { return i18n.t('dashboard:noTasks'); },
  get TASK_NOT_DONE() { return i18n.t('dashboard:tasksNotDone'); },
  get WEEK_NOT_APPROVED() { return i18n.t('dashboard:weekNotApproved'); },
  get APPROVAL_PENDING() { return i18n.t('dashboard:approvalPending'); },
};
