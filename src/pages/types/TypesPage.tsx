import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ExportButton } from '../../components/resource/ExportButton';
import { ApiError } from '../../api/apiClient';
import { errorMessage } from '../../api/errorMessage';
import { TYPE_COLORS, TYPE_ICONS, typesApi, type CatalogType, type TypeIcon, type TypeKind } from '../../api/typesApi';
import { Alert } from '../../components/kit/Alert';
import type { Tone } from '../../components/kit/Badge';
import { Button } from '../../components/kit/Button';
import { Card } from '../../components/kit/Card';
import { DataTable } from '../../components/kit/DataTable';
import { Field, Input, Textarea } from '../../components/kit/Field';
import { Dialog, useToast } from '../../components/kit/Overlays';
import { IconPlus } from '../../components/kit/icons';
import { StatusBadge } from '../../components/resource/StatusBadge';
import { TypeBadge, typeIcon } from '../../components/resource/TypeBadge';
import { useLoad } from '../../hooks/useLoad';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { ConfirmDialog } from '../user-management/ConfirmDialog';
import '../resource/project/resource-pages.css';
import './types.css';
import { FieldManager } from './FieldManager';

const KIND_TEXT = {
  project: { title: 'projectTitle', noun: 'projectNoun', hint: 'projectHint' },
  task: { title: 'taskTitle', noun: 'taskNoun', hint: 'taskHint' },
};

const COLOR_LABEL: Record<Tone, string> = {
  brand: 'blue', ok: 'green', warn: 'yellow', err: 'red', neutral: 'gray', violet: 'purple',
};

const ICON_LABEL: Record<TypeIcon, string> = {
  folder: 'folder', 'check-square': 'checkbox', clock: 'clock', clipboard: 'clipboard', stamp: 'stamp',
  activity: 'activity', users: 'users', calendar: 'calendar', send: 'send', pencil: 'pencil', info: 'info',
  alert: 'alert',
};

const CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,19}$/;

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
  const [managingFields, setManagingFields] = useState<CatalogType | null>(null);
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
      <div className="pm-page-head">
        <div>
          <h1>{text.title}</h1>
          <p className="hint">{text.hint}</p>
        </div>
        <Button onClick={() => setEditing('new')}>
          <IconPlus aria-hidden="true" />
          {t('addType')}
        </Button>
      </div>

      {actionError && (
        <Alert tone="err" onClose={() => setActionError(null)}>
          {actionError}
        </Alert>
      )}

      <Card>
        <ExportButton type={kind === 'project' ? 'project-types' : 'task-types'} />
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
                    {kind === 'task' && <Button variant="secondary" size="sm" aria-label={t('fieldsNamed', { name: type.name })} onClick={() => setManagingFields(type)}>{t('fieldsManage')}</Button>}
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
        <TypeDialog
          kind={kind}
          type={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onConflict={reload}
          onSaved={() => {
            setEditing(null);
            toast({ title: t('saved'), tone: 'ok' });
            reload();
          }}
        />
      )}

      {managingFields && <FieldManager initialType={managingFields} onClose={() => setManagingFields(null)} onChange={reload} />}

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

function TypeDialog({
  kind,
  type,
  onClose,
  onSaved,
  onConflict,
}: {
  kind: TypeKind;
  type: CatalogType | null;
  onClose: () => void;
  onSaved: () => void;
  onConflict: () => void;
}) {
  const { t } = useTranslation('types');
  const { api } = usePermissions();
  const [form, setForm] = useState({
    code: type?.code ?? '',
    name: type?.name ?? '',
    description: type?.description ?? '',
    color: type?.color ?? ('brand' as Tone),
    icon: type?.icon ?? ((kind === 'project' ? 'folder' : 'check-square') as TypeIcon),
  });
  const [submitted, setSubmitted] = useState(false);
  const [takenCode, setTakenCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const code = form.code.trim().toUpperCase();
  const name = form.name.trim();
  const codeError = type
    ? undefined
    : takenCode === code
      ? t('codeTaken')
      : submitted && !CODE_PATTERN.test(code)
        ? t('codeInvalid')
        : undefined;
  const nameError = submitted && !name ? t('nameRequired') : undefined;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (!name || (!type && !CODE_PATTERN.test(code))) return;
    setBusy(true);
    const description = form.description.trim();
    const fields = { name, color: form.color, icon: form.icon };
    try {
      const catalog = typesApi(api, kind);
      if (type) await catalog.update(type.id, { ...fields, description, version: type.version });
      else await catalog.create({ code, ...fields, ...(description && { description }) });
      onSaved();
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'TYPE_CODE_TAKEN') setTakenCode(code);
      else setError(errorMessage(failure));
      if (failure instanceof ApiError && failure.code === 'CONCURRENT_UPDATE') onConflict();
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(type ? 'editNoun' : 'addNoun', { noun: t(KIND_TEXT[kind].noun) })}
    >
      <form noValidate className="pm-dialog-form" aria-label={t(KIND_TEXT[kind].title)} onSubmit={(e) => void submit(e)}>
        {error && <Alert tone="err">{error}</Alert>}
        <Field label={t('codeRequired')} description={t('codeHelp')} error={codeError}>
          <Input
            required
            maxLength={20}
            autoComplete="off"
            disabled={Boolean(type)}
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
          />
        </Field>
        <Field label={t('nameRequiredLabel')} error={nameError}>
          <Input required maxLength={50} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label={t('description')}>
          <Textarea
            rows={2}
            maxLength={500}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </Field>

        <fieldset className="pm-type-picker">
          <legend>{t('color')}</legend>
          {TYPE_COLORS.map((color) => (
            <label key={color}>
              <input type="radio" name="color" checked={form.color === color} onChange={() => setForm({ ...form, color })} />
              <span className={`pm-type-swatch dtx-tone-${color}`} aria-hidden="true" />
              {t(COLOR_LABEL[color])}
            </label>
          ))}
        </fieldset>

        <fieldset className="pm-type-picker">
          <legend>{t('icon')}</legend>
          {TYPE_ICONS.map((icon) => (
            <label key={icon}>
              <input type="radio" name="icon" checked={form.icon === icon} onChange={() => setForm({ ...form, icon })} />
              {typeIcon(icon)}
              {t(ICON_LABEL[icon])}
            </label>
          ))}
        </fieldset>

        <p className="pm-type-preview">
          {t('preview')} <TypeBadge type={{ name: name || t('typeName'), color: form.color, icon: form.icon }} />
        </p>

        <div className="dtx-dialog__foot">
          <Button variant="secondary" onClick={onClose}>
            {t('close')}
          </Button>
          <Button type="submit" disabled={busy}>
            {t(busy ? 'saving' : 'save')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
