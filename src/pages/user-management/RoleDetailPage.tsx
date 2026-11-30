import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  authorizationApi,
  diffPermissions,
  groupPermissions,
  type Permission,
  type Role,
  type RoleUserPage,
} from '../../api/authorizationApi';
import { errorMessage } from '../../api/errorMessage';
import { identityApi } from '../../api/identityApi';
import { Button } from '../../components/kit/Button';
import { DataTable } from '../../components/kit/DataTable';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { KIND_LABEL } from './RolesPage';

const USERS_PAGE_SIZE = 10;

/** Chi tiết vai trò: thông tin, ma trận permission (Lưu/Huỷ), user của role, xoá role custom. */
export function RoleDetailPage() {
  const { key = '' } = useParams();
  const navigate = useNavigate();
  const { api, can } = usePermissions();
  const authz = useMemo(() => authorizationApi(api), [api]);
  const identity = useMemo(() => identityApi(api), [api]);
  const canWrite = can('roles:write');
  const canReadPermissions = can('permissions:read');
  const canReadUsers = can('users:read');

  const [role, setRole] = useState<Role | null>(null);
  const [catalog, setCatalog] = useState<Permission[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [info, setInfo] = useState({ name: '', description: '' });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** Đồng bộ form với role vừa lấy từ server. */
  const adopt = useCallback((next: Role) => {
    setRole(next);
    setSelected(new Set(next.permissionKeys));
    setInfo({ name: next.name, description: next.description ?? '' });
  }, []);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      adopt(await authz.getRole(key));
      if (canReadPermissions) setCatalog((await authz.listPermissions()).items);
    } catch (failure) {
      setLoadError(errorMessage(failure));
    }
  }, [authz, key, canReadPermissions, adopt]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(success: string, action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
      setMessage(success);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  if (loadError)
    return (
      <section>
        <p role="alert">{loadError}</p>
        <Link className="btn" to="/user-management/roles">Về danh sách</Link>
      </section>
    );
  if (!role) return <p role="status">Đang tải…</p>;

  const isSystem = role.kind === 'system';
  const editable = canWrite && !isSystem;
  const { toAdd, toRemove } = diffPermissions(role.permissionKeys, selected);
  const changes = toAdd.length + toRemove.length;
  const canDelete = editable && role.kind === 'custom';
  const inUse = role.userCount > 0;

  function saveInfo(event: FormEvent) {
    event.preventDefault();
    const description = info.description.trim();
    void act('Đã lưu thông tin.', async () => {
      adopt(await authz.updateRole(key, { name: info.name.trim(), description }));
    });
  }

  /** UI2: gửi phần thêm và phần bớt (mỗi bên một mảng); gọi tuần tự, lỗi giữa chừng thì tải lại để phản ánh đúng server. */
  function savePermissions() {
    void act('Đã lưu quyền.', async () => {
      try {
        let latest = role as Role;
        if (toAdd.length) latest = await authz.addPermissions(key, toAdd);
        if (toRemove.length) latest = await authz.removePermissions(key, toRemove);
        adopt(latest);
      } catch (failure) {
        await load();
        throw failure;
      }
    });
  }

  function remove() {
    if (!window.confirm(`Xoá vai trò ${role?.name}?`)) return;
    setBusy(true);
    setError(null);
    authz
      .deleteRole(key)
      .then(() => navigate('/user-management/roles', { replace: true }))
      .catch((failure: unknown) => {
        setError(errorMessage(failure));
        setBusy(false);
      });
  }

  function toggle(permissionKey: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(permissionKey);
      else next.delete(permissionKey);
      return next;
    });
  }

  // Catalog không đọc được (thiếu permissions:read) thì vẫn hiện được quyền của role.
  const matrix = groupPermissions(canReadPermissions ? catalog : role.permissionKeys.map((permissionKey) => ({ key: permissionKey })));

  return (
    <section>
      <div className="row">
        <h2>{role.name}</h2>
        <Link className="btn" to="/user-management/roles">Về danh sách</Link>
      </div>
      <p className="hint">
        <code>{role.key}</code> · <span className="status">{KIND_LABEL[role.kind]}</span> · {role.userCount} người dùng
      </p>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}

      <form className="form" onSubmit={saveInfo}>
        <h3>Thông tin</h3>
        <label>
          Tên hiển thị
          <input required maxLength={100} disabled={!editable} value={info.name} onChange={(e) => setInfo({ ...info, name: e.target.value })} />
        </label>
        <label>
          Mô tả
          <input maxLength={255} disabled={!editable} value={info.description} onChange={(e) => setInfo({ ...info, description: e.target.value })} />
        </label>
        {isSystem && <p className="hint">Vai trò hệ thống không thể chỉnh sửa.</p>}
        {editable && (
          <div className="row">
            <Button type="submit" disabled={busy}>Lưu thông tin</Button>
          </div>
        )}
      </form>

      <div className="form">
        <h3>Quyền hạn</h3>
        {isSystem ? (
          <p><strong>Toàn bộ quyền</strong> <span className="hint">(chỉ đọc: vai trò này luôn có mọi quyền trong danh mục)</span></p>
        ) : (
          <>
            {matrix.length === 0 && <p className="hint">Chưa có quyền nào.</p>}
            {matrix.map((group) => (
              <fieldset key={group.resource} className="permission-group">
                <legend>{group.resource}</legend>
                <div className="permission-list">
                  {group.items.map((permission) => (
                    <label key={permission.key}>
                      <input
                        type="checkbox"
                        disabled={!editable || busy || !canReadPermissions}
                        checked={selected.has(permission.key)}
                        onChange={(event) => toggle(permission.key, event.target.checked)}
                      />
                      <span>
                        <code>{permission.key}</code>
                        {permission.description && <small>{permission.description}</small>}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            {editable && canReadPermissions && (
              <div className="row">
                <span className="hint" role="status">
                  {changes === 0 ? 'Chưa có thay đổi' : `${changes} thay đổi chưa lưu (+${toAdd.length} / −${toRemove.length})`}
                </span>
                <div className="actions">
                  <Button variant="secondary" disabled={busy || changes === 0} onClick={() => setSelected(new Set(role.permissionKeys))}>Huỷ</Button>
                  <Button disabled={busy || changes === 0} onClick={savePermissions}>Lưu quyền</Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <RoleUsers roleKey={key} userCount={role.userCount} canReadUsers={canReadUsers} authz={authz} identity={identity} />

      {canDelete && (
        <div className="form">
          <h3>Xoá vai trò</h3>
          <div className="row">
            <Button variant="danger" disabled={busy || inUse} onClick={remove}>Xoá vai trò</Button>
            {inUse && <span className="hint">Không thể xoá khi vẫn còn {role.userCount} người dùng thuộc vai trò này.</span>}
          </div>
        </div>
      )}
    </section>
  );
}

function RoleUsers({
  roleKey,
  userCount,
  canReadUsers,
  authz,
  identity,
}: {
  roleKey: string;
  userCount: number;
  canReadUsers: boolean;
  authz: ReturnType<typeof authorizationApi>;
  identity: ReturnType<typeof identityApi>;
}) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<RoleUserPage | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    authz
      .listRoleUsers(roleKey, page, USERS_PAGE_SIZE)
      .then(async (result) => {
        if (!active) return;
        setData(result);
        if (!canReadUsers) return;
        // UI4: tra username từng dòng; dòng lỗi thì giữ userId.
        const found = await Promise.allSettled(result.items.map((item) => identity.getUser(item.userId)));
        if (!active) return;
        setNames(
          Object.fromEntries(
            result.items.flatMap((item, index) => {
              const outcome = found[index];
              return outcome.status === 'fulfilled' ? [[item.userId, outcome.value.username]] : [];
            }),
          ),
        );
      })
      .catch((failure: unknown) => {
        if (active) setError(errorMessage(failure));
      });
    return () => {
      active = false;
    };
  }, [authz, identity, roleKey, page, canReadUsers, userCount]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <div className="form">
      <h3>Người dùng thuộc vai trò</h3>
      {error && <p role="alert">{error}</p>}
      {!error && !data && <p role="status">Đang tải…</p>}
      {data && (
        <>
          <DataTable
            caption="Người dùng của vai trò"
            rows={data.items}
            rowKey={(item) => item.userId}
            empty="Chưa có người dùng nào."
            columns={[
              {
                key: 'user',
                header: 'Người dùng',
                render: (item) =>
                  canReadUsers ? (
                    <Link to={`/user-management/users/${encodeURIComponent(item.userId)}`}>{names[item.userId] ?? item.userId}</Link>
                  ) : (
                    <code>{item.userId}</code>
                  ),
              },
              { key: 'assignedAt', header: 'Gán lúc', render: (item) => new Date(item.assignedAt).toLocaleString('vi-VN') },
            ]}
          />
          <div className="row">
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</Button>
            <span className="hint">Trang {data.page} / {pages} · {data.total} người dùng</span>
            <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Sau</Button>
          </div>
        </>
      )}
    </div>
  );
}
