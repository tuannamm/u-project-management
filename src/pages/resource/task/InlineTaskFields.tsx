import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { FieldDefinition, FieldValue } from '../../../api/typesApi';
import { cx } from '../../../components/cx';
import { Badge } from '../../../components/kit/Badge';
import { Button } from '../../../components/kit/Button';
import { DatePicker } from '../../../components/kit/DatePicker';
import { DateTimePicker } from '../../../components/kit/DateTimePicker';
import { useEscapeLayer } from '../../../components/kit/escapeStack';
import { Input, Textarea } from '../../../components/kit/Field';
import { IconPencil, IconPlus } from '../../../components/kit/icons';
import { Select, type SelectOption } from '../../../components/kit/Select';
import { parseTaskLabels, validateTaskForm } from './taskValidation';

export type InlineSaveResult =
  | { ok: true }
  | { ok: false; message: string; retryable: boolean };

export type InlineSaveFn<T> = (nextValue: T) => Promise<InlineSaveResult>;

function useOutsideClose(
  active: boolean,
  wrapRef: React.RefObject<HTMLElement | null>,
  blockedRef: React.RefObject<boolean>,
  onClose: () => void,
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return undefined;
    const onMouseDown = (event: MouseEvent) => {
      if (blockedRef.current) return;
      if (!wrapRef.current?.contains(event.target as Node)) {
        onCloseRef.current();
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [active, wrapRef, blockedRef]);
}

function InlineStatus({
  saving,
  error,
  retryable,
  onRetry,
  onCancel,
}: {
  saving: boolean;
  error: string | null;
  retryable: boolean;
  onRetry: () => void;
  onCancel?: () => void;
}) {
  const { t } = useTranslation('tasks');
  if (saving) {
    return (
      <span className="pm-inline-saving" role="status" aria-live="polite">
        <span className="pm-inline-spinner" aria-hidden="true" />
        {t('saving')}
      </span>
    );
  }
  if (!error) return null;
  return (
    <div className="pm-inline-error-row">
      <span className="pm-inline-error" role="alert">
        {error}
      </span>
      {retryable && (
        <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
          {t('retry')}
        </Button>
      )}
      {retryable && onCancel && (
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t('cancel')}
        </Button>
      )}
    </div>
  );
}

function InlineTrigger({
  fieldId,
  label,
  display,
  triggerRef,
  triggerClassName,
  preserveHeadingName,
  hasExternalLink,
  iconSize = 13,
  onOpen,
}: {
  fieldId: string;
  label: string;
  display: ReactNode;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  triggerClassName?: string;
  preserveHeadingName?: boolean;
  hasExternalLink?: boolean;
  iconSize?: number;
  onOpen: () => void;
}) {
  const { t } = useTranslation('tasks');
  const editLabel = t('editField', { field: label });
  if (hasExternalLink) {
    return (
      <div className={cx('pm-inline-display--with-link', triggerClassName)}>
        <span className="pm-inline-display__content">{display}</span>
        <button
          ref={triggerRef}
          type="button"
          className="pm-inline-icon-btn"
          data-inline-field={fieldId}
          aria-label={editLabel}
          title={editLabel}
          onClick={onOpen}
        >
          <IconPencil size={iconSize} aria-hidden="true" />
        </button>
      </div>
    );
  }
  return (
    <button
      ref={triggerRef}
      type="button"
      className={cx('pm-inline-trigger', triggerClassName)}
      data-inline-field={fieldId}
      aria-label={preserveHeadingName ? undefined : editLabel}
      title={preserveHeadingName ? editLabel : undefined}
      onClick={onOpen}
    >
      <span className="pm-inline-trigger__content">{display}</span>
      <span className="pm-inline-trigger__icon" aria-hidden="true">
        <IconPencil size={iconSize} />
      </span>
    </button>
  );
}

