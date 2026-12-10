import { fakeApi } from '../testUtils';
import { dashboardApi } from './dashboardApi';

describe('dashboardApi', () => {
  it('calls exact contract endpoints and query params', async () => {
    const fake = fakeApi({
      'GET /dashboard/me': () => ({ asOf: '2026-12-10T00:00:00Z' }),
      'GET /dashboard/me?widgets=tasksByStatus%2Ctrend': () => ({ asOf: '2026-12-10T00:00:00Z' }),
      'GET /dashboard/projects': () => ({ items: [], pageInfo: { nextCursor: null }, asOf: '2026-12-10T00:00:00Z' }),
      'GET /dashboard/projects?limit=10&cursor=c1': () => ({
        items: [],
        pageInfo: { nextCursor: null },
        asOf: '2026-12-10T00:00:00Z',
      }),
      'GET /dashboard/projects/p1?widgets=trend': () => ({ trend: [], asOf: '2026-12-10T00:00:00Z' }),
      'GET /dashboard/company?widgets=pendingApprovals%2CbudgetAlerts': () => ({
        asOf: '2026-12-10T00:00:00Z',
      }),
      'GET /dashboard/admin?widgets=users%2CactivityByDay': () => ({
        asOf: '2026-12-10T00:00:00Z',
      }),
    });
    const client = dashboardApi(fake.api);

    await client.getMe();
    await client.getMe(['tasksByStatus', 'trend']);
    await client.listProjects();
    await client.listProjects({ limit: 10, cursor: 'c1' });
    await client.getProject('p1', ['trend']);
    await client.getCompany(['pendingApprovals', 'budgetAlerts']);
    await client.getAdmin(['users', 'activityByDay']);

    expect(fake.calls.map((c) => c.route)).toEqual([
      'GET /dashboard/me',
      'GET /dashboard/me?widgets=tasksByStatus%2Ctrend',
      'GET /dashboard/projects',
      'GET /dashboard/projects?limit=10&cursor=c1',
      'GET /dashboard/projects/p1?widgets=trend',
      'GET /dashboard/company?widgets=pendingApprovals%2CbudgetAlerts',
      'GET /dashboard/admin?widgets=users%2CactivityByDay',
    ]);
  });
});
