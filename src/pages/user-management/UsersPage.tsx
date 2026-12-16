import { formatPersonName } from '../../i18n/format';
import i18n from '../../i18n';
import { useTranslation } from 'react-i18next';
import { ExportButton } from '../../components/resource/ExportButton';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { authorizationApi } from '../../api/authorizationApi';
import { ApiError } from '../../api/apiClient';
import { errorMessage } from '../../api/errorMessage';
import { identityApi, type UserAccount } from '../../api/identityApi';
import { useAuth } from '../../auth/AuthProvider';
import { Alert } from '../../components/kit/Alert';
import { Avatar } from '../../components/kit/Avatar';
import { Button } from '../../components/kit/Button';
import { Card } from '../../components/kit/Card';
import { DataTable } from '../../components/kit/DataTable';
import { EmptyState } from '../../components/kit/EmptyState';
import { Input } from '../../components/kit/Field';
import { Menu } from '../../components/kit/Menu';
import { useToast } from '../../components/kit/Overlays';
import { Select } from '../../components/kit/Select';
import { CursorPagination } from '../../components/kit/Pagination';
import { IconMoreHorizontal, IconPlus, IconSearch, IconUser } from '../../components/kit/icons';
import { LinkButton } from '../../components/resource/LinkButton';
import { StatusBadge } from '../../components/resource/StatusBadge';
import { useLoad } from '../../hooks/useLoad';
import { Can, usePermissions } from '../../permissions/PermissionsProvider';
import { ConfirmDialog } from './ConfirmDialog';
import { OffboardUserDialog } from './OffboardUserDialog';
import { STATUS_TEXT as T } from './statusText';
import '../resource/project/resource-pages.css';
import './user-management.css';

const PAGE_SIZE = 10;

type RoleMap = Record<string, string | undefined>;

const fullName = (user: UserAccount) => formatPersonName(user);