/** Single-line inline editable text/number/email/url field (click/Enter to open, Enter/blur saves, Esc cancels). */
export function InlineTextField({
  fieldId,
  label,
  value,
  display,
  editable,
  inputType = 'text',
  inputProps,
  inputClassName,
  triggerClassName,
  preserveHeadingName,
  hasExternalLink,
  validate,
  onSave,
}: {
  fieldId: string;
  label: string;
  value: string;
  display: ReactNode;
  editable: boolean;
  inputType?: 'text' | 'number' | 'email' | 'url';
  inputProps?: Omit<
    InputHTMLAttributes<HTMLInputElement>,
    'type' | 'value' | 'onChange' | 'onBlur' | 'onKeyDown' | 'disabled' | 'aria-label'
  >;
  inputClassName?: string;
  triggerClassName?: string;
  preserveHeadingName?: boolean;
  hasExternalLink?: boolean;
  validate: (raw: string) => string | undefined;
  onSave: InlineSaveFn<string>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);

  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const cancellingRef = useRef(false);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!editing) return;
    const input = wrapRef.current?.querySelector<HTMLInputElement>('input');
    input?.focus();
  }, [editing]);

  const cancel = useCallback(() => {
    if (savingRef.current) return;
    cancellingRef.current = true;
    setEditing(false);
    setError(null);
    setRetryable(false);
    queueMicrotask(() => triggerRef.current?.focus());
  }, []);

  useEscapeLayer(editing, cancel);

  const commit = useCallback(
    async (refocus: boolean) => {
      if (savingRef.current) return;
      const err = validate(draft);
      if (err) {
        setError(err);
        setRetryable(false);
        return;
      }
      savingRef.current = true;
      setSaving(true);
      setError(null);
      setRetryable(false);
      try {
        const res = await onSave(draft);
        if (res.ok) {
          setEditing(false);
          if (refocus) queueMicrotask(() => triggerRef.current?.focus());
        } else {
          setError(res.message);
          setRetryable(res.retryable);
        }
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [draft, onSave, validate],
  );

  if (!editable) return <>{display}</>;

  if (!editing) {
    return (
      <InlineTrigger
        fieldId={fieldId}
        label={label}
        display={display}
        triggerRef={triggerRef}
        triggerClassName={triggerClassName}
        preserveHeadingName={preserveHeadingName}
        hasExternalLink={hasExternalLink}
        iconSize={preserveHeadingName ? 14 : 13}
        onOpen={() => {
          cancellingRef.current = false;
          setDraft(value);
          setError(null);
          setRetryable(false);
          setEditing(true);
        }}
      />
    );
  }

  return (
    <div ref={wrapRef} className="pm-inline-editor">
      <Input
        {...inputProps}
        type={inputType}
        aria-label={label}
        className={cx('dtx-input--sm', inputClassName)}
        value={draft}
        disabled={saving}
        data-invalid={error ? '' : undefined}
        aria-invalid={error ? true : undefined}
        onChange={(e) => {
          setDraft(e.target.value);
          if (error) {
            setError(null);
            setRetryable(false);
          }
        }}
        onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            cancel();
          } else if (e.key === 'Enter') {
            e.preventDefault();
            void commit(true);
          }
        }}
        onBlur={(e) => {
          if (cancellingRef.current || savingRef.current || error) return;
          if (e.relatedTarget && wrapRef.current?.contains(e.relatedTarget as Node)) return;
          void commit(false);
        }}
      />
      <InlineStatus
        saving={saving}
        error={error}
        retryable={retryable}
        onRetry={() => void commit(true)}
        onCancel={cancel}
      />
    </div>
  );
}

