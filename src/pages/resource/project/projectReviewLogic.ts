import i18n from '../../../i18n';
import { ApiError } from '../../../api/apiClient';
import type {
  ProjectReadinessReason,
  ProjectReviewBudget,
  ProjectReviewEntry,
  ProjectReviewEntryResult,
  ProjectReviewResponse,
} from '../../../api/resourceApi';
import { formatMinutes, today } from '../../../lib/week';
import { validHours } from '../timesheet/logic';
import { formatHoursValue } from './budgetMath';

export interface IncompleteTaskBlocker {
  taskId: string;
  key: string;
  status: string;
}

export interface UnapprovedWeekBlocker {
  weekStart: string;
  status: string;
}

export interface PendingApprovalBlocker {
  subjectType: 'task' | 'timesheet';
  subjectId: string;
  requestId?: string;
}

export interface ReadinessChecklist {
  ready: boolean;
  noTasks: boolean;
  incompleteTasks: IncompleteTaskBlocker[];
  unapprovedWeeks: UnapprovedWeekBlocker[];
  pendingApprovals: PendingApprovalBlocker[];
}

export interface SettlementSummary {
  hasBudget: boolean;
  budgetMinutes: number | null;
  consumedMinutes: number;
  reservedMinutes: number;
  deltaMinutes: number;
  projectedUsedMinutes: number;
  remainingBeforeMinutes: number | null;
  remainingAfterMinutes: number | null;
  shortfallMinutes: number;
  overBudget: boolean;
  consumedPct: number;
  reservedPct: number;
  deltaPct: number;
}

export type ReviewGroupBy = 'none' | 'member' | 'task' | 'week';

export interface ReviewEntryGroup {
  key: string;
  entries: ProjectReviewEntry[];
  totalMinutes: number;
  approvedMinutes: number;
  deltaMinutes: number;
}

export interface ReviewEntryFormState {
  taskId: string;
  workDate: string;
  hours: string;
  note: string;
  billable: boolean;
}

export interface ReviewEntryFormErrors {
  taskId?: string;
  workDate?: string;
  hours?: string;
  note?: string;
}

const STALE_REVIEW_CODES = new Set([
  'CONCURRENT_UPDATE',
  'PROJECT_NOT_SUBMITTED',
  'PROJECT_COMPLETED',
  'BUDGET_RESERVED',
]);

export function isStaleReviewError(error: unknown): boolean {
  return error instanceof ApiError && error.code !== undefined && STALE_REVIEW_CODES.has(error.code);
}

/** Trích xuất danh sách reasons hợp lệ từ details của lỗi 409 PROJECT_NOT_READY. */
export function extractNotReadyReasons(details: unknown): ProjectReadinessReason[] {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return [];
  const rawReasons = (details as { reasons?: unknown }).reasons;
  if (!Array.isArray(rawReasons)) return [];

  const parsed: ProjectReadinessReason[] = [];
  for (const item of rawReasons) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (obj.code === 'NO_TASKS') {
      parsed.push({ code: 'NO_TASKS' });
    } else if (
      obj.code === 'TASK_NOT_DONE' &&
      typeof obj.taskId === 'string' &&
      typeof obj.key === 'string' &&
      typeof obj.status === 'string'
    ) {
      parsed.push({ code: 'TASK_NOT_DONE', taskId: obj.taskId, key: obj.key, status: obj.status });
    } else if (
      obj.code === 'WEEK_NOT_APPROVED' &&
      typeof obj.weekStart === 'string' &&
      typeof obj.status === 'string'
    ) {
      parsed.push({ code: 'WEEK_NOT_APPROVED', weekStart: obj.weekStart, status: obj.status });
    } else if (
      obj.code === 'APPROVAL_PENDING' &&
      (obj.subjectType === 'task' || obj.subjectType === 'timesheet') &&
      typeof obj.subjectId === 'string'
    ) {
      parsed.push({
        code: 'APPROVAL_PENDING',
        subjectType: obj.subjectType,
        subjectId: obj.subjectId,
        ...(typeof obj.requestId === 'string' ? { requestId: obj.requestId } : {}),
      });
    }
  }
  return parsed;
}

