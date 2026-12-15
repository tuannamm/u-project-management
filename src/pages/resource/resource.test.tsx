import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import type { Project, ProjectMember, Task } from '../../api/resourceApi';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { resourceRoutes } from './routes';

let mockMe = 'me';
jest.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ user: { id: mockMe } }) }));

const project = (over: Partial<Project> = {}): Project => ({
  id: 'p1', key: 'PM', name: 'Dự án A', type: null, status: 'active', managerId: 'boss', memberCount: 2, createdBy: 'boss',
  createdAt: '2026-03-01T00:00:00Z', updatedAt: '2026-03-01T00:00:00Z', version: 1, myRole: 'member', ...over,
});
const member = (userId: string, role: ProjectMember['role'] = 'member'): ProjectMember => ({ userId, role, addedBy: 'boss', addedAt: '2026-03-01T00:00:00Z' });
const members = { items: [member('boss', 'manager'), member('me'), member('bob')] };
const directory = () => ({ items: [{ userId: 'boss', username: 'boss', displayName: 'Sếp' }, { userId: 'me', username: 'me', displayName: 'Tôi' }, { userId: 'bob', username: 'bob', displayName: 'Bob' }], total: 3, page: 1, limit: 10 });
const task = (over: Partial<Task> = {}): Task => ({
  id: 't1', projectId: 'p1', projectKey: 'PM', number: 1, key: 'PM-1', title: 'Làm việc', type: null, status: 'todo', priority: 'medium',
  assigneeId: 'me', reporterId: 'boss', labels: [], createdAt: '', updatedAt: '', version: 3, ...over,
});

