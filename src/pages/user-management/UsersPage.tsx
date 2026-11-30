import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { authorizationApi } from '../../api/authorizationApi';
import { errorMessage } from '../../api/errorMessage';
import { identityApi, type UserAccount } from '../../api/identityApi';
import { DataTable } from '../../components/kit/DataTable';
import { Can, usePermissions } from '../../permissions/PermissionsProvider';

const PAGE_SIZE = 10;

type RoleMap = Record<string, string | undefined>;

/** Danh sách user (users:read): tìm kiếm, phân trang, role của từng dòng. */
export function UsersPage() {
  const { api, can } = usePermissions();
  const identity = useMemo(() => identityApi(api), [api]);
  const authz = useMemo(() => authorizationApi(api), [api]);
  const canReadRoles = can('roles:read');
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [users, setUsers] = useState<UserAccount[] | null>(null);
  const [roles, setRoles] = useState<RoleMap>({});
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setUsers(null);
    try {
      const page = await identity.listUsers({ offset, limit: PAGE_SIZE, search: search || undefined });
      setUsers(page.items);
      // Danh sách của Keycloak không kèm role nên tra từng dòng (cần roles:read); lỗi một dòng không làm hỏng cả trang.
      if (!canReadRoles) return;
      const found = await Promise.allSettled(page.items.map((user) => authz.getUserRole(user.userId)));
      setRoles(
        Object.fromEntries(
          page.items.map((user, index) => {
            const result = found[index];
            return [user.userId, result.status === 'fulfilled' ? result.value.role.name : undefined];
          }),
        ),
      );
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }, [identity, authz, canReadRoles, offset, search]);

  useEffect(() => {
    void load();
  }, [load]);

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setOffset(0);
    setSearch(draft.trim());
  }

  return (
    <section>
      <div className="row">
        <h2>Người dùng</h2>
        <Can permission="users:write">
          <Link className="btn primary" to="/user-management/users/new">
            Tạo người dùng
          </Link>
        </Can>
      </div>
      <form className="row" onSubmit={submitSearch} role="search">
        <input
          aria-label="Tìm người dùng"
          placeholder="Tên đăng nhập, email…"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" className="btn">
          Tìm
        </button>
      </form>
      {error && (
        <p role="alert">
          {error}{' '}
          <button type="button" className="btn" onClick={() => void load()}>
            Thử lại
          </button>
        </p>
      )}
      {!error && users === null && <p role="status">Đang tải…</p>}
      {users && <DataTable caption="Danh sách người dùng" rows={users} rowKey={user => user.userId} empty="Không có người dùng nào." columns={[
        { key: 'username', header: 'Tên đăng nhập', render: user => <Link to={`/user-management/users/${encodeURIComponent(user.userId)}`}>{user.username}</Link> },
        { key: 'email', header: 'Email', render: user => user.email || '—' },
        ...(canReadRoles ? [{ key: 'role', header: 'Vai trò', render: (user: UserAccount) => roles[user.userId] ?? '—' }] : []),
        { key: 'status', header: 'Trạng thái', render: user => <span className={user.enabled ? 'status active' : 'status'}>{user.enabled ? 'Hoạt động' : 'Đã khóa'}</span> },
      ]} />}
      <div className="row">
        <button type="button" className="btn" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
          Trước
        </button>
        <span className="hint">Trang {offset / PAGE_SIZE + 1}</span>
        <button
          type="button"
          className="btn"
          disabled={!users || users.length < PAGE_SIZE}
          onClick={() => setOffset(offset + PAGE_SIZE)}
        >
          Sau
        </button>
      </div>
    </section>
  );
}
