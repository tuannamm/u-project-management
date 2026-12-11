import type { ActivityActor, ActivityLog } from '../../../api/activityApi';
import type { SelectOption } from '../../../components/kit/Select';
import { isSystemId, SYSTEM_ACTOR_LABEL } from '../../../lib/systemActor';

export const ACTIVITY_TYPE_OPTIONS: SelectOption[] = [
  { value: '', label: 'Mọi loại hoạt động' },
  { value: 'project', label: 'Dự án' },
  { value: 'task', label: 'Công việc' },
  { value: 'timesheet', label: 'Bảng chấm công' },
  { value: 'approval_request', label: 'Phê duyệt' },
];

const ACTION_LABELS: Record<string, string> = {
  'project.created': 'đã tạo dự án',
  'project.updated': 'đã cập nhật dự án',
  'project.archived': 'đã lưu trữ dự án',
  'project.restored': 'đã khôi phục dự án',
  'project.deleted': 'đã xóa dự án',
  'project.manager_changed': 'đã đổi quản lý dự án',
  'project.member_added': 'đã thêm thành viên vào dự án',
  'project.member_removed': 'đã gỡ thành viên khỏi dự án',
  'project.budget_changed': 'đã cập nhật ngân sách dự án',
  'project.submitted': 'đã nộp dự án để duyệt',
  'project.review_approved': 'đã phê duyệt hoàn tất dự án',
  'project.review_rejected': 'đã từ chối duyệt dự án',
  'project.review_entry_changed': 'đã thay đổi bản ghi chấm công khi xem xét dự án',
  'task.created': 'đã tạo công việc',
  'task.updated': 'đã cập nhật công việc',
  'task.assigned': 'đã giao công việc',
  'task.status_changed': 'đã đổi trạng thái công việc',
  'task.review_requested': 'đã gửi duyệt công việc',
  'task.completed': 'đã hoàn thành công việc',
  'task.deleted': 'đã xóa công việc',
  'task.type_changed': 'đã đổi loại của công việc',
  'project_type.created': 'đã tạo loại dự án',
  'project_type.updated': 'đã cập nhật loại dự án',
  'project_type.activated': 'đã dùng lại loại dự án',
  'project_type.deactivated': 'đã ngừng dùng loại dự án',
  'task_type.created': 'đã tạo loại công việc',
  'task_type.updated': 'đã cập nhật loại công việc',
  'task_type.activated': 'đã dùng lại loại công việc',
  'task_type.deactivated': 'đã ngừng dùng loại công việc',
  'timesheet.submitted': 'đã gửi duyệt bảng chấm công',
  'timesheet.approved': 'đã phê duyệt bảng chấm công',
  'timesheet.rejected': 'đã từ chối bảng chấm công',
  'time_entry.created': 'đã thêm bản ghi chấm công',
  'time_entry.updated': 'đã chỉnh sửa bản ghi chấm công',
  'time_entry.deleted': 'đã xóa bản ghi chấm công',
  'approval_request.created': 'đã tạo yêu cầu phê duyệt cho',
  'approval_request.approved': 'đã phê duyệt',
  'approval_request.rejected': 'đã từ chối',
  'user.created': 'đã tạo tài khoản người dùng',
  'user.status_changed': 'đã đổi trạng thái tài khoản',
};

export function formatActivityAction(entry: Pick<ActivityLog, 'type' | 'action' | 'target'>): string {
  const key = `${entry.type}.${entry.action}`;
  // Server ghi mô tả thay đổi (thêm/sửa/xóa gì) vào target.label, hiển thị ngay sau dấu hai chấm.
  if (key === 'project.review_entry_changed' && entry.target?.label) return 'đã thay đổi chấm công khi xem xét dự án:';
  return ACTION_LABELS[key] ?? `đã thực hiện ${entry.type}.${entry.action}`;
}

export function resolveActivityActor(actor: ActivityActor, nameOf: (id?: string | null) => string): string {
  if (actor.type === 'system' || isSystemId(actor.id)) return SYSTEM_ACTOR_LABEL;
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
