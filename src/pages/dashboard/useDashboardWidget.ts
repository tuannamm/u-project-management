import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { errorMessage } from '../../api/errorMessage';
import { useDashboardRealtime, type DashboardScope } from '../../realtime/dashboardRealtime';

export function useInView(ref: RefObject<HTMLElement | null>) {
  const [state, setState] = useState(() =>
    typeof IntersectionObserver === 'undefined'
      ? { inView: true, activated: true }
      : { inView: false, activated: false },
  );

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setState((prev) => (prev.activated && prev.inView ? prev : { inView: true, activated: true }));
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        setState((prev) => {
          const nextActivated = prev.activated || visible;
          if (prev.inView === visible && prev.activated === nextActivated) return prev;
          return { inView: visible, activated: nextActivated };
        });
      },
      { rootMargin: '120px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return state;
}

export interface UseDashboardWidgetOptions<T> {
  load: () => Promise<T>;
  scopes: readonly DashboardScope[];
  enabled?: boolean;
  initialData?: T | null;
  refreshNonce?: number;
}

export interface DashboardWidgetState<T> {
  containerRef: RefObject<HTMLDivElement | null>;
  data: T | null;
  error: string | null;
  loading: boolean;
  refetching: boolean;
  retry: () => void;
}

/**
 * Hook quản lý từng widget độc lập:
 * - Chỉ tải khi cuộn vào vùng nhìn thấy (IntersectionObserver).
 * - Giữ nguyên dữ liệu cũ khi đang tải lại (không nhấp nháy).
 * - Chỉ tải lại khi nhận tín hiệu realtime khớp scope hoặc reconnect.
 */
export function useDashboardWidget<T>({
  load,
  scopes,
  enabled = true,
  initialData = null,
  refreshNonce = 0,
}: UseDashboardWidgetOptions<T>): DashboardWidgetState<T> {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { inView, activated } = useInView(containerRef);
  const bus = useDashboardRealtime();

  const [data, setData] = useState<T | null>(initialData);
  const [error, setError] = useState<string | null>(null);
  const [inFlight, setInFlight] = useState(false);

  const mountedRef = useRef(true);
  const reqIdRef = useRef(0);
  const staleRef = useRef(false);
  const seedLoadRef = useRef<(() => Promise<T>) | null>(initialData !== null ? load : null);
  const lastRefreshRef = useRef(refreshNonce);
  const inViewRef = useRef(inView);
  const activatedRef = useRef(activated);
  const enabledRef = useRef(enabled);

  inViewRef.current = inView;
  activatedRef.current = activated;
  enabledRef.current = enabled;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const execute = useCallback(() => {
    const id = ++reqIdRef.current;
    setInFlight(true);
    setError(null);
    load()
      .then((result) => {
        if (!mountedRef.current || id !== reqIdRef.current) return;
        setData(result);
      })
      .catch((failure: unknown) => {
        if (!mountedRef.current || id !== reqIdRef.current) return;
        setError(errorMessage(failure));
      })
      .finally(() => {
        if (!mountedRef.current || id !== reqIdRef.current) return;
        setInFlight(false);
      });
  }, [load]);

  useEffect(() => {
    if (!enabled || !activated) return undefined;
    if (seedLoadRef.current === load) return undefined;
    seedLoadRef.current = null;
    execute();
    return undefined;
  }, [enabled, activated, load, execute]);

  useEffect(() => {
    if (refreshNonce === lastRefreshRef.current) return;
    lastRefreshRef.current = refreshNonce;
    if (!enabled || !activated) return;
    seedLoadRef.current = null;
    execute();
  }, [refreshNonce, enabled, activated, execute]);

  const scopesKey = scopes.join('|');
  useEffect(() => {
    if (!enabled) return undefined;
    return bus.subscribe(scopes, () => {
      if (!enabledRef.current || !activatedRef.current) return;
      if (!inViewRef.current) {
        staleRef.current = true;
        return;
      }
      staleRef.current = false;
      seedLoadRef.current = null;
      execute();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bus, enabled, scopesKey, execute]);

  useEffect(() => {
    if (enabled && inView && activated && staleRef.current) {
      staleRef.current = false;
      seedLoadRef.current = null;
      execute();
    }
  }, [enabled, inView, activated, execute]);

  const retry = useCallback(() => {
    if (!enabled) return;
    seedLoadRef.current = null;
    execute();
  }, [enabled, execute]);

  return {
    containerRef,
    data,
    error,
    loading: data === null && inFlight,
    refetching: data !== null && inFlight,
    retry,
  };
}
