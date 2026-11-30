import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import type { Project, ProjectMember, Task, Timesheet } from '../../api/resourceApi';
import * as week from '../../lib/week';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { resourceRoutes } from './routes';

let mockMe = 'me';
jest.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ user: { id: mockMe } }) }));

const project = (over: Partial<Project> = {}): Project => ({
  id: 'p1', key: 'PM', name: 'Dự án A', status: 'active', managerId: 'boss', memberCount: 2, createdBy: 'boss',
  createdAt: '2026-03-01T00:00:00Z', updatedAt: '2026-03-01T00:00:00Z', version: 1, myRole: 'member', ...over,
});
const member = (userId: string, role: ProjectMember['role'] = 'member'): ProjectMember => ({ userId, role, addedBy: 'boss', addedAt: '2026-03-01T00:00:00Z' });
const members = { items: [member('boss', 'manager'), member('me'), member('bob')] };
const directory = () => ({ items: [{ userId: 'boss', username: 'boss', displayName: 'Sếp' }, { userId: 'me', username: 'me', displayName: 'Tôi' }, { userId: 'bob', username: 'bob', displayName: 'Bob' }], total: 3, page: 1, limit: 10 });
const task = (over: Partial<Task> = {}): Task => ({
  id: 't1', projectId: 'p1', projectKey: 'PM', number: 1, key: 'PM-1', title: 'Làm việc', status: 'todo', priority: 'medium',
  assigneeId: 'me', reporterId: 'boss', labels: [], createdAt: '', updatedAt: '', version: 3, ...over,
});

function renderApp(path: string, permissions: string[], handlers: Parameters<typeof fakeApi>[0]) {
  const fake = fakeApi({ 'GET /directory/users*': directory, ...handlers });
  const { element } = renderWithAccess(<Routes>{resourceRoutes}<Route path="*" element={null} /></Routes>, { permissions, api: fake.api, path });
  render(element);
  return fake;
}

beforeEach(() => {
  mockMe = 'me';
});

describe('idempotency key on create forms', () => {
  it('reuses the key when retrying after an error and renews it after success', async () => {
    const fake = renderApp('/projects/p1/tasks', [], {
      'GET /projects/p1': () => project(),
      'GET /projects/p1/members': () => members,
      'GET /projects/p1/tasks*': () => ({ items: [], total: 0, page: 1, limit: 10 }),
    });
    const seen: Array<string | undefined> = [];
    let fail = true;
    const original = fake.api.post;
    fake.api.post = (async (path: string, body?: unknown, options?: { idempotencyKey?: string }) => {
      seen.push(options?.idempotencyKey);
      if (fail) throw new ApiError({ status: 0 });
      return original(path, body, options);
    }) as typeof fake.api.post;
    userEvent.click(await screen.findByRole('button', { name: 'Thêm công việc' }));
    userEvent.type(screen.getByLabelText('Tiêu đề', { selector: 'form[aria-label="Thêm công việc"] input' }), 'Việc mới');
    userEvent.click(screen.getByRole('button', { name: 'Tạo công việc' }));
    await screen.findByRole('alert');
    userEvent.click(screen.getByRole('button', { name: 'Tạo công việc' }));
    await waitFor(() => expect(seen).toHaveLength(2));
    expect(seen[0]).toBeTruthy();
    expect(seen[1]).toBe(seen[0]);

    // Thành công rồi mở form mới: key mới.
    fail = false;
    fake.api.post = (async (_path: string, _body?: unknown, options?: { idempotencyKey?: string }) => {
      seen.push(options?.idempotencyKey);
      return task();
    }) as typeof fake.api.post;
    userEvent.click(screen.getByRole('button', { name: 'Tạo công việc' }));
    await waitFor(() => expect(seen).toHaveLength(3));
    expect(seen[2]).toBe(seen[0]); // lần thử lại thành công vẫn dùng key cũ
    userEvent.click(await screen.findByRole('button', { name: 'Thêm công việc' }));
    userEvent.type(screen.getByLabelText('Tiêu đề', { selector: 'form[aria-label="Thêm công việc"] input' }), 'Việc 2');
    userEvent.click(screen.getByRole('button', { name: 'Tạo công việc' }));
    await waitFor(() => expect(seen).toHaveLength(4));
    expect(seen[3]).not.toBe(seen[0]);
  });
});

