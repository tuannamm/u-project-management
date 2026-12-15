import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../api/apiClient';
import { errorMessage } from '../../api/errorMessage';
import { TYPE_COLORS, TYPE_ICONS, typesApi, type CatalogType, type FieldDefinition, type TypeIcon, type TypeKind } from '../../api/typesApi';
import { Alert } from '../../components/kit/Alert';
import type { Tone } from '../../components/kit/Badge';
import { Button } from '../../components/kit/Button';
import { Field, Input, Textarea } from '../../components/kit/Field';
import { IconPlus } from '../../components/kit/icons';
import { Drawer } from '../../components/kit/Overlays';
import { TypeBadge, typeIcon } from '../../components/resource/TypeBadge';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { ConfirmDialog } from '../user-management/ConfirmDialog';
import { FieldEditor } from './FieldEditor';

export const COLOR_LABEL: Record<Tone, string> = {
  brand: 'blue', ok: 'green', warn: 'yellow', err: 'red', neutral: 'gray', violet: 'purple',
};
export const ICON_LABEL: Record<TypeIcon, string> = {
  folder: 'folder', 'check-square': 'checkbox', clock: 'clock', clipboard: 'clipboard', stamp: 'stamp',
  activity: 'activity', users: 'users', calendar: 'calendar', send: 'send', pencil: 'pencil', info: 'info', alert: 'alert',
};
const CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,19}$/;
const MAX_FIELDS = 50;

/** `saved`: exists on the server (key/type locked, never deleted, only deactivated). `dirty`: has unsent edits. */
interface Row { def: FieldDefinition; saved: boolean; dirty: boolean }

/**
 * Create / edit a type in one right-hand drawer. The API cannot create a type with fields, so Save runs
 * type → new fields → changed fields → reorder, keeping the latest version; a failure leaves the drawer open in edit mode.
 */
