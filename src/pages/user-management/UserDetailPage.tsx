import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { authorizationApi, type Role } from '../../api/authorizationApi';
import { errorMessage } from '../../api/errorMessage';
import { identityApi, type UserAccount } from '../../api/identityApi';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { useAuth } from '../../auth/AuthProvider';

/** Chi tiết user: sửa hồ sơ, đổi role, khóa/mở khóa, gửi email đặt lại mật khẩu. */
export function UserDetailPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const { user: me } = useAuth();
  const { api, can } = usePermissions();
  const identity = useMemo(() => identityApi(api), [api]);
  const canWrite = can('users:write');
  const authz = useMemo(() => authorizationApi(api), [api]);
  const canReadRoles = can('roles:read');
  const canAssign = can('roles:assign') && canReadRoles;

  const [account, setAccount] = useState<UserAccount | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [role, setRole] = useState<{ key: string; name: string } | null>(null);
  const [form, setForm] = useState({ email: '', firstName: '', lastName: '' });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>((location.state as { notice?: string } | null)?.notice ?? null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [loaded, assigned] = await Promise.all([
        identity.getUser(id),
        canReadRoles ? authz.getUserRole(id) : Promise.resolve(null),
      ]);
      setAccount(loaded);
      if (canAssign) {
        try { setRoles((await authz.listRoles()).items); } catch { setMessage('Không thể tải danh sách vai trò.'); }
      }
      setRole(assigned?.role ?? null);
      setForm({ email: loaded.email ?? '', firstName: loaded.firstName ?? '', lastName: loaded.lastName ?? '' });
    } catch (failure) {
      setLoadError(errorMessage(failure));
    }
  }, [identity, authz, id, canReadRoles, canAssign]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Chạy một thao tác ghi: khóa nút, báo kết quả, tải lại dữ liệu. */
  async function act(success: string, action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
      setMessage(success);
      await load();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function saveProfile(event: FormEvent) {
    event.preventDefault();
    void act('Đã lưu thông tin.', () =>
      identity.updateUser(id, {
        email: form.email.trim(),
        ...(form.firstName.trim() && { firstName: form.firstName.trim() }),
        ...(form.lastName.trim() && { lastName: form.lastName.trim() }),
      }),
    );
  }

  if (loadError)
    return (
      <section>
        <p role="alert">{loadError}</p>
        <Link className="btn" to="/user-management/users">
          Về danh sách
        </Link>
      </section>
    );
  if (!account) return <p role="status">Đang tải…</p>;

  const isSelf = me?.id === account.userId;

  return (
    <section>
      <div className="row">
        <h2>{account.username}</h2>
        <Link className="btn" to="/user-management/users">
          Về danh sách
        </Link>
      </div>
      <p className="hint">
        {account.enabled ? 'Đang hoạt động' : 'Đã bị khóa'} · email {account.emailVerified ? 'đã' : 'chưa'} xác minh
      </p>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}

      <form className="form" onSubmit={saveProfile}>
        <h3>Thông tin</h3>
        <label>
          Email
          <input required type="email" maxLength={255} disabled={!canWrite} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </label>
        <label>
          Họ
          <input maxLength={255} disabled={!canWrite} value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
        </label>
        <label>
          Tên
          <input maxLength={255} disabled={!canWrite} value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
        </label>
        {canWrite && (
          <div className="row">
            <button type="submit" className="btn primary" disabled={busy}>
              Lưu
            </button>
          </div>
        )}
      </form>

      {canReadRoles && (
        <div className="form">
          <h3>Vai trò</h3>
          <label>
            Vai trò hiện tại
            <select
              value={role?.key ?? ''}
              disabled={!canAssign || busy || isSelf || roles.length === 0}
              onChange={(event) => void act('Đã đổi vai trò.', () => authz.assignRole(id, event.target.value))}
            >
              {role && !roles.some((item) => item.key === role.key) && <option value={role.key}>{role.name}</option>}
              {roles.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          {role && <p className="hint">Đang có: <Link to={`/user-management/roles/${encodeURIComponent(role.key)}`}>{role.name}</Link></p>}
          {isSelf && <p className="hint">Bạn không thể tự đổi vai trò của chính mình.</p>}
        </div>
      )}

      {canWrite && (
        <div className="form">
          <h3>Tài khoản</h3>
          <div className="row">
            <button
              type="button"
              className="btn"
              disabled={busy || isSelf}
              onClick={() => void act(account.enabled ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.', () => identity.setEnabled(id, !account.enabled))}
            >
              {account.enabled ? 'Khóa tài khoản' : 'Mở khóa'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void act('Đã gửi email đặt lại mật khẩu.', () => identity.sendPasswordReset(id))}
            >
              Gửi email đặt lại mật khẩu
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
