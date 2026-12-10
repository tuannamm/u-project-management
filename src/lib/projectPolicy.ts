import type { Project } from '../api/resourceApi';

type Can = (permission: string) => boolean;

/**
 * Chính sách hiển thị theo CONTRACT, gom một chỗ. projects:manage-all bao hàm quyền xem (rev c).
 * Chỉ ẩn/hiện UI; service mới là nơi chặn thật.
 */

export const canManageProject = (can: Can, project: Pick<Project, 'myRole'>): boolean =>
  can('projects:manage-all') || project.myRole === 'manager';

export const canSeeAllProjects = (can: Can): boolean =>
  can('projects:read-all') || can('projects:manage-all');

/** Tab Thời gian: PM, người xem mọi dự án, hoặc người xem mọi bảng chấm công. */
export const canSeeProjectTime = (can: Can, project: Pick<Project, 'myRole'>): boolean =>
  project.myRole === 'manager' || canSeeAllProjects(can) || can('timesheets:read-all');

export const isProjectEditable = (project: Pick<Project, 'status'>): boolean => project.status === 'active';

export const isProjectLocked = (project: Pick<Project, 'status'>): boolean => project.status !== 'active';

/** Người có quyền phê duyệt không được nộp (409 SENIOR_MANAGER_NOT_ALLOWED), kể cả khi đang là PM. */
export const canSubmitProject = (can: Can, project: Pick<Project, 'status' | 'myRole'>): boolean =>
  project.status === 'active' && project.myRole === 'manager' && !can('approvals:decide');

/** Chỉ xóa được dự án đã lưu trữ; dự án từng hoàn tất thì không (409 PROJECT_COMPLETED). */
export const canDeleteArchivedProject = (can: Can, project: Pick<Project, 'status' | 'statusBeforeArchive'>): boolean =>
  can('projects:delete') && project.status === 'archived' && project.statusBeforeArchive !== 'completed';

export const canArchiveProject = (can: Can, project: Pick<Project, 'status'>): boolean =>
  can('projects:manage-all') && (project.status === 'active' || project.status === 'completed');

/** Người xem được yêu cầu duyệt dự án (theo canViewApproval): người nộp, người duyệt (SM) hoặc approvals:read-all. */
export const canViewProjectApproval = (can: Can, project: Pick<Project, 'submittedBy'>, userId: string | null | undefined): boolean =>
  can('approvals:decide') || can('approvals:read-all') || Boolean(userId && project.submittedBy === userId);
