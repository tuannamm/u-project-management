import type { ApprovalAgeBucket, BudgetLevel, DashboardReadinessReason } from '../../api/dashboardApi';
import type { Tone } from '../../components/kit/Badge';
import { formatHoursValue } from '../resource/project/budgetMath';

const percentFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'percent',
  maximumFractionDigits: 0,
});

/** Định dạng phút sang giờ tiếng Việt có đơn vị (vd. 90 -> "1,5 giờ"). */
export function formatHours(minutes: number): string {
  return `${formatHoursValue(minutes)} giờ`;
}

/** Đổi phút sang số giờ làm tròn 2 chữ số thập phân để vẽ biểu đồ. */
export function minutesToHours(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

export function formatPercent(ratio: number): string {
  return percentFormatter.format(ratio);
}

/** "2026-12-07" -> "07/12". */
export function formatShortDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return month && day ? `${day}/${month}` : isoDate;
}

export const BUDGET_LEVEL_LABEL: Record<BudgetLevel, string> = {
  none: 'Không giới hạn',
  ok: 'Trong ngân sách',
  warn: 'Sắp vượt ngân sách',
  over: 'Vượt ngân sách',
};

export const BUDGET_LEVEL_TONE: Record<BudgetLevel, Tone> = {
  none: 'neutral',
  ok: 'ok',
  warn: 'warn',
  over: 'err',
};

export const APPROVAL_TYPE_LABEL: Record<string, string> = {
  project: 'Dự án',
  timesheet: 'Bảng chấm công',
  task: 'Công việc',
};

export const APPROVAL_AGE_LABEL: Record<ApprovalAgeBucket, string> = {
  lt1d: 'Dưới 1 ngày',
  '1to3d': '1–3 ngày',
  '3to7d': '3–7 ngày',
  gt7d: 'Trên 7 ngày',
};

export const READINESS_REASON_LABEL: Record<DashboardReadinessReason, string> = {
  NO_TASKS: 'Dự án chưa có công việc',
  TASK_NOT_DONE: 'Còn công việc chưa hoàn thành',
  WEEK_NOT_APPROVED: 'Còn tuần chấm công chưa được duyệt',
  APPROVAL_PENDING: 'Còn yêu cầu phê duyệt đang chờ',
};
