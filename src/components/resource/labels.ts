import type { ProjectStatus, TaskPriority, TaskStatus, TimesheetStatus } from '../../api/resourceApi';

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  todo: 'Cần làm',
  in_progress: 'Đang làm',
  in_review: 'Chờ duyệt',
  done: 'Hoàn thành',
};

export const PRIORITY_LABEL: Record<TaskPriority, string> = {
  low: 'Thấp',
  medium: 'Trung bình',
  high: 'Cao',
  urgent: 'Khẩn cấp',
};

export const PRIORITY_TONE: Record<TaskPriority, 'neutral' | 'info' | 'warning' | 'danger'> = {
  low: 'neutral',
  medium: 'info',
  high: 'warning',
  urgent: 'danger',
};

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  active: 'Đang hoạt động',
  submitted: 'Chờ duyệt',
  completed: 'Hoàn tất',
  archived: 'Đã lưu trữ',
};

export const PROJECT_STATUSES: ProjectStatus[] = ['active', 'submitted', 'completed', 'archived'];

export const TIMESHEET_STATUS_LABEL: Record<TimesheetStatus, string> = {
  draft: 'Nháp',
  submitted: 'Đã gửi',
  approved: 'Đã duyệt',
  rejected: 'Bị từ chối',
};

export const TASK_STATUSES = Object.keys(TASK_STATUS_LABEL) as TaskStatus[];
export const PRIORITIES = Object.keys(PRIORITY_LABEL) as TaskPriority[];