/** Phân nhóm lý do readiness theo đúng union cuối từ backend. */
export function buildReadinessChecklist(
  ready: boolean,
  reasons: readonly ProjectReadinessReason[],
): ReadinessChecklist {
  let noTasks = false;
  const incompleteTasks: IncompleteTaskBlocker[] = [];
  const unapprovedWeeks: UnapprovedWeekBlocker[] = [];
  const pendingApprovals: PendingApprovalBlocker[] = [];

  const seenTasks = new Set<string>();
  const seenWeeks = new Set<string>();
  const seenApprovals = new Set<string>();

  for (const reason of reasons) {
    if (reason.code === 'NO_TASKS') {
      noTasks = true;
    } else if (reason.code === 'TASK_NOT_DONE') {
      if (!seenTasks.has(reason.taskId)) {
        seenTasks.add(reason.taskId);
        incompleteTasks.push({
          taskId: reason.taskId,
          key: reason.key,
          status: reason.status,
        });
      }
    } else if (reason.code === 'WEEK_NOT_APPROVED') {
      if (!seenWeeks.has(reason.weekStart)) {
        seenWeeks.add(reason.weekStart);
        unapprovedWeeks.push({
          weekStart: reason.weekStart,
          status: reason.status,
        });
      }
    } else if (reason.code === 'APPROVAL_PENDING') {
      const dedupeKey = reason.requestId ?? `${reason.subjectType}:${reason.subjectId}`;
      if (!seenApprovals.has(dedupeKey)) {
        seenApprovals.add(dedupeKey);
        pendingApprovals.push({
          subjectType: reason.subjectType,
          subjectId: reason.subjectId,
          ...(reason.requestId ? { requestId: reason.requestId } : {}),
        });
      }
    }
  }

  const hasBlockers =
    noTasks || incompleteTasks.length > 0 || unapprovedWeeks.length > 0 || pendingApprovals.length > 0;

  return {
    ready: ready && !hasBlockers,
    noTasks,
    incompleteTasks,
    unapprovedWeeks,
    pendingApprovals,
  };
}

export function computeEntryApprovedMinutes(entry: Pick<ProjectReviewEntry, 'approval'>): number {
  return entry.approval?.approvedMinutes ?? 0;
}

export function computeEntryDeltaMinutes(
  entry: Pick<ProjectReviewEntry, 'durationMinutes' | 'deletedAt' | 'approval'>,
): number {
  const current = entry.deletedAt ? 0 : entry.durationMinutes;
  return current - computeEntryApprovedMinutes(entry);
}

/** Tính toán các chỉ số hiển thị quyết toán từ budget chuẩn của API review/mutation. */
export function computeSettlementSummary(budget: ProjectReviewBudget): SettlementSummary {
  const budgetMinutes = budget.budgetMinutes;
  const consumedMinutes = Math.max(0, budget.consumedMinutes);
  const reservedMinutes = Math.max(0, budget.reservedMinutes);
  const deltaMinutes = budget.pendingSettlementDelta;

  const hasBudget = budgetMinutes !== null;
  const usedTotal = consumedMinutes + reservedMinutes;
  const projectedUsedMinutes = usedTotal + deltaMinutes;
  const remainingBeforeMinutes = hasBudget ? budgetMinutes - usedTotal : null;
  const remainingAfterMinutes = hasBudget ? budgetMinutes - projectedUsedMinutes : null;
  const shortfallMinutes = Math.max(0, budget.shortfallMinutes);
  const overBudget = budget.overBudget;

  let consumedPct = 0;
  let reservedPct = 0;
  let deltaPct = 0;
  if (hasBudget) {
    if (budgetMinutes > 0) {
      consumedPct = Math.min(100, Math.max(0, (consumedMinutes / budgetMinutes) * 100));
      reservedPct = Math.min(Math.max(0, 100 - consumedPct), Math.max(0, (reservedMinutes / budgetMinutes) * 100));
      deltaPct =
        deltaMinutes > 0
          ? Math.min(Math.max(0, 100 - consumedPct - reservedPct), (deltaMinutes / budgetMinutes) * 100)
          : 0;
    } else if (projectedUsedMinutes > 0) {
      consumedPct = 100;
    }
  }

  return {
    hasBudget,
    budgetMinutes,
    consumedMinutes,
    reservedMinutes,
    deltaMinutes,
    projectedUsedMinutes,
    remainingBeforeMinutes,
    remainingAfterMinutes,
    shortfallMinutes,
    overBudget,
    consumedPct,
    reservedPct,
    deltaPct,
  };
}

function adjustBucketTotals<K extends string, T extends Record<K, string> & { durationMinutes: number }>(
  items: ReadonlyArray<T>,
  keyField: K,
  prevKey: string | undefined,
  prevMinutes: number,
  nextKey: string | undefined,
  nextMinutes: number,
  create: (key: string, durationMinutes: number) => T,
): T[] {
  const map = new Map<string, number>();
  for (const item of items) {
    map.set(item[keyField], item.durationMinutes);
  }
  if (prevKey && prevMinutes > 0) {
    const updated = (map.get(prevKey) ?? 0) - prevMinutes;
    if (updated > 0) map.set(prevKey, updated);
    else map.delete(prevKey);
  }
  if (nextKey && nextMinutes > 0) {
    map.set(nextKey, (map.get(nextKey) ?? 0) + nextMinutes);
  }
  return [...map.entries()].map(([key, durationMinutes]) => create(key, durationMinutes));
}

