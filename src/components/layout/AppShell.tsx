import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { identityApi, type UserDetail } from '../../api/identityApi';
import { NotificationBell } from '../notifications/NotificationBell';
import { useAuth } from '../../auth/AuthProvider';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { Avatar } from '../kit/Avatar';
import { Breadcrumb } from '../kit/Breadcrumb';
import { Button } from '../kit/Button';
import { useEscapeLayer } from '../kit/escapeStack';
import { Logo } from '../kit/Logo';
import { Menu, type MenuEntry } from '../kit/Menu';
import { ThemeToggle, useTheme } from '../kit/ThemeProvider';
import {
  IconBell,
  IconChevronDown,
  IconLayoutDashboard,
  IconLogOut,
  IconMenu,
  IconX,
} from '../kit/icons';
import { MainNav } from '../resource/MainNav';
import { BreadcrumbContext, breadcrumbsForPath, type CrumbDef } from './breadcrumbs';
import './app-shell.css';

function resolveUserDisplayName(me: UserDetail | null, authUser: { name?: string; username?: string } | null): string {
  const full = [me?.firstName, me?.lastName].filter(Boolean).join(' ').trim();
  return full || authUser?.name || me?.username || authUser?.username || 'Người dùng';
}

export function AppShell() {
  const { status: authStatus, user, logout } = useAuth();
  const { status: permStatus, role, api } = usePermissions();
  const { resolved } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const [me, setMe] = useState<UserDetail | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [crumbOverride, setCrumbOverride] = useState<{ pathname: string; items: CrumbDef[] } | null>(null);

  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const wasMobileOpen = useRef(false);

  const identity = useMemo(() => identityApi(api), [api]);

  useEffect(() => {
    if (authStatus !== 'authenticated') {
      setMe(null);
      return undefined;
    }
    let active = true;
    identity
      .getMe()
      .then((detail) => {
        if (active) setMe(detail);
      })
      .catch(() => {
        // Fallback to claims from keycloak token
      });
    return () => {
      active = false;
    };
  }, [authStatus, permStatus, identity]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEscapeLayer(mobileOpen, () => setMobileOpen(false));

  useEffect(() => {
    if (mobileOpen) {
      wasMobileOpen.current = true;
      queueMicrotask(() => {
        const closeBtn =
          drawerRef.current?.querySelector<HTMLElement>('button[aria-label="Đóng menu điều hướng"]') ??
          drawerRef.current?.querySelector<HTMLElement>('button, a');
        closeBtn?.focus();
      });
      return undefined;
    }
    if (wasMobileOpen.current) {
      wasMobileOpen.current = false;
      menuBtnRef.current?.focus();
    }
    return undefined;
  }, [mobileOpen]);

  const setCrumbs = useCallback(
    (items: CrumbDef[] | null) => {
      setCrumbOverride(items ? { pathname: location.pathname, items } : null);
    },
    [location.pathname],
  );
  const breadcrumbCtx = useMemo(() => ({ setCrumbs }), [setCrumbs]);

  const activeCrumbDefs =
    crumbOverride && crumbOverride.pathname === location.pathname
      ? crumbOverride.items
      : breadcrumbsForPath(location.pathname);

  const displayName = resolveUserDisplayName(me, user);
  const avatarUrl = me?.profile?.avatarUrl;
  const crumbs = useMemo(
    () =>
      activeCrumbDefs.map((c) => ({
        label: c.label,
        href: c.to,
        onClick: c.to ? () => navigate(c.to!) : undefined,
      })),
    [activeCrumbDefs, navigate],
  );

  const logoVariant = resolved === 'dark' ? 'horizontal-white' : 'horizontal';

  const userMenuItems: MenuEntry[] = [
    {
      type: 'group',
      label: displayName,
      items: [
        {
          label: 'Quyền của tôi',
          icon: <IconLayoutDashboard aria-hidden="true" />,
          onSelect: () => navigate('/app'),
        },
        {
          label: 'Thông báo',
          icon: <IconBell aria-hidden="true" />,
          onSelect: () => navigate('/notifications'),
        },
      ],
    },
    'separator',
    {
      label: 'Đăng xuất',
      icon: <IconLogOut aria-hidden="true" />,
      danger: true,
      onSelect: () => void logout(),
    },
  ];

  const brandBlock = (onNavigate?: () => void) => (
    <Link to="/app" className="pm-brand" onClick={onNavigate}>
      <Logo variant={logoVariant} width={132} />
      <span className="pm-brand__sub">Quản lý dự án</span>
    </Link>
  );

  const accountFooter = (
    <div className="dtx-sidebar__foot">
      <Avatar size="sm" shape="circle" name={displayName} src={avatarUrl} decorative />
      <div className="pm-sidebar__user">
        <b>{displayName}</b>
        {role?.name && <small>{role.name}</small>}
      </div>
    </div>
  );

  return (
    <div className="pm-shell">
      <a href="#main-content" className="dtx-skip-link">
        Chuyển tới nội dung chính
      </a>

      <aside className="pm-sidebar" aria-label="Thanh bên">
        {brandBlock()}
        <nav aria-label="Điều hướng chính" className="pm-sidebar__nav">
          <MainNav />
        </nav>
        {accountFooter}
      </aside>

      <div className="pm-shell__main">
        <header className="pm-topbar">
          <div className="pm-topbar__left">
            <Button
              ref={menuBtnRef}
              variant="ghost"
              icon
              className="pm-menu-btn"
              aria-label="Mở menu điều hướng"
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
              onClick={() => setMobileOpen(true)}
            >
              <IconMenu aria-hidden="true" />
            </Button>
            <Breadcrumb items={crumbs} />
          </div>

          <div className="pm-topbar__actions">
            <NotificationBell />

            <ThemeToggle />

            <Menu
              align="end"
              items={userMenuItems}
              trigger={
                <button type="button" className="pm-user-btn" aria-label={`Tài khoản: ${displayName}`}>
                  <Avatar size="sm" shape="circle" name={displayName} src={avatarUrl} decorative />
                  <span className="pm-user-btn__name">{displayName}</span>
                  <IconChevronDown className="pm-user-btn__chev" aria-hidden="true" />
                </button>
              }
            />
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="pm-shell__content">
          <BreadcrumbContext.Provider value={breadcrumbCtx}>
            <Outlet />
          </BreadcrumbContext.Provider>
        </main>
      </div>

      {mobileOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div className="dtx-backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true" />
            <div className="dtx-drawer-viewport">
              <div
                id="mobile-nav-drawer"
                ref={drawerRef}
                role="dialog"
                aria-modal="true"
                aria-label="Menu điều hướng"
                tabIndex={-1}
                className="dtx-drawer dtx-drawer--left dtx-drawer--sm pm-mobile-drawer"
              >
                <div className="pm-mobile-drawer__head">
                  {brandBlock(() => setMobileOpen(false))}
                  <Button
                    variant="ghost"
                    size="sm"
                    icon
                    aria-label="Đóng menu điều hướng"
                    onClick={() => setMobileOpen(false)}
                  >
                    <IconX size={18} />
                  </Button>
                </div>
                <nav aria-label="Điều hướng di động" className="pm-mobile-drawer__nav">
                  <MainNav onNavigate={() => setMobileOpen(false)} />
                </nav>
                {accountFooter}
              </div>
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}