export function TypeDrawer({ kind, type: initial, onClose, onSaved, onChanged }: {
  kind: TypeKind; type: CatalogType | null; onClose: () => void; onSaved: () => void; onChanged: () => void;
}) {
  const { t } = useTranslation('types');
  const { api } = usePermissions();
  const [type, setType] = useState(initial);
  const [form, setForm] = useState({
    code: initial?.code ?? '', name: initial?.name ?? '', description: initial?.description ?? '',
    color: initial?.color ?? ('brand' as Tone), icon: initial?.icon ?? ((kind === 'project' ? 'folder' : 'check-square') as TypeIcon),
  });
  const [rows, setRows] = useState<Row[]>(() =>
    (initial?.fields ?? []).slice().sort((a, b) => a.order - b.order).map((def) => ({ def, saved: true, dirty: false })));
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [takenCode, setTakenCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const doneBasics = useRef<string | null>(null); // basics last accepted by the server; the type step is skipped while unchanged
  const [confirm, setConfirm] = useState<'close' | 'back' | null>(null);
  const initialJson = useRef(JSON.stringify([form, rows]));
  const fieldDirty = useRef(false);
  const typeDirty = JSON.stringify([form, rows]) !== initialJson.current;
  const requestClose = () => (typeDirty || (editing !== null && fieldDirty.current) ? setConfirm('close') : onClose());
  const requestBack = () => (fieldDirty.current ? setConfirm('back') : setEditing(null));

  const code = form.code.trim().toUpperCase();
  const name = form.name.trim();
  const codeError = type ? undefined : takenCode === code ? t('codeTaken') : submitted && !CODE_PATTERN.test(code) ? t('codeInvalid') : undefined;
  const nameError = submitted && !name ? t('nameRequired') : undefined;
  const hasFields = kind === 'task';

  const setRow = (index: number, patch: Partial<Row>) => setRows((all) => all.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  function move(index: number, direction: number) {
    setRows((all) => {
      const next = all.slice();
      [next[index], next[index + direction]] = [next[index + direction], next[index]];
      return next;
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (!name || (!type && !CODE_PATTERN.test(code))) return;
    setBusy(true);
    const catalog = typesApi(api, kind);
    const description = form.description.trim();
    const base = { name, color: form.color, icon: form.icon };
    let latest = type;
    let step = '';
    try {
      const basics = JSON.stringify({ ...base, description });
      if (!type || basics !== doneBasics.current) {
        latest = type
          ? await catalog.update(type.id, { ...base, description, version: type.version })
          : await catalog.create({ code, ...base, ...(description && { description }) });
        doneBasics.current = basics;
        setType(latest);
      }
      if (!latest) return;
      if (hasFields) {
        for (const row of rows.filter((r) => !r.saved)) {
          step = row.def.label;
          const { order: _order, ...input } = row.def;
          latest = await catalog.addField(latest.id, input, latest.version);
          setRows((all) => all.map((r) => (r.def.key === row.def.key ? { ...r, saved: true, dirty: false } : r)));
        }
        for (const row of rows.filter((r) => r.saved && r.dirty)) {
          step = row.def.label;
          const { key, type: _type, order: _order, ...patch } = row.def;
          latest = await catalog.updateField(latest.id, key, patch, latest.version);
          setRows((all) => all.map((r) => (r.def.key === key ? { ...r, dirty: false } : r)));
        }
        const server = latest.fields?.slice().sort((a, b) => a.order - b.order).map((f) => f.key);
        const wanted = rows.map((r) => r.def.key);
        if (server && wanted.length > 1 && server.join() !== wanted.join()) {
          step = t('stepReorder');
          latest = await catalog.reorderFields(latest.id, wanted, latest.version);
        }
      }
      setType(latest);
      onSaved();
    } catch (failure) {
      const created = !type && latest;
      const message = errorMessage(failure);
      const isConflict = failure instanceof ApiError && ['CONCURRENT_UPDATE', 'SCHEMA_VERSION_CONFLICT'].includes(failure.code ?? '');
      if (latest) setType(latest);
      if (failure instanceof ApiError && failure.code === 'TYPE_CODE_TAKEN') setTakenCode(code);
      else if (isConflict) setError(t('conflictChanged'));
      else if (created) setError(t('partialFailure', { name: created.name, step: step || t('stepType'), error: message }));
      else setError(step ? t('stepFailed', { step, error: message }) : message);
      if (latest) {
        onChanged();
        // The failed call may still have committed (lost response): re-read the server before any retry.
        try {
          const fresh = (await catalog.list()).items.find((item) => item.id === latest!.id);
          if (fresh) {
            setType(fresh);
            if (isConflict) setConflict(true);
            else {
              const onServer = new Set((fresh.fields ?? []).map((f) => f.key));
              setRows((all) => all.map((r) => (!r.saved && onServer.has(r.def.key) ? { ...r, saved: true, dirty: false } : r)));
            }
          } else if (isConflict) setConflict(true);
        } catch { if (isConflict) setConflict(true); }
      }
      setBusy(false);
    }
  }

  /** After a conflict: take the type and its fields from the server; only new unsaved fields (unknown keys) survive. */
  async function reloadLatest() {
    if (!type) return;
    setBusy(true);
    try {
      const fresh = (await typesApi(api, kind).list()).items.find((item) => item.id === type.id);
      if (!fresh) { setError(t('conflictGone')); return; }
      const server: Row[] = (fresh.fields ?? []).slice().sort((a, b) => a.order - b.order).map((def) => ({ def, saved: true, dirty: false }));
      const keys = new Set(server.map((r) => r.def.key));
      const next = { ...form, name: fresh.name, description: fresh.description ?? '', color: fresh.color, icon: fresh.icon };
      setType(fresh);
      setForm(next);
      setRows([...server, ...rows.filter((r) => !r.saved && !keys.has(r.def.key))]);
      initialJson.current = JSON.stringify([next, server]);
      doneBasics.current = JSON.stringify({ name: next.name, color: next.color, icon: next.icon, description: next.description });
      setConflict(false);
      setError(null);
      onChanged();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  const editor = editing === null ? null : editing === 'new' ? null : rows[editing];
  const title = editing !== null ? t(editing === 'new' ? 'fieldAdd' : 'fieldEdit') : t(type ? 'editNoun' : 'addNoun', { noun: t(kind === 'project' ? 'projectNoun' : 'taskNoun') });

  return (
    <Drawer
      open
      size="lg"
      className="pm-type-drawer"
      onOpenChange={(open) => !open && requestClose()}
      title={title}
      description={editing !== null ? t('fieldEditorHint', { name: name || t('typeName') }) : t(type ? 'editHint' : 'createHint')}
      footer={editing !== null ? undefined : (
        <>
          <Button variant="secondary" onClick={requestClose}>{t('cancel')}</Button>
          <Button type="submit" form="pm-type-form" disabled={busy || conflict}>{t(busy ? 'saving' : 'save')}</Button>
        </>
      )}
    >
      {editing !== null ? (
        <FieldEditor
          field={editor?.def ?? null}
          saved={Boolean(editor?.saved)}
          takenKeys={rows.filter((_, i) => i !== editing).map((r) => r.def.key)}
          onCancel={requestBack}
          dirtyRef={fieldDirty}
          onDone={(def) => {
            if (editing === 'new') setRows([...rows, { def, saved: false, dirty: false }]);
            else setRow(editing, { def, dirty: true });
            setEditing(null);
          }}
        />
      ) : (
        <form noValidate id="pm-type-form" className="pm-type-form" aria-label={t(kind === 'project' ? 'projectTitle' : 'taskTitle')} onSubmit={(e) => void submit(e)}>
          {error && (
            <Alert tone="err" action={conflict ? <Button variant="secondary" size="sm" disabled={busy} onClick={() => void reloadLatest()}>{t('reloadLatest')}</Button> : undefined}>{error}</Alert>
          )}

          <section className="pm-type-section">
            <h3>{t('sectionBasics')}</h3>
            <Field label={t('codeRequired')} description={t('codeHelp')} error={codeError}>
              <Input required maxLength={20} autoComplete="off" disabled={Boolean(type)} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
            </Field>
            <Field label={t('nameRequiredLabel')} description={t('nameHelp')} error={nameError}>
              <Input required maxLength={50} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label={t('description')} description={t('descriptionHelp')}>
              <Textarea rows={2} maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
          </section>

          <section className="pm-type-section">
            <h3>{t('sectionAppearance')}</h3>
            <p className="pm-type-preview">
              {t('preview')} <TypeBadge type={{ name: name || t('typeName'), color: form.color, icon: form.icon }} />
            </p>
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
          </section>

          {hasFields && (
            <section className="pm-type-section" aria-labelledby="pm-type-fields-h">
              <div className="pm-type-section-head">
                <h3 id="pm-type-fields-h">{t('sectionFields')}</h3>
                <Button size="sm" variant="secondary" disabled={busy || rows.length >= MAX_FIELDS} onClick={() => setEditing('new')}>
                  <IconPlus aria-hidden="true" />{t('fieldAdd')}
                </Button>
              </div>
              <p className="hint">{t('fieldsIntro')}</p>
              {type && <Alert tone="brand">{t('fieldsVersion', { version: type.schemaVersion ?? 1 })}. {t('fieldsFutureOnly')}</Alert>}
              {rows.length === 0 ? (
                <div className="pm-type-empty">
                  <strong>{t('fieldsEmpty')}</strong>
                  <span>{t('fieldsEmptyHelp')}</span>
                </div>
              ) : (
                <ol className="pm-type-fields">
                  {rows.map((row, index) => (
                    <li key={row.def.key} className={row.def.active ? undefined : 'pm-type-off'}>
                      <div className="pm-type-field-main">
                        <strong>{index + 1}. {row.def.label}</strong>
                        <span className="hint">
                          {row.def.key} · {t(`fieldType.${row.def.type}`)} · {t(row.def.required ? 'fieldRequired' : 'fieldOptional')}
                          {!row.def.active && ` · ${t('inactive')}`}
                          {!row.saved && ` · ${t('fieldNew')}`}
                          {row.saved && row.dirty && ` · ${t('fieldChanged')}`}
                        </span>
                      </div>
                      <div className="actions">
                        <Button size="sm" variant="secondary" disabled={busy} aria-label={t('fieldEditNamed', { name: row.def.label })} onClick={() => setEditing(index)}>{t('edit')}</Button>
                        <Button size="sm" variant="ghost" disabled={busy || index === 0} aria-label={t('fieldMoveUp', { name: row.def.label })} onClick={() => move(index, -1)}>{t('moveUp')}</Button>
                        <Button size="sm" variant="ghost" disabled={busy || index === rows.length - 1} aria-label={t('fieldMoveDown', { name: row.def.label })} onClick={() => move(index, 1)}>{t('moveDown')}</Button>
                        {row.saved ? (
                          <Button size="sm" variant="ghost" disabled={busy} aria-label={t('fieldToggleNamed', { action: t(row.def.active ? 'deactivate' : 'reactivate'), name: row.def.label })}
                            onClick={() => setRow(index, { def: { ...row.def, active: !row.def.active }, dirty: true })}>
                            {t(row.def.active ? 'deactivate' : 'reactivate')}
                          </Button>
                        ) : (
                          <Button size="sm" variant="ghost" disabled={busy} aria-label={t('fieldRemoveNamed', { name: row.def.label })} onClick={() => setRows(rows.filter((_, i) => i !== index))}>{t('fieldRemove')}</Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}
        </form>
      )}
      {confirm && (
        <ConfirmDialog
          title={t('discardTitle')}
          description={t(confirm === 'close' ? 'discardBody' : 'discardFieldBody')}
          confirmLabel={t('discardConfirm')}
          danger
          onConfirm={() => { if (confirm === 'close') onClose(); else setEditing(null); setConfirm(null); }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </Drawer>
  );
}
