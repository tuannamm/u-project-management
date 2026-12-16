import { formatPersonName } from '../../i18n/format';
import i18n from '../../i18n';
import { useTranslation } from 'react-i18next';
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
import { OffboardUserDialog } from './OffboardUserDialog';
import { TemporaryPasswordDialog } from './TemporaryPasswordDialog';
import { STATUS_TEXT } from './statusText';
import { emailError } from './validation';
import '../resource/project/resource-pages.css';
import './user-management.css';

type Pending = 'status' | 'reset' | 'offboard' | null;

/** Chi tiết user: sửa hồ sơ, đổi role, vô hiệu hoá/kích hoạt, gửi email đặt lại mật khẩu. */
export function UserDetailPage() {
  useTranslation('users');
  const { id = '' } = useParams();
  const location = useLocation();
  const { user: me } = useAuth();
  const { api, can } = usePermissions();
  const toast = useToast();
  const identity = useMemo(() => identityApi(api), [api]);
  const canWrite = can('users:write');
  const canReset = can('users:reset-password');
  const canOffboard = can('workflows:manage');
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
  const [result, setResult] = useState<{ temporaryPassword: string; sessionsRevoked: boolean } | null>(null);

  useBreadcrumbs(
    account
      ? [
          { label: i18n.t('users:text18'), to: '/user-management' },
          { label: i18n.t('users:text48'), to: '/user-management/users' },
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
          setWarning(i18n.t('users:text5'));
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
    void act(i18n.t('users:text22'), () =>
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
          title={i18n.t('users:text75')}
          action={
            <div className="pm-alert-inline-actions">
              <Button variant="secondary" size="sm" onClick={() => void load()}>
                {i18n.t('users:text6')}
              </Button>
              <LinkButton to="/user-management/users" variant="ghost" size="sm">
                {i18n.t('users:text20')}
              </LinkButton>
            </div>
          }
        >
          {loadError}
        </Alert>
      </div>
    );
  if (!account) return <SkeletonText lines={5} label={i18n.t('users:text76')} />;

  const isSelf = me?.id === account.userId;
  const displayName = formatPersonName(account);
  const roleItems = [
    ...(role && !roles.some((item) => item.key === role.key) ? [{ value: role.key, label: role.name }] : []),
    ...roles.map((item) => ({ value: item.key, label: item.name })),
  ];

  function confirm() {
    const kind = pending;
    setPending(null);
    if (!account) return;
    if (kind === 'status')
      void act(account.enabled ? STATUS_TEXT.disabledDone : STATUS_TEXT.enabledDone, () => identity.setEnabled(id, !account.enabled));
    if (kind === 'reset') {
      setBusy(true);
      setError(null);
      void identity.resetPassword(id).then((result) => setResult(result))
        .catch((failure) => setError(errorMessage(failure))).finally(() => setBusy(false));
    }
  }

  return (
    <div className="pm-page um-narrow">
      <div className="pm-page-head">
        <div className="um-identity">
          <Avatar size="lg" shape="circle" name={displayName || account.username} title="" />
          <div className="um-head-text">
            <h1>{account.username}</h1>
            <div className="pm-head-badges">
              <StatusBadge tone={account.enabled ? 'success' : 'danger'} dot>
                {account.enabled ? STATUS_TEXT.active : STATUS_TEXT.inactive}
              </StatusBadge>
              <StatusBadge tone={account.emailVerified ? 'info' : 'warning'}>
                {account.emailVerified ? i18n.t('users:text78') : i18n.t('users:text79')}
              </StatusBadge>
            </div>
          </div>
        </div>
        <LinkButton to="/user-management/users" variant="secondary">
          {i18n.t('users:text20')}
        </LinkButton>
      </div>

      {warning && <Alert tone="warn" title={warning} onClose={() => setWarning(null)} />}
      {error && <Alert tone="err" title={i18n.t('users:text26')}>{error}</Alert>}

      <Card aria-labelledby="um-profile-title">
        <CardHeader id="um-profile-title" title={i18n.t('users:text27')} />
        <CardBody>
          <form className="pm-form" noValidate onSubmit={saveProfile}>
            <Field label="Email" error={submitted && invalidEmail}>
              <Input required type="email" maxLength={255} disabled={!canWrite} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <div className="pm-form-grid">
              <Field label={i18n.t('users:text10')}>
                <Input maxLength={255} disabled={!canWrite} value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
              </Field>
              <Field label={i18n.t('users:text11')}>
                <Input maxLength={255} disabled={!canWrite} value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
              </Field>
            </div>
            {canWrite && (
              <div className="pm-form-actions">
                <Button type="submit" disabled={busy}>
                  {i18n.t('users:text80')}
                </Button>
              </div>
            )}
          </form>
        </CardBody>
      </Card>

      {canReadRoles && (
        <Card aria-labelledby="um-role-title">
          <CardHeader id="um-role-title" title={i18n.t('users:text12')} />
          <CardBody className="um-stack">
            <Field label={i18n.t('users:text81')} description={isSelf ? i18n.t('users:text82') : undefined}>
              <Select
                items={roleItems}
                value={role?.key ?? ''}
                disabled={!canAssign || busy || isSelf || roles.length === 0}
                onValueChange={(next) => {
                  if (next && next !== role?.key) void act(i18n.t('users:text83'), () => authz.assignRole(id, next));
                }}
              />
            </Field>
            {role && (
              <p className="hint">
                {i18n.t('users:text84')} <Link to={`/user-management/roles/${encodeURIComponent(role.key)}`}>{role.name}</Link>
              </p>
            )}
          </CardBody>
        </Card>
      )}

      {(canWrite || canReset || (canOffboard && account.enabled)) && (
        <Card aria-labelledby="um-account-title">
          <CardHeader id="um-account-title" title={i18n.t('users:text85')} />
          <CardBody className="um-actions-list">
            {canWrite && <div className="um-action">
              <p className="hint">
                {isSelf
                  ? i18n.t('users:text86')
                  : account.enabled
                    ? i18n.t('users:text87')
                    : i18n.t('users:text88')}
              </p>
              <Button variant={account.enabled ? 'danger' : 'secondary'} disabled={busy || isSelf} onClick={() => setPending('status')}>
                {account.enabled ? i18n.t('users:text89') : i18n.t('users:text90')}
              </Button>
            </div>}
            {canReset && <div className="um-action">
              <p className="hint">{i18n.t('users:resetHint')}</p>
              <Button variant="secondary" disabled={busy} onClick={() => setPending('reset')}>
                {i18n.t('users:resetPassword')}
              </Button>
            </div>}
            {canOffboard && account.enabled && <div className="um-action">
              <p className="hint">{isSelf ? i18n.t('workflows:offboard.selfHint') : i18n.t('workflows:offboard.hint')}</p>
              <Button variant="danger" disabled={busy || isSelf} onClick={() => setPending('offboard')}>
                {i18n.t('workflows:offboard.action')}
              </Button>
            </div>}
          </CardBody>
        </Card>
      )}

      {result && <TemporaryPasswordDialog password={result.temporaryPassword} sessionsRevoked={result.sessionsRevoked} onClose={() => setResult(null)} />}
      {pending === 'status' && (
        <ConfirmDialog
          title={account.enabled ? STATUS_TEXT.disableTitle(account.username) : STATUS_TEXT.enableTitle(account.username)}
          description={account.enabled ? STATUS_TEXT.disableText : STATUS_TEXT.enableText}
          confirmLabel={account.enabled ? STATUS_TEXT.disable : STATUS_TEXT.enable}
          danger={account.enabled}
          onConfirm={confirm}
          onCancel={() => setPending(null)}
        />
      )}
      {pending === 'reset' && (
        <ConfirmDialog
          title={i18n.t('users:resetPassword')}
          description={i18n.t('users:resetConfirm')}
          confirmLabel={i18n.t('users:resetPassword')}
          onConfirm={confirm}
          onCancel={() => setPending(null)}
        />
      )}
      {pending === 'offboard' && (
        <OffboardUserDialog
          user={account}
          onClose={() => setPending(null)}
          onStarted={() => void load()}
        />
      )}
    </div>
  );
}
