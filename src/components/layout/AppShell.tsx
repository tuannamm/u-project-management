import i18n from '../../i18n';
import { formatPersonName } from '../../i18n/format';
import { useTranslation } from 'react-i18next';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { sharePending } from '../../api/sharePending';
import { identityApi, type UserDetail } from '../../api/identityApi';
import { NotificationBell } from '../notifications/NotificationBell';
import { useAuth } from '../../auth/AuthProvider';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { Avatar } from '../kit/Avatar';
import { Breadcrumb } from '../kit/Breadcrumb';
import { Button } from '../kit/Button';
import { useEscapeLayer } from '../kit/escapeStack';
import { Menu, type MenuEntry } from '../kit/Menu';
import { LanguageToggle } from '../../i18n/LanguageToggle';
import { ThemeToggle } from '../kit/ThemeProvider';
import {
  IconChevronDown,
  IconLayoutDashboard,
  IconLogOut,
  IconMenu,
  IconUser,
  IconX,
} from '../kit/icons';
import { MainNav } from '../resource/MainNav';
import { TaskDetailDrawer } from '../../pages/resource/task/TaskDetailDrawer';
import { BreadcrumbContext, breadcrumbsForPath, type CrumbDef } from './breadcrumbs';
import './app-shell.css';

function resolveUserDisplayName(me: UserDetail | null, authUser: { name?: string; username?: string } | null): string {
  const full = formatPersonName({ firstName: me?.firstName, lastName: me?.lastName });
  return full || authUser?.name || me?.username || authUser?.username || i18n.t('auth:anonymous');
}

export function AppShell() {
  const { t } = useTranslation();
  const { status: authStatus, user, logout } = useAuth();
  const { role, api } = usePermissions();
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
    sharePending(api, 'me', identity.getMe)
      .then((detail) => {
        if (active) setMe(detail);
      })
      .catch(() => {
        // Fallback to claims from keycloak token
      });
    return () => {
      active = false;
    };
  }, [authStatus, api, identity]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEscapeLayer(mobileOpen, () => setMobileOpen(false));

  useEffect(() => {
    if (mobileOpen) {
      wasMobileOpen.current = true;
      queueMicrotask(() => {
        const closeBtn =
          drawerRef.current?.querySelector<HTMLElement>('[data-close-navigation]') ??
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

  const userMenuItems: MenuEntry[] = [
    {
      type: 'group',
      label: displayName,
      items: [
        {
          label: t("layout:s15"),
          icon: <IconUser aria-hidden="true" />,
          onSelect: () => navigate('/me/profile'),
        },
        {
          label: t("layout:s16"),
          icon: <IconLayoutDashboard aria-hidden="true" />,
          onSelect: () => navigate('/me/access'),
        },
      ],
    },
    'separator',
    {
      label: t("layout:s29"),
      icon: <IconLogOut aria-hidden="true" />,
      danger: true,
      onSelect: () => void logout(),
    },
  ];

  const brandBlock = (onNavigate?: () => void) => (
    <Link to="/dashboard" className="pm-brand" onClick={onNavigate}>
      <span className="pm-brand__title">{t("layout:s30")}</span>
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
        {t('layout:s31')}
      </a>

      <aside className="pm-sidebar" aria-label={t("layout:s32")}>
        {brandBlock()}
        <nav aria-label={t("layout:s33")} className="pm-sidebar__nav">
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
              aria-label={t("layout:s34")}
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

            <LanguageToggle />
            <ThemeToggle />

            <Menu
              align="end"
              items={userMenuItems}
              trigger={
                <button type="button" className="pm-user-btn" aria-label={`${t('layout:s38')}${displayName}`}>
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
            <Outlet context={setMe} />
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
                aria-label={t("layout:s35")}
                tabIndex={-1}
                className="dtx-drawer dtx-drawer--left dtx-drawer--sm pm-mobile-drawer"
              >
                <div className="pm-mobile-drawer__head">
                  {brandBlock(() => setMobileOpen(false))}
                  <Button
                    variant="ghost"
                    size="sm"
                    icon
                    data-close-navigation
                    aria-label={t("layout:s36")}
                    onClick={() => setMobileOpen(false)}
                  >
                    <IconX size={18} />
                  </Button>
                </div>
                <nav aria-label={t("layout:s37")} className="pm-mobile-drawer__nav">
                  <MainNav onNavigate={() => setMobileOpen(false)} />
                </nav>
                {accountFooter}
              </div>
            </div>
          </>,
          document.body,
        )}
      <TaskDetailDrawer />
    </div>
  );
}
