import { render, screen } from '@testing-library/react';
import type { NotificationRecord } from '../api/notificationApi';
import { fakeApi, renderWithAccess } from '../testUtils';
import { NotificationBell } from '../components/notifications/NotificationBell';
import { applyNotificationEvent } from './NotificationsProvider';

jest.mock('./NotificationsProvider', () => {
  const actual = jest.requireActual('./NotificationsProvider');
  return { ...actual, useNotifications: () => ({ count: 105, revision: 0, refresh: jest.fn() }) };
});
const item: NotificationRecord = { id: 'n', userId: 'u', template: '', title: 'Tin', body: '', params: {}, source: '', sourceEventId: '', createdAt: '', readAt: null };
it('applies all realtime event kinds', () => {
  expect(applyNotificationEvent([], { kind: 'created', notification: item })).toEqual([item]);
  expect(applyNotificationEvent([item], { kind: 'read', id: 'n', readAt: 'now' })[0].readAt).toBe('now');
  expect(applyNotificationEvent([item], { kind: 'read_all', readAt: 'now', updatedCount: 1 })[0].readAt).toBe('now');
  expect(applyNotificationEvent([item], { kind: 'deleted', id: 'n' })).toEqual([]);
  expect(applyNotificationEvent([item], { kind: 'deleted_all', deletedCount: 1 })).toEqual([]);
});
it('shows an accessible unread badge', () => {
  const { element } = renderWithAccess(<NotificationBell />, { permissions: [], api: fakeApi({}).api });
  render(element);
  expect(screen.getByRole('button', { name: 'Thông báo, 105 chưa đọc' })).toHaveTextContent('99+');
});
