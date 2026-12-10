import { createContext, createElement, useContext, useEffect, useMemo, type ReactNode } from 'react';

export type DashboardScope = 'me' | 'projects' | 'company' | 'admin' | `project:${string}`;

export interface DashboardChangedEvent {
  kind: 'dashboard.changed';
  scopes: DashboardScope[];
}

export type DashboardRefreshReason = 'scopes' | 'reconnect';

export type DashboardChangeListener = (reason: DashboardRefreshReason) => void;

export interface DashboardRealtimeBus {
  subscribe: (scopes: readonly DashboardScope[], onChange: DashboardChangeListener) => () => void;
  publishScopes: (scopes: readonly string[]) => void;
  publishReconnect: () => void;
  dispose: () => void;
}

export function isDashboardChangedPayload(data: unknown): data is DashboardChangedEvent {
  if (typeof data !== 'object' || data === null) return false;
  const record = data as Record<string, unknown>;
  return (
    record.kind === 'dashboard.changed' &&
    Array.isArray(record.scopes) &&
    record.scopes.every((scope) => typeof scope === 'string')
  );
}

export function matchesDashboardScope(
  subscribed: readonly DashboardScope[],
  incoming: ReadonlySet<string>,
): boolean {
  return subscribed.some((scope) => incoming.has(scope));
}

export function createDashboardRealtimeBus(debounceMs = 300): DashboardRealtimeBus {
  const listeners = new Set<{ scopes: readonly DashboardScope[]; onChange: DashboardChangeListener }>();
  let pendingScopes = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  function flush() {
    timer = null;
    const batch = pendingScopes;
    pendingScopes = new Set<string>();
    if (batch.size === 0) return;
    for (const entry of Array.from(listeners)) {
      if (matchesDashboardScope(entry.scopes, batch)) {
        entry.onChange('scopes');
      }
    }
  }

  return {
    subscribe(scopes, onChange) {
      const entry = { scopes, onChange };
      listeners.add(entry);
      return () => {
        listeners.delete(entry);
      };
    },
    publishScopes(scopes) {
      if (scopes.length === 0) return;
      for (const scope of scopes) {
        pendingScopes.add(scope);
      }
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(flush, debounceMs);
    },
    publishReconnect() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      pendingScopes.clear();
      for (const entry of Array.from(listeners)) {
        entry.onChange('reconnect');
      }
    },
    dispose() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      pendingScopes.clear();
    },
  };
}

const NOOP_BUS: DashboardRealtimeBus = {
  subscribe: () => () => undefined,
  publishScopes: () => undefined,
  publishReconnect: () => undefined,
  dispose: () => undefined,
};

export const DashboardRealtimeContext = createContext<DashboardRealtimeBus>(NOOP_BUS);

export function DashboardRealtimeProvider({
  bus: externalBus,
  children,
}: {
  bus?: DashboardRealtimeBus;
  children: ReactNode;
}) {
  const ownedBus = useMemo(() => (externalBus ? null : createDashboardRealtimeBus()), [externalBus]);
  const bus = externalBus ?? ownedBus!;

  useEffect(() => () => ownedBus?.dispose(), [ownedBus]);

  return createElement(DashboardRealtimeContext.Provider, { value: bus }, children);
}

export const useDashboardRealtime = () => useContext(DashboardRealtimeContext);
