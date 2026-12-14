import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { usePermissions } from '../../permissions/PermissionsProvider';
import {
  IconActivity,
  IconCheckSquare,
  IconClipboardCheck,
  IconClock,
  IconFolderKanban,
  IconLayoutDashboard,
  IconStamp,
  IconUsers,
  IconPencil,
} from '../kit/icons';

export type NavIconKey =
  | 'dashboard'
  | 'projects'
  | 'my-tasks'
  | 'timesheet'
  | 'approvals'
  | 'timesheet-review'
  | 'activities'
  | 'users'
  | 'project-types'
  | 'task-types'
  | 'dead-letters';

export interface NavEntry {
  to: string;
  label: string;
  group: 'workspace' | 'admin';
  icon: NavIconKey;
}

const ICONS: Record<NavIconKey, ReactNode> = {
  dashboard: <IconLayoutDashboard aria-hidden="true" />,
  projects: <IconFolderKanban aria-hidden="true" />,
  'my-tasks': <IconCheckSquare aria-hidden="true" />,
  timesheet: <IconClock aria-hidden="true" />,
  approvals: <IconStamp aria-hidden="true" />,
  'timesheet-review': <IconClipboardCheck aria-hidden="true" />,
  activities: <IconActivity aria-hidden="true" />,
  users: <IconUsers aria-hidden="true" />,
  'project-types': <IconFolderKanban aria-hidden="true" />,
  'task-types': <IconPencil aria-hidden="true" />,
  'dead-letters': <IconActivity aria-hidden="true" />,
};

/**
 * Menu chính theo quyền (chỉ ẩn/hiện; gateway mới chặn thật).
 * - Mọi người: Tổng quan, Dự án, Công việc của tôi, Chấm công, Phê duyệt.
 * - Duyệt chấm công: timesheets:read-all.
 * - Hoạt động: activities:read hoặc activities:read-all.
 * - Quản lý người dùng: users:read hoặc roles:read.
 * - Loại dự án / Loại công việc: types:manage.
 */
export function navEntries(can: (permission: string) => boolean): NavEntry[] {
  return [
    { to: '/dashboard', label: i18n.t("layout:s0"), group: 'workspace', icon: 'dashboard' },
    { to: '/projects', label: i18n.t("layout:s1"), group: 'workspace', icon: 'projects' },
    { to: '/my-tasks', label: i18n.t("layout:s2"), group: 'workspace', icon: 'my-tasks' },
    { to: '/timesheet', label: i18n.t("layout:s3"), group: 'workspace', icon: 'timesheet' },
    { to: '/approvals', label: i18n.t("layout:s4"), group: 'workspace', icon: 'approvals' },
    { to: '/exports', label: i18n.t('shared:exportsTitle'), group: 'workspace', icon: 'projects' },
    ...(can('timesheets:read-all')
      ? [{ to: '/timesheet-review', label: i18n.t("layout:s5"), group: 'workspace' as const, icon: 'timesheet-review' as const }]
      : []),
    ...(can('activities:read') || can('activities:read-all')
      ? [{ to: '/activities', label: i18n.t("layout:s6"), group: 'admin' as const, icon: 'activities' as const }]
      : []),
    ...(can('users:read') || can('roles:read')
      ? [{ to: '/user-management', label: i18n.t("layout:s7"), group: 'admin' as const, icon: 'users' as const }]
      : []),
    ...(can('dlq:manage') ? [{ to: '/dead-letters', label: i18n.t('dlq:title'), group: 'admin' as const, icon: 'dead-letters' as const }] : []),
    ...(can('types:manage')
      ? [
          { to: '/project-types', label: i18n.t("layout:s8"), group: 'admin' as const, icon: 'project-types' as const },
          { to: '/task-types', label: i18n.t("layout:s9"), group: 'admin' as const, icon: 'task-types' as const },
        ]
      : []),
  ];
}

export function MainNav({ onNavigate }: { onNavigate?: () => void }) {
  useTranslation();
  const { can } = usePermissions();
  const entries = navEntries(can);
  const workspace = entries.filter((e) => e.group === 'workspace');
  const admin = entries.filter((e) => e.group === 'admin');

  const renderGroup = (heading: string, items: NavEntry[]) =>
    items.length > 0 && (
      <div className="pm-nav__group">
        <p className="pm-nav__label">{heading}</p>
        <ul className="pm-nav__list">
          {items.map((entry) => (
            <li key={entry.to}>
              <NavLink
                to={entry.to}
                className="dtx-sidebar__item"
                onClick={() => onNavigate?.()}
              >
                {ICONS[entry.icon]}
                <span>{entry.label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <>
      {renderGroup(i18n.t("layout:s10"), workspace)}
      {renderGroup(i18n.t("layout:s11"), admin)}
    </>
  );
}
