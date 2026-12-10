import {
  cloneElement,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cx } from '../cx';
import { Kbd } from './Badge';
import { useEscapeLayer } from './escapeStack';
import { IconCheck, IconCircle } from './icons';

export type MenuAction = {
  label: string;
  onSelect?: () => void;
  href?: string;
  icon?: ReactNode;
  description?: string;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
};

export type MenuCheckbox = {
  type: 'checkbox';
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
};

export type MenuRadio = {
  type: 'radio';
  value: string;
  onValueChange: (value: string) => void;
  options: { value: string; label: string; disabled?: boolean }[];
};

export type MenuGroup = { type: 'group'; label: string; items: MenuEntry[] };
export type MenuEntry = MenuAction | MenuCheckbox | MenuRadio | MenuGroup | 'separator';

export type MenuProps = {
  items: MenuEntry[];
  trigger: ReactElement<{
    onClick?: (event: MouseEvent<HTMLElement>) => void;
    'aria-expanded'?: boolean;
    'aria-haspopup'?: 'menu';
    'aria-controls'?: string;
  }>;
  align?: 'start' | 'center' | 'end';
  className?: string;
};

function Action({ a, close }: { a: MenuAction; close: () => void }) {
  const cls = cx(
    'dtx-select-item dtx-select-item--btn',
    a.description && 'dtx-select-item--rich',
    a.danger && 'dtx-menu__danger',
  );
  const body = (
    <>
      {a.icon && (
        <span className="dtx-menu__icon" aria-hidden="true">
          {a.icon}
        </span>
      )}
      <span className="dtx-select-text">
        <span>{a.label}</span>
        {a.description && <small>{a.description}</small>}
      </span>
      {a.shortcut && <Kbd>{a.shortcut}</Kbd>}
    </>
  );
  if (a.href !== undefined && !a.disabled) {
    return (
      <a
        role="menuitem"
        className={cls}
        href={a.href}
        onClick={() => {
          a.onSelect?.();
          close();
        }}
      >
        {body}
      </a>
    );
  }
  return (
    <button
      type="button"
      role="menuitem"
      className={cls}
      disabled={a.disabled}
      onClick={() => {
        if (a.disabled) return;
        a.onSelect?.();
        close();
      }}
    >
      {body}
    </button>
  );
}

function Entries({ items, close }: { items: MenuEntry[]; close: () => void }) {
  return (
    <>
      {items.map((e, i) => {
        if (e === 'separator') return <div key={i} className="dtx-select-sep" role="separator" />;
        if (!('type' in e)) return <Action key={i} a={e} close={close} />;
        if (e.type === 'group') {
          return (
            <div key={i} role="group" aria-label={e.label}>
              <div className="dtx-select-group-label">{e.label}</div>
              <Entries items={e.items} close={close} />
            </div>
          );
        }
        if (e.type === 'checkbox') {
          return (
            <button
              key={i}
              type="button"
              role="menuitemcheckbox"
              aria-checked={e.checked}
              disabled={e.disabled}
              className="dtx-select-item dtx-select-item--btn"
              onClick={() => !e.disabled && e.onCheckedChange(!e.checked)}
            >
              <span className="dtx-menu__mark">{e.checked && <IconCheck aria-hidden="true" />}</span>
              <span className="dtx-select-text">{e.label}</span>
            </button>
          );
        }
        return (
          <div key={i} role="radiogroup">
            {e.options.map((o) => {
              const checked = e.value === o.value;
              return (
                <button
                  key={o.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={checked}
                  disabled={o.disabled}
                  className="dtx-select-item dtx-select-item--btn"
                  onClick={() => !o.disabled && e.onValueChange(o.value)}
                >
                  <span className="dtx-menu__mark">{checked && <IconCircle className="dtx-menu__dot" aria-hidden="true" />}</span>
                  <span className="dtx-select-text">{o.label}</span>
                </button>
              );
            })}
          </div>
        );
      })}
    </>
  );
}

/**
 * Accessible menu behind a trigger button. Supports actions, checkboxes, radios, groups and keyboard navigation.
 */
export function Menu({ items, trigger, align = 'start', className }: MenuProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  const focusTrigger = () => {
    const trig = rootRef.current?.querySelector<HTMLElement>('[aria-haspopup="menu"]');
    trig?.focus();
  };

  useEscapeLayer(open, () => {
    setOpen(false);
    focusTrigger();
  });

  useEffect(() => {
    if (!open) return undefined;
    queueMicrotask(() => {
      const first = popupRef.current?.querySelector<HTMLElement>('[role^="menuitem"]:not(:disabled)');
      first?.focus();
    });

    const onMouseDown = (event: globalThis.MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [open]);

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const nodes = Array.from(popupRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') ?? []);
    if (nodes.length === 0) return;
    const idx = nodes.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      nodes[(idx + 1) % nodes.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      nodes[(idx - 1 + nodes.length) % nodes.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      nodes[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      nodes[nodes.length - 1]?.focus();
    }
  }

  const triggerNode = cloneElement(trigger, {
    'aria-expanded': open,
    'aria-haspopup': 'menu',
    'aria-controls': open ? menuId : undefined,
    onClick: (event: MouseEvent<HTMLElement>) => {
      trigger.props.onClick?.(event);
      setOpen((prev) => !prev);
    },
  });

  return (
    <div ref={rootRef} className="dtx-menu-root">
      {triggerNode}
      {open && (
        <div
          className={cx(
            'dtx-select-positioner dtx-select-positioner--inline',
            align === 'end' && 'dtx-select-positioner--end',
          )}
        >
          <div
            ref={popupRef}
            id={menuId}
            role="menu"
            className={cx('dtx-select-popup dtx-menu', className)}
            onKeyDown={onMenuKeyDown}
          >
            <Entries
              items={items}
              close={() => {
                setOpen(false);
                focusTrigger();
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
