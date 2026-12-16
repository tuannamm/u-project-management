import i18n from '../../i18n';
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

const projectTabLabel = (tab: string) => {
  const keys: Record<string, string> = { tasks: 's13', members: 's12', time: 's3', activities: 's6', review: 's14' };
  return keys[tab] ? i18n.t(`layout:${keys[tab]}`) : undefined;
};

export function projectBreadcrumbs(project: { id: string; key: string }, tab?: string): CrumbDef[] {
  const base = `/projects/${encodeURIComponent(project.id)}/tasks`;
  if (tab) {
    return [
      { label: i18n.t("layout:s1"), to: '/projects' },
      { label: project.key, to: base },
      { label: projectTabLabel(tab) ?? tab },
    ];
  }
  return [
    { label: i18n.t("layout:s1"), to: '/projects' },
    { label: project.key },
  ];
}

export function taskBreadcrumbs(project: { id: string; key: string }, task: { key: string }): CrumbDef[] {
  const tasksBase = `/projects/${encodeURIComponent(project.id)}/tasks`;
  return [
    { label: i18n.t("layout:s1"), to: '/projects' },
    { label: project.key, to: tasksBase },
    { label: i18n.t("layout:s13"), to: tasksBase },
    { label: task.key },
  ];
}

/**
 * Tạo breadcrumb theo đường dẫn hiện tại. Mục cuối luôn là trang hiện tại (không có `to`).
 */
export function breadcrumbsForPath(pathname: string): CrumbDef[] {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length === 0 || (parts[0] === 'dashboard' && parts.length === 1)) {
    return [{ label: i18n.t("layout:s0") }];
  }

  const [root, second, third] = parts;
  if (root === 'me') {
    return [{ label: i18n.t("layout:s0"), to: '/dashboard' }, { label: second === 'profile' ? i18n.t("layout:s15") : i18n.t("layout:s16") }];
  }
  if (root === 'projects') {
    if (!second) return [{ label: i18n.t("layout:s0"), to: '/dashboard' }, { label: i18n.t("layout:s1") }];
    if (second === 'new') return [{ label: i18n.t("layout:s1"), to: '/projects' }, { label: i18n.t("layout:s17") }];
    const base = `/projects/${second}/tasks`;
    const crumbs: CrumbDef[] = [
      { label: i18n.t("layout:s1"), to: '/projects' },
      { label: i18n.t("layout:s18"), to: third ? base : undefined },
    ];
    if (third) {
      crumbs.push({ label: projectTabLabel(third) ?? i18n.t("layout:s19") });
    }
    return crumbs;
  }

  if (root === 'tasks') {
    return second
      ? [{ label: i18n.t("layout:s1"), to: '/projects' }, { label: i18n.t("layout:s20") }]
      : [{ label: i18n.t("layout:s0"), to: '/dashboard' }, { label: i18n.t("layout:s13") }];
  }

  if (root === 'my-tasks') return [{ label: i18n.t("layout:s0"), to: '/dashboard' }, { label: i18n.t("layout:s2") }];
  if (root === 'timesheet') return [{ label: i18n.t("layout:s0"), to: '/dashboard' }, { label: i18n.t("layout:s3") }];

  if (root === 'timesheet-review') {
    return second
      ? [{ label: i18n.t("layout:s5"), to: '/timesheet-review' }, { label: i18n.t("layout:s21") }]
      : [{ label: i18n.t("layout:s0"), to: '/dashboard' }, { label: i18n.t("layout:s5") }];
  }

  if (root === 'approvals') {
    return second
      ? [{ label: i18n.t("layout:s4"), to: '/approvals' }, { label: i18n.t("layout:s22") }]
      : [{ label: i18n.t("layout:s0"), to: '/dashboard' }, { label: i18n.t("layout:s4") }];
  }

  if (root === 'notifications') return [{ label: i18n.t("layout:s0"), to: '/dashboard' }, { label: i18n.t("layout:s23") }];
  if (root === 'dead-letters') return [{ label: i18n.t('layout:s0'), to: '/dashboard' }, { label: i18n.t('dlq:title') }];
  if (root === 'workflows') {
    return second
      ? [{ label: i18n.t('workflows:title'), to: '/workflows' }, { label: decodeURIComponent(second) }]
      : [{ label: i18n.t('layout:s0'), to: '/dashboard' }, { label: i18n.t('workflows:title') }];
  }
  if (root === 'activities') return [{ label: i18n.t("layout:s0"), to: '/dashboard' }, { label: i18n.t("layout:s6") }];

  if (root === 'settings') {
    const crumbs: CrumbDef[] = [{ label: i18n.t('layout:settings'), to: second ? '/settings' : undefined }];
    if (second === 'project-types' || second === 'task-types') crumbs.push({ label: i18n.t(second === 'project-types' ? 'layout:s8' : 'layout:s9') });
    return crumbs;
  }

  if (root === 'user-management') {
    if (!second) return [{ label: i18n.t("layout:s0"), to: '/dashboard' }, { label: i18n.t("layout:s7") }];
    const crumbs: CrumbDef[] = [{ label: i18n.t("layout:s7"), to: '/user-management' }];
    if (second === 'users') {
      crumbs.push({ label: i18n.t("layout:s24"), to: third ? '/user-management/users' : undefined });
      if (third === 'new') crumbs.push({ label: i18n.t("layout:s25") });
      else if (third) crumbs.push({ label: i18n.t("layout:s26") });
    } else if (second === 'roles') {
      crumbs.push({ label: i18n.t("layout:s27"), to: third ? '/user-management/roles' : undefined });
      if (third) crumbs.push({ label: decodeURIComponent(third) });
    }
    return crumbs;
  }

  return [{ label: i18n.t("layout:s28") }];
}
