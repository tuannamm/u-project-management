import type { Project } from '../../../api/resourceApi';

const hoursFormatter = new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** Định dạng phút sang số giờ hiển thị tiếng Việt (vd. 90 -> "1,5"). */
export function formatHoursValue(minutes: number): string {
  return hoursFormatter.format(minutes / 60);
}

export interface ProjectBudgetSummary {
  hasBudget: boolean;
  budgetMinutes: number | null;
  consumedMinutes: number;
  reservedMinutes: number;
  remainingMinutes: number | null;
  utilizationPct: number | null;
  consumedPct: number;
  reservedPct: number;
  overBudget: boolean;
  nearLimit: boolean;
}

/**
 * Tính toán các chỉ số ngân sách giờ dự án từ dữ liệu read-only của API.
 */
export function computeProjectBudget(
  project: Pick<Project, 'budgetMinutes' | 'consumedMinutes' | 'reservedMinutes'>,
): ProjectBudgetSummary {
  const budgetMinutes = typeof project.budgetMinutes === 'number' ? project.budgetMinutes : null;
  const consumedMinutes = Math.max(0, project.consumedMinutes ?? 0);
  const reservedMinutes = Math.max(0, project.reservedMinutes ?? 0);

  if (budgetMinutes === null) {
    return {
      hasBudget: false,
      budgetMinutes: null,
      consumedMinutes,
      reservedMinutes,
      remainingMinutes: null,
      utilizationPct: null,
      consumedPct: 0,
      reservedPct: 0,
      overBudget: false,
      nearLimit: false,
    };
  }

  const usedTotal = consumedMinutes + reservedMinutes;
  const remainingMinutes = budgetMinutes - usedTotal;
  const utilizationPct = budgetMinutes > 0 ? Math.round((usedTotal / budgetMinutes) * 100) : 100;
  const consumedPct = budgetMinutes > 0 ? Math.min(100, (consumedMinutes / budgetMinutes) * 100) : 100;
  const reservedPct =
    budgetMinutes > 0 ? Math.min(Math.max(0, 100 - consumedPct), (reservedMinutes / budgetMinutes) * 100) : 0;

  return {
    hasBudget: true,
    budgetMinutes,
    consumedMinutes,
    reservedMinutes,
    remainingMinutes,
    utilizationPct,
    consumedPct,
    reservedPct,
    overBudget: remainingMinutes < 0,
    nearLimit: remainingMinutes >= 0 && utilizationPct >= 85,
  };
}

/** Kiểm tra ngân sách giờ hợp lệ (0,25 đến 1.000.000 và là bội số của 0,25). */
export function isQuarterHour(hours: number): boolean {
  if (!Number.isFinite(hours) || hours < 0.25 || hours > 1_000_000) return false;
  return Math.abs(hours * 4 - Math.round(hours * 4)) < 1e-9;
}