describe('IDEMPOTENCY_KEY_USED', () => {
  it('uses a fresh key on the next attempt', async () => {
    const fake = renderApp('/projects/p1/tasks', [], {
      'GET /projects/p1': () => project(),
      'GET /projects/p1/members': () => members,
      'GET /projects/p1/tasks*': () => ({ items: [], total: 0, page: 1, limit: 10 }),
    });
    const seen: Array<string | undefined> = [];
    fake.api.post = (async (_p: string, _b?: unknown, options?: { idempotencyKey?: string }) => {
      seen.push(options?.idempotencyKey);
      throw new ApiError({ status: 409, code: 'IDEMPOTENCY_KEY_USED' });
    }) as typeof fake.api.post;
    userEvent.click(await screen.findByRole('button', { name: 'Thêm công việc' }));
    userEvent.type(screen.getByLabelText('Tiêu đề', { selector: 'form[aria-label="Thêm công việc"] input' }), 'X');
    userEvent.click(screen.getByRole('button', { name: 'Tạo công việc' }));
    await screen.findByText(/đã bị xóa/);
    userEvent.click(screen.getByRole('button', { name: 'Tạo công việc' }));
    await waitFor(() => expect(seen).toHaveLength(2));
    expect(seen[1]).not.toBe(seen[0]);
  });
});

