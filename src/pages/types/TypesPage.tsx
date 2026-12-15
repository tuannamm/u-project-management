import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ExportButton } from '../../components/resource/ExportButton';
import { errorMessage } from '../../api/errorMessage';
import { typesApi, type CatalogType, type TypeKind } from '../../api/typesApi';
import { Alert } from '../../components/kit/Alert';
import { Button } from '../../components/kit/Button';
import { Card } from '../../components/kit/Card';
import { DataTable } from '../../components/kit/DataTable';
import { useToast } from '../../components/kit/Overlays';
import { IconPlus } from '../../components/kit/icons';
import { StatusBadge } from '../../components/resource/StatusBadge';
import { TypeBadge } from '../../components/resource/TypeBadge';
import { useLoad } from '../../hooks/useLoad';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { ConfirmDialog } from '../user-management/ConfirmDialog';
import '../resource/project/resource-pages.css';
import './types.css';
import { TypeDrawer } from './TypeDrawer';

const KIND_TEXT = {
  project: { title: 'projectTitle', noun: 'projectNoun', hint: 'projectHint' },
  task: { title: 'taskTitle', noun: 'taskNoun', hint: 'taskHint' },
};

/** Quản trị danh mục loại (types:manage). Không có xoá: chỉ ngừng dùng / dùng lại. */
export function TypesPage({ kind }: { kind: TypeKind }) {
  const { t, i18n } = useTranslation('types');
  const { api } = usePermissions();
  const toast = useToast();
  const catalog = useMemo(() => typesApi(api, kind), [api, kind]);
  const load = useCallback(() => catalog.list(), [catalog]);
  const { data, error, loading, reload } = useLoad(load);
  const [editing, setEditing] = useState<CatalogType | 'new' | null>(null);
  const [toggling, setToggling] = useState<CatalogType | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const text = { title: t(KIND_TEXT[kind].title), noun: t(KIND_TEXT[kind].noun), hint: t(KIND_TEXT[kind].hint) };

  const rows = useMemo(
    () =>
      [...(data?.items ?? [])].sort(
        (a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, i18n.language),
      ),
    [data, i18n.language],
  );

  async function toggle(type: CatalogType) {
    setToggling(null);
    setActionError(null);
    try {
      await catalog.setActive(type.id, !type.active, type.version);
      toast({ title: t(type.active ? 'deactivated' : 'reactivated'), tone: 'ok' });
    } catch (failure) {
      setActionError(errorMessage(failure));
    }
    // Tải lại cả khi lỗi: xung đột phiên bản cần bản mới.
    reload();
  }

  return (
    <div className="pm-page">
      <div className="pm-page-head pm-types-head">
        <div>
          <h2>{text.title}</h2>
          <p className="hint">{text.hint}</p>
        </div>
        <div className="actions pm-types-actions">
          <Button onClick={() => setEditing('new')}>
            <IconPlus aria-hidden="true" />
            {t('addType')}
          </Button>
          <ExportButton align="end" type={kind === 'project' ? 'project-types' : 'task-types'} />
        </div>
      </div>

      {actionError && (
        <Alert tone="err" onClose={() => setActionError(null)}>
          {actionError}
        </Alert>
      )}

      <Card>
        {error ? (
          <div className="pm-alert-wrap">
            <Alert
              tone="err"
              title={t('loadError', { noun: text.noun })}
              action={
                <Button variant="secondary" size="sm" onClick={reload}>
                  {t('retry')}
                </Button>
              }
            >
              {error}
            </Alert>
          </div>
        ) : (
          <DataTable
            caption={t('list', { noun: text.noun })}
            loading={loading && !data}
            rows={rows}
            rowKey={(type) => type.id}
            empty={t('empty', { noun: text.noun })}
            columns={[
              {
                key: 'name',
                header: t('name'),
                render: (type) => <TypeBadge type={type.active ? type : { ...type, color: 'neutral' }} />,
              },
              {
                key: 'code',
                header: t('code'),
                render: (type) => <span className={type.active ? 'dtx-id' : 'dtx-id pm-type-off'}>{type.code}</span>,
              },
              {
                key: 'description',
                header: t('description'),
                render: (type) => <span className={type.active ? undefined : 'pm-type-off'}>{type.description || '—'}</span>,
              },
              {
                key: 'status',
                header: t('status'),
                render: (type) => (
                  <StatusBadge tone={type.active ? 'success' : 'neutral'}>
                    {t(type.active ? 'active' : 'inactive')}
                  </StatusBadge>
                ),
              },
              {
                key: 'actions',
                header: t('actions'),
                render: (type) => (
                  <div className="actions">
                    <Button variant="secondary" size="sm" aria-label={t('editNamed', { name: type.name })} onClick={() => setEditing(type)}>
                      {t('edit')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={t('actionNamed', { action: t(type.active ? 'deactivate' : 'reactivate'), name: type.name })}
                      onClick={() => setToggling(type)}
                    >
                      {t(type.active ? 'deactivate' : 'reactivate')}
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        )}
      </Card>

      {editing && (
        <TypeDrawer
          kind={kind}
          type={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onChanged={reload}
          onSaved={() => {
            setEditing(null);
            toast({ title: t('saved'), tone: 'ok' });
            reload();
          }}
        />
      )}


      {toggling && (
        <ConfirmDialog
          title={t('confirmTitle', { action: t(toggling.active ? 'deactivate' : 'reactivate'), name: toggling.name })}
          description={
            t(toggling.active ? 'deactivateHelp' : 'reactivateHelp')
          }
          confirmLabel={t(toggling.active ? 'deactivate' : 'reactivate')}
          onConfirm={() => void toggle(toggling)}
          onCancel={() => setToggling(null)}
        />
      )}
    </div>
  );
}
