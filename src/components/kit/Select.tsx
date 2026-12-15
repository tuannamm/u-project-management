import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../cx';
import { IconTile, type Tone } from './Badge';
import { useEscapeLayer } from './escapeStack';
import { useFieldControlProps } from './Field';
import { fold } from './fold';
import { IconCheck, IconChevronDown, IconSearch } from './icons';

export type SelectOption = {
  value: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  tone?: Tone;
  disabled?: boolean;
};

export type SelectGroup = { label: string; items: SelectOption[] };

export type SelectProps = {
  items: SelectOption[] | SelectGroup[];
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (value: string | null) => void;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  /** When supplied, the caller filters items using the directory search. */
  onSearchChange?: (query: string) => void;
  emptyText?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  'aria-label'?: string;
  className?: string;
};

const isGroups = (x: SelectOption[] | SelectGroup[]): x is SelectGroup[] =>
  x.length > 0 && 'items' in x[0];

const matches = (o: SelectOption, q: string) =>
  fold(`${o.label} ${o.description ?? ''}`).includes(fold(q));

function OptionBody({ o }: { o: SelectOption }) {
  return (
    <>
      {o.icon && <IconTile tone={o.tone}>{o.icon}</IconTile>}
      <span className="dtx-select-text">
        <span>{o.label}</span>
        {o.description && <small>{o.description}</small>}
      </span>
      <IconCheck className="dtx-select-check" aria-hidden="true" />
    </>
  );
}

function ValueBody({ o, placeholder }: { o?: SelectOption; placeholder: string }) {
  if (!o) return <>{placeholder}</>;
  return (
    <>
      {o.icon && <IconTile tone={o.tone}>{o.icon}</IconTile>}
      <span>{o.label}</span>
    </>
  );
}

/**
 * Accessible dropdown supporting plain lists, icons, descriptions, groups, and Vietnamese accent-insensitive search.
 */
