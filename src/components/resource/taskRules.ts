import type { Task, TaskStatus } from '../../api/resourceApi';

/**
 * Trạng thái tiếp theo hợp lệ (CONTRACT mục 5). Mở lại việc đã xong chỉ dành cho PM / manage-all.
 * UI chỉ ẩn nút; service vẫn kiểm tra và trả INVALID_TRANSITION.
 */
export function nextStatuses(status: TaskStatus, canReopen: boolean): TaskStatus[] {
  switch (status) {
    case 'todo':
      return ['in_progress'];
    case 'in_progress':
      return ['todo', 'in_review'];
    case 'in_review':
      return ['in_progress', 'done'];
    case 'done':
      return canReopen ? ['in_progress'] : [];
  }
}

/** Ai được sửa/đổi trạng thái: PM hoặc manage-all, còn thành viên thường chỉ khi là người được giao hoặc người tạo. */
export function canEditTask(task: Task, userId: string | undefined, isManager: boolean): boolean {
  return isManager || (!!userId && (task.assigneeId === userId || task.reporterId === userId));
}

/**
 * Quy tắc giao việc (CONTRACT mục 4):
 *  - PM / manage-all: giao cho bất kỳ thành viên hoặc bỏ giao.
 *  - Thành viên thường: chỉ nhận cho mình khi chưa có ai nhận, hoặc bỏ nhận khi chính mình đang nhận.
 */
export function assignRules(task: Task, userId: string | undefined, isManager: boolean) {
  if (isManager) return { pickAny: true, canSelfAssign: false, canUnassignSelf: false };
  return {
    pickAny: false,
    canSelfAssign: !!userId && task.assigneeId === null,
    canUnassignSelf: !!userId && task.assigneeId === userId,
  };
}
