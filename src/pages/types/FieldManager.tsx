import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../api/apiClient';
import { errorMessage } from '../../api/errorMessage';
import { typesApi, type CatalogType, type FieldDefinition, type FieldType } from '../../api/typesApi';
import { Alert } from '../../components/kit/Alert';
import { Button } from '../../components/kit/Button';
import { Field, Input, Textarea } from '../../components/kit/Field';
import { Dialog } from '../../components/kit/Overlays';
import { Select } from '../../components/kit/Select';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { CustomFieldInput } from '../resource/task/CustomFieldInput';
import { validateField } from '../resource/task/customFields';

const FIELD_TYPES: FieldType[] = ['text', 'textarea', 'number', 'date', 'datetime', 'select', 'multiselect', 'checkbox', 'user', 'url', 'email'];

export function FieldManager({ initialType, onClose, onChange }: { initialType: CatalogType; onClose: () => void; onChange: () => void }) {
  const { t } = useTranslation('types');
  const { api } = usePermissions();
  const catalog = useMemo(() => typesApi(api, 'task'), [api]);
  const [type, setType] = useState(initialType);
  const [editing, setEditing] = useState<FieldDefinition | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fields = (type.fields ?? []).slice().sort((a, b) => a.order - b.order);

  async function run(action: () => Promise<CatalogType>) {
    setBusy(true); setError(null);
    try { setType(await action()); setEditing(null); onChange(); }
    catch (failure) {
      setError(errorMessage(failure));
      if (failure instanceof ApiError && ['CONCURRENT_UPDATE', 'SCHEMA_VERSION_CONFLICT'].includes(failure.code ?? '')) {
        try { const fresh = (await catalog.list()).items.find((item) => item.id === type.id); if (fresh) setType(fresh); setEditing(null); onChange(); } catch { /* Keep the conflict visible; reopening reloads the catalog. */ }
      }
    } finally { setBusy(false); }
  }
  function move(index: number, direction: number) {
    const keys = fields.map((field) => field.key);
    const target = index + direction;
    [keys[index], keys[target]] = [keys[target], keys[index]];
    void run(() => catalog.reorderFields(type.id, keys, type.version));
  }
  return <>
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t('fieldsTitle', { name: type.name })}>
      <div className="pm-dialog-form">
        <p>{t('fieldsVersion', { version: type.schemaVersion ?? 1 })}</p><p className="hint">{t('fieldsFutureOnly')}</p>
        {error && <Alert tone="err">{error}</Alert>}
        {fields.length === 0 && <p>{t('fieldsEmpty')}</p>}
        {fields.map((field, index) => <div key={field.key}>
          <p><strong>{index + 1}. {field.label}</strong> · {field.key} · {t(`fieldType.${field.type}`)} · {t(field.required ? 'fieldRequired' : 'fieldOptional')} · {t(field.active ? 'active' : 'inactive')}</p>
          <div className="actions">
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => setEditing(field)}>{t('edit')}</Button>
            <Button size="sm" variant="ghost" disabled={busy || index === 0} aria-label={t('fieldMoveUp', { name: field.label })} onClick={() => move(index, -1)}>{t('moveUp')}</Button>
            <Button size="sm" variant="ghost" disabled={busy || index === fields.length - 1} aria-label={t('fieldMoveDown', { name: field.label })} onClick={() => move(index, 1)}>{t('moveDown')}</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => catalog.updateField(type.id, field.key, { active: !field.active }, type.version))}>{t(field.active ? 'deactivate' : 'reactivate')}</Button>
          </div>
        </div>)}
        <div className="dtx-dialog__foot"><Button variant="secondary" onClick={onClose}>{t('close')}</Button><Button disabled={busy || fields.length >= 50} onClick={() => setEditing('new')}>{t('fieldAdd')}</Button></div>
      </div>
    </Dialog>
    {editing && <FieldEditor field={editing === 'new' ? null : editing} busy={busy} error={error} onClose={() => { setEditing(null); setError(null); }} onSave={(field) => void run(() => {
      if (editing === 'new') { const { order, ...input } = field; return catalog.addField(type.id, input, type.version); }
      const { key, type: fieldType, order, ...patch } = field;
      return catalog.updateField(type.id, key, patch, type.version);
    })} />}
  </>;
}

