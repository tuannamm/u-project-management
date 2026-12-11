import { createContext, useContext, useEffect } from 'react';

export interface CrumbDef {
  label: string;
  to?: string;
}

export const BreadcrumbContext = createContext<{ setCrumbs: (items: CrumbDef[] | null) => void }>({
  setCrumbs: () => undefined,
});

/**
 * Gán breadcrumb động theo thực thể đã tải (vd. mã dự án, mã công việc) và tự xóa khi rời trang.
 */
export function useBreadcrumbs(crumbs: CrumbDef[] | null): void {
  const { setCrumbs } = useContext(BreadcrumbContext);
  const key = crumbs ? JSON.stringify(crumbs) : null;

  useEffect(() => {
    setCrumbs(crumbs);
    return () => setCrumbs(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setCrumbs, key]);
}

export const PROJECT_TAB_LABELS: Record<string, string> = {
  tasks: 'Công việc',
  members: 'Thành viên',
  time: 'Chấm công',
  activities: 'Hoạt động',
  review: 'Xem xét dự án',
};

export function projectBreadcrumbs(project: { id: string; key: string }, tab?: string): CrumbDef[] {
  const base = `/projects/${encodeURIComponent(project.id)}/tasks`;
  if (tab) {
    return [
      { label: 'Dự án', to: '/projects' },
      { label: project.key, to: base },
      { label: PROJECT_TAB_LABELS[tab] ?? tab },
    ];
  }
  return [
    { label: 'Dự án', to: '/projects' },
    { label: project.key },
  ];
}

export function taskBreadcrumbs(project: { id: string; key: string }, task: { key: string }): CrumbDef[] {
  const tasksBase = `/projects/${encodeURIComponent(project.id)}/tasks`;
  return [
    { label: 'Dự án', to: '/projects' },
    { label: project.key, to: tasksBase },
    { label: 'Công việc', to: tasksBase },
    { label: task.key },
  ];
}

/**
 * Tạo breadcrumb theo đường dẫn hiện tại. Mục cuối luôn là trang hiện tại (không có `to`).
 */
export function breadcrumbsForPath(pathname: string): CrumbDef[] {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length === 0 || (parts[0] === 'dashboard' && parts.length === 1)) {
    return [{ label: 'Tổng quan' }];
  }

  const [root, second, third] = parts;
  if (root === 'me') {
    return [{ label: 'Tổng quan', to: '/dashboard' }, { label: second === 'profile' ? 'Thông tin cá nhân' : 'Quyền của tôi' }];
  }
  if (root === 'projects') {
    if (!second) return [{ label: 'Tổng quan', to: '/dashboard' }, { label: 'Dự án' }];
    if (second === 'new') return [{ label: 'Dự án', to: '/projects' }, { label: 'Tạo dự án' }];
    const base = `/projects/${second}/tasks`;
    const crumbs: CrumbDef[] = [
      { label: 'Dự án', to: '/projects' },
      { label: 'Chi tiết dự án', to: third ? base : undefined },
    ];
    if (third) {
      crumbs.push({ label: PROJECT_TAB_LABELS[third] ?? 'Chi tiết' });
    }
    return crumbs;
  }

  if (root === 'tasks') {
    return second
      ? [{ label: 'Dự án', to: '/projects' }, { label: 'Chi tiết công việc' }]
      : [{ label: 'Tổng quan', to: '/dashboard' }, { label: 'Công việc' }];
  }

  if (root === 'my-tasks') return [{ label: 'Tổng quan', to: '/dashboard' }, { label: 'Công việc của tôi' }];
  if (root === 'timesheet') return [{ label: 'Tổng quan', to: '/dashboard' }, { label: 'Chấm công' }];

  if (root === 'timesheet-review') {
    return second
      ? [{ label: 'Duyệt chấm công', to: '/timesheet-review' }, { label: 'Chi tiết bảng chấm công' }]
      : [{ label: 'Tổng quan', to: '/dashboard' }, { label: 'Duyệt chấm công' }];
  }

  if (root === 'approvals') {
    return second
      ? [{ label: 'Phê duyệt', to: '/approvals' }, { label: 'Chi tiết phê duyệt' }]
      : [{ label: 'Tổng quan', to: '/dashboard' }, { label: 'Phê duyệt' }];
  }

  if (root === 'notifications') return [{ label: 'Tổng quan', to: '/dashboard' }, { label: 'Thông báo' }];
  if (root === 'activities') return [{ label: 'Tổng quan', to: '/dashboard' }, { label: 'Hoạt động' }];

  if (root === 'project-types') return [{ label: 'Tổng quan', to: '/dashboard' }, { label: 'Loại dự án' }];
  if (root === 'task-types') return [{ label: 'Tổng quan', to: '/dashboard' }, { label: 'Loại công việc' }];

  if (root === 'user-management') {
    if (!second) return [{ label: 'Tổng quan', to: '/dashboard' }, { label: 'Quản lý người dùng' }];
    const crumbs: CrumbDef[] = [{ label: 'Quản lý người dùng', to: '/user-management' }];
    if (second === 'users') {
      crumbs.push({ label: 'Người dùng', to: third ? '/user-management/users' : undefined });
      if (third === 'new') crumbs.push({ label: 'Tạo người dùng' });
      else if (third) crumbs.push({ label: 'Chi tiết người dùng' });
    } else if (second === 'roles') {
      crumbs.push({ label: 'Vai trò', to: third ? '/user-management/roles' : undefined });
      if (third) crumbs.push({ label: decodeURIComponent(third) });
    }
    return crumbs;
  }

  return [{ label: 'Trang' }];
}