describe('task detail: legal status buttons', () => {
  const handlers = (t: Task, p: Project) => ({
    'GET /tasks/t1': () => t,
    'GET /projects/p1': () => p,
    'GET /projects/p1/members': () => members,
  });

  it('offers only the next states for a member (no reopen of a done task)', async () => {
    renderApp('/tasks/t1', [], handlers(task({ status: 'in_progress' }), project()));
    const group = await screen.findByRole('group', { name: 'Chuyển trạng thái' });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['→ Cần làm', '→ Chờ duyệt']);
  });

  it('hides all status buttons on a done task for a plain member', async () => {
    const view = renderApp('/tasks/t1', [], handlers(task({ status: 'done' }), project()));
    await screen.findByRole('heading', { name: 'Làm việc' });
    expect(screen.queryByRole('group', { name: 'Chuyển trạng thái' })).not.toBeInTheDocument();
    expect(view.calls.some((c) => c.route.startsWith('POST'))).toBe(false);
  });

  it('shows reopen to the project manager and sends the version', async () => {
    mockMe = 'boss';
    const view = renderApp('/tasks/t1', [], { ...handlers(task({ status: 'done' }), project({ myRole: 'manager' })), 'POST /tasks/t1/status': () => task({ status: 'in_progress' }) });
    userEvent.click(await screen.findByRole('button', { name: 'Mở lại → Đang làm' }));
    await waitFor(() => expect(view.calls.find((c) => c.route === 'POST /tasks/t1/status')?.body).toEqual({ status: 'in_progress', version: 3 }));
  });

  it('lets a member take an unassigned task but not pick another assignee', async () => {
    renderApp('/tasks/t1', [], handlers(task({ assigneeId: null, reporterId: 'x' }), project()));
    expect(await screen.findByRole('button', { name: 'Nhận việc này' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Giao cho')).not.toBeInTheDocument();
  });

  it('is read-only on an archived project', async () => {
    renderApp('/tasks/t1', [], handlers(task(), project({ status: 'archived' })));
    await screen.findByText(/Dự án đã lưu trữ/);
    expect(screen.queryByRole('group', { name: 'Chuyển trạng thái' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sửa công việc' })).not.toBeInTheDocument();
  });
});

describe('remove member requires a reassignee', () => {
  const base = {
    'GET /projects/p1': () => project({ myRole: 'manager' }),
    'GET /projects/p1/members': () => members,
    'GET /projects/p1/tasks?page=1&limit=10': () => ({ items: [], total: 0, page: 1, limit: 10 }),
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
    userEvent.click(screen.getByRole('button', { name: 'Gỡ thành viên' }));
    expect(await screen.findByText(/còn 2 công việc chưa hoàn thành/)).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Chuyển việc và gỡ' });
    expect(submit).toBeDisabled();
    const picker = screen.getByLabelText('Chuyển việc cho');
    // Không thể chọn chính người bị gỡ.
    expect(within(picker).queryByRole('option', { name: 'Bob' })).not.toBeInTheDocument();
    userEvent.selectOptions(picker, 'me');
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
  const tasksEmpty = { 'GET /projects/p1/tasks?page=1&limit=10': () => ({ items: [], total: 0, page: 1, limit: 10 }) };
  const common = { 'GET /projects/p1/members': () => members, ...tasksEmpty };

  it('shows the time tab only for the PM, read-all or timesheets:read-all', async () => {
    const view = renderApp('/projects/p1', [], { ...common, 'GET /projects/p1': () => project({ myRole: 'member' }) });
    await screen.findByRole('tab', { name: 'Công việc' });
    expect(screen.queryByRole('tab', { name: 'Thời gian' })).not.toBeInTheDocument();
    expect(view.calls.length).toBeGreaterThan(0);
  });

  it.each([
    ['PM', [], 'manager' as const],
    ['projects:read-all', ['projects:read-all'], null],
    ['timesheets:read-all', ['timesheets:read-all'], null],
  ])('shows the time tab for %s', async (_name, permissions, myRole) => {
    renderApp('/projects/p1', permissions, { ...common, 'GET /projects/p1': () => project({ myRole }) });
    expect(await screen.findByRole('tab', { name: 'Thời gian' })).toBeInTheDocument();
  });

  it('shows archive/restore only to manage-all and delete only to projects:delete on archived projects', async () => {
    renderApp('/projects/p1', ['projects:manage-all'], { ...common, 'GET /projects/p1': () => project({ status: 'archived' }) });
    expect(await screen.findByRole('button', { name: 'Khôi phục' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xóa dự án' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sửa dự án' })).not.toBeInTheDocument();
  });

  it('treats projects:manage-all as permission to see project time', async () => {
    renderApp('/projects/p1', ['projects:manage-all'], { ...common, 'GET /projects/p1': () => project({ myRole: null }) });
    expect(await screen.findByRole('tab', { name: 'Thời gian' })).toBeInTheDocument();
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
      'GET /projects/p1/tasks?page=1&limit=10': () => {
        if (deleted) throw new ApiError({ status: 404, code: 'PROJECT_NOT_FOUND' });
        return { items: [], total: 0, page: 1, limit: 10 };
      },
      'DELETE /projects/p1': () => {
        deleted = true;
        return null;
      },
      'GET /projects?page=1&limit=10': () => ({ items: [], total: 0, page: 1, limit: 10 }),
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
      'GET /projects/p1/tasks?page=1&limit=10': () => ({ items: [], total: 0, page: 1, limit: 10 }),
      'DELETE /tasks/t1': () => {
        deleted = true;
        return null;
      },
    });
    userEvent.click(await screen.findByRole('button', { name: 'Xóa' }));
    userEvent.click(screen.getByRole('button', { name: 'Xóa công việc' }));
    expect(await screen.findByText('Chưa có công việc nào.')).toBeInTheDocument();
    const deleteAt = view.calls.findIndex((c) => c.route === 'DELETE /tasks/t1');
    expect(deleteAt).toBeGreaterThan(-1);
    const afterDelete = view.calls.slice(deleteAt + 1);
    expect(afterDelete.filter((c) => c.route === 'GET /tasks/t1')).toEqual([]);
  });
});

describe('timesheet review', () => {
  const sheet = (over: Partial<Timesheet> = {}): Timesheet => ({
    id: 'ts1', userId: 'bob', weekStart: '2026-03-09', weekEnd: '2026-03-15', status: 'submitted', totalMinutes: 0,
    dailyMinutes: {}, entries: [], version: 1, ...over,
  });

  it('lets an approver approve or reject someone else', async () => {
    renderApp('/timesheet-review/ts1', ['timesheets:read-all', 'timesheets:approve'], { 'GET /timesheets/ts1': () => sheet() });
    expect(await screen.findByRole('button', { name: 'Duyệt' })).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Từ chối' }));
    expect(screen.getByRole('button', { name: 'Xác nhận từ chối' })).toBeDisabled(); // ghi chú bắt buộc
  });

  it('never offers actions on your own timesheet', async () => {
    renderApp('/timesheet-review/ts1', ['timesheets:read-all', 'timesheets:approve'], { 'GET /timesheets/ts1': () => sheet({ userId: 'me' }) });
    await screen.findByText(/không thể duyệt hoặc mở lại bảng chấm công của chính mình/);
    expect(screen.queryByRole('button', { name: 'Duyệt' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Từ chối' })).not.toBeInTheDocument();
  });

  it('is view-only without timesheets:approve, and reopen shows for approved sheets', async () => {
    renderApp('/timesheet-review/ts1', ['timesheets:read-all'], { 'GET /timesheets/ts1': () => sheet({ status: 'approved' }) });
    await screen.findByRole('heading');
    expect(screen.queryByRole('button', { name: 'Mở lại' })).not.toBeInTheDocument();
  });

  it('shows Mở lại for an approved sheet to an approver', async () => {
    renderApp('/timesheet-review/ts1', ['timesheets:read-all', 'timesheets:approve'], { 'GET /timesheets/ts1': () => sheet({ status: 'approved' }) });
    expect(await screen.findByRole('button', { name: 'Mở lại' })).toBeInTheDocument();
  });

  it('is forbidden without timesheets:read-all', async () => {
    renderApp('/timesheet-review', [], {});
    expect(await screen.findByText('Không có quyền truy cập')).toBeInTheDocument();
  });
});

describe('my timesheet', () => {
  const sheet = (status: Timesheet['status']): Timesheet => ({
    id: 'ts1', userId: 'me', weekStart: '2026-03-09', weekEnd: '2026-03-15', status, totalMinutes: 90,
    dailyMinutes: { '2026-03-09': 90 }, version: 2,
    entries: [{ id: 'e1', userId: 'me', projectId: 'p1', taskId: null, workDate: '2026-03-09', durationMinutes: 90, billable: false, createdAt: '', updatedAt: '' }],
  });
  const handlers = (status: Timesheet['status']) => ({
    'GET /me/timesheets/2026-03-09': () => sheet(status),
    'GET /projects/p1': () => project(),
  });

  it('makes a submitted week read-only', async () => {
    renderApp('/timesheet?week=2026-03-09', [], handlers('submitted'));
    await screen.findByText(/đã gửi chờ duyệt nên chỉ xem được/);
    expect(screen.queryByRole('button', { name: 'Thêm bản ghi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gửi duyệt tuần này' })).not.toBeInTheDocument();
  });

  it('lets a draft week be edited and submitted, and shows the daily totals', async () => {
    renderApp('/timesheet?week=2026-03-11', [], handlers('draft')); // thứ Tư -> chuẩn hóa về thứ Hai 2026-03-09
    expect(await screen.findByRole('button', { name: 'Thêm bản ghi' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gửi duyệt tuần này' })).toBeEnabled();
    expect(screen.getByRole('list', { name: 'Tổng thời gian theo ngày' })).toHaveTextContent('T209/031g 30p');
  });

  it('shows the rejection note and keeps the week editable', async () => {
    renderApp('/timesheet?week=2026-03-09', [], { ...handlers('rejected'), 'GET /me/timesheets/2026-03-09': () => ({ ...sheet('rejected'), reviewNote: 'Thiếu ngày thứ Ba' }) });
    expect(await screen.findByText(/Thiếu ngày thứ Ba/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm bản ghi' })).toBeInTheDocument();
  });

  it('lists only days up to today in add and edit forms for the current week', async () => {
    const spy = jest.spyOn(week, 'today').mockReturnValue('2026-03-11');
    try {
      renderApp('/timesheet?week=2026-03-09', [], {
        ...handlers('draft'),
        'GET /projects*': () => ({ items: [project()], total: 1, page: 1, limit: 100 }),
        'GET /projects/p1/tasks*': () => ({ items: [], total: 0, page: 1, limit: 100 }),
      });
      userEvent.click(await screen.findByRole('button', { name: 'Thêm bản ghi' }));
      await screen.findByRole('option', { name: 'PM · Dự án A' });
      const addDate = screen.getByLabelText('Ngày') as HTMLSelectElement;
      expect(Array.from(addDate.options).map((o) => o.value)).toEqual(['2026-03-09', '2026-03-10', '2026-03-11']);
      expect(addDate.value).toBe('2026-03-11');

      userEvent.click(screen.getByRole('button', { name: 'Sửa bản ghi 09/03/2026' }));
      await screen.findByRole('option', { name: 'PM · Dự án A' });
      const editDate = screen.getByLabelText('Ngày') as HTMLSelectElement;
      expect(Array.from(editDate.options).map((o) => o.value)).toEqual(['2026-03-09', '2026-03-10', '2026-03-11']);
      expect(editDate.value).toBe('2026-03-09');
    } finally {
      spy.mockRestore();
    }
  });

  it('hides the add button and shows a note on a future week while keeping submit available', async () => {
    const spy = jest.spyOn(week, 'today').mockReturnValue('2026-03-11');
    try {
      renderApp('/timesheet?week=2026-03-16', [], {
        'GET /me/timesheets/2026-03-16': () => ({
          id: null,
          userId: 'me',
          weekStart: '2026-03-16',
          weekEnd: '2026-03-22',
          status: 'draft',
          totalMinutes: 0,
          dailyMinutes: {},
          entries: [],
          version: 0,
        }),
      });
      expect(await screen.findByRole('note')).toHaveTextContent('Chưa thể ghi giờ cho tuần tương lai');
      expect(screen.queryByRole('button', { name: 'Thêm bản ghi' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Gửi duyệt tuần này' })).toBeEnabled();
    } finally {
      spy.mockRestore();
    }
  });
});