export function Select({
  items,
  value,
  defaultValue = null,
  onValueChange,
  placeholder: placeholderProp,
  searchable = false,
  onSearchChange,
  searchPlaceholder: searchPlaceholderProp,
  emptyText: emptyTextProp,
  size = 'md',
  disabled = false,
  'aria-label': ariaLabel,
  className,
}: SelectProps) {
  const { t } = useTranslation('shared');
  const placeholder = placeholderProp ?? t('select');
  const searchPlaceholder = searchPlaceholderProp ?? t('search');
  const emptyText = emptyTextProp ?? t('noResults');
  const field = useFieldControlProps();
  const listboxId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [inner, setInner] = useState<string | null>(defaultValue);
  const current = value === undefined ? inner : value;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);

  const { groups, flat, byValue, hasRich } = useMemo(() => {
    const rawGroups: SelectGroup[] = isGroups(items) ? items : [{ label: '', items }];
    const filteredGroups = !onSearchChange && query.trim()
      ? rawGroups
          .map((g) => ({ ...g, items: g.items.filter((o) => matches(o, query)) }))
          .filter((g) => g.items.length > 0)
      : rawGroups;
    const all = rawGroups.flatMap((g) => g.items);
    const shown = filteredGroups.flatMap((g) => g.items);
    return {
      groups: filteredGroups,
      flat: shown,
      byValue: new Map(all.map((o) => [o.value, o])),
      hasRich: all.some((o) => o.description),
    };
  }, [items, query, onSearchChange]);

  const selectedOption = current !== undefined && current !== null ? byValue.get(current) : undefined;

  useEffect(() => {
    if (!open) {
      setQuery('');
      onSearchChange?.('');
      return;
    }
    const idx = flat.findIndex((o) => o.value === current && !o.disabled);
    setHighlightIndex(idx >= 0 ? idx : Math.max(0, flat.findIndex((o) => !o.disabled)));
    if (searchable) {
      queueMicrotask(() => searchRef.current?.focus());
    }
  }, [open, searchable]); // eslint-disable-line react-hooks/exhaustive-deps

  useEscapeLayer(open, () => {
    setOpen(false);
    triggerRef.current?.focus();
  });

  useEffect(() => {
    if (!open) return undefined;
    const onMouseDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [open]);

  function selectOption(option: SelectOption) {
    if (option.disabled) return;
    if (value === undefined) setInner(option.value);
    onValueChange?.(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function moveHighlight(step: 1 | -1 | 'home' | 'end') {
    if (flat.length === 0) return;
    if (step === 'home') {
      const idx = flat.findIndex((o) => !o.disabled);
      if (idx >= 0) setHighlightIndex(idx);
      return;
    }
    if (step === 'end') {
      for (let i = flat.length - 1; i >= 0; i -= 1) {
        if (!flat[i].disabled) {
          setHighlightIndex(i);
          break;
        }
      }
      return;
    }
    let idx = highlightIndex;
    for (let i = 0; i < flat.length; i += 1) {
      idx = (idx + step + flat.length) % flat.length;
      if (!flat[idx].disabled) {
        setHighlightIndex(idx);
        break;
      }
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (disabled) return;
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveHighlight(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveHighlight(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      moveHighlight('home');
    } else if (event.key === 'End') {
      event.preventDefault();
      moveHighlight('end');
    } else if (event.key === 'Enter') {
      const target = flat[highlightIndex];
      if (target && !target.disabled) {
        event.preventDefault();
        selectOption(target);
      }
    }
  }

  let flatCursor = -1;
  return (
    <div ref={rootRef} className={cx('dtx-select-wrap', className)} onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        id={field?.controlId}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        aria-label={ariaLabel}
        aria-invalid={field?.invalid ? true : undefined}
        aria-describedby={field?.describedBy}
        disabled={disabled}
        data-popup-open={open ? '' : undefined}
        data-disabled={disabled ? '' : undefined}
        className={cx('dtx-select-trigger', size === 'sm' && 'dtx-select-trigger--sm')}
        onClick={() => !disabled && setOpen((prev) => !prev)}
      >
        <span className="dtx-select-value" data-placeholder={selectedOption ? undefined : ''}>
          <ValueBody o={selectedOption} placeholder={placeholder} />
        </span>
        <IconChevronDown className="dtx-select-chev" aria-hidden="true" />
      </button>

      {open && (
        <div className="dtx-select-positioner dtx-select-positioner--inline">
          <div className="dtx-select-popup" role="dialog" aria-label={ariaLabel ?? placeholder}>
            {searchable && (
              <div className="dtx-select-search">
                <IconSearch aria-hidden="true" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    onSearchChange?.(e.target.value);
                    setHighlightIndex(0);
                  }}
                />
              </div>
            )}
            <div id={listboxId} role="listbox" aria-label={ariaLabel ?? placeholder}>
              {flat.length === 0 ? (
                <div className="dtx-select-empty">{emptyText}</div>
              ) : (
                groups.map((g, gi) => (
                  <Fragment key={g.label || gi}>
                    {gi > 0 && <div className="dtx-select-sep" role="separator" />}
                    {g.label && <div className="dtx-select-group-label">{g.label}</div>}
                    {g.items.map((o) => {
                      flatCursor += 1;
                      const idx = flatCursor;
                      const isSelected = o.value === current;
                      const isHighlighted = idx === highlightIndex;
                      return (
                        <button
                          key={o.value}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          disabled={o.disabled}
                          data-selected={isSelected ? '' : undefined}
                          data-highlighted={isHighlighted ? '' : undefined}
                          data-disabled={o.disabled ? '' : undefined}
                          className={cx('dtx-select-item dtx-select-item--btn', hasRich && 'dtx-select-item--rich')}
                          onMouseEnter={() => setHighlightIndex(idx)}
                          onClick={() => selectOption(o)}
                        >
                          <OptionBody o={o} />
                        </button>
                      );
                    })}
                  </Fragment>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
