import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useNavigate } from 'react-router-dom';
import type { Project, ProjectMember, Task, TaskListItem } from '../../../api/resourceApi';
import { AppShell } from '../../../components/layout/AppShell';
import { ThemeProvider } from '../../../components/kit/ThemeProvider';
import { NotificationsProvider } from '../../../realtime/NotificationsProvider';
import { approvalRoutes } from '../../approvals/routes';
import { fakeApi, renderWithAccess } from '../../../testUtils';
import { resourceRoutes } from '../routes';

let mockMe = 'boss';
jest.mock('centrifuge', () => ({
  Centrifuge: class {
    on() {}
    newSubscription() { return { on() {}, subscribe() {} }; }
    connect() {}
    disconnect() {}
  },
}));
jest.mock('../../../auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'authenticated',
    user: { id: mockMe, username: mockMe, name: 'Nguyễn Minh' },
    logout: jest.fn(),
    getToken: jest.fn().mockResolvedValue('tok'),
  }),
}));

const project = (over: Partial<Project> = {}): Project => ({
  id: 'p1', key: 'DXPM', name: 'Dự án thử', type: null, status: 'active',
  managerId: 'boss', memberCount: 2, createdBy: 'boss',
  createdAt: '2026-04-01T00:00:00Z', updatedAt: '2026-04-01T00:00:00Z', version: 1, myRole: 'manager', ...over,
});

const members: { items: ProjectMember[] } = {
  items: [
    { userId: 'boss', role: 'manager', addedBy: 'boss', addedAt: '2026-04-01T00:00:00Z' },
    { userId: 'dev1', role: 'member', addedBy: 'boss', addedAt: '2026-04-01T00:00:00Z' },
  ],
};

const makeTask = (over: Partial<Task> = {}): Task => ({
  id: 't1', projectId: 'p1', projectKey: 'DXPM', number: 1, key: 'DXPM-1',
  title: 'Kiểm tra drawer', description: 'Mô tả chi tiết.', type: null,
  status: 'todo', priority: 'high', assigneeId: 'boss', reporterId: 'boss',
  labels: ['ux'], createdAt: '2026-04-01T00:00:00Z', updatedAt: '2026-04-01T00:00:00Z', version: 1, ...over,
});

const listItem = (t: Task): TaskListItem => ({
  id: t.id, projectId: t.projectId, projectKey: t.projectKey, projectName: 'Dự án thử',
  number: t.number, key: t.key, title: t.title, type: t.type, status: t.status,
  priority: t.priority, assigneeId: t.assigneeId, assigneeName: 'Nguyễn Minh',
  dueDate: t.dueDate ?? null, version: t.version, canChangeStatus: t.status === 'todo' || t.status === 'in_progress',
  createdAt: t.createdAt, updatedAt: t.updatedAt,
});

function BackButton() {
  const navigate = useNavigate();
  return <button type="button" data-testid="browser-back" onClick={() => navigate(-1)}>Back</button>;
}

function renderShellApp(path: string, handlers: Parameters<typeof fakeApi>[0], permissions: string[] = []) {
  const fake = fakeApi({
    'GET /me': () => ({ userId: mockMe, username: mockMe, firstName: 'Minh', lastName: 'Nguyễn', enabled: true, emailVerified: true, profile: null }),
    'GET /notifications/unread-count': () => ({ count: 1 }),
    'GET /notifications?limit=5': () => ({
      items: [{ id: 'n1', userId: mockMe, template: 'task.assigned', title: 'Giao việc mới', body: 'DXPM-1 · Kiểm tra drawer', params: {}, source: 'resource', sourceEventId: 'e1', createdAt: '2026-04-01T00:00:00Z', readAt: null, link: { type: 'task', id: 't1' } }],
      pageInfo: {},
    }),
    'POST /notifications/n1/read': () => ({ id: 'n1', readAt: '2026-04-01T00:00:00Z' }),
    'GET /directory/users*': () => ({ items: [{ userId: 'boss', username: 'boss', displayName: 'Nguyễn Minh' }, { userId: 'dev1', username: 'dev1', displayName: 'Trần Anh' }] }),
    'GET /approvals*': () => ({ items: [], pageInfo: { limit: 50, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null } }),
    'GET /tasks/t1/attachments': () => ({ items: [], limits: { maxSizeBytes: 1024, maxFilesPerOwner: 5, allowedMimeTypes: ['image/png'], inlineMimeTypes: ['image/png'] } }),
    'GET /tasks/t1/comments*': () => ({ items: [], pageInfo: { limit: 50, hasNext: false, nextCursor: null } }),
    ...handlers,
  });

  const utils = renderWithAccess(
    <ThemeProvider>
      <NotificationsProvider>
        <BackButton />
        <Routes>
          <Route element={<AppShell />}>
            {resourceRoutes}
            {approvalRoutes}
          </Route>
          <Route path="*" element={null} />
        </Routes>
      </NotificationsProvider>
    </ThemeProvider>,
    { permissions, api: fake.api, path },
  );
  render(utils.element);
  return { calls: fake.calls };
}

