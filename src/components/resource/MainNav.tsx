import { NavLink } from 'react-router-dom';
import { usePermissions } from '../../permissions/PermissionsProvider';

export interface NavEntry {
  to: string;
  label: string;
}

/**
 * Menu chính theo quyền (chỉ ẩn/hiện; gateway mới chặn thật). Dự án / Công việc của tôi / Chấm công cho mọi người,
 * "Duyệt chấm công" cần timesheets:read-all, "Quản lý người dùng" cần users:read hoặc roles:read.
 */
export function navEntries(can: (permission: string) => boolean): NavEntry[] {
  return [
    { to: '/projects', label: 'Dự án' },
    { to: '/my-tasks', label: 'Công việc của tôi' },
    { to: '/timesheet', label: 'Chấm công' },
    ...(can('timesheets:read-all') ? [{ to: '/timesheet-review', label: 'Duyệt chấm công' }] : []),
    ...(can('users:read') || can('roles:read') ? [{ to: '/user-management', label: 'Quản lý người dùng' }] : []),
  ];
}

export function MainNav() {
  const { can } = usePermissions();
  return (
    <>
      {navEntries(can).map((entry) => (
        <NavLink key={entry.to} to={entry.to}>
          {entry.label}
        </NavLink>
      ))}
    </>
  );
}