/** Cập nhật state review tại chỗ từ kết quả { entry, budget } của add/edit/delete. */
export function applyReviewEntryMutation(
  review: ProjectReviewResponse,
  mode: 'add' | 'edit' | 'delete',
  result: ProjectReviewEntryResult,
): ProjectReviewResponse {
  const prevEntry = review.entries.items.find((item) => item.id === result.entry.id);
  const prevActiveMinutes = prevEntry && !prevEntry.deletedAt ? prevEntry.durationMinutes : 0;
  const nextActiveMinutes = result.entry.deletedAt ? 0 : result.entry.durationMinutes;

  const items = prevEntry
    ? review.entries.items.map((item) => (item.id === result.entry.id ? result.entry : item))
    : mode === 'add'
      ? [result.entry, ...review.entries.items]
      : review.entries.items;

  return {
    ...review,
    budget: result.budget,
    entries: {
      ...review.entries,
      items,
    },
    totals: {
      totalMinutes: Math.max(0, review.totals.totalMinutes - prevActiveMinutes + nextActiveMinutes),
      byMember: adjustBucketTotals(
        review.totals.byMember,
        'userId',
        prevEntry?.userId,
        prevActiveMinutes,
        result.entry.userId,
        nextActiveMinutes,
        (userId, durationMinutes) => ({ userId, durationMinutes }),
      ),
      byTask: adjustBucketTotals(
        review.totals.byTask,
        'taskId',
        prevEntry?.taskId,
        prevActiveMinutes,
        result.entry.taskId,
        nextActiveMinutes,
        (taskId, durationMinutes) => ({ taskId, durationMinutes }),
      ),
      byWeek: adjustBucketTotals(
        review.totals.byWeek,
        'weekStart',
        prevEntry?.weekStart,
        prevActiveMinutes,
        result.entry.weekStart,
        nextActiveMinutes,
        (weekStart, durationMinutes) => ({ weekStart, durationMinutes }),
      ),
    },
  };
}

export function formatSignedHours(minutes: number): string {
  if (minutes === 0) return '0';
  const abs = formatHoursValue(Math.abs(minutes));
  return minutes > 0 ? `+${abs}` : `-${abs}`;
}

export function formatSignedMinutes(minutes: number): string {
  if (minutes === 0) return '0p';
  const abs = formatMinutes(Math.abs(minutes));
  return minutes > 0 ? `+${abs}` : `-${abs}`;
}

export function groupReviewEntries(
  entries: ReadonlyArray<ProjectReviewEntry>,
  groupBy: ReviewGroupBy,
): ReviewEntryGroup[] {
  if (groupBy === 'none') {
    return [
      {
        key: 'all',
        entries: [...entries],
        totalMinutes: entries.reduce((sum, e) => sum + (e.deletedAt ? 0 : e.durationMinutes), 0),
        approvedMinutes: entries.reduce((sum, e) => sum + computeEntryApprovedMinutes(e), 0),
        deltaMinutes: entries.reduce((sum, e) => sum + computeEntryDeltaMinutes(e), 0),
      },
    ];
  }

  const map = new Map<string, ProjectReviewEntry[]>();
  for (const entry of entries) {
    const key =
      groupBy === 'member'
        ? entry.userId
        : groupBy === 'task'
          ? entry.taskId
          : entry.weekStart;
    const bucket = map.get(key);
    if (bucket) bucket.push(entry);
    else map.set(key, [entry]);
  }

  return [...map.entries()].map(([key, items]) => ({
    key,
    entries: items,
    totalMinutes: items.reduce((sum, e) => sum + (e.deletedAt ? 0 : e.durationMinutes), 0),
    approvedMinutes: items.reduce((sum, e) => sum + computeEntryApprovedMinutes(e), 0),
    deltaMinutes: items.reduce((sum, e) => sum + computeEntryDeltaMinutes(e), 0),
  }));
}

export function validateReviewEntryForm(
  form: ReviewEntryFormState,
  todayDate: string = today(),
): ReviewEntryFormErrors {
  const errors: ReviewEntryFormErrors = {};
  if (!form.taskId.trim()) {
    errors.taskId = i18n.t('projects:reviewTaskRequired');
  }
  const workDate = form.workDate.trim();
  if (!workDate) {
    errors.workDate = i18n.t('projects:reviewDateRequired');
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate)) {
    errors.workDate = i18n.t('projects:reviewDateInvalid');
  } else if (workDate > todayDate) {
    errors.workDate = i18n.t('projects:reviewDateFuture');
  }

  const rawHours = form.hours.trim();
  const numericHours = Number(rawHours);
  if (!rawHours || !validHours(numericHours)) {
    errors.hours = i18n.t('projects:reviewHoursInvalid');
  }

  if (form.note.length > 500) {
    errors.note = i18n.t('projects:reviewNoteLong');
  }

  return errors;
}