beforeEach(() => {
  localStorage.clear();
  mockMe = 'boss';
});

it('opens drawer from project list view via ?task=, updates list on status change, and closes on Esc/Back with focus return', async () => {
  localStorage.setItem('task-view:project:boss', 'list');
  let current = makeTask();
  const view = renderShellApp('/projects/p1/tasks', {
    'GET /projects/p1': () => project(),
    'GET /projects/p1/members': () => members,
    'GET /projects/p1/tasks*': () => ({ items: [listItem(current)], pageInfo: { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null } }),
    'GET /tasks/t1': () => current,
    'POST /tasks/t1/status': () => { current = makeTask({ status: 'in_progress', version: 2 }); return current; },
  });

  const link = await screen.findByRole('link', { name: 'Kiểm tra drawer' });
  userEvent.click(link);

  const drawer = await screen.findByRole('dialog', { name: /DXPM-1 · Kiểm tra drawer/ });
  expect(drawer).toHaveClass('pm-task-drawer');
  expect(within(drawer).getByRole('link', { name: 'Mở trang đầy đủ' })).toHaveAttribute('href', '/tasks/t1');
  expect(screen.getByRole('table', { name: 'Danh sách công việc' })).toBeInTheDocument();

  const beforeStatusCalls = view.calls.filter(c => c.route.startsWith('GET /projects/p1/tasks')).length;
  userEvent.click(within(drawer).getByRole('button', { name: 'Bắt đầu làm' }));
  await waitFor(() => expect(within(drawer).getByText('Đang làm')).toBeInTheDocument());
  await waitFor(() => expect(view.calls.filter(c => c.route.startsWith('GET /projects/p1/tasks')).length).toBeGreaterThan(beforeStatusCalls));

  userEvent.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog', { name: /DXPM-1/ })).not.toBeInTheDocument());
  expect(screen.getByRole('link', { name: 'Kiểm tra drawer' })).toHaveFocus();

  userEvent.click(screen.getByRole('link', { name: 'Kiểm tra drawer' }));
  await screen.findByRole('dialog', { name: /DXPM-1 · Kiểm tra drawer/ });
  userEvent.click(screen.getByTestId('browser-back'));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: /DXPM-1/ })).not.toBeInTheDocument());
});

