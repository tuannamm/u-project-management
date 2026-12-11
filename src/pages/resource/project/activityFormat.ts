import i18n from '../../../i18n';
import type { ActivityActor, ActivityLog } from '../../../api/activityApi';
import type { SelectOption } from '../../../components/kit/Select';
import { isSystemId, systemActorLabel } from '../../../lib/systemActor';

export function activityTypeOptions(): SelectOption[] {
  return [
    { value: '', label: i18n.t('activity:allTypes') },
    { value: 'project', label: i18n.t('activity:project') },
    { value: 'task', label: i18n.t('activity:task') },
    { value: 'timesheet', label: i18n.t('activity:timesheet') },
    { value: 'approval_request', label: i18n.t('activity:approval') },
  ];
}



export function formatActivityAction(entry: Pick<ActivityLog, 'type' | 'action' | 'target'>): string {
  const key = `${entry.type}.${entry.action}`;
  // Server ghi mô tả thay đổi (thêm/sửa/xóa gì) vào target.label, hiển thị ngay sau dấu hai chấm.
  if (key === 'project.review_entry_changed' && entry.target?.label) return i18n.t('activity:reviewChanged');
  const translationKey = 'activity:action_' + key;
  return i18n.exists(translationKey) ? i18n.t(translationKey) : i18n.t('activity:unknownAction', { action: key });
}

export function resolveActivityActor(actor: ActivityActor, nameOf: (id?: string | null) => string): string {
  if (actor.type === 'system' || isSystemId(actor.id)) return systemActorLabel();
  const label = actor.label?.trim();
  if (label) return label;
  const username = actor.username?.trim();
  if (username) return username;
  return nameOf(actor.id);
}

export function resolveActivityLink(
  entry: Pick<ActivityLog, 'target'>,
  projectId: string,
  canReadAllTimesheets: boolean,
): string | null {
  const target = entry.target;
  if (!target?.id) return null;
  switch (target.type) {
    case 'task':
      return `/tasks/${encodeURIComponent(target.id)}`;
    case 'project':
      return `/projects/${encodeURIComponent(target.id)}`;
    case 'timesheet':
      return canReadAllTimesheets
        ? `/timesheet-review/${encodeURIComponent(target.id)}`
        : `/projects/${encodeURIComponent(projectId)}/time`;
    case 'approval_request':
    case 'approval':
      return `/approvals/${encodeURIComponent(target.id)}`;
    default:
      return null;
  }
}