function FieldEditor({ field, busy, error, onClose, onSave }: { field: FieldDefinition | null; busy: boolean; error: string | null; onClose: () => void; onSave: (field: FieldDefinition) => void }) {
  const { t } = useTranslation('types');
  const [form, setForm] = useState<FieldDefinition>(field ?? { key: '', label: '', type: 'text', required: false, defaultValue: null, helpText: null, order: 0, active: true, config: {}, options: [] });
  const [invalid, setInvalid] = useState(false);
  const optionType = form.type === 'select' || form.type === 'multiselect';
  const configKeys = form.type === 'text' || form.type === 'textarea' ? ['maxLength'] as const : form.type === 'number' ? ['min', 'max', 'decimals'] as const : form.type === 'multiselect' ? ['minSelected', 'maxSelected'] as const : [];
  function submit(event: FormEvent) {
    event.preventDefault();
    const config = form.config;
    const optionsValid = !optionType || (form.options.length > 0 && form.options.length <= 50 && form.options.some((option) => option.active) && new Set(form.options.map((option) => option.value)).size === form.options.length && form.options.every((option) => /^[A-Za-z0-9_-]{1,40}$/.test(option.value) && !!option.label.trim() && option.label.trim().length <= 100));
    const configValid = Object.values(config).every((value) => Number.isFinite(value)) && (config.min === undefined || config.max === undefined || config.min <= config.max) && (config.minSelected === undefined || config.maxSelected === undefined || config.minSelected <= config.maxSelected) && (config.maxLength === undefined || (Number.isInteger(config.maxLength) && config.maxLength >= 1 && config.maxLength <= (form.type === 'text' ? 1000 : 5000))) && (config.decimals === undefined || (Number.isInteger(config.decimals) && config.decimals >= 0 && config.decimals <= 6)) && [config.minSelected, config.maxSelected].every((value) => value === undefined || (Number.isInteger(value) && value >= 1 && value <= 50));
    const valid = /^[a-z][a-z0-9_]{1,39}$/.test(form.key) && !['constructor', 'prototype'].includes(form.key) && !!form.label.trim() && form.label.trim().length <= 100 && (form.helpText?.length ?? 0) <= 300 && optionsValid && configValid && (form.defaultValue === null || !validateField(form, form.defaultValue, []));
    if (!valid) { setInvalid(true); return; }
    onSave({ ...form, label: form.label.trim(), helpText: form.helpText?.trim() || null, options: form.options.map((option) => ({ ...option, label: option.label.trim() })) });
  }
  function setConfig(key: keyof FieldDefinition['config'], value: string) {
    const config = { ...form.config }; if (value === '') delete config[key]; else config[key] = Number(value); setForm({ ...form, config });
  }
  return <Dialog open onOpenChange={(open) => !open && onClose()} title={t(field ? 'fieldEdit' : 'fieldAdd')}>
    <form className="pm-dialog-form" noValidate onSubmit={submit}>
      {invalid && <Alert tone="err">{t('fieldInvalid')}</Alert>}
      {error && <Alert tone="err">{error}</Alert>}
      <Field label={t('fieldKey')} description={t('fieldKeyHelp')}><Input value={form.key} disabled={!!field} maxLength={40} onChange={(e) => setForm({ ...form, key: e.target.value })} /></Field>
      <Field label={t('fieldLabel')}><Input value={form.label} maxLength={100} onChange={(e) => setForm({ ...form, label: e.target.value })} /></Field>
      <Field label={t('fieldTypeLabel')}><Select aria-label={t('fieldTypeLabel')} disabled={!!field} items={FIELD_TYPES.map((value) => ({ value, label: t(`fieldType.${value}`) }))} value={form.type} onValueChange={(value) => setForm({ ...form, type: value as FieldType, config: {}, options: [], defaultValue: null })} /></Field>
      <Field label={t('fieldRequired')}><Input type="checkbox" checked={form.required} onChange={(e) => setForm({ ...form, required: e.target.checked })} /></Field>
      <Field label={t('fieldHelp')}><Textarea value={form.helpText ?? ''} maxLength={300} onChange={(e) => setForm({ ...form, helpText: e.target.value })} /></Field>
      {configKeys.map((key) => <Field key={key} label={t(`fieldConfig.${key}`)}><Input type="number" value={form.config[key] ?? ''} onChange={(e) => setConfig(key, e.target.value)} /></Field>)}
      {optionType && <fieldset><legend>{t('fieldOptions')}</legend>{form.options.map((option, index) => <div key={index}>
        <Field label={t('optionValue', { index: index + 1 })}><Input value={option.value} disabled={index < (field?.options.length ?? 0)} onChange={(e) => setForm({ ...form, options: form.options.map((item, i) => i === index ? { ...item, value: e.target.value } : item) })} /></Field>
        <Field label={t('optionLabel', { index: index + 1 })}><Input value={option.label} maxLength={100} onChange={(e) => setForm({ ...form, options: form.options.map((item, i) => i === index ? { ...item, label: e.target.value } : item) })} /></Field>
        <Field label={t('optionActive', { index: index + 1 })}><Input type="checkbox" checked={option.active} onChange={(e) => setForm({ ...form, options: form.options.map((item, i) => i === index ? { ...item, active: e.target.checked } : item) })} /></Field>
        {index >= (field?.options.length ?? 0) && <Button size="sm" variant="ghost" onClick={() => setForm({ ...form, options: form.options.filter((_, i) => i !== index) })}>{t('optionRemove', { index: index + 1 })}</Button>}
      </div>)}<Button size="sm" variant="secondary" disabled={form.options.length >= 50} onClick={() => setForm({ ...form, options: [...form.options, { value: '', label: '', active: true }] })}>{t('optionAdd')}</Button></fieldset>}
      {form.type !== 'user' && <CustomFieldInput field={{ ...form, label: t('fieldDefault'), required: false }} value={form.defaultValue} onChange={(value) => setForm({ ...form, defaultValue: value })} />}
      <div className="dtx-dialog__foot"><Button variant="secondary" onClick={onClose}>{t('close')}</Button><Button type="submit" disabled={busy}>{t('save')}</Button></div>
    </form>
  </Dialog>;
}