it('opens drawer from Kanban board and My Tasks view and refreshes board after mutation', async () => {
  let current = makeTask();
  const view = renderShellApp('/projects/p1/tasks', {
    'GET /projects/p1': () => project(),
    'GET /projects/p1/members': () => members,
    'GET /projects/p1/tasks*': () => ({ items: [listItem(current)], pageInfo: { limit: 20, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null } }),
    'GET /tasks/t1': () => current,
    'PATCH /tasks/t1': () => { current = makeTask({ title: 'Tiêu đề mới', version: 2 }); return current; },
  });

  const boardLinks = await screen.findAllByRole('link', { name: 'Kiểm tra drawer' });
  userEvent.click(boardLinks[0]);
  const drawer = await screen.findByRole('dialog', { name: /DXPM-1 · Kiểm tra drawer/ });
  expect(screen.getByRole('region', { name: 'Cần làm' })).toBeInTheDocument();

  userEvent.click(within(drawer).getByRole('button', { name: 'Sửa công việc' }));
  const editDialog = await screen.findByRole('dialog', { name: 'Sửa công việc' });
  const input = within(editDialog).getByLabelText('Tiêu đề *');
  userEvent.clear(input);
  userEvent.type(input, 'Tiêu đề mới');
  const callsBefore = view.calls.filter(c => c.route.startsWith('GET /projects/p1/tasks')).length;
  userEvent.click(within(editDialog).getByRole('button', { name: 'Lưu' }));

  const updatedDrawer = await screen.findByRole('dialog', { name: /DXPM-1 · Tiêu đề mới/ });
  await waitFor(() => expect(view.calls.filter(c => c.route.startsWith('GET /projects/p1/tasks')).length).toBeGreaterThan(callsBefore));

  userEvent.click(within(updatedDrawer).getAllByRole('button', { name: 'Đóng' })[0]);
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

it('opens drawer from My Tasks and closes cleanly after deleting without refetching deleted task', async () => {
  localStorage.setItem('task-view:my-tasks:boss', 'list');
  let deleted = false;
  const current = makeTask();
  const view = renderShellApp('/my-tasks', {
    'GET /me/tasks*': () => ({ items: deleted ? [] : [listItem(current)], pageInfo: { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null } }),
    'GET /projects/p1': () => project(),
    'GET /projects/p1/members': () => members,
    'GET /tasks/t1': () => {
      if (deleted) throw new Error('Should not refetch deleted task');
      return current;
    },
    'DELETE /tasks/t1': () => { deleted = true; return null; },
  });

  userEvent.click(await screen.findByRole('link', { name: 'Kiểm tra drawer' }));
  const drawer = await screen.findByRole('dialog', { name: /DXPM-1 · Kiểm tra drawer/ });
  userEvent.click(within(drawer).getByRole('button', { name: 'Thao tác khác' }));
  userEvent.click(within(drawer).getByRole('menuitem', { name: 'Xóa công việc' }));
  const deleteDialog = await screen.findByRole('dialog', { name: 'Xóa công việc' });
  userEvent.click(within(deleteDialog).getByRole('button', { name: 'Xóa công việc' }));

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  const deleteAt = view.calls.findIndex(c => c.route === 'DELETE /tasks/t1');
  expect(deleteAt).toBeGreaterThan(-1);
  expect(view.calls.slice(deleteAt + 1).filter(c => c.route === 'GET /tasks/t1')).toEqual([]);
  expect(await screen.findByText('Bạn chưa được giao công việc nào.')).toBeInTheDocument();
});

it('renders full page for deep link /tasks/:taskId', async () => {
  renderShellApp('/tasks/t1', {
    'GET /tasks/t1': () => makeTask(),
    'GET /projects/p1': () => project(),
    'GET /projects/p1/members': () => members,
  });
  expect(await screen.findByRole('heading', { level: 1, name: 'Kiểm tra drawer' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('opens drawer from NotificationBell on current route and from ApprovalDetailPage keeping approval behind', async () => {
  renderShellApp('/approvals/a1', {
    'GET /approvals/a1': () => ({
      id: 'a1', approvers: ['boss'], subject: { type: 'task', id: 't1', label: 'Duyệt công việc' },
      requestedBy: { type: 'user', id: 'dev1' }, status: 'pending', createdAt: '2026-04-01T00:00:00Z',
    }),
    'GET /tasks/t1': () => makeTask(),
    'GET /projects/p1': () => project(),
    'GET /projects/p1/members': () => members,
  }, ['approvals:decide']);

  const taskLink = await screen.findByRole('link', { name: /Xem chi tiết công việc/ });
  userEvent.click(taskLink);
  expect(await screen.findByRole('dialog', { name: /DXPM-1 · Kiểm tra drawer/ })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Chi tiết phê duyệt' })).toBeInTheDocument();
  userEvent.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

  userEvent.click(screen.getByRole('button', { name: /Thông báo/ }));
  userEvent.click(await screen.findByRole('button', { name: /Giao việc mới/ }));
  expect(await screen.findByRole('dialog', { name: /DXPM-1 · Kiểm tra drawer/ })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Chi tiết phê duyệt' })).toBeInTheDocument();
});

it('closes SubmitProjectDialog and opens ?task= drawer when clicking an incomplete task link', async () => {
  renderShellApp('/projects/p1/tasks', {
    'GET /projects/p1': () => project(),
    'GET /projects/p1/members': () => members,
    'GET /projects/p1/tasks*': () => ({ items: [], pageInfo: { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null } }),
    'GET /projects/p1/submit-readiness': () => ({
      projectId: 'p1', status: 'active', reviewRound: 0, ready: false,
      reasons: [{ code: 'TASK_NOT_DONE', taskId: 't1', key: 'DXPM-1', status: 'todo' }],
    }),
    'GET /tasks/t1': () => makeTask(),
  });

  userEvent.click(await screen.findByRole('button', { name: 'Nộp dự án' }));
  const submitDialog = await screen.findByRole('dialog', { name: 'Nộp dự án' });
  userEvent.click(await within(submitDialog).findByRole('link', { name: 'DXPM-1' }));

  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nộp dự án' })).not.toBeInTheDocument());
  expect(await screen.findByRole('dialog', { name: /DXPM-1 · Kiểm tra drawer/ })).toBeInTheDocument();
});
