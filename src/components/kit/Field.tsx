import {
  createContext,
  useContext,
  useId,
  useState,
  type ChangeEvent,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../cx';

interface FieldContextValue {
  controlId: string;
  invalid: boolean;
  describedBy?: string;
}

const FieldContext = createContext<FieldContextValue | null>(null);

export function useFieldControlProps() {
  return useContext(FieldContext);
}

/** Label + control + description + error, wired for accessibility. */
export function Field({
  label,
  description,
  error,
  children,
  className,
}: {
  label: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const controlId = useId();
  const descId = `${controlId}-desc`;
  const errorId = `${controlId}-err`;
  const invalid = !!error;
  const describedBy = error ? errorId : description ? descId : undefined;

  return (
    <FieldContext.Provider value={{ controlId, invalid, describedBy }}>
      <div className={cx('dtx-field', className)}>
        <label htmlFor={controlId} className="dtx-field__label">
          {label}
        </label>
        {children}
        {description && !error && (
          <div id={descId} className="dtx-field__desc">
            {description}
          </div>
        )}
        {error && (
          <div id={errorId} className="dtx-field__error" role="alert">
            {error}
          </div>
        )}
      </div>
    </FieldContext.Provider>
  );
}

export function Input({
  className,
  id,
  ...rest
}: ComponentProps<'input'> & {
  placeholder?: string;
}) {
  const field = useFieldControlProps();
  return (
    <input
      id={id ?? field?.controlId}
      className={cx('dtx-input', className)}
      data-invalid={field?.invalid ? '' : undefined}
      aria-invalid={rest['aria-invalid'] ?? (field?.invalid ? true : undefined)}
      aria-describedby={rest['aria-describedby'] ?? field?.describedBy}
      {...rest}
    />
  );
}

export type TextareaProps = ComponentProps<'textarea'> & {
  placeholder?: string;
  maxRows?: number;
};

/** Multi-line Input: starts at `rows` lines and grows with its text. `maxLength` adds a counter. */
export function Textarea({
  rows = 3,
  maxRows = 12,
  maxLength,
  value,
  defaultValue,
  onChange,
  className,
  style,
  id,
  ...rest
}: TextareaProps) {
  const { t } = useTranslation('shared');
  const field = useFieldControlProps();
  const [typed, setTyped] = useState(String(defaultValue ?? '').length);
  const length = value === undefined ? typed : String(value).length;
  const left = maxLength === undefined ? 0 : maxLength - length;
  const lines = { '--rows': rows, '--max-rows': Math.max(rows, maxRows), ...style } as CSSProperties;
  const control = (
    <textarea
      id={id ?? field?.controlId}
      rows={rows}
      maxLength={maxLength}
      className={cx('dtx-input', 'dtx-textarea', className)}
      style={lines}
      data-invalid={field?.invalid ? '' : undefined}
      aria-invalid={rest['aria-invalid'] ?? (field?.invalid ? true : undefined)}
      aria-describedby={rest['aria-describedby'] ?? field?.describedBy}
      value={value}
      defaultValue={defaultValue}
      onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
        setTyped(e.target.value.length);
        onChange?.(e);
      }}
      {...rest}
    />
  );
  if (maxLength === undefined) return control;
  return (
    <div className="dtx-textarea-wrap">
      {control}
      <span
        className="dtx-textarea__count dtx-num"
        data-near={left <= Math.max(10, maxLength * 0.1) ? '' : undefined}
        aria-hidden="true"
      >
        {length} / {maxLength}
      </span>
      <span className="dtx-sr" aria-live="polite">
        {left <= 0 ? t('limitReached', { count: maxLength }) : left <= 20 ? t('charactersLeft', { count: left }) : ''}
      </span>
    </div>
  );
}
