import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { navEntries } from '../../components/resource/MainNav';
import i18n from '../../i18n';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { workflowRoutes } from './routes';

jest.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));

const wf1 = {
  id: 'wf-1',
  type: 'offboarding',
  status: 'compensation_incomplete',
  startedBy: 'admin-1',
  startedAt: '2026-12-10T09:15:00Z',
  finishedAt: '2026-12-10T09:18:00Z',
  context: { userId: 'u1', userName: 'Alice Nguyen', newManagers: { PRJ1: 'm1' } },
  error: { code: 'STEP_FAILED', message: 'Withdraw requests failed' },
  unreverted: [
    { step: 'change_managers', item: 'PRJ1', reason: 'MANAGER_INACTIVE' },
  ],
  withdrawnRequestIds: ['req-101', 'req-102'],
  steps: [
    {
      key: 'disable_login',
      status: 'compensated',
      attempts: 1,
      startedAt: '2026-12-10T09:15:01Z',
      finishedAt: '2026-12-10T09:15:02Z',
      result: { ok: true, alreadyDone: false },
      compensation: { status: 'succeeded', attempts: 1, alreadyDone: false },
    },
    {
      key: 'reassign_tasks',
      status: 'compensated',
      attempts: 1,
      startedAt: '2026-12-10T09:15:03Z',
      finishedAt: '2026-12-10T09:15:05Z',
      result: { reassignedCount: 2 },
      compensation: {
        status: 'succeeded',
        restored: ['TASK-1'],
        skipped: [{ taskId: 'TASK-2', reason: 'REASSIGNED_EXTERNALLY' }],
      },
    },
    {
      key: 'withdraw_requests',
      status: 'failed',
      attempts: 3,
      startedAt: '2026-12-10T09:15:06Z',
      finishedAt: '2026-12-10T09:18:00Z',
      error: { code: 'TIMEOUT', message: 'Downstream timeout' },
    },
  ],
};

const wf2 = {
  id: 'wf-2',
  type: 'offboarding',
  status: 'completed',
  startedBy: 'admin-1',
  startedAt: '2026-12-11T10:00:00Z',
  context: { userId: 'u2', userName: 'Bob Tran' },
};

function setupWorkflows(path: string, permissions: string[], handlers: Parameters<typeof fakeApi>[0] = {}) {
  const fake = fakeApi({
    'GET /directory/users?*': () => ({
      items: [
        { userId: 'admin-1', displayName: 'Admin User' },
        { userId: 'm1', displayName: 'Minh Tran' },
      ],
    }),
    'GET /workflows?limit=20': () => ({
      items: [wf1],
      pageInfo: { hasNext: true, nextCursor: 'cur-2' },
    }),
    'GET /workflows?cursor=cur-2&limit=20': () => ({
      items: [wf2],
      pageInfo: { hasNext: false, nextCursor: null },
    }),
    'GET /workflows/wf-1': () => wf1,
    ...handlers,
  });
  const { element } = renderWithAccess(
    <Routes>
      {workflowRoutes}
      <Route path="*" element={null} />
    </Routes>,
    { permissions, api: fake.api, path },
  );
  render(element);
  return fake;
}

describe('Workflows page and navigation gating', () => {
  afterEach(async () => {
    await act(async () => {
      await i18n.changeLanguage('vi');
    });
  });

  it('gates navigation entry and route by workflows:manage', () => {
    expect(navEntries(() => false).some((e) => e.to === '/workflows')).toBe(false);
    expect(navEntries((p) => p === 'workflows:manage').some((e) => e.to === '/workflows' && e.group === 'admin')).toBe(true);

    setupWorkflows('/workflows', []);
    expect(screen.getByText('Không có quyền truy cập')).toBeInTheDocument();
  });

  it('renders list items, compensation_incomplete filter, and keyset Load more', async () => {
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    const fake = setupWorkflows('/workflows', ['workflows:manage'], {
      'GET /workflows?status=compensation_incomplete&limit=20': () => ({
        items: [wf1],
        pageInfo: { hasNext: false, nextCursor: null },
      }),
    });

    const firstRow = await screen.findByRole('link', { name: /User offboarding · Alice Nguyen/i });
    expect(firstRow).toHaveTextContent('Compensation incomplete');
    await waitFor(() => expect(firstRow).toHaveTextContent('Admin User'));
    expect(firstRow).toHaveTextContent('10/12/2026');

    userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('link', { name: /User offboarding · Bob Tran/i })).toBeInTheDocument();
    expect(fake.calls.some((c) => c.route === 'GET /workflows?cursor=cur-2&limit=20')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();

    userEvent.click(screen.getByRole('combobox', { name: 'Filter by status' }));
    userEvent.click(await screen.findByRole('option', { name: 'Compensation incomplete' }));
    await waitFor(() => {
      expect(fake.calls.some((c) => c.route === 'GET /workflows?status=compensation_incomplete&limit=20')).toBe(true);
    });
  });

  it('renders unreverted items, withdrawn requests, and step forward/compensation results without pivot/retriable labels', async () => {
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    setupWorkflows('/workflows/wf-1', ['workflows:manage']);

    expect(await screen.findByText('Unreverted items')).toBeInTheDocument();
    expect(screen.getByText(/MANAGER_INACTIVE/)).toBeInTheDocument();
    expect(screen.getByText('Withdrawn requests (stayed withdrawn)')).toBeInTheDocument();
    expect(screen.getByText('req-101')).toBeInTheDocument();
    expect(screen.getByText('req-102')).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark as resolved' })).not.toBeInTheDocument();
    expect(screen.queryByText('Pivot')).not.toBeInTheDocument();
    expect(screen.queryByText('Retriable')).not.toBeInTheDocument();

    const timeline = screen.getByRole('list', { name: 'Step timeline' });
    const items = within(timeline).getAllByRole('listitem');
    expect(items).toHaveLength(3);

    expect(items[0]).toHaveTextContent('disable_login');
    expect(items[0]).toHaveTextContent('Compensated');
    expect(items[0]).toHaveTextContent('Forward result:');
    expect(items[0]).toHaveTextContent('Compensation:');

    expect(items[1]).toHaveTextContent('reassign_tasks');
    expect(items[1]).toHaveTextContent('reassignedCount: 2');
    expect(items[1]).toHaveTextContent('restored: TASK-1');
    expect(items[1]).toHaveTextContent('skipped: TASK-2: REASSIGNED_EXTERNALLY');

    expect(items[2]).toHaveTextContent('withdraw_requests');
    expect(items[2]).toHaveTextContent('Failed');
    expect(items[2]).toHaveTextContent('Attempts: 3');
    expect(items[2]).toHaveTextContent('TIMEOUT: Downstream timeout');
  });

  it('shows Hoàn tác chưa trọn vẹn in Vietnamese filter', async () => {
    setupWorkflows('/workflows', ['workflows:manage']);
    await screen.findByRole('link', { name: /Alice Nguyen/i });
    userEvent.click(screen.getByRole('combobox', { name: 'Lọc theo trạng thái' }));
    expect(await screen.findByRole('option', { name: 'Hoàn tác chưa trọn vẹn' })).toBeInTheDocument();
  });
});
