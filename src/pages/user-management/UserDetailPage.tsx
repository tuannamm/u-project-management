import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { authorizationApi, type Role } from '../../api/authorizationApi';
import { errorMessage } from '../../api/errorMessage';
import { identityApi, type UserAccount } from '../../api/identityApi';
import { useAuth } from '../../auth/AuthProvider';
import { useBreadcrumbs } from '../../components/layout/breadcrumbs';
import { Alert } from '../../components/kit/Alert';
import { Avatar } from '../../components/kit/Avatar';
import { Button } from '../../components/kit/Button';
import { Card, CardBody, CardHeader } from '../../components/kit/Card';
import { Field, Input } from '../../components/kit/Field';
import { useToast } from '../../components/kit/Overlays';
import { Select } from '../../components/kit/Select';
import { SkeletonText } from '../../components/kit/Skeleton';
import { LinkButton } from '../../components/resource/LinkButton';
import { StatusBadge } from '../../components/resource/StatusBadge';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { ConfirmDialog } from './ConfirmDialog';
import { emailError } from './validation';
import '../resource/project/resource-pages.css';
import './user-management.css';

type Pending = 'status' | 'reset' | null;

/** Chi tiết user: sửa hồ sơ, đổi role, khóa/mở khóa, gửi email đặt lại mật khẩu. */
export function UserDetailPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const { user: me } = useAuth();
  const { api, can } = usePermissions();
  const toast = useToast();
  const identity = useMemo(() => identityApi(api), [api]);
  const canWrite = can('users:write');
  const authz = useMemo(() => authorizationApi(api), [api]);
  const canReadRoles = can('roles:read');
  const canAssign = can('roles:assign') && canReadRoles;

  const [account, setAccount] = useState<UserAccount | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [role, setRole] = useState<{ key: string; name: string } | null>(null);
  const [form, setForm] = useState({ email: '', firstName: '', lastName: '' });
  const [submitted, setSubmitted] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>((location.state as { notice?: string } | null)?.notice ?? null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending>(null);

  useBreadcrumbs(
    account
      ? [
          { label: 'Quản lý người dùng', to: '/user-management' },
          { label: 'Người dùng', to: '/user-management/users' },
          { label: account.username },
        ]
      : null,
  );

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [loaded, assigned] = await Promise.all([
        identity.getUser(id),
        canReadRoles ? authz.getUserRole(id) : Promise.resolve(null),
      ]);
      setAccount(loaded);
      if (canAssign) {
        try {
          setRoles((await authz.listRoles()).items);
        } catch {
          setWarning('Không thể tải danh sách vai trò.');
        }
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
    setWarning(null);
    try {
      await action();
      toast({ title: success, tone: 'ok' });
      await load();
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'ACCOUNT_DISABLED_SESSION_FAILED') {
        // Tài khoản đã khóa, chỉ việc thu hồi phiên là lỗi: cảnh báo và tải lại trạng thái mới.
        setWarning(errorMessage(failure));
        await load();
      } else {
        setError(errorMessage(failure));
      }
    } finally {
      setBusy(false);
    }
  }

  const invalidEmail = emailError(form.email);

  function saveProfile(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (invalidEmail) return;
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
      <div className="pm-page um-narrow">
        <Alert
          tone="err"
          title="Không tải được người dùng"
          action={
            <div className="pm-alert-inline-actions">
              <Button variant="secondary" size="sm" onClick={() => void load()}>
                Thử lại
              </Button>
              <LinkButton to="/user-management/users" variant="ghost" size="sm">
                Về danh sách
              </LinkButton>
            </div>
          }
        >
          {loadError}
        </Alert>
      </div>
    );
  if (!account) return <SkeletonText lines={5} label="Đang tải người dùng…" />;

  const isSelf = me?.id === account.userId;
  const displayName = [account.lastName, account.firstName].filter(Boolean).join(' ');
  const roleItems = [
    ...(role && !roles.some((item) => item.key === role.key) ? [{ value: role.key, label: role.name }] : []),
    ...roles.map((item) => ({ value: item.key, label: item.name })),
  ];

  function confirm() {
    const kind = pending;
    setPending(null);
    if (!account) return;
    if (kind === 'status')
      void act(account.enabled ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.', () => identity.setEnabled(id, !account.enabled));
    if (kind === 'reset') void act('Đã gửi email đặt lại mật khẩu.', () => identity.sendPasswordReset(id));
  }

  return (
    <div className="pm-page um-narrow">
      <div className="pm-page-head">
        <div className="um-identity">
          <Avatar size="lg" shape="circle" name={displayName || account.username} title="" />
          <div className="um-head-text">
            <h1>{account.username}</h1>
            <div className="pm-head-badges">
              <StatusBadge tone={account.enabled ? 'success' : 'neutral'} dot>
                {account.enabled ? 'Đang hoạt động' : 'Đã bị khóa'}
              </StatusBadge>
              <StatusBadge tone={account.emailVerified ? 'info' : 'warning'}>
                {account.emailVerified ? 'Email đã xác minh' : 'Email chưa xác minh'}
              </StatusBadge>
            </div>
          </div>
        </div>
        <LinkButton to="/user-management/users" variant="secondary">
          Về danh sách
        </LinkButton>
      </div>

      {warning && <Alert tone="warn" title={warning} onClose={() => setWarning(null)} />}
      {error && <Alert tone="err" title="Thao tác không thành công">{error}</Alert>}

      <Card aria-labelledby="um-profile-title">
        <CardHeader id="um-profile-title" title="Thông tin" />
        <CardBody>
          <form className="pm-form" noValidate onSubmit={saveProfile}>
            <Field label="Email" error={submitted && invalidEmail}>
              <Input required type="email" maxLength={255} disabled={!canWrite} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <div className="pm-form-grid">
              <Field label="Họ">
                <Input maxLength={255} disabled={!canWrite} value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
              </Field>
              <Field label="Tên">
                <Input maxLength={255} disabled={!canWrite} value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
              </Field>
            </div>
            {canWrite && (
              <div className="pm-form-actions">
                <Button type="submit" disabled={busy}>
                  Lưu
                </Button>
              </div>
            )}
          </form>
        </CardBody>
      </Card>

      {canReadRoles && (
        <Card aria-labelledby="um-role-title">
          <CardHeader id="um-role-title" title="Vai trò" />
          <CardBody className="um-stack">
            <Field label="Vai trò hiện tại" description={isSelf ? 'Bạn không thể tự đổi vai trò của chính mình.' : undefined}>
              <Select
                items={roleItems}
                value={role?.key ?? ''}
                disabled={!canAssign || busy || isSelf || roles.length === 0}
                onValueChange={(next) => {
                  if (next && next !== role?.key) void act('Đã đổi vai trò.', () => authz.assignRole(id, next));
                }}
              />
            </Field>
            {role && (
              <p className="hint">
                Xem quyền của vai trò: <Link to={`/user-management/roles/${encodeURIComponent(role.key)}`}>{role.name}</Link>
              </p>
            )}
          </CardBody>
        </Card>
      )}

      {canWrite && (
        <Card aria-labelledby="um-account-title">
          <CardHeader id="um-account-title" title="Tài khoản" />
          <CardBody className="um-actions-list">
            <div className="um-action">
              <p className="hint">
                {isSelf
                  ? 'Bạn không thể tự khóa tài khoản của chính mình.'
                  : account.enabled
                    ? 'Khóa tài khoản sẽ chặn đăng nhập và kết thúc các phiên đang mở.'
                    : 'Mở khóa để người dùng đăng nhập lại được.'}
              </p>
              <Button variant={account.enabled ? 'danger' : 'secondary'} disabled={busy || isSelf} onClick={() => setPending('status')}>
                {account.enabled ? 'Khóa tài khoản' : 'Mở khóa'}
              </Button>
            </div>
            <div className="um-action">
              <p className="hint">Gửi liên kết đặt lại mật khẩu tới email của người dùng.</p>
              <Button variant="secondary" disabled={busy} onClick={() => setPending('reset')}>
                Gửi email đặt lại mật khẩu
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      {pending === 'status' && (
        <ConfirmDialog
          title={account.enabled ? `Khóa tài khoản ${account.username}?` : `Mở khóa tài khoản ${account.username}?`}
          description={
            account.enabled
              ? 'Người dùng sẽ không đăng nhập được cho đến khi được mở khóa.'
              : 'Người dùng sẽ đăng nhập lại được.'
          }
          confirmLabel={account.enabled ? 'Xác nhận khóa' : 'Xác nhận mở khóa'}
          danger={account.enabled}
          onConfirm={confirm}
          onCancel={() => setPending(null)}
        />
      )}
      {pending === 'reset' && (
        <ConfirmDialog
          title="Gửi email đặt lại mật khẩu?"
          description={`Email sẽ được gửi tới ${account.email || 'địa chỉ của người dùng'}.`}
          confirmLabel="Gửi email"
          onConfirm={confirm}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}
