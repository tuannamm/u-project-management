import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { authorizationApi, type Role } from '../../api/authorizationApi';
import { errorMessage } from '../../api/errorMessage';
import { identityApi } from '../../api/identityApi';
import { Alert } from '../../components/kit/Alert';
import { Button } from '../../components/kit/Button';
import { Card, CardBody } from '../../components/kit/Card';
import { Field, Input } from '../../components/kit/Field';
import { useToast } from '../../components/kit/Overlays';
import { Select } from '../../components/kit/Select';
import { LinkButton } from '../../components/resource/LinkButton';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { emailError, usernameError } from './validation';
import '../resource/project/resource-pages.css';
import './user-management.css';

const userPath = (userId: string) => `/user-management/users/${encodeURIComponent(userId)}`;

/** Tạo user mới (users:write) rồi gán role (roles:assign). Người dùng đặt mật khẩu ở lần đăng nhập đầu. */
export function CreateUserPage() {
  const { api, can } = usePermissions();
  const identity = useMemo(() => identityApi(api), [api]);
  const authz = useMemo(() => authorizationApi(api), [api]);
  const navigate = useNavigate();
  const toast = useToast();
  const canAssign = can('roles:assign') && can('roles:read');
  const [form, setForm] = useState({ username: '', email: '', firstName: '', lastName: '' });
  // Role mặc định lấy từ GET /roles (kind 'default'); chưa tải được thì để trống = backend tự gán role mặc định.
  const [roleKey, setRoleKey] = useState('');
  const [roles, setRoles] = useState<Role[]>([]);
  const [rolesFailed, setRolesFailed] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRoles = useCallback(() => {
    if (!canAssign) return;
    setRolesFailed(false);
    authz
      .listRoles()
      .then((result) => {
        setRoles(result.items);
        setRoleKey(result.items.find((item) => item.kind === 'default')?.key ?? '');
      })
      .catch(() => setRolesFailed(true));
  }, [authz, canAssign]);
  useEffect(loadRoles, [loadRoles]);
  const defaultKey = roles.find((item) => item.kind === 'default')?.key ?? '';

  const set = (field: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [field]: event.target.value }));

  const errors = { username: usernameError(form.username), email: emailError(form.email) };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (errors.username || errors.email) return;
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
      toast({ title: 'Đã tạo người dùng.', tone: 'ok' });
      navigate(userPath(userId), { replace: true });
    } catch (failure) {
      if (userId) {
        // User đã tạo, chỉ bước gán role lỗi: đưa sang trang chi tiết để thử lại, không tạo trùng.
        navigate(userPath(userId), { replace: true, state: { notice: 'Đã tạo người dùng nhưng chưa gán được role. Hãy thử lại.' } });
        return;
      }
      // ACCOUNT_CREATED_PASSWORD_FAILED: tài khoản đã tồn tại, chuyển sang trang chi tiết để không tạo trùng.
      const createdId =
        failure instanceof ApiError && failure.code === 'ACCOUNT_CREATED_PASSWORD_FAILED'
          ? (failure.details as { userId?: string } | undefined)?.userId
          : undefined;
      if (createdId) {
        navigate(userPath(createdId), { replace: true, state: { notice: errorMessage(failure) } });
        return;
      }
      setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <div className="pm-page um-narrow">
      <div className="pm-page-head">
        <div>
          <h1>Tạo người dùng</h1>
          <p className="hint">Người dùng sẽ được yêu cầu đặt mật khẩu ở lần đăng nhập đầu tiên.</p>
        </div>
      </div>

      {rolesFailed && (
        <Alert
          tone="warn"
          title="Không thể tải danh sách vai trò."
          action={
            <Button variant="secondary" size="sm" onClick={loadRoles}>
              Thử lại
            </Button>
          }
        >
          Vẫn tạo được người dùng với vai trò mặc định.
        </Alert>
      )}
      {error && <Alert tone="err" title="Không tạo được người dùng">{error}</Alert>}

      <Card>
        <CardBody>
          <form className="pm-form" noValidate onSubmit={submit}>
            <div className="pm-form-grid">
              <Field label="Tên đăng nhập" error={submitted && errors.username}>
                <Input required maxLength={255} autoComplete="off" value={form.username} onChange={set('username')} />
              </Field>
              <Field label="Email" error={submitted && errors.email}>
                <Input required type="email" maxLength={255} autoComplete="off" value={form.email} onChange={set('email')} />
              </Field>
              <Field label="Họ">
                <Input maxLength={255} value={form.lastName} onChange={set('lastName')} />
              </Field>
              <Field label="Tên">
                <Input maxLength={255} value={form.firstName} onChange={set('firstName')} />
              </Field>
            </div>
            <Field label="Vai trò" description={canAssign ? undefined : 'Người dùng nhận vai trò mặc định.'}>
              <Select
                items={roles.length ? roles.map((item) => ({ value: item.key, label: item.name })) : [{ value: '', label: 'Mặc định' }]}
                value={roleKey}
                disabled={!canAssign || roles.length === 0}
                onValueChange={(next) => setRoleKey(next ?? '')}
              />
            </Field>
            <div className="pm-form-actions">
              <Button type="submit" disabled={busy}>
                {busy ? 'Đang tạo…' : 'Tạo'}
              </Button>
              <LinkButton to="/user-management/users" variant="secondary">
                Hủy
              </LinkButton>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