/** Danh sách user (users:read): tìm kiếm, phân trang, role của từng dòng. */
export function UsersPage() {
  useTranslation('users');
  const { api, can } = usePermissions();
  const identity = useMemo(() => identityApi(api), [api]);
  const authz = useMemo(() => authorizationApi(api), [api]);
  const canReadRoles = can('roles:read');
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [roles, setRoles] = useState<RoleMap>({});
  const [status, setStatus] = useState('all');
  const [pending, setPending] = useState<UserAccount | null>(null);
  const [offboardTarget, setOffboardTarget] = useState<UserAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'warn' | 'err'; text: string } | null>(null);
  const { user: me } = useAuth();
  const toast = useToast();
  const canWrite = can('users:write');
  const canOffboard = can('workflows:manage');

  const load = useCallback(
    () => identity.listUsers({ offset, limit: PAGE_SIZE, search: search || undefined, enabled: status === 'all' ? undefined : status === 'enabled' }),
    [identity, offset, search, status],
  );
  const { data, error, loading, reload } = useLoad(load);

  useEffect(() => {
    // Danh sách của Keycloak không kèm role nên tra từng dòng (cần roles:read); lỗi một dòng không làm hỏng cả trang.
    if (!canReadRoles || !data) return;
    let active = true;
    void Promise.allSettled(data.items.map((user) => authz.getUserRole(user.userId))).then((found) => {
      if (!active) return;
      setRoles(
        Object.fromEntries(
          data.items.map((user, index) => {
            const result = found[index];
            return [user.userId, result.status === 'fulfilled' ? result.value.role.name : undefined];
          }),
        ),
      );
    });
    return () => {
      active = false;
    };
  }, [authz, canReadRoles, data]);

  function submit(event: FormEvent) {
    event.preventDefault();
    setOffset(0);
    setSearch(draft.trim());
  }

  async function changeStatus(target: UserAccount) {
    setPending(null);
    setBusy(true);
    setNotice(null);
    try {
      await identity.setEnabled(target.userId, !target.enabled);
      toast({ title: target.enabled ? T.disabledDone : T.enabledDone, tone: 'ok' });
      reload();
    } catch (failure) {
      // Tài khoản đã bị vô hiệu hoá, chỉ việc thu hồi phiên là lỗi: cảnh báo và tải lại trạng thái mới.
      const partial = failure instanceof ApiError && failure.code === 'ACCOUNT_DISABLED_SESSION_FAILED';
      setNotice({ tone: partial ? 'warn' : 'err', text: errorMessage(failure) });
      if (partial) reload();
    } finally {
      setBusy(false);
    }
  }

  function clearSearch() {
    setStatus('all');
    setDraft('');
    setSearch('');
    setOffset(0);
  }

  const users = data?.items ?? [];

  const emptyNode =
    search || offset > 0 || status !== 'all' ? (
      <EmptyState
        icon={<IconSearch />}
        title={i18n.t('users:text100')}
        action={
          <Button variant="secondary" size="sm" onClick={clearSearch}>
            {search || status !== 'all' ? i18n.t('users:text56') : i18n.t('users:text101')}
          </Button>
        }
      >
        {i18n.t('users:text102')}
      </EmptyState>
    ) : (
      <EmptyState
        icon={<IconUser />}
        title={i18n.t('users:text103')}
        action={
          <Can permission="users:write">
            <LinkButton to="/user-management/users/new" size="sm">
              <IconPlus aria-hidden="true" />
              {i18n.t('users:text104')}
            </LinkButton>
          </Can>
        }
      >
        {i18n.t('users:text105')}
      </EmptyState>
    );

  return (
    <Card className="um-users">
      <form className="pm-toolbar um-list-toolbar" role="search" onSubmit={submit}>
        <div className="pm-toolbar__search">
          <IconSearch aria-hidden="true" />
          <Input
            aria-label={i18n.t('users:text106')}
            placeholder={i18n.t('users:text107')}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        </div>
        <Select
          className="pm-toolbar__select"
          aria-label={T.filterLabel}
          items={T.filters}
          value={status}
          onValueChange={(next) => {
            setStatus(next ?? 'all');
            setOffset(0);
          }}
        />
        <div className="pm-toolbar__actions">
          <Button type="submit" variant="secondary">
            {i18n.t('users:text108')}
          </Button>
          {(search || draft || status !== 'all') && (
            <Button variant="ghost" onClick={clearSearch}>
              {i18n.t('users:text56')}
            </Button>
          )}
        </div>
        <ExportButton align="end" type="users" permission="users:read" filters={{ search: search || undefined, enabled: status === 'all' ? undefined : status === 'enabled' }} />
      </form>

      {notice && (
        <div className="pm-alert-wrap">
          <Alert tone={notice.tone} title={notice.text} onClose={() => setNotice(null)} />
        </div>
      )}

      {error && (
        <div className="pm-alert-wrap">
          <Alert
            tone="err"
            title={i18n.t('users:text109')}
            action={
              <Button variant="secondary" size="sm" onClick={reload}>
                {i18n.t('users:text6')}
              </Button>
            }
          >
            {error}
          </Alert>
        </div>
      )}

      {!error && (
        <DataTable
          caption={i18n.t('users:text110')}
          loading={loading}
          rows={users}
          rowKey={(user) => user.userId}
          empty={emptyNode}
          columns={[
            {
              key: 'username',
              header: i18n.t('users:text9'),
              render: (user) => (
                <span className="pm-user-cell">
                  <Avatar size="sm" shape="circle" name={fullName(user) || user.username} title="" />
                  <span>
                    <Link to={`/user-management/users/${encodeURIComponent(user.userId)}`}>{user.username}</Link>
                    {fullName(user) && <span className="um-sub">{fullName(user)}</span>}
                  </span>
                </span>
              ),
            },
            { key: 'email', header: 'Email', render: (user) => user.email || '—' },
            ...(canReadRoles
              ? [{ key: 'role', header: i18n.t('users:text12'), render: (user: UserAccount) => roles[user.userId] ?? '—' }]
              : []),
            {
              key: 'status',
              header: i18n.t('users:text111'),
              render: (user) => (
                <StatusBadge tone={user.enabled ? 'success' : 'danger'} dot>
                  {user.enabled ? T.active : T.inactive}
                </StatusBadge>
              ),
            },
            ...(canWrite || canOffboard
              ? [{
                  key: 'actions',
                  header: T.actions,
                  align: 'right' as const,
                  render: (user: UserAccount) => {
                    const items = [
                      ...(canWrite
                        ? [{
                            label: user.enabled ? T.disable : T.enable,
                            description: user.userId === me?.id ? T.self : undefined,
                            danger: user.enabled,
                            disabled: busy || user.userId === me?.id,
                            onSelect: () => setPending(user),
                          }]
                        : []),
                      ...(canOffboard && user.enabled
                        ? [{
                            label: i18n.t('workflows:offboard.action'),
                            description: user.userId === me?.id ? i18n.t('workflows:offboard.selfHint') : undefined,
                            danger: true,
                            disabled: busy || user.userId === me?.id,
                            onSelect: () => setOffboardTarget(user),
                          }]
                        : []),
                    ];
                    if (items.length === 0) return null;
                    return (
                      <Menu
                        align="end"
                        items={items}
                        trigger={
                          <Button variant="ghost" size="sm" icon aria-label={T.rowMenu(user.username)}>
                            <IconMoreHorizontal aria-hidden="true" />
                          </Button>
                        }
                      />
                    );
                  },
                }]
              : []),
          ]}
        />
      )}

      {!error && data && (users.length > 0 || offset > 0) && (
        <div className="pm-card-foot">
          <CursorPagination
            hasPrev={offset > 0}
            hasNext={users.length >= PAGE_SIZE}
            loading={loading}
            pageLabel={i18n.t('users:pageN', { page: offset / PAGE_SIZE + 1 })}
            summary={i18n.t('users:showingUsers', { count: users.length })}
            onPrev={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            onNext={() => setOffset(offset + PAGE_SIZE)}
          />
        </div>
      )}

      {pending && (
        <ConfirmDialog
          title={pending.enabled ? T.disableTitle(pending.username) : T.enableTitle(pending.username)}
          description={pending.enabled ? T.disableText : T.enableText}
          confirmLabel={pending.enabled ? T.disable : T.enable}
          danger={pending.enabled}
          onConfirm={() => void changeStatus(pending)}
          onCancel={() => setPending(null)}
        />
      )}
      {offboardTarget && (
        <OffboardUserDialog
          user={offboardTarget}
          onClose={() => setOffboardTarget(null)}
          onStarted={reload}
        />
      )}
    </Card>
  );
}
