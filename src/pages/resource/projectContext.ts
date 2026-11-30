import { useOutletContext } from 'react-router-dom';
import type { Project, ProjectMember } from '../../api/resourceApi';

/** Dữ liệu trang chi tiết dự án chia sẻ cho các tab con. */
export interface ProjectContext {
  project: Project;
  members: ProjectMember[];
  /** PM của dự án hoặc có projects:manage-all: được sửa dự án, thành viên và mọi công việc. */
  canManage: boolean;
  reload: () => void;
}

export const useProject = () => useOutletContext<ProjectContext>();
