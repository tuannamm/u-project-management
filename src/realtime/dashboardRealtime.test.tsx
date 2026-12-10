import { useCallback, useMemo, useRef } from 'react';
import { act, render, screen } from '@testing-library/react';
import { PermissionsContext, type PermissionsContextValue } from '../permissions/PermissionsProvider';
import { useDashboardWidget } from '../pages/dashboard/useDashboardWidget';
import { fakeApi } from '../testUtils';
import {
  NotificationsProvider,
  useNotifications,
} from './NotificationsProvider';
import {
  createDashboardRealtimeBus,
  DashboardRealtimeProvider,
  type DashboardScope,
} from './dashboardRealtime';

type Handler = (payload?: unknown) => void;
const clientListeners: Record<string, Handler[]> = {};
const subListeners: Record<string, Handler[]> = {};
const mockGetToken = jest.fn().mockResolvedValue('tok');

jest.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'authenticated',
    user: { id: 'user-1', username: 'alice' },
    getToken: mockGetToken,
  }),
}));

jest.mock('centrifuge', () => ({
  Centrifuge: class {
    on(event: string, fn: Handler) {
      clientListeners[event] = clientListeners[event] ?? [];
      clientListeners[event].push(fn);
    }
    newSubscription() {
      return {
        on(event: string, fn: Handler) {
          subListeners[event] = subListeners[event] ?? [];
          subListeners[event].push(fn);
        },
        subscribe() {},
        unsubscribe() {},
      };
    }
    connect() {}
    disconnect() {}
  },
}));

function resetCentrifugeListeners() {
  for (const key of Object.keys(clientListeners)) delete clientListeners[key];
  for (const key of Object.keys(subListeners)) delete subListeners[key];
}

function emitClient(event: string, payload?: unknown) {
  (clientListeners[event] ?? []).forEach((fn) => fn(payload));
}

function emitPublication(data?: unknown) {
  (subListeners.publication ?? []).forEach((fn) => fn(data === undefined ? undefined : { data }));
}

describe('dashboard realtime over Centrifugo', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetCentrifugeListeners();
    mockGetToken.mockResolvedValue('tok');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('routes dashboard.changed signals without refreshing notifications, keeps notification handling intact, and refetches visible subscribers on reconnect', async () => {
    let unreadCalls = 0;
    const fake = fakeApi({
      'GET /notifications/unread-count': () => ({ count: ++unreadCalls }),
    });
    const permValue: PermissionsContextValue = {
      status: 'ready',
      role: null,
      permissions: new Set(),
      api: fake.api,
      refresh: () => undefined,
      can: () => false,
    };

    const bus = createDashboardRealtimeBus(250);
    const meListener = jest.fn();
    const companyListener = jest.fn();
    bus.subscribe(['me'], meListener);
    bus.subscribe(['company'], companyListener);

    function Probe() {
      const { count } = useNotifications();
      return <span data-testid="unread">{count}</span>;
    }

    render(
      <PermissionsContext.Provider value={permValue}>
        <NotificationsProvider dashboardBus={bus}>
          <Probe />
        </NotificationsProvider>
      </PermissionsContext.Provider>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId('unread')).toHaveTextContent('1');
    expect(unreadCalls).toBe(1);

    // Initial connected triggers notification refresh only, NOT dashboard reconnect refetch
    act(() => {
      emitClient('connected');
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(unreadCalls).toBe(2);
    expect(meListener).not.toHaveBeenCalled();

    // Burst of 15 dashboard.changed signals -> debounced to 1 call only for matching scope
    act(() => {
      for (let i = 0; i < 15; i += 1) {
        emitPublication({ kind: 'dashboard.changed', scopes: ['me'] });
      }
      jest.advanceTimersByTime(249);
    });
    expect(meListener).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(meListener).toHaveBeenCalledTimes(1);
    expect(meListener).toHaveBeenCalledWith('scopes');
    expect(companyListener).not.toHaveBeenCalled();
    expect(unreadCalls).toBe(2);

    // Normal notification publication still refreshes unread count without triggering dashboard
    act(() => {
      emitPublication({ kind: 'created', notification: { id: 'n1' } });
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(unreadCalls).toBe(3);
    expect(meListener).toHaveBeenCalledTimes(1);

    // Reconnect refreshes all visible dashboard subscribers
    act(() => {
      emitClient('disconnected');
      emitClient('connected');
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(meListener).toHaveBeenCalledTimes(2);
    expect(meListener).toHaveBeenLastCalledWith('reconnect');
    expect(companyListener).toHaveBeenCalledTimes(1);
    expect(companyListener).toHaveBeenLastCalledWith('reconnect');

    bus.dispose();
  });

  it('prevents re-render storms on unaffected siblings and parents when rapid realtime signals arrive', async () => {
    const bus = createDashboardRealtimeBus(200);
    let meCalls = 0;
    let companyCalls = 0;
    let parentRenders = 0;
    let siblingRenders = 0;
    let affectedRenders = 0;

    function AffectedWidget() {
      affectedRenders += 1;
      const scopes = useMemo<DashboardScope[]>(() => ['me'], []);
      const load = useCallback(async () => ({ value: `me-${++meCalls}` }), []);
      const { containerRef, data } = useDashboardWidget({ load, scopes });
      return (
        <div ref={containerRef} data-testid="affected">
          {data?.value ?? 'loading'}
        </div>
      );
    }

    function UnaffectedSibling() {
      siblingRenders += 1;
      const scopes = useMemo<DashboardScope[]>(() => ['company'], []);
      const load = useCallback(async () => ({ value: `company-${++companyCalls}` }), []);
      const { containerRef, data } = useDashboardWidget({ load, scopes });
      return (
        <div ref={containerRef} data-testid="sibling">
          {data?.value ?? 'loading'}
        </div>
      );
    }

    function Parent() {
      parentRenders += 1;
      const mountedRef = useRef(true);
      void mountedRef;
      return (
        <>
          <AffectedWidget />
          <UnaffectedSibling />
        </>
      );
    }

    render(
      <DashboardRealtimeProvider bus={bus}>
        <Parent />
      </DashboardRealtimeProvider>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId('affected')).toHaveTextContent('me-1');
    expect(screen.getByTestId('sibling')).toHaveTextContent('company-1');
    const baselineParentRenders = parentRenders;
    const baselineSiblingRenders = siblingRenders;
    const baselineAffectedRenders = affectedRenders;

    // 20 rapid signals for 'me' and 'project:x'
    act(() => {
      for (let i = 0; i < 20; i += 1) {
        bus.publishScopes(['me', 'project:x']);
      }
      jest.advanceTimersByTime(250);
    });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(meCalls).toBe(2);
    expect(companyCalls).toBe(1);
    expect(screen.getByTestId('affected')).toHaveTextContent('me-2');
    expect(parentRenders).toBe(baselineParentRenders);
    expect(siblingRenders).toBe(baselineSiblingRenders);
    // Only the affected widget re-rendered for refetching + resolved data (not 20x!)
    expect(affectedRenders - baselineAffectedRenders).toBeLessThanOrEqual(2);

    bus.dispose();
  });
});
