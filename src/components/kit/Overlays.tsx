import {
  cloneElement,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { cx } from '../cx';
import { Badge, toneIcon, type StatusTone } from './Badge';
import { Button } from './Button';
import { useEscapeLayer } from './escapeStack';
import { IconX } from './icons';

const CloseCtx = createContext<(() => void) | null>(null);

const FOCUSABLE =
  'button, [href], input, select, textarea, [tabindex]';

/** Tabbable elements inside the panel, in DOM order. */
function tabbables(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.matches(':disabled, [tabindex="-1"], input[type="hidden"]') && !el.closest('[hidden], [inert]'),
  );
}

/** Open modals, oldest first: only the last one answers Escape and Tab. */
const modalStack: object[] = [];

/**
 * Focus in on open, trap Tab, close on Escape, give focus back on close.
 * The effect depends on `isOpen` only: `close` is read from a ref, so an inline `onOpenChange`
 * never re-runs it (which would pull focus out of the field being typed in).
 */
function useModalBehavior(isOpen: boolean, close: () => void, panelRef: React.RefObject<HTMLDivElement | null>) {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  useEscapeLayer(isOpen, () => closeRef.current());

  useEffect(() => {
    if (!isOpen) return undefined;
    const token = {};
    modalStack.push(token);
    const prevFocus = document.activeElement as HTMLElement | null;
    queueMicrotask(() => {
      const panel = panelRef.current;
      if (!panel || panel.contains(document.activeElement)) return;
      (tabbables(panel)[0] ?? panel).focus();
    });
    const onKeyDown = (event: KeyboardEvent) => {
      const panel = panelRef.current;
      if (!panel || modalStack[modalStack.length - 1] !== token) return;
      if (event.key !== 'Tab') return;
      const items = tabbables(panel);
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = !panel.contains(active) || active === panel;
      if (!first) {
        event.preventDefault();
        panel.focus();
      } else if (event.shiftKey && (outside || active === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (outside || active === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      modalStack.splice(modalStack.indexOf(token), 1);
      prevFocus?.focus?.();
    };
  }, [isOpen, panelRef]);
}

export function Dialog({
  trigger,
  title,
  description,
  children,
  footer,
  open,
  defaultOpen = false,
  onOpenChange,
}: {
  trigger?: ReactElement<{ onClick?: (e: MouseEvent<HTMLElement>) => void }>;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [inner, setInner] = useState(defaultOpen);
  const isOpen = open ?? inner;
  const setOpen = useCallback(
    (next: boolean) => {
      if (open === undefined) setInner(next);
      onOpenChange?.(next);
    },
    [open, onOpenChange],
  );
  const close = useCallback(() => setOpen(false), [setOpen]);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();

  useModalBehavior(isOpen, close, panelRef);

  const modal =
    isOpen && typeof document !== 'undefined'
      ? createPortal(
          <CloseCtx.Provider value={close}>
            <div className="dtx-backdrop" onClick={close} aria-hidden="true" />
            <div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              aria-describedby={description ? descId : undefined}
              tabIndex={-1}
              className="dtx-dialog"
            >
              <h2 id={titleId} className="dtx-dialog__title">
                {title}
              </h2>
              {description && (
                <p id={descId} className="dtx-dialog__desc">
                  {description}
                </p>
              )}
              {children}
              {footer && <div className="dtx-dialog__foot">{footer}</div>}
            </div>
          </CloseCtx.Provider>,
          document.body,
        )
      : null;

  return (
    <>
      {trigger &&
        cloneElement(trigger, {
          onClick: (e: MouseEvent<HTMLElement>) => {
            trigger.props.onClick?.(e);
            e.currentTarget.focus(); // Safari does not focus a clicked button; close returns here.
            setOpen(true);
          },
        })}
      {modal}
    </>
  );
}

export function DialogClose({ children }: { children: ReactElement<{ onClick?: (e: MouseEvent<HTMLElement>) => void }> }) {
  const close = useContext(CloseCtx);
  return cloneElement(children, {
    onClick: (e: MouseEvent<HTMLElement>) => {
      children.props.onClick?.(e);
      close?.();
    },
  });
}

export type DrawerProps = {
  trigger?: ReactElement<{ onClick?: (e: MouseEvent<HTMLElement>) => void }>;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  side?: 'right' | 'left' | 'bottom';
  size?: 'sm' | 'md' | 'lg';
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

export function Drawer({
  trigger,
  title,
  description,
  children,
  footer,
  side = 'right',
  size = 'md',
  open,
  defaultOpen = false,
  onOpenChange,
  className,
}: DrawerProps) {
  const { t } = useTranslation('shared');
  const [inner, setInner] = useState(defaultOpen);
  const isOpen = open ?? inner;
  const setOpen = useCallback(
    (next: boolean) => {
      if (open === undefined) setInner(next);
      onOpenChange?.(next);
    },
    [open, onOpenChange],
  );
  const close = useCallback(() => setOpen(false), [setOpen]);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();

  useModalBehavior(isOpen, close, panelRef);

  const panel =
    isOpen && typeof document !== 'undefined'
      ? createPortal(
          <CloseCtx.Provider value={close}>
            <div className="dtx-backdrop" onClick={close} aria-hidden="true" />
            <div className="dtx-drawer-viewport">
              <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={description ? descId : undefined}
                tabIndex={-1}
                className={cx(
                  'dtx-drawer',
                  `dtx-drawer--${side}`,
                  side !== 'bottom' && size !== 'md' && `dtx-drawer--${size}`,
                  className,
                )}
              >
                {side === 'bottom' && <div className="dtx-drawer__handle" aria-hidden="true" />}
                <div className="dtx-drawer__head">
                  <div className="dtx-drawer__heading">
                    <h2 id={titleId} className="dtx-dialog__title">
                      {title}
                    </h2>
                    {description && (
                      <p id={descId} className="dtx-dialog__desc">
                        {description}
                      </p>
                    )}
                  </div>
                  <Button variant="ghost" size="sm" icon aria-label={t('close')} onClick={close}>
                    <IconX size={18} />
                  </Button>
                </div>
                <div className="dtx-drawer__body">{children}</div>
                {footer && <div className="dtx-drawer__foot">{footer}</div>}
              </div>
            </div>
          </CloseCtx.Provider>,
          document.body,
        )
      : null;

  return (
    <>
      {trigger &&
        cloneElement(trigger, {
          onClick: (e: MouseEvent<HTMLElement>) => {
            trigger.props.onClick?.(e);
            e.currentTarget.focus(); // Safari does not focus a clicked button; close returns here.
            setOpen(true);
          },
        })}
      {panel}
    </>
  );
}

export function DrawerClose({ children }: { children: ReactElement<{ onClick?: (e: MouseEvent<HTMLElement>) => void }> }) {
  const close = useContext(CloseCtx);
  return cloneElement(children, {
    onClick: (e: MouseEvent<HTMLElement>) => {
      children.props.onClick?.(e);
      close?.();
    },
  });
}

export type ToastTone = StatusTone;
export type ToastOptions = {
  title: string;
  description?: string;
  tone?: ToastTone;
  icon?: ReactNode;
  timeout?: number;
};

interface ToastEntry extends ToastOptions {
  id: string;
}

const ToastCtx = createContext<((opts: ToastOptions) => string) | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t: translate } = useTranslation('shared');
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: string) => {
    setToasts((cur) => cur.filter((t) => t.id !== id));
  }, []);

  const add = useCallback(
    ({ title, description, tone, icon, timeout = tone === 'err' ? 0 : 4000 }: ToastOptions) => {
      const id = `toast-${++counter.current}`;
      setToasts((cur) => [...cur, { id, title, description, tone, icon, timeout }]);
      if (timeout > 0) {
        setTimeout(() => dismiss(id), timeout);
      }
      return id;
    },
    [dismiss],
  );

  const value = useMemo(() => add, [add]);

  return (
    <ToastCtx.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div className="dtx-toast-viewport" aria-live="polite">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="dtx-toast"
              data-tone={t.tone}
              role={t.tone === 'err' ? 'alert' : 'status'}
            >
              <div className="dtx-toast__content">
                {t.icon ??
                  (t.tone && (
                    <Badge tone={t.tone} size="sm" icon={toneIcon[t.tone]} aria-hidden="true" />
                  ))}
                <div className="dtx-toast__text">
                  <p className="dtx-toast__title">{t.title}</p>
                  {t.description && <p className="dtx-toast__desc">{t.description}</p>}
                </div>
                <button
                  type="button"
                  className="dtx-toast__close"
                  aria-label={translate('close')}
                  onClick={() => dismiss(t.id)}
                >
                  <IconX size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const add = useContext(ToastCtx);
  if (!add) throw new Error('useToast must be used inside <ToastProvider>');
  return add;
}
