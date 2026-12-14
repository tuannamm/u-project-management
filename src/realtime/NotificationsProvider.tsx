import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { Centrifuge, type Subscription } from 'centrifuge';
import { notificationApi, type NotificationRealtimeEvent, type NotificationRecord } from '../api/notificationApi';
import { sharePending } from '../api/sharePending';
import { useAuth } from '../auth/AuthProvider';
import { usePermissions } from '../permissions/PermissionsProvider';
import { exportNotification } from './ExportDownloads';
import {
  DashboardRealtimeContext,
  createDashboardRealtimeBus,
  isDashboardChangedPayload,
  type DashboardRealtimeBus,
} from './dashboardRealtime';

export function applyNotificationEvent(items: NotificationRecord[], event: NotificationRealtimeEvent): NotificationRecord[] {
  switch (event.kind) {
    case 'created': return [event.notification, ...items.filter(item => item.id !== event.notification.id)];
    case 'read': return items.map(item => item.id === event.id ? { ...item, readAt: event.readAt } : item);
    case 'read_all': return items.map(item => ({ ...item, readAt: item.readAt || event.readAt }));
    case 'deleted': return items.filter(item => item.id !== event.id);
    case 'deleted_all': return [];
  }
}

type Context = { count: number; revision: number; refresh: () => void };
const NotificationsContext = createContext<Context>({ count: 0, revision: 0, refresh: () => undefined });
export function NotificationsProvider({
  children,
  dashboardBus,
}: {
  children: ReactNode;
  dashboardBus?: DashboardRealtimeBus;
}) {
  const { api } = usePermissions();
  const { status, user, getToken } = useAuth();
  const notifications = useMemo(() => notificationApi(api), [api]);
  const [count, setCount] = useState(0);
  const [revision, bump] = useReducer((n: number) => n + 1, 0);
  const ownedBus = useMemo(() => (dashboardBus ? null : createDashboardRealtimeBus()), [dashboardBus]);
  const bus = dashboardBus ?? ownedBus!;
  useEffect(() => () => ownedBus?.dispose(), [ownedBus]);
  // Một channel cho cả gửi lẫn nhận: channel không nhận tin của chính nó, nên tab này không tải lại hai lần.
  const channel = useRef<BroadcastChannel | null>(null);
  const refresh = useCallback(() => { bump(); try { channel.current?.postMessage('refresh'); } catch { /* Channel may be closed. */ } }, []);
  useEffect(() => {
    try { const opened = new BroadcastChannel('pm-notifications'); opened.onmessage = () => bump(); channel.current = opened; return () => { channel.current = null; opened.close(); }; } catch { return undefined; }
  }, []);
  useEffect(() => {
    if (status !== 'authenticated') { setCount(0); return; }
    let live = true;
    sharePending(api, `unread:${revision}`, notifications.unreadCount).then(result => { if (live) setCount(result.count); }).catch(() => undefined);
    return () => { live = false; };
  }, [api, notifications, status, revision]);
  useEffect(() => {
    if (status !== 'authenticated' || !user?.id) return;
    let client: Centrifuge | undefined;
    let subscription: Subscription | undefined;
    let live = true;
    let hasConnected = false;
    let wasDisconnected = false;
    getToken().then(token => {
      if (!live) return;
      client = new Centrifuge(process.env.REACT_APP_CENTRIFUGO_URL || 'ws://localhost:8000/connection/websocket', { token, getToken });
      client.on('disconnected', () => {
        wasDisconnected = true;
      });
      client.on('connected', () => {
        refresh();
        if (hasConnected || wasDisconnected) {
          wasDisconnected = false;
          bus.publishReconnect();
        }
        hasConnected = true;
      });
      subscription = client.newSubscription(`#${user.id}`);
      subscription.on('publication', (ctx?: { data?: unknown }) => {
        const payload = ctx?.data;
        if (isDashboardChangedPayload(payload)) {
          bus.publishScopes(payload.scopes);
          return;
        }
        exportNotification(payload);
        refresh();
      });
      subscription.subscribe();
      client.connect();
    }).catch(() => undefined);
    return () => { live = false; subscription?.unsubscribe?.(); client?.disconnect(); };
  }, [status, user?.id, getToken, refresh, bus]);
  const value = useMemo(() => ({ count, revision, refresh }), [count, revision, refresh]);
  return (
    <NotificationsContext.Provider value={value}>
      <DashboardRealtimeContext.Provider value={bus}>{children}</DashboardRealtimeContext.Provider>
    </NotificationsContext.Provider>
  );
}
export const useNotifications = () => useContext(NotificationsContext);
