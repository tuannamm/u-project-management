import i18n from '../../i18n';
import { useTranslation } from 'react-i18next';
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
import { TemporaryPasswordDialog } from './TemporaryPasswordDialog';
import '../resource/project/resource-pages.css';
import './user-management.css';

const userPath = (userId: string) => `/user-management/users/${encodeURIComponent(userId)}`;

/** Tạo user mới (users:write) rồi gán role (roles:assign). Người dùng đặt mật khẩu ở lần đăng nhập đầu. */
export function CreateUserPage() {
  useTranslation('users');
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
  const [result, setResult] = useState<{ userId: string; password: string; notice?: string } | null>(null);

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
      let notice: string | undefined;
      try {
        if (canAssign && roleKey && roleKey !== defaultKey) await authz.assignRole(userId, roleKey);
      } catch {
        notice = i18n.t('users:text2');
      }
      toast({ title: i18n.t('users:text1'), tone: 'ok' });
      setResult({ userId, password: created.temporaryPassword, notice });
    } catch (failure) {
      if (userId) {
        // User đã tạo, chỉ bước gán role lỗi: đưa sang trang chi tiết để thử lại, không tạo trùng.
        navigate(userPath(userId), { replace: true, state: { notice: i18n.t('users:text2') } });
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
      {result && <TemporaryPasswordDialog password={result.password} onClose={() => {
        const { userId, notice } = result;
        setResult(null);
        navigate(userPath(userId), { replace: true, state: notice ? { notice } : undefined });
      }} />}
      <div className="pm-page-head">
        <div>
          <h1>{i18n.t('users:text3')}</h1>
          <p className="hint">{i18n.t('users:text4')}</p>
        </div>
      </div>

      {rolesFailed && (
        <Alert
          tone="warn"
          title={i18n.t('users:text5')}
          action={
            <Button variant="secondary" size="sm" onClick={loadRoles}>
              {i18n.t('users:text6')}
            </Button>
          }
        >
          {i18n.t('users:text7')}
        </Alert>
      )}
      {error && <Alert tone="err" title={i18n.t('users:text8')}>{error}</Alert>}

      <Card>
        <CardBody>
          <form className="pm-form" noValidate onSubmit={submit}>
            <div className="pm-form-grid">
              <Field label={i18n.t('users:text9')} error={submitted && errors.username}>
                <Input required maxLength={255} autoComplete="off" value={form.username} onChange={set('username')} />
              </Field>
              <Field label="Email" error={submitted && errors.email}>
                <Input required type="email" maxLength={255} autoComplete="off" value={form.email} onChange={set('email')} />
              </Field>
              <Field label={i18n.t('users:text10')}>
                <Input maxLength={255} value={form.lastName} onChange={set('lastName')} />
              </Field>
              <Field label={i18n.t('users:text11')}>
                <Input maxLength={255} value={form.firstName} onChange={set('firstName')} />
              </Field>
            </div>
            <Field label={i18n.t('users:text12')} description={canAssign ? undefined : i18n.t('users:text13')}>
              <Select
                items={roles.length ? roles.map((item) => ({ value: item.key, label: item.name })) : [{ value: '', label: i18n.t('users:text14') }]}
                value={roleKey}
                disabled={!canAssign || roles.length === 0}
                onValueChange={(next) => setRoleKey(next ?? '')}
              />
            </Field>
            <div className="pm-form-actions">
              <Button type="submit" disabled={busy}>
                {busy ? i18n.t('users:text15') : i18n.t('users:text16')}
              </Button>
              <LinkButton to="/user-management/users" variant="secondary">
                {i18n.t('users:text17')}
              </LinkButton>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
