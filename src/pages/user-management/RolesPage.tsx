import i18n from '../../i18n';
import { useTranslation } from 'react-i18next';
import { ExportButton } from '../../components/resource/ExportButton';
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

export const KIND_LABEL: Record<RoleKind, string> = {
  get system() { return i18n.t('users:text50'); },
  get default() { return i18n.t('users:text14'); },
  get custom() { return i18n.t('users:text51'); },
};
export const KIND_TONE = { system: 'info', default: 'success', custom: 'neutral' } as const;

const kindOptions = () => [
  { value: '', label: i18n.t('users:text52') },
  ...(Object.keys(KIND_LABEL) as RoleKind[]).map((value) => ({ value, label: KIND_LABEL[value] })),
];

/** Danh sách vai trò (lọc tại chỗ) + hộp thoại tạo role custom (roles:write, mở bằng `?create=1`). */
export function RolesPage() {
  useTranslation('users');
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
      <div className="pm-toolbar um-list-toolbar" role="search">
        <div className="pm-toolbar__search">
          <IconSearch aria-hidden="true" />
          <Input aria-label={i18n.t('users:text53')} placeholder={i18n.t('users:text54')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="pm-toolbar__select">
          <Select aria-label={i18n.t('users:text55')} items={kindOptions()} value={kind} onValueChange={(next) => setKind(next ?? '')} />
        </div>
        {filtering && (
          <div className="pm-toolbar__actions">
            <Button variant="ghost" onClick={clearFilters}>
              {i18n.t('users:text56')}
            </Button>
          </div>
        )}
        <ExportButton align="end" type="roles" permission="roles:read" />
      </div>

      {error && (
        <div className="pm-alert-wrap">
          <Alert
            tone="err"
            title={i18n.t('users:text57')}
            action={
              <Button variant="secondary" size="sm" onClick={reload}>
                {i18n.t('users:text6')}
              </Button>
            }
          >
            {error}
          </Alert>
        </div>
      )}

      {!error && (
        <DataTable
          caption={i18n.t('users:text58')}
          loading={loading && !data}
          rows={rows}
          rowKey={(role) => role.key}
          empty={
            filtering ? (
              <EmptyState
                icon={<IconSearch />}
                title={i18n.t('users:text59')}
                action={
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    {i18n.t('users:text60')}
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={<IconUser />}
                title={i18n.t('users:text61')}
                action={canWrite ? <LinkButton to="/user-management/roles?create=1" size="sm">{i18n.t('users:text62')}</LinkButton> : undefined}
              />
            )
          }
          columns={[
            {
              key: 'name',
              header: i18n.t('users:text12'),
              render: (role: Role) => <Link to={`/user-management/roles/${encodeURIComponent(role.key)}`}>{role.name}</Link>,
            },
            { key: 'key', header: i18n.t('users:text63'), render: (role) => <code className="um-key">{role.key}</code> },
            { key: 'kind', header: i18n.t('users:text64'), render: (role) => <StatusBadge tone={KIND_TONE[role.kind]}>{KIND_LABEL[role.kind]}</StatusBadge> },
            { key: 'permissions', header: i18n.t('users:text65'), render: (role) => (role.kind === 'system' ? i18n.t('users:text33') : role.permissionKeys.length) },
            { key: 'users', header: i18n.t('users:text48'), align: 'right', render: (role) => <span className="dtx-num">{role.userCount}</span> },
          ]}
        />
      )}

      {creating && <CreateRoleDialog authz={authz} onClose={closeCreate} />}
    </Card>
  );
}

function CreateRoleDialog({ authz, onClose }: { authz: ReturnType<typeof authorizationApi>; onClose: () => void }) {
  useTranslation('users');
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
      toast({ title: i18n.t('users:text66'), tone: 'ok' });
      navigate(`/user-management/roles/${encodeURIComponent(created.key)}`);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'ROLE_CONFLICT') setKeyTaken({ key: form.key.trim(), message: errorMessage(failure) });
      else setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={i18n.t('users:text67')} description={i18n.t('users:text68')}>
      <form className="pm-dialog-form" noValidate onSubmit={(event) => void create(event)}>
        {error && <Alert tone="err">{error}</Alert>}
        <Field label={i18n.t('users:text69')} description={i18n.t('users:text70')} error={conflict ?? (submitted && keyError)}>
          <Input required maxLength={50} placeholder="vd. editor" autoComplete="off" value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} />
        </Field>
        <Field label={i18n.t('users:text28')} error={submitted && nameError}>
          <Input required maxLength={100} placeholder={i18n.t('users:text71')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label={i18n.t('users:text30')}>
          <Input maxLength={255} placeholder={i18n.t('users:text72')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <div className="dtx-dialog__foot">
          <Button variant="secondary" onClick={onClose}>
            {i18n.t('users:text73')}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? i18n.t('users:text15') : i18n.t('users:text74')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
