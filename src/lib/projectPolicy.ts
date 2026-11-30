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
