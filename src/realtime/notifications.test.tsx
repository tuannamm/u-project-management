import { act, render, screen, waitFor, within } from '@testing-library/react';
import i18n from '../i18n';
import userEvent from '@testing-library/user-event';
import type { NotificationRecord } from '../api/notificationApi';
import { fakeApi, renderWithAccess } from '../testUtils';
import { NotificationBell, notificationPath } from '../components/notifications/NotificationBell';
import {
  formatNotificationBody,
  formatNotificationTitle,
  notificationTemplateLabel,
  notificationTemplateTone,
} from '../components/notifications/notificationLabels';
import { NotificationsPage } from '../pages/notifications/NotificationsPage';
import { applyNotificationEvent } from './NotificationsProvider';

jest.mock('./NotificationsProvider', () => {
  const actual = jest.requireActual('./NotificationsProvider');
  return { ...actual, useNotifications: () => ({ count: 105, revision: 0, refresh: jest.fn() }) };
});
const item: NotificationRecord = { id: 'n', userId: 'u', template: '', title: 'Tin', body: '', params: {}, source: '', sourceEventId: '', createdAt: '', readAt: null };

it('switches the page and server-provided notification content', async () => {
  const fake = fakeApi({ 'GET /notifications?limit=10': () => ({ items: [{ ...item, content: { vi: { title: 'Xin chào', body: 'Nội dung' }, en: { title: 'Hello', body: 'Message' } } }], pageInfo: {} }) });
  render(renderWithAccess(<NotificationsPage />, { permissions: [], api: fake.api, path: '/notifications' }).element);
  await screen.findByText('Xin chào');
  await act(async () => { await i18n.changeLanguage('en'); });
  expect(screen.getByRole('heading', { name: 'Notifications' })).toBeInTheDocument();
  expect(screen.getByText('Hello')).toBeInTheDocument();
  expect(screen.getByText('Message')).toBeInTheDocument();
});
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
  expect((await screen.findAllByText('Dự án đã được duyệt')).length).toBeGreaterThanOrEqual(1);
  expect(screen.getAllByText('Dự án cần duyệt').length).toBeGreaterThanOrEqual(1);
  expect(screen.getAllByText('Dự án bị từ chối').length).toBeGreaterThanOrEqual(1);
});

it('bell dropdown shows rows, marks all read, and has an empty state', async () => {
  const fake = fakeApi({
    'GET /notifications?limit=5': () => ({ items: [{ ...item, body: 'Nội dung', createdAt: new Date().toISOString() }] }),
    'POST /notifications/read-all': () => ({ updatedCount: 1, readAt: 'now' }),
  });
  render(renderWithAccess(<NotificationBell />, { permissions: [], api: fake.api }).element);
  userEvent.click(screen.getByRole('button', { name: /Thông báo, 105/ }));
  expect(await screen.findByRole('button', { name: /Chưa đọc: Tin.*Nội dung.*Vừa xong/ })).toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }));
  await waitFor(() => expect(fake.calls.some((c) => c.route === 'POST /notifications/read-all')).toBe(true));
  userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('bell dropdown empty state', async () => {
  const fake = fakeApi({ 'GET /notifications?limit=5': () => ({ items: [] }) });
  render(renderWithAccess(<NotificationBell />, { permissions: [], api: fake.api }).element);
  userEvent.click(screen.getByRole('button', { name: /Thông báo, 105/ }));
  expect(await screen.findByText('Chưa có thông báo nào')).toBeInTheDocument();
});

it('notifications page asks before deleting everything', async () => {
  const fake = fakeApi({
    'GET /notifications?limit=10': () => ({ items: [item], pageInfo: { hasNext: false } }),
    'DELETE /notifications': () => null,
  });
  render(renderWithAccess(<NotificationsPage />, { permissions: [], api: fake.api }).element);
  await screen.findByRole('link', { name: /Tin/ });
  userEvent.click(screen.getByRole('button', { name: 'Xóa tất cả' }));
  expect(fake.calls.some((c) => c.route === 'DELETE /notifications')).toBe(false);
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xóa tất cả' }));
  await waitFor(() => expect(fake.calls.some((c) => c.route === 'DELETE /notifications')).toBe(true));
});

it('maps task.due_soon label, warning tone, localized content, and task detail link', async () => {
  expect(notificationTemplateLabel('task.due_soon')).toBe('Task sắp đến hạn');
  expect(notificationTemplateTone('task.due_soon')).toBe('warn');

  const dueSoonItem: NotificationRecord = {
    ...item,
    id: 'n-due',
    template: 'task.due_soon',
    title: 'Task sắp đến hạn',
    body: 'PRJ-12 “Hoàn thiện API” còn 2 ngày đến hạn (15/12)',
    content: {
      vi: { title: 'Task sắp đến hạn', body: 'PRJ-12 “Hoàn thiện API” còn 2 ngày đến hạn (15/12)' },
      en: { title: 'Task due soon', body: 'PRJ-12 “Hoàn thiện API” is due in 2 days (Dec 15)' },
    },
    link: { type: 'task', id: 'task-42' },
  };

  expect(notificationPath(dueSoonItem)).toBe('/tasks/task-42');

  const fake = fakeApi({
    'GET /notifications?limit=10': () => ({ items: [dueSoonItem], pageInfo: {} }),
  });
  render(renderWithAccess(<NotificationsPage />, { permissions: [], api: fake.api, path: '/notifications' }).element);
  const link = await screen.findByRole('link', { name: /PRJ-12 “Hoàn thiện API” còn 2 ngày đến hạn \(15\/12\)/ });
  expect(link).toHaveAttribute('href', '/tasks/task-42');
  expect(screen.getAllByText('Task sắp đến hạn').length).toBeGreaterThanOrEqual(2);

  await act(async () => { await i18n.changeLanguage('en'); });
  expect(notificationTemplateLabel('task.due_soon')).toBe('Task due soon');
  expect(screen.getByText('PRJ-12 “Hoàn thiện API” is due in 2 days (Dec 15)')).toBeInTheDocument();
  expect(screen.getAllByText('Task due soon').length).toBeGreaterThanOrEqual(2);
});

it('maps user and workflow notification links to their detail routes', async () => {
  const userItem: NotificationRecord = {
    ...item,
    id: 'n-user',
    template: 'user.status_drift_detected',
    title: 'Account status drift detected',
    body: 'Account Alex has a status mismatch.',
    link: { type: 'user', id: 'u-1' },
  };
  const workflowItem: NotificationRecord = {
    ...item,
    id: 'n-wf',
    template: 'workflow.completed',
    title: 'Offboarding completed',
    body: 'Offboarding completed for Alex',
    link: { type: 'workflow', id: 'wf-1' },
  };

  expect(notificationPath(userItem)).toBe('/user-management/users/u-1');
  expect(notificationPath({ ...userItem, link: { type: 'user', id: 'a/b' } })).toBe('/user-management/users/a%2Fb');
  expect(notificationPath(workflowItem)).toBe('/workflows/wf-1');

  const fake = fakeApi({
    'GET /notifications?limit=10': () => ({ items: [userItem, workflowItem], pageInfo: {} }),
  });
  render(renderWithAccess(<NotificationsPage />, { permissions: [], api: fake.api, path: '/notifications' }).element);
  expect(await screen.findByRole('link', { name: /Account Alex has a status mismatch/ })).toHaveAttribute('href', '/user-management/users/u-1');
  expect(screen.getByRole('link', { name: /Offboarding completed for Alex/ })).toHaveAttribute('href', '/workflows/wf-1');
});
