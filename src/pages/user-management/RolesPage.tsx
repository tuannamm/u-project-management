import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authorizationApi, type Role, type RoleKind } from '../../api/authorizationApi';
import { errorMessage } from '../../api/errorMessage';
import { Button } from '../../components/kit/Button';
import { DataTable } from '../../components/kit/DataTable';
import { usePermissions } from '../../permissions/PermissionsProvider';

export const KIND_LABEL: Record<RoleKind, string> = { system: 'Hệ thống', default: 'Mặc định', custom: 'Tuỳ chỉnh' };

/** Khớp quy tắc đặt mã role ở backend (role.policy: chữ thường, số, `-`, 2–50 ký tự). */
const KEY_PATTERN = '[a-z][a-z0-9-]{1,49}';

/** Danh sách vai trò + form tạo role custom (roles:write). */
export function RolesPage() {
  const { api, can } = usePermissions();
  const authz = useMemo(() => authorizationApi(api), [api]);
  const navigate = useNavigate();
  const canWrite = can('roles:write');
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [form, setForm] = useState({ key: '', name: '', description: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRoles((await authz.listRoles()).items);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }, [authz]);

  useEffect(() => {
    void load();
  }, [load]);

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const description = form.description.trim();
      const created = await authz.createRole({
        key: form.key.trim(),
        name: form.name.trim(),
        ...(description && { description }),
      });
      navigate(`/user-management/roles/${encodeURIComponent(created.key)}`);
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>Vai trò</h2>
      {error && (
        <p role="alert">
          {error}{' '}
          <Button variant="ghost" onClick={() => void load()}>
            Thử lại
          </Button>
        </p>
      )}
      {canWrite && (
        <form className="create-access" onSubmit={(event) => void create(event)}>
          <h3>Tạo vai trò tuỳ chỉnh</h3>
          <div className="access-fields">
            <label>
              Mã vai trò
              <input required pattern={KEY_PATTERN} maxLength={50} title="2–50 ký tự, bắt đầu bằng chữ thường; chỉ dùng chữ thường, số hoặc -" placeholder="vd. editor" value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} />
            </label>
            <label>
              Tên hiển thị
              <input required maxLength={100} placeholder="vd. Biên tập viên" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label>
              Mô tả
              <input maxLength={255} placeholder="Mô tả ngắn" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </label>
            <Button type="submit" disabled={busy}>
              {busy ? 'Đang tạo…' : 'Tạo vai trò'}
            </Button>
          </div>
        </form>
      )}
      {roles === null && !error && <p role="status">Đang tải…</p>}
      {roles && (
        <DataTable
          caption="Danh sách vai trò"
          rows={roles}
          rowKey={(role) => role.key}
          empty="Chưa có vai trò"
          columns={[
            { key: 'name', header: 'Vai trò', render: (role) => <Link to={`/user-management/roles/${encodeURIComponent(role.key)}`}><strong>{role.name}</strong></Link> },
            { key: 'key', header: 'Mã', render: (role) => <code>{role.key}</code> },
            { key: 'kind', header: 'Loại', render: (role) => <span className="status">{KIND_LABEL[role.kind]}</span> },
            { key: 'permissions', header: 'Quyền', render: (role) => (role.kind === 'system' ? 'Toàn bộ quyền' : role.permissionKeys.length) },
            { key: 'users', header: 'Người dùng', align: 'right', render: (role) => role.userCount },
          ]}
        />
      )}
    </section>
  );
}
