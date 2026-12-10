import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { authorizationApi, type Role, type RoleKind } from '../../api/authorizationApi';
import { errorMessage } from '../../api/errorMessage';
import { Alert } from '../../components/kit/Alert';
import { Button } from '../../components/kit/Button';
import { Card } from '../../components/kit/Card';
import { DataTable } from '../../components/kit/DataTable';
import { EmptyState } from '../../components/kit/EmptyState';
import { Field, Input } from '../../components/kit/Field';
import { fold } from '../../components/kit/fold';
import { Dialog, useToast } from '../../components/kit/Overlays';
import { Select } from '../../components/kit/Select';
import { IconSearch, IconUser } from '../../components/kit/icons';
import { LinkButton } from '../../components/resource/LinkButton';
import { StatusBadge } from '../../components/resource/StatusBadge';
import { useLoad } from '../../hooks/useLoad';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { roleKeyError, roleNameError } from './validation';
import '../resource/project/resource-pages.css';
import './user-management.css';

export const KIND_LABEL: Record<RoleKind, string> = { system: 'Hệ thống', default: 'Mặc định', custom: 'Tuỳ chỉnh' };
export const KIND_TONE = { system: 'info', default: 'success', custom: 'neutral' } as const;

const KIND_OPTIONS = [
  { value: '', label: 'Mọi loại' },
  ...(Object.keys(KIND_LABEL) as RoleKind[]).map((value) => ({ value, label: KIND_LABEL[value] })),
];

/** Danh sách vai trò (lọc tại chỗ) + hộp thoại tạo role custom (roles:write, mở bằng `?create=1`). */
export function RolesPage() {
  const { api, can } = usePermissions();
  const authz = useMemo(() => authorizationApi(api), [api]);
  const canWrite = can('roles:write');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [params, setParams] = useSearchParams();
  const creating = canWrite && params.get('create') === '1';
  const closeCreate = () => setParams({}, { replace: true });

  const load = useCallback(() => authz.listRoles(), [authz]);
  const { data, error, loading, reload } = useLoad(load);

  const needle = fold(search.trim());
  const rows = (data?.items ?? []).filter(
    (role) => (!kind || role.kind === kind) && fold(`${role.name} ${role.key}`).includes(needle),
  );
  const filtering = Boolean(search || kind);

  function clearFilters() {
    setSearch('');
    setKind('');
  }

  return (
    <Card>
      <div className="pm-toolbar" role="search">
        <div className="pm-toolbar__search">
          <IconSearch aria-hidden="true" />
          <Input aria-label="Tìm vai trò" placeholder="Tên hoặc mã vai trò…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="pm-toolbar__select">
          <Select aria-label="Lọc theo loại" items={KIND_OPTIONS} value={kind} onValueChange={(next) => setKind(next ?? '')} />
        </div>
        {filtering && (
          <div className="pm-toolbar__actions">
            <Button variant="ghost" onClick={clearFilters}>
              Xóa bộ lọc
            </Button>
          </div>
        )}
      </div>

      {error && (
        <div className="pm-alert-wrap">
          <Alert
            tone="err"
            title="Không tải được danh sách vai trò"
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
          caption="Danh sách vai trò"
          loading={loading && !data}
          rows={rows}
          rowKey={(role) => role.key}
          empty={
            filtering ? (
              <EmptyState
                icon={<IconSearch />}
                title="Không tìm thấy vai trò phù hợp"
                action={
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Xem tất cả vai trò
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={<IconUser />}
                title="Chưa có vai trò"
                action={canWrite ? <LinkButton to="/user-management/roles?create=1" size="sm">Thêm vai trò đầu tiên</LinkButton> : undefined}
              />
            )
          }
          columns={[
            {
              key: 'name',
              header: 'Vai trò',
              render: (role: Role) => <Link to={`/user-management/roles/${encodeURIComponent(role.key)}`}>{role.name}</Link>,
            },
            { key: 'key', header: 'Mã', render: (role) => <code className="um-key">{role.key}</code> },
            { key: 'kind', header: 'Loại', render: (role) => <StatusBadge tone={KIND_TONE[role.kind]}>{KIND_LABEL[role.kind]}</StatusBadge> },
            { key: 'permissions', header: 'Quyền', render: (role) => (role.kind === 'system' ? 'Toàn bộ quyền' : role.permissionKeys.length) },
            { key: 'users', header: 'Người dùng', align: 'right', render: (role) => <span className="dtx-num">{role.userCount}</span> },
          ]}
        />
      )}

      {creating && <CreateRoleDialog authz={authz} onClose={closeCreate} />}
    </Card>
  );
}

function CreateRoleDialog({ authz, onClose }: { authz: ReturnType<typeof authorizationApi>; onClose: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ key: '', name: '', description: '' });
  const [submitted, setSubmitted] = useState(false);
  const [keyTaken, setKeyTaken] = useState<{ key: string; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const keyError = roleKeyError(form.key);
  const nameError = roleNameError(form.name);
  const conflict = keyTaken?.key === form.key.trim() ? keyTaken.message : undefined;

  async function create(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (keyError || nameError) return;
    setBusy(true);
    setError(null);
    setKeyTaken(null);
    try {
      const description = form.description.trim();
      const created = await authz.createRole({
        key: form.key.trim(),
        name: form.name.trim(),
        ...(description && { description }),
      });
      toast({ title: 'Đã tạo vai trò.', tone: 'ok' });
      navigate(`/user-management/roles/${encodeURIComponent(created.key)}`);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'ROLE_CONFLICT') setKeyTaken({ key: form.key.trim(), message: errorMessage(failure) });
      else setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title="Tạo vai trò tuỳ chỉnh" description="Gán quyền cho vai trò ở bước tiếp theo.">
      <form className="pm-dialog-form" noValidate onSubmit={(event) => void create(event)}>
        {error && <Alert tone="err">{error}</Alert>}
        <Field label="Mã vai trò" description="Chữ thường, số hoặc dấu -; không đổi được sau khi tạo." error={conflict ?? (submitted && keyError)}>
          <Input required maxLength={50} placeholder="vd. editor" autoComplete="off" value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} />
        </Field>
        <Field label="Tên hiển thị" error={submitted && nameError}>
          <Input required maxLength={100} placeholder="vd. Biên tập viên" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Mô tả">
          <Input maxLength={255} placeholder="Mô tả ngắn" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <div className="dtx-dialog__foot">
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Đang tạo…' : 'Tạo vai trò'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
