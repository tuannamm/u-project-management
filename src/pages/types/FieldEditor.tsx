import { useRef, useState, type FormEvent, type MutableRefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { FieldDefinition, FieldType } from '../../api/typesApi';
import { Button } from '../../components/kit/Button';
import { Field, Input, Textarea } from '../../components/kit/Field';
import { Select } from '../../components/kit/Select';
import { CustomFieldInput } from '../resource/task/CustomFieldInput';
import { validateField } from '../resource/task/customFields';

export const FIELD_TYPES: FieldType[] = ['text', 'textarea', 'number', 'date', 'datetime', 'select', 'multiselect', 'checkbox', 'user', 'url', 'email'];
const KEY_PATTERN = /^[a-z][a-z0-9_]{1,39}$/;
const OPTION_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;

/** "Mức độ ưu tiên" → "muc_do_uu_tien": machine key suggested from a label. */
export function slug(text: string, max = 40): string {
  const base = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0111/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return (/^[a-z]/.test(base) || !base ? base : `f_${base}`).slice(0, max).replace(/_+$/, '');
}

export const blankField = (): FieldDefinition => ({ key: '', label: '', type: 'text', required: false, defaultValue: null, helpText: null, order: 0, active: true, config: {}, options: [] });

type Errors = Partial<Record<'key' | 'label' | 'options' | 'config' | 'default' | 'help', string>>;

/** Edits one field in memory; nothing is sent until the whole type is saved. `saved` fields keep key, type and option values. */
export function FieldEditor({ field, saved, takenKeys, onCancel, onDone, dirtyRef }: {
  field: FieldDefinition | null; saved: boolean; takenKeys: string[]; onCancel: () => void; dirtyRef: MutableRefObject<boolean>; onDone: (field: FieldDefinition) => void;
}) {
  const { t } = useTranslation('types');
  const [form, setForm] = useState<FieldDefinition>(field ?? blankField());
  const initialJson = useRef(JSON.stringify(form));
  dirtyRef.current = JSON.stringify(form) !== initialJson.current;
  const [keyTouched, setKeyTouched] = useState(Boolean(field));
  const [errors, setErrors] = useState<Errors>({});
  const optionType = form.type === 'select' || form.type === 'multiselect';
  const lockedOptions = saved ? field?.options.length ?? 0 : 0;
  const configKeys = form.type === 'text' || form.type === 'textarea' ? ['maxLength'] as const : form.type === 'number' ? ['min', 'max', 'decimals'] as const : form.type === 'multiselect' ? ['minSelected', 'maxSelected'] as const : [];

  function validate(): Errors {
    const found: Errors = {};
    if (!KEY_PATTERN.test(form.key) || ['constructor', 'prototype'].includes(form.key)) found.key = t('errKeyInvalid');
    else if (!saved && takenKeys.includes(form.key)) found.key = t('errKeyTaken');
    if (!form.label.trim()) found.label = t('errLabelRequired');
    else if (form.label.trim().length > 100) found.label = t('errLabelLong');
    if ((form.helpText?.length ?? 0) > 300) found.help = t('errHelpLong');
    if (optionType) {
      const { options } = form;
      if (options.length === 0 || !options.some((option) => option.active)) found.options = t('errOptionsNone');
      else if (options.length > 50) found.options = t('errOptionsMany');
      else if (options.some((option) => !OPTION_PATTERN.test(option.value) || !option.label.trim() || option.label.trim().length > 100)) found.options = t('errOptionsInvalid');
      else if (new Set(options.map((option) => option.value)).size !== options.length) found.options = t('errOptionsDuplicate');
    }
    const c = form.config;
    const integer = (value: number | undefined, min: number, max: number) => value === undefined || (Number.isInteger(value) && value >= min && value <= max);
    if (!Object.values(c).every(Number.isFinite) || (c.min !== undefined && c.max !== undefined && c.min > c.max) || (c.minSelected !== undefined && c.maxSelected !== undefined && c.minSelected > c.maxSelected)
      || !integer(c.maxLength, 1, form.type === 'text' ? 1000 : 5000) || !integer(c.decimals, 0, 6) || !integer(c.minSelected, 1, 50) || !integer(c.maxSelected, 1, 50)) found.config = t('errConfig');
    if (form.defaultValue !== null && validateField(form, form.defaultValue, [])) found.default = t('errDefault');
    return found;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;
    onDone({ ...form, label: form.label.trim(), helpText: form.helpText?.trim() || null, options: form.options.map((option) => ({ ...option, label: option.label.trim() })) });
  }
  function setConfig(key: keyof FieldDefinition['config'], value: string) {
    const config = { ...form.config };
    if (value === '') delete config[key]; else config[key] = Number(value);
    setForm({ ...form, config });
  }
  const setOption = (index: number, patch: Partial<FieldDefinition['options'][number]>) =>
    setForm({ ...form, options: form.options.map((item, i) => (i === index ? { ...item, ...patch } : item)) });

  return (
    <form noValidate id="pm-field-form" className="pm-type-form" aria-label={t(field ? 'fieldEdit' : 'fieldAdd')} onSubmit={submit}>
      <section className="pm-type-section">
        <h3>{t('fieldEditorBasics')}</h3>
        <Field label={t('fieldLabel')} description={t('fieldLabelHelp')} error={errors.label}>
          <Input
            value={form.label}
            maxLength={100}
            autoComplete="off"
            onChange={(e) => setForm({ ...form, label: e.target.value, ...(keyTouched || saved ? {} : { key: slug(e.target.value) }) })}
          />
        </Field>
        <Field label={t('fieldKey')} description={t('fieldKeyHelp')} error={errors.key}>
          <Input value={form.key} disabled={saved} maxLength={40} autoComplete="off" onChange={(e) => { setKeyTouched(true); setForm({ ...form, key: e.target.value }); }} />
        </Field>
        <Field label={t('fieldTypeLabel')} description={t(`fieldTypeHelp.${form.type}`)}>
          <Select
            aria-label={t('fieldTypeLabel')}
            disabled={saved}
            items={FIELD_TYPES.map((value) => ({ value, label: t(`fieldType.${value}`), description: t(`fieldTypeHelp.${value}`) }))}
            value={form.type}
            onValueChange={(value) => setForm({ ...form, type: value as FieldType, config: {}, options: [], defaultValue: null })}
          />
        </Field>
        <Field label={t('fieldRequired')} description={t('fieldRequiredHelp')}>
          <Input type="checkbox" checked={form.required} onChange={(e) => setForm({ ...form, required: e.target.checked })} />
        </Field>
        <Field label={t('fieldHelp')} description={t('fieldHelpHelp')} error={errors.help}>
          <Textarea rows={2} value={form.helpText ?? ''} maxLength={300} onChange={(e) => setForm({ ...form, helpText: e.target.value })} />
        </Field>
      </section>

      {(optionType || configKeys.length > 0) && (
        <section className="pm-type-section">
          <h3>{t('fieldRules')}</h3>
          {configKeys.length > 0 && (
            <div className="pm-type-config">
              {configKeys.map((key) => (
                <Field key={key} label={t(`fieldConfig.${key}`)} error={key === configKeys[0] ? errors.config : undefined}>
                  <Input type="number" value={form.config[key] ?? ''} onChange={(e) => setConfig(key, e.target.value)} />
                </Field>
              ))}
            </div>
          )}
          {optionType && (
            <fieldset className="pm-type-options">
              <legend>{t('fieldOptions')}</legend>
              <p className="hint">{t('fieldOptionsHelp')}</p>
              {form.options.length === 0 && <p className="pm-type-empty-line">{t('optionsEmpty')}</p>}
              {form.options.map((option, index) => (
                <div key={index} className="pm-type-option">
                  <Field label={t('optionLabel', { index: index + 1 })}>
                    <Input
                      value={option.label}
                      maxLength={100}
                      onChange={(e) => setOption(index, { label: e.target.value, ...(index >= lockedOptions && option.value === slug(option.label) ? { value: slug(e.target.value) } : {}) })}
                    />
                  </Field>
                  <Field label={t('optionValue', { index: index + 1 })}>
                    <Input value={option.value} maxLength={40} disabled={index < lockedOptions} onChange={(e) => setOption(index, { value: e.target.value })} />
                  </Field>
                  <Field label={t('optionActive', { index: index + 1 })}>
                    <Input type="checkbox" checked={option.active} onChange={(e) => setOption(index, { active: e.target.checked })} />
                  </Field>
                  {index >= lockedOptions && (
                    <Button size="sm" variant="ghost" onClick={() => setForm({ ...form, options: form.options.filter((_, i) => i !== index) })}>
                      {t('optionRemove', { index: index + 1 })}
                    </Button>
                  )}
                </div>
              ))}
              {errors.options && <p className="dtx-field__error" role="alert">{errors.options}</p>}
              <Button size="sm" variant="secondary" disabled={form.options.length >= 50} onClick={() => setForm({ ...form, options: [...form.options, { value: '', label: '', active: true }] })}>
                {t('optionAdd')}
              </Button>
            </fieldset>
          )}
        </section>
      )}

      {form.type !== 'user' && (
        <section className="pm-type-section">
          <h3>{t('fieldDefault')}</h3>
          <p className="hint">{t('fieldDefaultHelp')}</p>
          <CustomFieldInput field={{ ...form, label: t('fieldDefault'), required: false }} value={form.defaultValue} onChange={(value) => setForm({ ...form, defaultValue: value })} />
          {errors.default && <p className="dtx-field__error" role="alert">{errors.default}</p>}
        </section>
      )}

      <div className="pm-type-editor-foot">
        <Button variant="secondary" onClick={onCancel}>{t('fieldBack')}</Button>
        <Button type="submit">{t(field ? 'fieldApply' : 'fieldAddToType')}</Button>
      </div>
    </form>
  );
}
