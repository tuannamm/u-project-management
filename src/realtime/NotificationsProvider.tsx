import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react';
import { Centrifuge, type Subscription } from 'centrifuge';
import { notificationApi, type NotificationRealtimeEvent, type NotificationRecord } from '../api/notificationApi';
import { useAuth } from '../auth/AuthProvider';
import { usePermissions } from '../permissions/PermissionsProvider';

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
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { api } = usePermissions();
  const { status, user, getToken } = useAuth();
  const notifications = useMemo(() => notificationApi(api), [api]);
  const [count, setCount] = useState(0);
  const [revision, bump] = useReducer((n: number) => n + 1, 0);
  const refresh = useCallback(() => { bump(); try { const channel = new BroadcastChannel('pm-notifications'); channel.postMessage('refresh'); channel.close(); } catch { /* BroadcastChannel may be unavailable. */ } }, []);
  useEffect(() => {
    try { const channel = new BroadcastChannel('pm-notifications'); channel.onmessage = () => bump(); return () => channel.close(); } catch { return undefined; }
  }, []);
  useEffect(() => {
    if (status !== 'authenticated') { setCount(0); return; }
    let live = true;
    notifications.unreadCount().then(result => { if (live) setCount(result.count); }).catch(() => undefined);
    return () => { live = false; };
  }, [notifications, status, revision]);
  useEffect(() => {
    if (status !== 'authenticated' || !user?.id) return;
    let client: Centrifuge | undefined;
    let subscription: Subscription | undefined;
    let live = true;
    getToken().then(token => {
      if (!live) return;
      client = new Centrifuge(process.env.REACT_APP_CENTRIFUGO_URL || 'ws://localhost:8000/connection/websocket', { token, getToken });
      client.on('connected', refresh);
      subscription = client.newSubscription(`#${user.id}`);
      subscription.on('publication', refresh);
      subscription.subscribe();
      client.connect();
    }).catch(() => undefined);
    return () => { live = false; subscription?.unsubscribe?.(); client?.disconnect(); };
  }, [status, user?.id, getToken, refresh]);
  return <NotificationsContext.Provider value={{ count, revision, refresh }}>{children}</NotificationsContext.Provider>;
}
export const useNotifications = () => useContext(NotificationsContext);
