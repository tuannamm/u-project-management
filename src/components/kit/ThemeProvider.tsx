import { useTranslation } from 'react-i18next';
import '../../i18n';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { IconMoon, IconSun } from './icons';

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'dtx-theme';

function readStoredMode(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark') return raw;
  } catch {
    // localStorage blocked or unavailable
  }
  return 'system';
}

function writeStoredMode(mode: ThemeMode) {
  try {
    if (mode === 'system') {
      window.localStorage.removeItem(THEME_STORAGE_KEY);
    } else {
      window.localStorage.setItem(THEME_STORAGE_KEY, mode);
    }
  } catch {
    // localStorage blocked or unavailable
  }
}

function readOsDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export interface ThemeContextValue {
  mode: ThemeMode;
  resolved: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readStoredMode);
  const [osDark, setOsDark] = useState<boolean>(readOsDark);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setOsDark(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setOsDark(event.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    const el = document.documentElement;
    if (mode === 'system') {
      el.removeAttribute('data-theme');
    } else {
      el.dataset.theme = mode;
    }
    writeStoredMode(mode);
  }, [mode]);

  const resolved: ResolvedTheme = mode === 'system' ? (osDark ? 'dark' : 'light') : mode;

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
  }, []);

  const toggle = useCallback(() => {
    setModeState((cur) => {
      const currentResolved: ResolvedTheme = cur === 'system' ? (osDark ? 'dark' : 'light') : cur;
      return currentResolved === 'dark' ? 'light' : 'dark';
    });
  }, [osDark]);

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, resolved, setMode, toggle }),
    [mode, resolved, setMode, toggle],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}

export function ThemeToggle() {
  const { resolved, toggle } = useTheme();
  const { t } = useTranslation();
  const isDark = resolved === 'dark';
  const label = t(isDark ? 'light' : 'dark');
  return (
    <Button
      variant="ghost"
      icon
      aria-label={label}
      title={label}
      aria-pressed={isDark}
      onClick={toggle}
    >
      {isDark ? <IconSun aria-hidden="true" /> : <IconMoon aria-hidden="true" />}
    </Button>
  );
}
