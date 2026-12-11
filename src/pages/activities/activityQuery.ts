import type { ActivityLog, ListActivitiesParams } from '../../api/activityApi';
import type { SelectOption } from '../../components/kit/Select';
import i18n from '../../i18n';
import { activityTypeOptions, formatActivityAction, resolveActivityLink } from '../resource/project/activityFormat';

export const ACTIVITY_LIMIT = 20;

export interface ActivityFilters {
  type: string;
  projectId: string;
  actorId: string;
  /** Ngày theo lịch của người xem, dạng 'yyyy-MM-dd'. */
  from: string | null;
  to: string | null;
}

export const EMPTY_FILTERS: ActivityFilters = { type: '', projectId: '', actorId: '', from: null, to: null };

export const hasActiveFilters = (f: ActivityFilters) => Boolean(f.type || f.projectId || f.actorId || f.from || f.to);

// Service hiểu 'yyyy-MM-dd' là ngày UTC, nên gửi mốc đầu/cuối ngày theo giờ địa phương.
const dayBoundary = (day: string, clock: string) => new Date(`${day}T${clock}`).toISOString();

export function buildActivityParams(f: ActivityFilters, cursor?: string): ListActivitiesParams {
  return {
    type: f.type || undefined,
    projectId: f.projectId || undefined,
    actorId: f.actorId || undefined,
    kind: 'defined',
    from: f.from ? dayBoundary(f.from, '00:00:00.000') : undefined,
    to: f.to ? dayBoundary(f.to, '23:59:59.999') : undefined,
    limit: ACTIVITY_LIMIT,
    cursor,
  };
}

// Danh mục loại không thuộc dự án nào nên chỉ lọc được ở trang toàn hệ thống.
export function typeOptions(): SelectOption[] {
  return [...activityTypeOptions(),
    { value: 'project_type', label: i18n.t('activity:projectType') },
    { value: 'task_type', label: i18n.t('activity:taskType') },
    { value: 'user', label: i18n.t('activity:user') },
  ];
}

// Loại chỉ hiển thị, không có trong bộ lọc.
const EXTRA_TYPE_LABELS: Record<string, string> = { time_entry: 'timeEntryType' };

export const typeLabel = (type: string) =>
  typeOptions().find((option) => option.value === type)?.label ?? (EXTRA_TYPE_LABELS[type] ? i18n.t(`activity:${EXTRA_TYPE_LABELS[type]}`) : type);

const TARGET_NOUNS: Record<string, string> = { project: 'projectNoun', task: 'taskNoun', timesheet: 'timesheetNoun' };

/** Phần mô tả đứng giữa tên người thực hiện và tên đối tượng. */
export function describeActivity(entry: Pick<ActivityLog, 'type' | 'action' | 'target'>): string {
  if (entry.type === 'user' && entry.action === 'profile_updated') return i18n.t('activity:profileUpdated');
  const action = formatActivityAction(entry);
  // Sự kiện phê duyệt trỏ tới đối tượng được duyệt, cần nói rõ đó là công việc hay bảng chấm công.
  const noun = entry.type === 'approval_request' && entry.target ? TARGET_NOUNS[entry.target.type] : undefined;
  return noun ? `${action} ${i18n.t(`activity:${noun}`)}` : action;
}

export function activityTargetLink(
  entry: Pick<ActivityLog, 'target' | 'scope'>,
  canReadAllTimesheets: boolean,
): string | null {
  const projectId = entry.scope?.projectId;
  if (entry.target?.type === 'timesheet' && !canReadAllTimesheets && !projectId) return null;
  return resolveActivityLink(entry, projectId ?? '', canReadAllTimesheets);
}
