import { render, screen } from '@testing-library/react';
import type { NotificationRecord } from '../api/notificationApi';
import { fakeApi, renderWithAccess } from '../testUtils';
import { NotificationBell } from '../components/notifications/NotificationBell';
import {
  formatNotificationBody,
  formatNotificationTitle,
  notificationTemplateLabel,
} from '../components/notifications/notificationLabels';
import { NotificationsPage } from '../pages/notifications/NotificationsPage';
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

it('maps project.submitted, project.review_approved, and project.review_rejected notification labels', async () => {
  expect(notificationTemplateLabel('project.submitted')).toBe('Dự án cần duyệt');
  expect(notificationTemplateLabel('project.review_approved')).toBe('Dự án đã được duyệt');
  expect(notificationTemplateLabel('project.review_rejected')).toBe('Dự án bị từ chối');

  const submittedItem: NotificationRecord = {
    ...item,
    id: 'n-sub',
    template: 'project.submitted',
    title: '',
    body: '',
    params: { projectName: 'DXPM' },
    link: { type: 'project', id: 'p1' },
  };
  const rejectedItem: NotificationRecord = {
    ...item,
    id: 'n-rej',
    template: 'project.review_rejected',
    title: '',
    body: '',
    params: { projectName: 'DXPM', reason: 'Thiếu mô tả' },
    link: { type: 'project', id: 'p1' },
  };
  expect(formatNotificationTitle(submittedItem)).toBe('Dự án cần duyệt');
  expect(formatNotificationBody(submittedItem)).toBe('Dự án DXPM đã được nộp để duyệt.');
  expect(formatNotificationBody(rejectedItem)).toBe('Dự án DXPM bị từ chối: Thiếu mô tả');

  const fake = fakeApi({
    'GET /notifications?limit=10': () => ({
      items: [
        { ...submittedItem, title: 'Dự án cần duyệt', body: 'Dự án DXPM đã được nộp để duyệt' },
        { ...item, id: 'n-app', template: 'project.review_approved', title: 'Dự án đã được duyệt', body: 'Dự án DXPM đã được duyệt', link: { type: 'project', id: 'p1' } },
        rejectedItem,
      ],
      pageInfo: { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
    }),
  });
  const { element } = renderWithAccess(<NotificationsPage />, { permissions: [], api: fake.api, path: '/notifications' });
  render(element);
  expect(await screen.findByText('Dự án đã được duyệt')).toBeInTheDocument();
  expect(screen.getAllByText('Dự án cần duyệt').length).toBeGreaterThanOrEqual(1);
  expect(screen.getAllByText('Dự án bị từ chối').length).toBeGreaterThanOrEqual(1);
});
