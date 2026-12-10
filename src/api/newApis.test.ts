import { fakeApi } from '../testUtils';
import { activityApi } from './activityApi';
import { ApiError } from './apiClient';
import { approvalApi } from './approvalApi';
import { errorMessage } from './errorMessage';
import { identityApi } from './identityApi';
import { notificationApi } from './notificationApi';

describe('new API clients (U1)', () => {
  it('calls approvalApi endpoints with exact paths and payloads', async () => {
    const emptyPage = { items: [], pageInfo: { limit: 20, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null } };
    const fake = fakeApi({
      'GET /approvals*': () => emptyPage,
      'GET /approvals/mine*': () => emptyPage,
      'GET /approvals/all*': () => emptyPage,
      'GET /approvals/a1': () => ({ id: 'a1' }),
      'POST /approvals/a1/approve': () => ({ id: 'a1', status: 'approved' }),
      'POST /approvals/a1/reject': () => ({ id: 'a1', status: 'rejected' }),
    });
    const api = approvalApi(fake.api);
    await api.listInbox({ status: 'pending', limit: 10 });
    await api.listMine({ projectId: 'p1' });
    await api.listAll({ subjectType: 'timesheet' });
    await api.get('a1');
    await api.approve('a1');
    await api.approve('a1', '  OK  ');
    await api.reject('a1', ' Thiếu chi tiết ');

    expect(fake.calls).toEqual([
      { route: 'GET /approvals?status=pending&limit=10', body: undefined },
      { route: 'GET /approvals/mine?projectId=p1', body: undefined },
      { route: 'GET /approvals/all?subjectType=timesheet', body: undefined },
      { route: 'GET /approvals/a1', body: undefined },
      { route: 'POST /approvals/a1/approve', body: {} },
      { route: 'POST /approvals/a1/approve', body: { note: 'OK' } },
      { route: 'POST /approvals/a1/reject', body: { note: 'Thiếu chi tiết' } },
    ]);
  });

  it('calls notificationApi endpoints with exact paths', async () => {
    const fake = fakeApi({
      'GET /notifications*': () => ({ items: [], pageInfo: { limit: 20, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null } }),
      'GET /notifications/unread-count': () => ({ count: 4 }),
      'POST /notifications/n1/read': () => ({ id: 'n1' }),
      'POST /notifications/read-all': () => ({ updatedCount: 4, readAt: '2026-01-01T00:00:00Z' }),
      'DELETE /notifications/n1': () => null,
      'DELETE /notifications': () => null,
    });
    const api = notificationApi(fake.api);
    await api.list({ unread: true, limit: 20 });
    expect(await api.unreadCount()).toEqual({ count: 4 });
    await api.markRead('n1');
    await api.markAllRead();
    await api.deleteOne('n1');
    await api.deleteAll();

    expect(fake.calls.map((c) => c.route)).toEqual([
      'GET /notifications?unread=true&limit=20',
      'GET /notifications/unread-count',
      'POST /notifications/n1/read',
      'POST /notifications/read-all',
      'DELETE /notifications/n1',
      'DELETE /notifications',
    ]);
  });

  it('calls activityApi and identityApi.getMe endpoints', async () => {
    const emptyPage = { items: [], pageInfo: { limit: 20, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null } };
    const fake = fakeApi({
      'GET /activities*': () => emptyPage,
      'GET /projects/p1/activities*': () => emptyPage,
      'GET /me': () => ({ userId: 'u1', username: 'alice', enabled: true, emailVerified: true, profile: null }),
    });
    await activityApi(fake.api).list({ kind: 'defined', limit: 20 });
    await activityApi(fake.api).listByProject('p1', { actorId: 'u1' });
    await identityApi(fake.api).getMe();

    expect(fake.calls.map((c) => c.route)).toEqual([
      'GET /activities?kind=defined&limit=20',
      'GET /projects/p1/activities?actorId=u1',
      'GET /me',
    ]);
  });

  it('translates approval and notification error codes to Vietnamese', () => {
    expect(errorMessage(new ApiError({ status: 409, code: 'BUDGET_EXCEEDED' }))).toContain('ngân sách');
    expect(errorMessage(new ApiError({ status: 409, code: 'ALREADY_DECIDED' }))).toContain('đã được xử lý');
    expect(errorMessage(new ApiError({ status: 404, code: 'APPROVAL_NOT_FOUND' }))).toContain('phê duyệt');
    expect(errorMessage(new ApiError({ status: 404, code: 'NOTIFICATION_NOT_FOUND' }))).toContain('thông báo');
  });
});