const emptyTaskPage = () => ({
  items: [],
  pageInfo: { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
});

/** Loại công việc là bắt buộc khi tạo. */
async function pickType(dialog: HTMLElement) {
  userEvent.click(within(dialog).getByRole('combobox', { name: 'Loại công việc' }));
  userEvent.click(await within(dialog).findByRole('option', { name: 'Lỗi' }));
}

function renderApp(path: string, permissions: string[], handlers: Parameters<typeof fakeApi>[0]) {
  const taskTypes = () => ({ items: [{ id: 'ty1', code: 'BUG', name: 'Lỗi', color: 'err', icon: 'alert', active: true, description: null, version: 1 }] });
  const fake = fakeApi({ 'GET /directory/users*': directory, 'GET /task-types': taskTypes, ...handlers });
  const { element } = renderWithAccess(<Routes>{resourceRoutes}<Route path="*" element={null} /></Routes>, { permissions, api: fake.api, path });
  render(element);
  return fake;
}

beforeEach(() => {
  mockMe = 'me';
  localStorage.clear();
  localStorage.setItem('task-view:project:me', 'list');
  localStorage.setItem('task-view:project:boss', 'list');
});

describe('idempotency key on create forms', () => {
  it('reuses the key when retrying after an error and renews it after success', async () => {
    const fake = renderApp('/projects/p1/tasks', [], {
      'GET /projects/p1': () => project(),
      'GET /projects/p1/members': () => members,
      'GET /projects/p1/tasks*': emptyTaskPage,
    });
    const seen: Array<string | undefined> = [];
    let fail = true;
    const original = fake.api.post;
    fake.api.post = (async (path: string, body?: unknown, options?: { idempotencyKey?: string }) => {
      seen.push(options?.idempotencyKey);
      if (fail) throw new ApiError({ status: 0 });
      return original(path, body, options);
    }) as typeof fake.api.post;
    userEvent.click((await screen.findAllByRole('button', { name: 'Thêm công việc' }))[0]);
    const dialog1 = await screen.findByRole('dialog', { name: 'Thêm công việc' });
    userEvent.type(within(dialog1).getByLabelText('Tiêu đề *'), 'Việc mới');
    await pickType(dialog1);
    userEvent.click(within(dialog1).getByRole('button', { name: 'Tạo công việc' }));
    await within(dialog1).findByRole('alert');
    userEvent.click(within(dialog1).getByRole('button', { name: 'Tạo công việc' }));
    await waitFor(() => expect(seen).toHaveLength(2));
    expect(seen[0]).toBeTruthy();
    expect(seen[1]).toBe(seen[0]);

    // Thành công rồi mở form mới: key mới.
    fail = false;
    fake.api.post = (async (_path: string, _body?: unknown, options?: { idempotencyKey?: string }) => {
      seen.push(options?.idempotencyKey);
      return task();
    }) as typeof fake.api.post;
    userEvent.click(within(dialog1).getByRole('button', { name: 'Tạo công việc' }));
    await waitFor(() => expect(seen).toHaveLength(3));
    expect(seen[2]).toBe(seen[0]); // lần thử lại thành công vẫn dùng key cũ
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Thêm công việc' })).not.toBeInTheDocument());
    userEvent.click((await screen.findAllByRole('button', { name: 'Thêm công việc' }))[0]);
    const dialog2 = await screen.findByRole('dialog', { name: 'Thêm công việc' });
    userEvent.type(within(dialog2).getByLabelText('Tiêu đề *'), 'Việc 2');
    await pickType(dialog2);
    userEvent.click(within(dialog2).getByRole('button', { name: 'Tạo công việc' }));
    await waitFor(() => expect(seen).toHaveLength(4));
    expect(seen[3]).not.toBe(seen[0]);
  });
});

describe('IDEMPOTENCY_KEY_USED', () => {
  it('uses a fresh key on the next attempt', async () => {
    const fake = renderApp('/projects/p1/tasks', [], {
      'GET /projects/p1': () => project(),
      'GET /projects/p1/members': () => members,
      'GET /projects/p1/tasks*': emptyTaskPage,
    });
    const seen: Array<string | undefined> = [];
    fake.api.post = (async (_p: string, _b?: unknown, options?: { idempotencyKey?: string }) => {
      seen.push(options?.idempotencyKey);
      throw new ApiError({ status: 409, code: 'IDEMPOTENCY_KEY_USED' });
    }) as typeof fake.api.post;
    userEvent.click((await screen.findAllByRole('button', { name: 'Thêm công việc' }))[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Thêm công việc' });
    userEvent.type(within(dialog).getByLabelText('Tiêu đề *'), 'X');
    await pickType(dialog);
    userEvent.click(within(dialog).getByRole('button', { name: 'Tạo công việc' }));
    await within(dialog).findByText(/đã bị xóa/);
    userEvent.click(within(dialog).getByRole('button', { name: 'Tạo công việc' }));
    await waitFor(() => expect(seen).toHaveLength(2));
    expect(seen[1]).not.toBe(seen[0]);
  });
});

describe('task detail: legal status buttons', () => {
  const handlers = (t: Task, p: Project) => ({
    'GET /tasks/t1': () => t,
    'GET /projects/p1': () => p,
    'GET /projects/p1/members': () => members,
    'GET /approvals*': () => ({
      items: [],
      pageInfo: { limit: 50, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
    }),
  });

  it('offers only the next states for a member (no reopen of a done task)', async () => {
    renderApp('/tasks/t1', [], handlers(task({ status: 'in_progress' }), project()));
    const group = await screen.findByRole('group', { name: 'Chuyển trạng thái' });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Đưa về Cần làm',
      'Gửi yêu cầu duyệt',
    ]);
  });

  it('hides all status buttons on a done task for a plain member', async () => {
    const view = renderApp('/tasks/t1', [], handlers(task({ status: 'done' }), project()));
    await screen.findByRole('heading', { name: 'Làm việc' });
    expect(screen.queryByRole('group', { name: 'Chuyển trạng thái' })).not.toBeInTheDocument();
    expect(view.calls.some((c) => c.route.startsWith('POST'))).toBe(false);
  });

  it('hides manual status buttons on done and in_review tasks even for the project manager', async () => {
    mockMe = 'boss';
    const doneView = renderApp('/tasks/t1', [], handlers(task({ status: 'done' }), project({ myRole: 'manager' })));
    await screen.findByRole('heading', { name: 'Làm việc' });
    expect(screen.queryByRole('group', { name: 'Chuyển trạng thái' })).not.toBeInTheDocument();
    expect(doneView.calls.some((c) => c.route.startsWith('POST'))).toBe(false);

    renderApp('/tasks/t1', [], handlers(task({ status: 'in_review' }), project({ myRole: 'manager' })));
    expect(await screen.findByText('Đang chờ phê duyệt')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Chuyển trạng thái' })).not.toBeInTheDocument();
  });

  it('sends the version when changing task status', async () => {
    mockMe = 'boss';
    const view = renderApp('/tasks/t1', [], {
      ...handlers(task({ status: 'todo' }), project({ myRole: 'manager' })),
      'POST /tasks/t1/status': () => task({ status: 'in_progress', version: 4 }),
    });
    userEvent.click(await screen.findByRole('button', { name: 'Bắt đầu làm' }));
    await waitFor(() =>
      expect(view.calls.find((c) => c.route === 'POST /tasks/t1/status')?.body).toEqual({
        status: 'in_progress',
        version: 3,
      }),
    );
  });

  it('lets a member take an unassigned task but not pick another assignee', async () => {
    renderApp('/tasks/t1', [], handlers(task({ assigneeId: null, reporterId: 'x' }), project()));
    expect(await screen.findByRole('button', { name: 'Nhận việc này' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Giao cho')).not.toBeInTheDocument();
  });

  it('is read-only on an archived project', async () => {
    renderApp('/tasks/t1', [], handlers(task(), project({ status: 'archived' })));
    await screen.findByText('Dự án đã lưu trữ nên công việc chỉ xem được.');
    expect(screen.queryByRole('group', { name: 'Chuyển trạng thái' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sửa công việc' })).not.toBeInTheDocument();
  });
});

describe('remove member requires a reassignee', () => {
  const base = {
    'GET /projects/p1': () => project({ myRole: 'manager' }),
    'GET /projects/p1/members': () => members,
    'GET /projects/p1/tasks*': emptyTaskPage,
  };

  it('retries with reassignTo after MEMBER_HAS_TASKS and blocks submit until one is chosen', async () => {
    const removeCalls: unknown[] = [];
    renderApp('/projects/p1/members', [], {
      ...base,
      'POST /projects/p1/members/bob/remove': (body) => {
        removeCalls.push(body);
        if (!(body as { reassignTo?: string }).reassignTo) throw new ApiError({ status: 409, code: 'MEMBER_HAS_TASKS', details: { openTaskCount: 2 } });
        return { reassignedTaskCount: 2 };
      },
    });
    userEvent.click(await screen.findByRole('button', { name: 'Gỡ Bob' }));
    const dialog = await screen.findByRole('dialog', { name: 'Gỡ thành viên khỏi dự án' });
    userEvent.click(within(dialog).getByRole('button', { name: 'Gỡ thành viên' }));
    expect(await within(dialog).findByText(/còn 2 công việc chưa hoàn thành/)).toBeInTheDocument();
    const submit = within(dialog).getByRole('button', { name: 'Chuyển việc và gỡ' });
    expect(submit).toBeDisabled();
    userEvent.click(within(dialog).getByRole('combobox', { name: 'Chuyển việc cho' }));
    // Không thể chọn chính người bị gỡ.
    expect(within(dialog).queryByRole('option', { name: 'Bob' })).not.toBeInTheDocument();
    userEvent.click(within(dialog).getByRole('option', { name: 'Tôi' }));
    expect(submit).toBeEnabled();
    userEvent.click(submit);
    expect(await screen.findByText('Đã gỡ thành viên và chuyển 2 công việc.')).toBeInTheDocument();
    expect(removeCalls).toEqual([{}, { reassignTo: 'me' }]);
  });

  it('never offers removal of the manager, nor to a plain member', async () => {
    renderApp('/projects/p1/members', [], { ...base, 'GET /projects/p1': () => project({ myRole: 'member' }) });
    await screen.findByRole('table');
    expect(screen.queryByRole('button', { name: /Gỡ/ })).not.toBeInTheDocument();
  });
});

describe('project tabs and actions by permission', () => {
  const tasksEmpty = { 'GET /projects/p1/tasks*': emptyTaskPage };
  const common = { 'GET /projects/p1/members': () => members, ...tasksEmpty };

  it('shows the time tab only for the PM, read-all or timesheets:read-all', async () => {
    const view = renderApp('/projects/p1', [], { ...common, 'GET /projects/p1': () => project({ myRole: 'member' }) });
    await screen.findByRole('tab', { name: 'Công việc' });
    expect(screen.queryByRole('tab', { name: 'Chấm công' })).not.toBeInTheDocument();
    expect(view.calls.length).toBeGreaterThan(0);
    expect(view.calls.some((c) => c.route.includes('page='))).toBe(false);
  });

  it.each([
    ['PM', [], 'manager' as const],
    ['projects:read-all', ['projects:read-all'], null],
    ['timesheets:read-all', ['timesheets:read-all'], null],
  ])('shows the time tab for %s', async (_name, permissions, myRole) => {
    renderApp('/projects/p1', permissions, { ...common, 'GET /projects/p1': () => project({ myRole }) });
    expect(await screen.findByRole('tab', { name: 'Chấm công' })).toBeInTheDocument();
  });

  it('shows archive/restore only to manage-all and delete only to projects:delete on archived projects', async () => {
    renderApp('/projects/p1', ['projects:manage-all'], { ...common, 'GET /projects/p1': () => project({ status: 'archived' }) });
    expect(await screen.findByRole('button', { name: 'Khôi phục' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xóa dự án' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sửa dự án' })).not.toBeInTheDocument();
  });

  it('treats projects:manage-all as permission to see project time', async () => {
    renderApp('/projects/p1', ['projects:manage-all'], { ...common, 'GET /projects/p1': () => project({ myRole: null }) });
    expect(await screen.findByRole('tab', { name: 'Chấm công' })).toBeInTheDocument();
  });

  it('shows delete to projects:delete only when archived', async () => {
    renderApp('/projects/p1', ['projects:delete'], { ...common, 'GET /projects/p1': () => project({ status: 'archived' }) });
    expect(await screen.findByRole('button', { name: 'Xóa dự án' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lưu trữ' })).not.toBeInTheDocument();
  });

  it('gives a plain member no admin actions', async () => {
    renderApp('/projects/p1', [], { ...common, 'GET /projects/p1': () => project() });
    await screen.findByRole('tab', { name: 'Công việc' });
    expect(screen.queryByRole('group', { name: 'Thao tác dự án' })).not.toBeInTheDocument();
  });

  it('navigates to project list after delete without refetching the deleted project', async () => {
    let deleted = false;
    const view = renderApp('/projects/p1/tasks', ['projects:delete'], {
      'GET /projects/p1': () => {
        if (deleted) throw new ApiError({ status: 404, code: 'PROJECT_NOT_FOUND' });
        return project({ status: 'archived' });
      },
      'GET /projects/p1/members': () => {
        if (deleted) throw new ApiError({ status: 404, code: 'PROJECT_NOT_FOUND' });
        return members;
      },
      'GET /projects/p1/tasks*': () => {
        if (deleted) throw new ApiError({ status: 404, code: 'PROJECT_NOT_FOUND' });
        return emptyTaskPage();
      },
      'DELETE /projects/p1': () => {
        deleted = true;
        return null;
      },
      'GET /projects*': () => ({
        items: [],
        pageInfo: { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
      }),
    });
    userEvent.click(await screen.findByRole('button', { name: 'Xóa dự án' }));
    userEvent.click(screen.getByRole('button', { name: 'Xóa vĩnh viễn' }));
    expect(await screen.findByRole('heading', { name: 'Dự án' })).toBeInTheDocument();
    const deleteAt = view.calls.findIndex((c) => c.route === 'DELETE /projects/p1');
    expect(deleteAt).toBeGreaterThan(-1);
    const afterDelete = view.calls.slice(deleteAt + 1);
    expect(afterDelete.filter((c) => c.route.startsWith('GET /projects/p1'))).toEqual([]);
  });
});

describe('task detail: delete without refetch', () => {
  it('navigates to project tasks after delete without refetching the deleted task', async () => {
    mockMe = 'boss';
    let deleted = false;
    const view = renderApp('/tasks/t1', [], {
      'GET /tasks/t1': () => {
        if (deleted) throw new ApiError({ status: 404, code: 'TASK_NOT_FOUND' });
        return task();
      },
      'GET /projects/p1': () => project({ myRole: 'manager' }),
      'GET /projects/p1/members': () => members,
      'GET /projects/p1/tasks*': emptyTaskPage,
      'DELETE /tasks/t1': () => {
        deleted = true;
        return null;
      },
    });
    userEvent.click(await screen.findByRole('button', { name: 'Thao tác khác' }));
    userEvent.click(screen.getByRole('menuitem', { name: 'Xóa công việc' }));
    const deleteDialog = await screen.findByRole('dialog', { name: 'Xóa công việc' });
    userEvent.click(within(deleteDialog).getByRole('button', { name: 'Xóa công việc' }));
    expect(await screen.findByText('Chưa có công việc nào.')).toBeInTheDocument();
    const deleteAt = view.calls.findIndex((c) => c.route === 'DELETE /tasks/t1');
    expect(deleteAt).toBeGreaterThan(-1);
    const afterDelete = view.calls.slice(deleteAt + 1);
    expect(afterDelete.filter((c) => c.route === 'GET /tasks/t1')).toEqual([]);
  });
});

