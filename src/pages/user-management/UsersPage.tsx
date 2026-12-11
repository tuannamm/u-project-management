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
import { STATUS_TEXT as T } from './statusText';
import '../resource/project/resource-pages.css';
import './user-management.css';

const PAGE_SIZE = 10;

type RoleMap = Record<string, string | undefined>;

const fullName = (user: UserAccount) => [user.lastName, user.firstName].filter(Boolean).join(' ');

/** Danh sách user (users:read): tìm kiếm, phân trang, role của từng dòng. */
export function UsersPage() {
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
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'warn' | 'err'; text: string } | null>(null);
  const { user: me } = useAuth();
  const toast = useToast();
  const canWrite = can('users:write');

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
        title="Không tìm thấy người dùng phù hợp"
        action={
          <Button variant="secondary" size="sm" onClick={clearSearch}>
            {search || status !== 'all' ? 'Xóa bộ lọc' : 'Về trang đầu'}
          </Button>
        }
      >
        Thử từ khóa khác hoặc xem lại danh sách từ đầu.
      </EmptyState>
    ) : (
      <EmptyState
        icon={<IconUser />}
        title="Chưa có người dùng nào"
        action={
          <Can permission="users:write">
            <LinkButton to="/user-management/users/new" size="sm">
              <IconPlus aria-hidden="true" />
              Thêm người dùng đầu tiên
            </LinkButton>
          </Can>
        }
      >
        Tài khoản mới sẽ hiển thị tại đây.
      </EmptyState>
    );

  return (
    <Card className="um-users">
      <form className="pm-toolbar" role="search" onSubmit={submit}>
        <div className="pm-toolbar__search">
          <IconSearch aria-hidden="true" />
          <Input
            aria-label="Tìm người dùng"
            placeholder="Tên đăng nhập, email…"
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
            Tìm kiếm
          </Button>
          {(search || draft || status !== 'all') && (
            <Button variant="ghost" onClick={clearSearch}>
              Xóa bộ lọc
            </Button>
          )}
        </div>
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
            title="Không tải được danh sách người dùng"
            action={
              <Button variant="secondary" size="sm" onClick={reload}>
                Thử lại
              </Button>
            }
          >
            {error}
          </Alert>
        </div>
      )}

      {!error && (
        <DataTable
          caption="Danh sách người dùng"
          loading={loading}
          rows={users}
          rowKey={(user) => user.userId}
          empty={emptyNode}
          columns={[
            {
              key: 'username',
              header: 'Tên đăng nhập',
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
              ? [{ key: 'role', header: 'Vai trò', render: (user: UserAccount) => roles[user.userId] ?? '—' }]
              : []),
            {
              key: 'status',
              header: 'Trạng thái',
              render: (user) => (
                <StatusBadge tone={user.enabled ? 'success' : 'danger'} dot>
                  {user.enabled ? T.active : T.inactive}
                </StatusBadge>
              ),
            },
            ...(canWrite
              ? [{
                  key: 'actions',
                  header: T.actions,
                  align: 'right' as const,
                  render: (user: UserAccount) => (
                    <Menu
                      align="end"
                      items={[{
                        label: user.enabled ? T.disable : T.enable,
                        description: user.userId === me?.id ? T.self : undefined,
                        danger: user.enabled,
                        disabled: busy || user.userId === me?.id,
                        onSelect: () => setPending(user),
                      }]}
                      trigger={
                        <Button variant="ghost" size="sm" icon aria-label={T.rowMenu(user.username)}>
                          <IconMoreHorizontal aria-hidden="true" />
                        </Button>
                      }
                    />
                  ),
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
            pageLabel={`Trang ${offset / PAGE_SIZE + 1}`}
            summary={`Đang hiển thị ${users.length} người dùng`}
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
    </Card>
  );
}
