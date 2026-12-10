import { useEffect, useRef } from 'react';

type EscapeLayer = { onEscape: () => void };

const stack: EscapeLayer[] = [];

function handleKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || stack.length === 0) return;
  event.preventDefault();
  event.stopPropagation();
  stack[stack.length - 1].onEscape();
}

/**
 * Registers an active Escape handler on a module-level LIFO stack so only the topmost layer handles Escape.
 */
export function useEscapeLayer(active: boolean, onEscape: () => void) {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!active) return undefined;
    const entry: EscapeLayer = { onEscape: () => onEscapeRef.current() };
    stack.push(entry);
    if (stack.length === 1) {
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      const idx = stack.indexOf(entry);
      if (idx !== -1) stack.splice(idx, 1);
      if (stack.length === 0) {
        document.removeEventListener('keydown', handleKeyDown);
      }
    };
  }, [active]);
}
