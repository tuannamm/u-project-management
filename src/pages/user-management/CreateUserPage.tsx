import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authorizationApi, type Role } from '../../api/authorizationApi';
import { errorMessage } from '../../api/errorMessage';
import { identityApi } from '../../api/identityApi';
import { usePermissions } from '../../permissions/PermissionsProvider';

/** Tạo user mới (users:write) rồi gán role (roles:assign). Người dùng đặt mật khẩu ở lần đăng nhập đầu. */
export function CreateUserPage() {
  const { api, can } = usePermissions();
  const identity = useMemo(() => identityApi(api), [api]);
  const authz = useMemo(() => authorizationApi(api), [api]);
  const navigate = useNavigate();
  const canAssign = can('roles:assign') && can('roles:read');
  const [form, setForm] = useState({ username: '', email: '', firstName: '', lastName: '' });
  // Role mặc định lấy từ GET /roles (kind 'default'); chưa tải được thì để trống = backend tự gán role mặc định.
  const [roleKey, setRoleKey] = useState('');
  const [roles, setRoles] = useState<Role[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!canAssign) return;
    authz
      .listRoles()
      .then((result) => {
        setRoles(result.items);
        setRoleKey(result.items.find((item) => item.kind === 'default')?.key ?? '');
      })
      .catch(() => setError('Không thể tải danh sách vai trò.'));
  }, [authz, canAssign]);
  const defaultKey = roles.find((item) => item.kind === 'default')?.key ?? '';

  const set = (field: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [field]: event.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    let userId: string | undefined;
    try {
      const created = await identity.createUser({
        username: form.username.trim(),
        email: form.email.trim(),
        ...(form.firstName.trim() && { firstName: form.firstName.trim() }),
        ...(form.lastName.trim() && { lastName: form.lastName.trim() }),
      });
      userId = created.userId;
      // Role mặc định tự áp dụng; chỉ gọi API khi chọn role khác.
      if (canAssign && roleKey && roleKey !== defaultKey) await authz.assignRole(userId, roleKey);
      navigate(`/user-management/users/${encodeURIComponent(userId)}`, { replace: true });
    } catch (failure) {
      if (userId) {
        // User đã tạo, chỉ bước gán role lỗi: đưa sang trang chi tiết để thử lại, không tạo trùng.
        navigate(`/user-management/users/${encodeURIComponent(userId)}`, { replace: true, state: { notice: 'Đã tạo người dùng nhưng chưa gán được role. Hãy thử lại.' } });
        return;
      }
      setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>Tạo người dùng</h2>
      <form className="form" onSubmit={submit}>
        <label>
          Tên đăng nhập
          <input required maxLength={255} value={form.username} onChange={set('username')} />
        </label>
        <label>
          Email
          <input required type="email" maxLength={255} value={form.email} onChange={set('email')} />
        </label>
        <label>
          Họ
          <input maxLength={255} value={form.lastName} onChange={set('lastName')} />
        </label>
        <label>
          Tên
          <input maxLength={255} value={form.firstName} onChange={set('firstName')} />
        </label>
        <label>
          Vai trò
          <select value={roleKey} disabled={!canAssign || roles.length === 0} onChange={(event) => setRoleKey(event.target.value)}>
            {roles.length === 0 && <option value="">Mặc định</option>}
            {roles.map((item) => (
              <option key={item.key} value={item.key}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <p className="hint">Người dùng sẽ được yêu cầu đặt mật khẩu ở lần đăng nhập đầu tiên.</p>
        {error && <p role="alert">{error}</p>}
        <div className="row">
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? 'Đang tạo…' : 'Tạo'}
          </button>
          <Link className="btn" to="/user-management/users">
            Hủy
          </Link>
        </div>
      </form>
    </section>
  );
}
