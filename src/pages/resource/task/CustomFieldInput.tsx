import { useTranslation } from 'react-i18next';
import { useId } from 'react';
import type { FieldDefinition, FieldValue } from '../../../api/typesApi';
import { DatePicker } from '../../../components/kit/DatePicker';
import { DateTimePicker } from '../../../components/kit/DateTimePicker';
import { Button } from '../../../components/kit/Button';
import { Field, Input, Textarea } from '../../../components/kit/Field';
import { Select, type SelectOption } from '../../../components/kit/Select';

export function CustomFieldInput({ field, value, onChange, error, participants = [], disabled = false }: {
  field: FieldDefinition; value: FieldValue | null | undefined; onChange: (value: FieldValue | null) => void;
  error?: string; participants?: SelectOption[]; disabled?: boolean;
}) {
  const { t } = useTranslation('tasks');
  const descriptionId = useId();
  const label = `${field.label}${field.required ? ' *' : ''}`;
  const options = field.options.map((option) => ({ value: option.value, label: option.label + (option.active ? '' : ` ${t('customInactive')}`), disabled: !option.active }));
  const inputValue = typeof value === 'string' || typeof value === 'number' ? value : '';
  let control;
  switch (field.type) {
    case 'textarea':
      control = <Textarea value={String(inputValue)} disabled={disabled} maxLength={field.config.maxLength ?? 2000} onChange={(e) => onChange(e.target.value || null)} />;
      break;
    case 'date':
      control = <DatePicker aria-label={label} value={typeof value === 'string' ? value : null} disabled={disabled} onValueChange={onChange} />;
      break;
    case 'select':
    case 'user':
      control = <Select aria-label={label} disabled={disabled} items={[{ value: '', label: t('customNone') }, ...(field.type === 'user' ? participants : options)]} value={typeof value === 'string' ? value : ''} onValueChange={(next) => onChange(next || null)} />;
      break;
    case 'multiselect':
      return <fieldset className="dtx-field" disabled={disabled} aria-describedby={error || field.helpText ? descriptionId : undefined} aria-invalid={error ? true : undefined}><legend className="dtx-field__label">{label}</legend>{options.map((option) => <label key={option.value}><input type="checkbox" disabled={option.disabled} checked={Array.isArray(value) && value.includes(option.value)} onChange={(e) => { const selected = Array.isArray(value) ? value : []; const next = e.target.checked ? [...selected, option.value] : selected.filter((item) => item !== option.value); onChange(next.length ? next : null); }} /> {option.label}</label>)}{error ? <div id={descriptionId} className="dtx-field__error" role="alert">{error}</div> : field.helpText && <div id={descriptionId} className="dtx-field__desc">{field.helpText}</div>}</fieldset>;
    case 'checkbox':
      control = <div><Input type="checkbox" checked={value === true} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /> {!field.required && <Button size="sm" variant="ghost" disabled={disabled || value == null} onClick={() => onChange(null)}>{t('customClear')}</Button>} {value == null && <span className="hint">{t('customNotSet')}</span>}</div>;
      break;
    case 'datetime': {
      const local = typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? new Date(Date.parse(value) - new Date(value).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
      control = <DateTimePicker label={label} value={local} disabled={disabled} onValueChange={next => onChange(next ? new Date(next).toISOString() : null)} />;
      break;
    }
    default:
      control = <Input type={field.type === 'number' ? 'number' : field.type === 'email' ? 'email' : field.type === 'url' ? 'url' : 'text'} value={inputValue} disabled={disabled} min={field.config.min} max={field.config.max} step={field.type === 'number' ? 10 ** -(field.config.decimals ?? 0) : undefined} maxLength={field.type === 'text' ? field.config.maxLength ?? 255 : undefined} onChange={(e) => onChange(e.target.value === '' ? null : field.type === 'number' ? Number(e.target.value) : e.target.value)} />;
  }
  return <Field label={label} description={field.helpText} error={error}>{control}</Field>;
}