/** Multi-line inline editable textarea with Save/Cancel buttons and Ctrl/Cmd+Enter save. */
export function InlineTextareaField({
  fieldId,
  label,
  value,
  display,
  editable,
  placeholder,
  validate,
  onSave,
}: {
  fieldId: string;
  label: string;
  value: string;
  display: ReactNode;
  editable: boolean;
  placeholder?: string;
  validate: (raw: string) => string | undefined;
  onSave: InlineSaveFn<string>;
}) {
  const { t } = useTranslation('tasks');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);

  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!editing) return;
    wrapRef.current?.querySelector<HTMLTextAreaElement>('textarea')?.focus();
  }, [editing]);

  const cancel = useCallback(() => {
    if (savingRef.current) return;
    setEditing(false);
    setError(null);
    setRetryable(false);
    queueMicrotask(() => triggerRef.current?.focus());
  }, []);

  useEscapeLayer(editing, cancel);

  const commit = useCallback(async () => {
    if (savingRef.current) return;
    const err = validate(draft);
    if (err) {
      setError(err);
      setRetryable(false);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError(null);
    setRetryable(false);
    try {
      const res = await onSave(draft);
      if (res.ok) {
        setEditing(false);
        queueMicrotask(() => triggerRef.current?.focus());
      } else {
        setError(res.message);
        setRetryable(res.retryable);
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [draft, onSave, validate]);

  if (!editable) return <>{display}</>;

  if (!editing) {
    return (
      <InlineTrigger
        fieldId={fieldId}
        label={label}
        display={display}
        triggerRef={triggerRef}
        triggerClassName="pm-inline-trigger--block"
        onOpen={() => {
          setDraft(value);
          setError(null);
          setRetryable(false);
          setEditing(true);
        }}
      />
    );
  }

  return (
    <div ref={wrapRef} className="pm-inline-editor pm-inline-editor--block">
      <Textarea
        rows={4}
        aria-label={label}
        placeholder={placeholder}
        value={draft}
        disabled={saving}
        data-invalid={error ? '' : undefined}
        aria-invalid={error ? true : undefined}
        onChange={(e) => {
          setDraft(e.target.value);
          if (error) {
            setError(null);
            setRetryable(false);
          }
        }}
        onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            cancel();
          } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            void commit();
          }
        }}
      />
      <InlineStatus
        saving={saving}
        error={error}
        retryable={retryable}
        onRetry={() => void commit()}
      />
      <div className="pm-inline-actions">
        <span className="pm-inline-hint">{t('inlineShortcutHint')}</span>
        <div className="pm-inline-actions__btns">
          <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={cancel}>
            {t('cancel')}
          </Button>
          <Button type="button" size="sm" disabled={saving} onClick={() => void commit()}>
            {t(saving ? 'saving' : 'save')}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Inline Select field that opens on click and saves immediately on option change. */
export function InlineSelectField({
  fieldId,
  label,
  value,
  display,
  editable,
  items,
  searchable,
  validate,
  onSave,
}: {
  fieldId: string;
  label: string;
  value: string;
  display: ReactNode;
  editable: boolean;
  items: SelectOption[];
  searchable?: boolean;
  validate?: (next: string) => string | undefined;
  onSave: InlineSaveFn<string>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);

  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const savingRef = useRef(false);
  const blockedRef = useRef(false);
  blockedRef.current = saving || !!error;

  useEffect(() => {
    if (!editing) return;
    const combobox = wrapRef.current?.querySelector<HTMLButtonElement>('[role="combobox"]');
    combobox?.focus();
    if (combobox && combobox.getAttribute('aria-expanded') === 'false') {
      combobox.click();
    }
  }, [editing]);

  const cancel = useCallback((restoreFocus = false) => {
    if (savingRef.current) return;
    setEditing(false);
    setError(null);
    setRetryable(false);
    if (restoreFocus) queueMicrotask(() => triggerRef.current?.focus());
  }, []);

  useEscapeLayer(editing, () => cancel(true));
  useOutsideClose(editing, wrapRef, blockedRef, cancel);

  const commitValue = useCallback(
    async (nextVal: string) => {
      if (savingRef.current) return;
      const err = validate?.(nextVal);
      if (err) {
        setError(err);
        setRetryable(false);
        return;
      }
      savingRef.current = true;
      setSaving(true);
      setError(null);
      setRetryable(false);
      try {
        const res = await onSave(nextVal);
        if (res.ok) {
          setEditing(false);
          queueMicrotask(() => triggerRef.current?.focus());
        } else {
          setError(res.message);
          setRetryable(res.retryable);
        }
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [onSave, validate],
  );

  if (!editable) return <>{display}</>;

  if (!editing) {
    return (
      <InlineTrigger
        fieldId={fieldId}
        label={label}
        display={display}
        triggerRef={triggerRef}
        onOpen={() => {
          setDraft(value);
          setError(null);
          setRetryable(false);
          setEditing(true);
        }}
      />
    );
  }

  return (
    <div ref={wrapRef} className="pm-inline-editor">
      <div className="pm-task-meta__select">
        <Select
          size="sm"
          aria-label={label}
          searchable={searchable}
          items={items}
          value={draft}
          disabled={saving}
          onValueChange={(next) => {
            const nextVal = next ?? '';
            setDraft(nextVal);
            void commitValue(nextVal);
          }}
        />
      </div>
      <InlineStatus
        saving={saving}
        error={error}
        retryable={retryable}
        onRetry={() => void commitValue(draft)}
        onCancel={() => cancel()}
      />
    </div>
  );
}

/** Inline DatePicker field using the kit DatePicker (dd/MM/yyyy), saving on selection/commit. */
export function InlineDateField({
  fieldId,
  label,
  value,
  display,
  editable,
  validate,
  onSave,
}: {
  fieldId: string;
  label: string;
  value: string | null;
  display: ReactNode;
  editable: boolean;
  validate?: (next: string | null) => string | undefined;
  onSave: InlineSaveFn<string | null>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string | null>(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);

  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const savingRef = useRef(false);
  const blockedRef = useRef(false);
  blockedRef.current = saving || !!error;

  useEffect(() => {
    if (!editing) return;
    wrapRef.current?.querySelector<HTMLInputElement>('input')?.focus();
  }, [editing]);

  const cancel = useCallback((restoreFocus = false) => {
    if (savingRef.current) return;
    setEditing(false);
    setError(null);
    setRetryable(false);
    if (restoreFocus) queueMicrotask(() => triggerRef.current?.focus());
  }, []);

  useEscapeLayer(editing, () => cancel(true));
  useOutsideClose(editing, wrapRef, blockedRef, cancel);

  const commitDate = useCallback(
    async (nextVal: string | null) => {
      if (savingRef.current) return;
      const err = validate?.(nextVal);
      if (err) {
        setError(err);
        setRetryable(false);
        return;
      }
      savingRef.current = true;
      setSaving(true);
      setError(null);
      setRetryable(false);
      try {
        const res = await onSave(nextVal);
        if (res.ok) {
          setEditing(false);
          queueMicrotask(() => triggerRef.current?.focus());
        } else {
          setError(res.message);
          setRetryable(res.retryable);
        }
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [onSave, validate],
  );

  if (!editable) return <>{display}</>;

  if (!editing) {
    return (
      <InlineTrigger
        fieldId={fieldId}
        label={label}
        display={display}
        triggerRef={triggerRef}
        onOpen={() => {
          setDraft(value);
          setError(null);
          setRetryable(false);
          setEditing(true);
        }}
      />
    );
  }

  return (
    <div ref={wrapRef} className="pm-inline-editor pm-inline-date">
      <DatePicker
        size="sm"
        format="dd/MM/yyyy"
        aria-label={label}
        value={draft}
        disabled={saving}
        onValueChange={(next) => {
          setDraft(next);
          void commitDate(next);
        }}
      />
      <InlineStatus
        saving={saving}
        error={error}
        retryable={retryable}
        onRetry={() => void commitDate(draft)}
        onCancel={() => cancel()}
      />
    </div>
  );
}

/** Inline Labels chip list: click chip X to remove, click + Add label to append new labels. */
export function InlineLabelsField({
  labels,
  editable,
  onSave,
}: {
  labels: string[];
  editable: boolean;
  onSave: InlineSaveFn<string[]>;
}) {
  const { t } = useTranslation('tasks');
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);

  const wrapRef = useRef<HTMLDivElement>(null);
  const addBtnRef = useRef<HTMLButtonElement>(null);
  const cancellingRef = useRef(false);
  const savingRef = useRef(false);
  const pendingOpRef = useRef<{ kind: 'add' } | { kind: 'remove'; label: string } | null>(null);

  useEffect(() => {
    if (!adding) return;
    wrapRef.current?.querySelector<HTMLInputElement>('input')?.focus();
  }, [adding]);

  const cancel = useCallback(() => {
    if (savingRef.current) return;
    cancellingRef.current = true;
    setAdding(false);
    setDraft('');
    setError(null);
    setRetryable(false);
    pendingOpRef.current = null;
    queueMicrotask(() => addBtnRef.current?.focus());
  }, []);

  useEscapeLayer(adding || !!error, cancel);

  const saveNext = useCallback(
    async (nextLabels: string[], closeAddOnSuccess: boolean) => {
      if (savingRef.current) return;
      const err = validateTaskForm({
        title: 'x',
        description: '',
        estimate: '',
        labels: nextLabels.join(','),
      }).labels;
      if (err) {
        setError(err);
        setRetryable(false);
        return;
      }
      savingRef.current = true;
      setSaving(true);
      setError(null);
      setRetryable(false);
      try {
        const res = await onSave(nextLabels);
        if (res.ok) {
          pendingOpRef.current = null;
          if (closeAddOnSuccess) {
            setAdding(false);
            setDraft('');
            queueMicrotask(() => addBtnRef.current?.focus());
          }
        } else {
          setError(res.message);
          setRetryable(res.retryable);
        }
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [onSave],
  );

  const commitDraft = useCallback(async () => {
    const added = parseTaskLabels(draft);
    if (added.length === 0) {
      cancel();
      return;
    }
    const next = [...labels];
    for (const item of added) {
      if (!next.includes(item)) next.push(item);
    }
    if (next.length === labels.length) {
      cancel();
      return;
    }
    pendingOpRef.current = { kind: 'add' };
    await saveNext(next, true);
  }, [cancel, draft, labels, saveNext]);

  const handleRemove = useCallback(
    async (label: string) => {
      pendingOpRef.current = { kind: 'remove', label };
      await saveNext(
        labels.filter((item) => item !== label),
        false,
      );
    },
    [labels, saveNext],
  );

  const handleRetry = useCallback(() => {
    const pending = pendingOpRef.current;
    if (pending?.kind === 'remove') {
      void handleRemove(pending.label);
    } else {
      void commitDraft();
    }
  }, [commitDraft, handleRemove]);

  if (!editable) {
    return labels.length ? (
      <>
        {labels.map((label) => (
          <Badge key={label} size="sm" tone="neutral">
            {label}
          </Badge>
        ))}
      </>
    ) : (
      <span className="pm-task-empty-val">—</span>
    );
  }

  return (
    <div ref={wrapRef} className="pm-inline-labels">
      <div className="pm-inline-labels__chips">
        {labels.map((label) => (
          <Badge
            key={label}
            size="sm"
            tone="neutral"
            onRemove={saving ? undefined : () => void handleRemove(label)}
            removeLabel={t('removeLabel', { label })}
          >
            {label}
          </Badge>
        ))}
        {!adding ? (
          <button
            ref={addBtnRef}
            type="button"
            className="pm-inline-trigger pm-inline-trigger--add"
            data-inline-field="labels"
            aria-label={t('addLabel')}
            disabled={saving}
            onClick={() => {
              cancellingRef.current = false;
              setDraft('');
              setError(null);
              setRetryable(false);
              setAdding(true);
            }}
          >
            <IconPlus size={12} aria-hidden="true" />
            <span>{t('addLabel')}</span>
          </button>
        ) : (
          <div className="pm-inline-labels__input-wrap">
            <Input
              className="dtx-input--sm pm-inline-label-input"
              aria-label={t('addLabel')}
              placeholder={t('addLabelPlaceholder')}
              value={draft}
              disabled={saving}
              data-invalid={error ? '' : undefined}
              aria-invalid={error ? true : undefined}
              onChange={(e) => {
                setDraft(e.target.value);
                if (error) {
                  setError(null);
                  setRetryable(false);
                }
              }}
              onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  cancel();
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  void commitDraft();
                }
              }}
              onBlur={(e) => {
                if (cancellingRef.current || savingRef.current || error) return;
                if (e.relatedTarget && wrapRef.current?.contains(e.relatedTarget as Node)) return;
                if (!draft.trim()) {
                  cancel();
                  return;
                }
                void commitDraft();
              }}
            />
          </div>
        )}
      </div>
      <InlineStatus
        saving={saving}
        error={error}
        retryable={retryable}
        onRetry={handleRetry}
        onCancel={cancel}
      />
    </div>
  );
}

/** Inline editor for custom checkbox fields. */
export function InlineCheckboxField({
  field,
  value,
  display,
  editable,
  onSave,
}: {
  field: FieldDefinition;
  value: FieldValue | null | undefined;
  display: ReactNode;
  editable: boolean;
  onSave: InlineSaveFn<boolean | null>;
}) {
  const { t } = useTranslation('tasks');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<boolean | null>(typeof value === 'boolean' ? value : null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);

  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const savingRef = useRef(false);
  const blockedRef = useRef(false);
  blockedRef.current = saving || !!error;

  useEffect(() => {
    if (!editing) return;
    wrapRef.current?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus();
  }, [editing]);

  const cancel = useCallback((restoreFocus = false) => {
    if (savingRef.current) return;
    setEditing(false);
    setError(null);
    setRetryable(false);
    if (restoreFocus) queueMicrotask(() => triggerRef.current?.focus());
  }, []);

  useEscapeLayer(editing, () => cancel(true));
  useOutsideClose(editing, wrapRef, blockedRef, cancel);

  const commit = useCallback(
    async (nextVal: boolean | null) => {
      if (savingRef.current) return;
      savingRef.current = true;
      setSaving(true);
      setError(null);
      setRetryable(false);
      try {
        const res = await onSave(nextVal);
        if (res.ok) {
          setEditing(false);
          queueMicrotask(() => triggerRef.current?.focus());
        } else {
          setError(res.message);
          setRetryable(res.retryable);
        }
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [onSave],
  );

  if (!editable) return <>{display}</>;

  if (!editing) {
    return (
      <InlineTrigger
        fieldId={`custom-${field.key}`}
        label={field.label}
        display={display}
        triggerRef={triggerRef}
        onOpen={() => {
          setDraft(typeof value === 'boolean' ? value : null);
          setError(null);
          setRetryable(false);
          setEditing(true);
        }}
      />
    );
  }

  return (
    <div ref={wrapRef} className="pm-inline-editor">
      <div className="pm-inline-checkbox">
        <label className="pm-inline-checkbox__label">
          <input
            type="checkbox"
            checked={draft === true}
            disabled={saving}
            onChange={(e) => {
              const nextVal = e.target.checked;
              setDraft(nextVal);
              void commit(nextVal);
            }}
          />
          <span>{field.label}</span>
        </label>
        {!field.required && draft !== null && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={saving}
            onClick={() => {
              setDraft(null);
              void commit(null);
            }}
          >
            {t('customClear')}
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => cancel()}>
          {t('cancel')}
        </Button>
      </div>
      <InlineStatus
        saving={saving}
        error={error}
        retryable={retryable}
        onRetry={() => void commit(draft)}
        onCancel={() => cancel()}
      />
    </div>
  );
}

/** Inline editor for custom multiselect fields (checkbox group + Save/Cancel). */
export function InlineMultiselectField({
  field,
  options,
  value,
  display,
  editable,
  validate,
  onSave,
}: {
  field: FieldDefinition;
  options: SelectOption[];
  value: FieldValue | null | undefined;
  display: ReactNode;
  editable: boolean;
  validate: (next: string[] | null) => string | undefined;
  onSave: InlineSaveFn<string[] | null>;
}) {
  const { t } = useTranslation('tasks');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string[]>(Array.isArray(value) ? value : []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);

  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!editing) return;
    wrapRef.current?.querySelector<HTMLInputElement>('input[type="checkbox"]:not(:disabled)')?.focus();
  }, [editing]);

  const cancel = useCallback(() => {
    if (savingRef.current) return;
    setEditing(false);
    setError(null);
    setRetryable(false);
    queueMicrotask(() => triggerRef.current?.focus());
  }, []);

  useEscapeLayer(editing, cancel);

  const commit = useCallback(async () => {
    if (savingRef.current) return;
    const nextVal = draft.length > 0 ? draft : null;
    const err = validate(nextVal);
    if (err) {
      setError(err);
      setRetryable(false);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError(null);
    setRetryable(false);
    try {
      const res = await onSave(nextVal);
      if (res.ok) {
        setEditing(false);
        queueMicrotask(() => triggerRef.current?.focus());
      } else {
        setError(res.message);
        setRetryable(res.retryable);
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [draft, onSave, validate]);

  if (!editable) return <>{display}</>;

  if (!editing) {
    return (
      <InlineTrigger
        fieldId={`custom-${field.key}`}
        label={field.label}
        display={display}
        triggerRef={triggerRef}
        onOpen={() => {
          setDraft(Array.isArray(value) ? value : []);
          setError(null);
          setRetryable(false);
          setEditing(true);
        }}
      />
    );
  }

  return (
    <div ref={wrapRef} className="pm-inline-editor pm-inline-editor--block">
      <div className="pm-inline-multiselect" role="group" aria-label={field.label}>
        {options.map((option) => (
          <label key={option.value} className="pm-inline-checkbox__label">
            <input
              type="checkbox"
              disabled={saving || option.disabled}
              checked={draft.includes(option.value)}
              onChange={(e) => {
                const next = e.target.checked
                  ? [...draft, option.value]
                  : draft.filter((item) => item !== option.value);
                setDraft(next);
                if (error) {
                  setError(null);
                  setRetryable(false);
                }
              }}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      <InlineStatus
        saving={saving}
        error={error}
        retryable={retryable}
        onRetry={() => void commit()}
      />
      <div className="pm-inline-actions">
        <div className="pm-inline-actions__btns">
          <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={cancel}>
            {t('cancel')}
          </Button>
          <Button type="button" size="sm" disabled={saving} onClick={() => void commit()}>
            {t(saving ? 'saving' : 'save')}
          </Button>
        </div>
      </div>
    </div>
  );
}

function toDatetimeLocal(value: FieldValue | null | undefined): string {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) return '';
  return new Date(Date.parse(value) - new Date(value).getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

/** Inline editor for custom datetime fields (datetime-local input + Save/Cancel). */
export function InlineDatetimeField({
  field,
  value,
  display,
  editable,
  validate,
  onSave,
}: {
  field: FieldDefinition;
  value: FieldValue | null | undefined;
  display: ReactNode;
  editable: boolean;
  validate: (next: string | null) => string | undefined;
  onSave: InlineSaveFn<string | null>;
}) {
  const { t } = useTranslation('tasks');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => toDatetimeLocal(value));
  const [saving, setSaving] = useState(false);
  const [validTime, setValidTime] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);

  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!editing) return;
    wrapRef.current?.querySelector<HTMLInputElement>('input')?.focus();
  }, [editing]);

  const cancel = useCallback(() => {
    if (savingRef.current) return;
    setEditing(false);
    setError(null);
    setRetryable(false);
    queueMicrotask(() => triggerRef.current?.focus());
  }, []);

  useEscapeLayer(editing, cancel);

  const commitValue = useCallback(
    async (localVal: string) => {
      if (savingRef.current) return;
      const iso = localVal ? new Date(localVal).toISOString() : null;
      const err = validate(iso);
      if (err) {
        setError(err);
        setRetryable(false);
        return;
      }
      savingRef.current = true;
      setSaving(true);
      setError(null);
      setRetryable(false);
      try {
        const res = await onSave(iso);
        if (res.ok) {
          setEditing(false);
          queueMicrotask(() => triggerRef.current?.focus());
        } else {
          setError(res.message);
          setRetryable(res.retryable);
        }
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [onSave, validate],
  );

  if (!editable) return <>{display}</>;

  if (!editing) {
    return (
      <InlineTrigger
        fieldId={`custom-${field.key}`}
        label={field.label}
        display={display}
        triggerRef={triggerRef}
        onOpen={() => {
          setDraft(toDatetimeLocal(value));
          setValidTime(true);
          setError(null);
          setRetryable(false);
          setEditing(true);
        }}
      />
    );
  }

  return (
    <div ref={wrapRef} className="pm-inline-editor">
      <DateTimePicker label={field.label} value={draft} disabled={saving} onValidityChange={setValidTime}
        onValueChange={next => { setDraft(next); setError(null); setRetryable(false); }} />
      <InlineStatus
        saving={saving}
        error={error}
        retryable={retryable}
        onRetry={() => void commitValue(draft)}
      />
      <div className="pm-inline-actions">
        <div className="pm-inline-actions__btns">
          {!field.required && draft && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => {
                setDraft('');
                void commitValue('');
              }}
            >
              {t('customClear')}
            </Button>
          )}
          <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={cancel}>
            {t('cancel')}
          </Button>
          <Button type="button" size="sm" disabled={saving || !validTime} onClick={() => void commitValue(draft)}>
            {t(saving ? 'saving' : 'save')}
          </Button>
        </div>
      </div>
    </div>
  );
}
