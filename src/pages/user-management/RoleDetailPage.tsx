import i18n from '../../i18n';
import { useTranslation } from 'react-i18next';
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
import { useBreadcrumbs } from '../../components/layout/breadcrumbs';
import { Alert } from '../../components/kit/Alert';
import { Button } from '../../components/kit/Button';
import { Card, CardBody, CardHeader } from '../../components/kit/Card';
import { DataTable } from '../../components/kit/DataTable';
import { ExportButton } from '../../components/resource/ExportButton';
import { Field, Input } from '../../components/kit/Field';
import { useToast } from '../../components/kit/Overlays';
import { Pagination } from '../../components/kit/Pagination';
import { SkeletonText } from '../../components/kit/Skeleton';
import { shortTime } from '../../components/kit/time';
import { LinkButton } from '../../components/resource/LinkButton';
import { StatusBadge } from '../../components/resource/StatusBadge';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { ConfirmDialog } from './ConfirmDialog';
import { KIND_LABEL, KIND_TONE } from './RolesPage';
import { roleNameError } from './validation';
import '../resource/project/resource-pages.css';
import './user-management.css';

const USERS_PAGE_SIZE = 10;

/** Chi tiết vai trò: thông tin, ma trận permission (Lưu/Huỷ), user của role, xoá role custom. */
export function RoleDetailPage() {
  useTranslation('users');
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
  const [submitted, setSubmitted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useBreadcrumbs(
    role
      ? [
          { label: i18n.t('users:text18'), to: '/user-management' },
          { label: i18n.t('users:text12'), to: '/user-management/roles' },
          { label: role.name },
        ]
      : null,
  );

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
    try {
      await action();
      toast({ title: success, tone: 'ok' });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  if (loadError)
    return (
      <div className="pm-page">
        <Alert
          tone="err"
          title={i18n.t('users:text19')}
          action={
            <div className="pm-alert-inline-actions">
              <Button variant="secondary" size="sm" onClick={() => void load()}>
                {i18n.t('users:text6')}
              </Button>
              <LinkButton to="/user-management/roles" variant="ghost" size="sm">
                {i18n.t('users:text20')}
              </LinkButton>
            </div>
          }
        >
          {loadError}
        </Alert>
      </div>
    );
  if (!role) return <SkeletonText lines={5} label={i18n.t('users:text21')} />;

  const isSystem = role.kind === 'system';
  const editable = canWrite && !isSystem;
  const { toAdd, toRemove } = diffPermissions(role.permissionKeys, selected);
  const changes = toAdd.length + toRemove.length;
  const canDelete = editable && role.kind === 'custom';
  const inUse = role.userCount > 0;

  function saveInfo(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (roleNameError(info.name)) return;
    const description = info.description.trim();
    void act(i18n.t('users:text22'), async () => {
      adopt(await authz.updateRole(key, { name: info.name.trim(), description }));
    });
  }

  /** UI2: gửi phần thêm và phần bớt (mỗi bên một mảng); gọi tuần tự, lỗi giữa chừng thì tải lại để phản ánh đúng server. */
  function savePermissions() {
    void act(i18n.t('users:text23'), async () => {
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
    setConfirming(false);
    setBusy(true);
    setError(null);
    authz
      .deleteRole(key)
      .then(() => {
        toast({ title: i18n.t('users:text24'), tone: 'ok' });
        navigate('/user-management/roles', { replace: true });
      })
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
    <div className="pm-page">
      <div className="pm-page-head">
        <div className="um-head-text">
          <h1>{role.name}</h1>
          <div className="pm-meta-strip">
            <code className="um-key">{role.key}</code>
            <StatusBadge tone={KIND_TONE[role.kind]}>{KIND_LABEL[role.kind]}</StatusBadge>
            <span>{i18n.t('users:roleUserCount', { count: role.userCount })}</span>
          </div>
        </div>
        <LinkButton to="/user-management/roles" variant="secondary">
          {i18n.t('users:text20')}
        </LinkButton>
      </div>
      {error && <Alert tone="err" title={i18n.t('users:text26')}>{error}</Alert>}

      <Card aria-labelledby="um-role-info">
        <CardHeader id="um-role-info" title={i18n.t('users:text27')} />
        <CardBody>
          <form className="pm-form" noValidate onSubmit={saveInfo}>
            <Field label={i18n.t('users:text28')} error={submitted && roleNameError(info.name)} description={isSystem ? i18n.t('users:text29') : undefined}>
              <Input required maxLength={100} disabled={!editable} value={info.name} onChange={(e) => setInfo({ ...info, name: e.target.value })} />
            </Field>
            <Field label={i18n.t('users:text30')}>
              <Input maxLength={255} disabled={!editable} value={info.description} onChange={(e) => setInfo({ ...info, description: e.target.value })} />
            </Field>
            {editable && (
              <div className="pm-form-actions">
                <Button type="submit" disabled={busy}>{i18n.t('users:text31')}</Button>
              </div>
            )}
          </form>
        </CardBody>
      </Card>

      <Card aria-labelledby="um-role-permissions">
        <CardHeader id="um-role-permissions" title={i18n.t('users:text32')}
          action={<ExportButton size="sm" align="end" type="permissions" permission="permissions:read" />}
        />
        <CardBody>
          {isSystem ? (
            <>
              <p><strong>{i18n.t('users:text33')}</strong></p>
              <p className="hint">{i18n.t('users:text34')}</p>
            </>
          ) : (
            <>
              {matrix.length === 0 && <p className="hint">{i18n.t('users:text35')}</p>}
              <div className="um-groups">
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
                          <span className="um-key">
                            <code className="um-key">{permission.key}</code>
                            {permission.description && <small>{permission.description}</small>}
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>
              {editable && canReadPermissions && (
                <div className="um-save-bar">
                  <span className="hint" role="status">
                    {changes === 0 ? i18n.t('users:text36') : i18n.t('users:unsavedChanges', { count: changes, added: toAdd.length, removed: toRemove.length })}
                  </span>
                  <div className="actions">
                    <Button variant="secondary" disabled={busy || changes === 0} onClick={() => setSelected(new Set(role.permissionKeys))}>{i18n.t('users:text37')}</Button>
                    <Button disabled={busy || changes === 0} onClick={savePermissions}>{i18n.t('users:text38')}</Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardBody>
      </Card>

      <RoleUsers roleKey={key} userCount={role.userCount} canReadUsers={canReadUsers} authz={authz} identity={identity} />

      {canDelete && (
        <Card aria-labelledby="um-role-delete">
          <CardHeader id="um-role-delete" title={i18n.t('users:text39')} />
          <CardBody className="um-action">
            <p className="hint">
              {inUse
                ? i18n.t('users:deleteBlocked', { count: role.userCount })
                : i18n.t('users:text40')}
            </p>
            <Button variant="danger" disabled={busy || inUse} onClick={() => setConfirming(true)}>{i18n.t('users:text41')}</Button>
          </CardBody>
        </Card>
      )}

      {confirming && (
        <ConfirmDialog
          title={i18n.t('users:deleteRoleTitle', { name: role.name })}
          description={i18n.t('users:text42')}
          confirmLabel={i18n.t('users:text43')}
          danger
          onConfirm={remove}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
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
  useTranslation('users');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<RoleUserPage | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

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
  }, [authz, identity, roleKey, page, canReadUsers, userCount, attempt]);

  return (
    <Card aria-labelledby="um-role-users">
      <CardHeader id="um-role-users" title={i18n.t('users:text44')}
        action={<ExportButton size="sm" align="end" type="role-users" params={{ key: roleKey }} permission="roles:read" />}
      />
      {error ? (
        <div className="pm-alert-wrap">
          <Alert
            tone="err"
            title={i18n.t('users:text45')}
            action={
              <Button variant="secondary" size="sm" onClick={() => setAttempt((value) => value + 1)}>
                {i18n.t('users:text6')}
              </Button>
            }
          >
            {error}
          </Alert>
        </div>
      ) : (
        <DataTable
          caption={i18n.t('users:text46')}
          loading={!data}
          loadingRows={3}
          rows={data?.items ?? []}
          rowKey={(item) => item.userId}
          empty={i18n.t('users:text47')}
          columns={[
            {
              key: 'user',
              header: i18n.t('users:text48'),
              render: (item) =>
                canReadUsers ? (
                  <Link to={`/user-management/users/${encodeURIComponent(item.userId)}`}>{names[item.userId] ?? item.userId}</Link>
                ) : (
                  <code className="um-key">{item.userId}</code>
                ),
            },
            { key: 'assignedAt', header: i18n.t('users:text49'), render: (item) => <span className="dtx-num">{shortTime(item.assignedAt)}</span> },
          ]}
        />
      )}
      {!error && data && data.total > data.limit && (
        <div className="pm-card-foot">
          <Pagination page={data.page} total={data.total} pageSize={data.limit} itemLabel={i18n.t('users:text25')} onPageChange={setPage} />
        </div>
      )}
    </Card>
  );
}
