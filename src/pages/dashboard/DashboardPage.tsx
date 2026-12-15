import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { dashboardApi, type DashboardProjectsResponse } from '../../api/dashboardApi';
import { Alert } from '../../components/kit/Alert';
import { Button } from '../../components/kit/Button';
import { SkeletonText } from '../../components/kit/Skeleton';
import { IconRefresh } from '../../components/kit/icons';
import { cx } from '../../components/cx';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { ExportButton } from '../../components/resource/ExportButton';
import { useDashboardRealtime } from '../../realtime/dashboardRealtime';
import { AdminTab } from './tabs/AdminTab';
import { CompanyTab } from './tabs/CompanyTab';
import { MeTab } from './tabs/MeTab';
import { ProjectsTab } from './tabs/ProjectsTab';
import './dashboard.css';

export type DashboardTabKey = 'me' | 'projects' | 'company' | 'admin';

interface DashboardTabDef {
  key: DashboardTabKey;
  label: string;
}

const PROBE_SCOPES = ['projects'] as const;

export function DashboardPage() {
  const { t } = useTranslation('dashboard');
  const { status: permStatus, can, api, refresh: refreshPermissions } = usePermissions();
  const dashboard = useMemo(() => dashboardApi(api), [api]);
  const bus = useDashboardRealtime();
  const [searchParams, setSearchParams] = useSearchParams();
  const [managedProbe, setManagedProbe] = useState<DashboardProjectsResponse | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [probeRefreshNonce, setProbeRefreshNonce] = useState(0);
  const probeSeqRef = useRef(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const prefix = useId();

  const runProbe = useCallback(() => {
    const seq = ++probeSeqRef.current;
    dashboard
      .listProjects({ limit: 10 })
      .then((res) => {
        if (seq === probeSeqRef.current) setManagedProbe(res);
      })
      .catch(() => {
        // Nếu người dùng không phải PM hoặc lỗi tạm thời, không chặn tab Của tôi.
      });
  }, [dashboard]);

  useEffect(() => {
    if (permStatus !== 'ready') return undefined;
    runProbe();
    return undefined;
  }, [permStatus, probeRefreshNonce, runProbe]);

  useEffect(() => {
    if (permStatus !== 'ready') return undefined;
    return bus.subscribe(PROBE_SCOPES, () => {
      runProbe();
    });
  }, [permStatus, bus, runProbe]);

  const hasProjectsTab = (managedProbe?.items.length ?? 0) > 0;
  const hasCompanyTab = can('approvals:decide') || can('timesheets:read-all');
  const hasAdminTab = can('users:read');

  const tabs = useMemo<DashboardTabDef[]>(() => {
    const items: DashboardTabDef[] = [{ key: 'me', label: t('mine') }];
    if (hasProjectsTab) items.push({ key: 'projects', label: t('myProjects') });
    if (hasCompanyTab) items.push({ key: 'company', label: t('company') });
    if (hasAdminTab) items.push({ key: 'admin', label: t('system') });
    return items;
  }, [hasProjectsTab, hasCompanyTab, hasAdminTab, t]);

  const requestedTab = searchParams.get('tab') as DashboardTabKey | null;
  const activeTab: DashboardTabKey =
    requestedTab && tabs.some((t) => t.key === requestedTab) ? requestedTab : 'me';
  const activeIndex = Math.max(
    0,
    tabs.findIndex((t) => t.key === activeTab),
  );

  const selectTab = useCallback(
    (key: DashboardTabKey) => {
      setSearchParams(key === 'me' ? {} : { tab: key }, { replace: true });
    },
    [setSearchParams],
  );

  function onTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const last = tabs.length - 1;
    const next =
      event.key === 'ArrowRight'
        ? (activeIndex + 1) % tabs.length
        : event.key === 'ArrowLeft'
          ? (activeIndex - 1 + tabs.length) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    selectTab(tabs[next].key);
    tabRefs.current[next]?.focus();
  }

  if (permStatus === 'idle' || permStatus === 'loading') {
    return (
      <div className="pm-page">
        <SkeletonText lines={4} label={t('loadingPermissions')} />
      </div>
    );
  }

  if (permStatus === 'error') {
    return (
      <div className="pm-page">
        <Alert
          tone="err"
          title={t('permissionsError')}
          action={
            <Button variant="secondary" size="sm" onClick={refreshPermissions}>
              {t('retry')}
            </Button>
          }
        >
          {t('permissionsRetry')}
        </Alert>
      </div>
    );
  }

  const panelId = `${prefix}-panel`;
  const tabId = (key: DashboardTabKey) => `${prefix}-tab-${key}`;

  return (
    <div className="pm-page">
      <div className="pm-page-head pm-page-head--actions">
        <h1>{t('title')}</h1>
        <p className="hint">{t('description')}</p>
        <div className="pm-toolbar__actions">
          <Button
            variant="secondary"
            onClick={() => {
              setRefreshNonce((n) => n + 1);
              setProbeRefreshNonce((n) => n + 1);
            }}
          >
            <IconRefresh aria-hidden="true" />
            {t('refresh')}
          </Button>
          {activeTab === 'projects' && <ExportButton align="end" type="dashboard-projects" />}
        </div>
      </div>

      <div
        role="tablist"
        aria-label={t('views')}
        className="dtx-tabs pm-dash-tabs"
        onKeyDown={onTabKeyDown}
      >
        {tabs.map((tab, index) => {
          const active = tab.key === activeTab;
          return (
            <button
              key={tab.key}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              id={tabId(tab.key)}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={panelId}
              tabIndex={active ? 0 : -1}
              className={cx('dtx-tab', active && 'dtx-tab--active')}
              onClick={() => selectTab(tab.key)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={panelId} aria-labelledby={tabId(activeTab)}>
        {activeTab === 'me' && <MeTab refreshNonce={refreshNonce} />}
        {activeTab === 'projects' && (
          <ProjectsTab initialPage={managedProbe} refreshNonce={refreshNonce} />
        )}
        {activeTab === 'company' && <CompanyTab refreshNonce={refreshNonce} />}
        {activeTab === 'admin' && <AdminTab refreshNonce={refreshNonce} />}
      </div>
    </div>
  );
}
