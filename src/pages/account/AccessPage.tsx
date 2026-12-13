import { nsLabels } from '../../i18n/format';
import i18n from '../../i18n';
import { useTranslation } from 'react-i18next';
import { Alert, Badge, Button, Card, CardBody, CardHeader, EmptyState, IconUser, SkeletonText } from '../../components/kit';
import { LinkButton } from '../../components/resource/LinkButton';
import { usePermissions } from '../../permissions/PermissionsProvider';
import './account.css';

const T = nsLabels('account', 'access');

/** [khu vực, [khoá quyền, tên, mô tả]] theo catalog của w-authorization. */
const AREAS: Array<[number, string[]]> = [
  [0, ['projects:create', 'projects:read-all', 'projects:manage-all', 'projects:delete', 'types:manage']],
  [1, ['timesheets:read-all', 'approvals:decide', 'approvals:read-all']],
  [2, ['users:read', 'users:write', 'users:reset-password', 'roles:read', 'roles:write', 'roles:assign', 'permissions:read']],
  [3, ['activities:read', 'activities:read-all', 'dlq:manage']],
];

export function AccessPage() {
  useTranslation('account');
  const { status, role, permissions, refresh } = usePermissions();
  const known = new Set(AREAS.flatMap(([, keys]) => keys));
  // Quyền mới chưa có nhãn vẫn hiện (bằng khoá) thay vì biến mất.
  const unknown = [...permissions].filter((key) => !known.has(key)).sort();
  const perm = (key: string): [string, string, string] => {
    const id = key.replace(':', '_');
    return [key, i18n.t(`account:access.perm.${id}.name`), i18n.t(`account:access.perm.${id}.desc`)];
  };
  const areas = [
    ...AREAS.map(([index, keys]) => [i18n.t(`account:access.area${index}`), keys.map(perm)] as const),
    [T.other, unknown.map((key): [string, string, string] => [key, key, ''])] as const,
  ]
    .map(([area, rows]) => [area, rows.filter(([key]) => permissions.has(key))] as const)
    .filter(([, rows]) => rows.length > 0);

  return (
    <div className="pm-page acc-page">
      <div className="pm-page-head">
        <div>
          <h1>{T.title}</h1>
          <p className="hint">{T.intro}</p>
        </div>
        <LinkButton to="/me/profile" variant="secondary">{T.editProfile}</LinkButton>
      </div>

      {(status === 'idle' || status === 'loading') && <SkeletonText lines={5} label={T.loading} />}
      {status === 'error' && (
        <Alert tone="err" title={T.loadError} action={<Button variant="secondary" size="sm" onClick={refresh}>{T.retry}</Button>} />
      )}
      {status === 'ready' && (
        <>
          <Card>
            <CardBody className="acc-role">
              <span className="hint">{T.role}</span>
              <strong>{role?.name ?? T.noRole}</strong>
              <Badge tone="neutral">{i18n.t('account:access.count', { count: permissions.size })}</Badge>
            </CardBody>
          </Card>
          {areas.length === 0 ? (
            <Card>
              <EmptyState icon={<IconUser />} title={T.emptyTitle}>{T.emptyText}</EmptyState>
            </Card>
          ) : (
            areas.map(([area, rows]) => (
              <Card key={area} aria-label={area}>
                <CardHeader title={area} />
                <ul className="acc-list">
                  {rows.map(([key, name, description]) => (
                    <li key={key}>
                      <strong>{name}</strong>
                      {description && <span className="hint">{description}</span>}
                    </li>
                  ))}
                </ul>
              </Card>
            ))
          )}
        </>
      )}
    </div>
  );
}
