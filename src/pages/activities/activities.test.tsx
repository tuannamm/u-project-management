import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Routes } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import type { ActivityLog } from '../../api/activityApi';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { activityRoutes } from './routes';
import {
  EMPTY_FILTERS,
  activityTargetLink,
  buildActivityParams,
  describeActivity,
  typeLabel,
} from './activityQuery';

const entry = (over: Partial<ActivityLog> = {}): ActivityLog => ({
  id: 'a1',
  kind: 'defined',
  type: 'task',
  action: 'completed',
  version: 1,
  source: 'w-resource-management',
  occurredAt: '2026-04-01T08:00:00Z',
  receivedAt: '2026-04-01T08:00:01Z',
  correlationId: 'c1',
  actor: { type: 'user', id: 'u1', label: null },
  target: { type: 'task', id: 't1', label: 'Viết báo cáo' },
  scope: { projectId: 'p1', label: 'Cổng dự án' },
  ...over,
});

const page = (items: ActivityLog[], nextCursor: string | null = null) => ({
  items,
  pageInfo: { limit: 20, hasNext: Boolean(nextCursor), hasPrev: false, nextCursor, prevCursor: null },
});

/** Chạy thao tác trong act rồi chờ các lần tải do nó gây ra (fakeApi trả lời ngay) cập nhật xong. */
async function settle(action: () => void) {
  // eslint-disable-next-line testing-library/no-unnecessary-act
  await act(async () => {
    action();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

// user-event 13 chạy đồng bộ nên phải bọc để chờ phần bất đồng bộ phía sau.
const click = (element: Element) => settle(() => userEvent.click(element));

async function renderPage(permissions: string[], handlers: Parameters<typeof fakeApi>[0]) {
  const fake = fakeApi({
    'GET /directory/users*': () => ({ items: [{ userId: 'u1', username: 'anh', displayName: 'Trần Anh' }] }),
    'GET /projects?*': () => page([]),
    ...handlers,
  });
  const { element } = renderWithAccess(<Routes>{activityRoutes}</Routes>, { permissions, api: fake.api, path: '/activities' });
  await settle(() => render(element));
  return fake;
}

describe('buildActivityParams', () => {
  it('bỏ bộ lọc rỗng và luôn chỉ định kind defined', () => {
    expect(JSON.parse(JSON.stringify(buildActivityParams(EMPTY_FILTERS)))).toEqual({
      kind: 'defined',
      limit: 20,
    });
  });

  it('gửi đủ bộ lọc, kind defined, con trỏ và mốc ngày theo giờ địa phương', () => {
    const params = buildActivityParams(
      { type: 'task', projectId: 'p1', actorId: 'u1', from: '2026-04-01', to: '2026-04-02' },
      'cur',
    );
    expect(params).toEqual({
      type: 'task',
      projectId: 'p1',
      actorId: 'u1',
      kind: 'defined',
      from: new Date(2026, 3, 1).toISOString(),
      to: new Date(2026, 3, 2, 23, 59, 59, 999).toISOString(),
      limit: 20,
      cursor: 'cur',
    });
  });
});

describe('định dạng hoạt động', () => {
  it('mô tả sự kiện phê duyệt theo đối tượng và sự kiện hồ sơ', () => {
    expect(describeActivity(entry({ type: 'approval_request', action: 'approved' }))).toBe('đã phê duyệt công việc');
    expect(describeActivity(entry({ type: 'user', action: 'profile_updated', target: undefined }))).toBe(
      'đã cập nhật hồ sơ cá nhân',
    );
    expect(describeActivity(entry({ type: 'project', action: 'submitted' }))).toBe('đã nộp dự án để duyệt');
    expect(describeActivity(entry({ type: 'project', action: 'review_approved' }))).toBe('đã phê duyệt hoàn tất dự án');
    expect(describeActivity(entry({ type: 'project', action: 'review_rejected' }))).toBe('đã từ chối duyệt dự án');
    expect(describeActivity(entry({ type: 'project', action: 'review_entry_changed', target: undefined }))).toBe(
      'đã thay đổi bản ghi chấm công khi xem xét dự án',
    );
    expect(
      describeActivity(
        entry({
          type: 'project',
          action: 'review_entry_changed',
          target: { type: 'project', id: 'p1', label: 'Sửa giờ ngày 07/12/2026: 1 giờ → 1,5 giờ · DXPM' },
        }),
      ),
    ).toBe('đã thay đổi chấm công khi xem xét dự án:');
    expect(describeActivity(entry({ type: 'approval_request', action: 'approved', target: { type: 'project', id: 'p1', label: 'DXPM' } }))).toBe('đã phê duyệt dự án');
    expect(typeLabel('approval_request')).toBe('Phê duyệt');
    expect(typeLabel('khac')).toBe('khac');
  });

  it('mô tả sự kiện về loại dự án và loại công việc', () => {
    const describe_ = (type: string, action: string) => describeActivity(entry({ type, action }));
    const verbs = { created: 'đã tạo', updated: 'đã cập nhật', activated: 'đã dùng lại', deactivated: 'đã ngừng dùng' };
    for (const [action, verb] of Object.entries(verbs)) {
      expect(describe_('project_type', action)).toBe(`${verb} loại dự án`);
      expect(describe_('task_type', action)).toBe(`${verb} loại công việc`);
    }
    expect(describe_('task', 'type_changed')).toBe('đã đổi loại của công việc');
  });

  it('chọn đúng đường dẫn tới đối tượng', () => {
    const timesheet = entry({ target: { type: 'timesheet', id: 's1', label: 'Tuần 14' } });
    expect(activityTargetLink(entry(), false)).toBe('/tasks/t1');
    expect(activityTargetLink(timesheet, true)).toBe('/timesheet-review/s1');
    expect(activityTargetLink(timesheet, false)).toBe('/projects/p1/time');
    expect(activityTargetLink({ ...timesheet, scope: undefined }, false)).toBeNull();
    expect(activityTargetLink(entry({ target: undefined }), true)).toBeNull();
  });
});

describe('ActivitiesPage', () => {
  it('tìm người thực hiện trong danh sách theo email và lọc theo ID', async () => {
    const { calls } = await renderPage(['activities:read'], { 'GET /activities?*': () => page([]) });
    await click(screen.getByRole('combobox', { name: 'Người thực hiện' }));
    await settle(() => userEvent.type(screen.getByRole('textbox'), 'anh@example.com'));
    await waitFor(() => expect(calls.some(c => c.route.includes('search=anh%40example.com'))).toBe(true));
    await click(await screen.findByRole('option', { name: /Trần Anh/ }));
    expect(calls.some(c => c.route.includes('actorId=u1'))).toBe(true);
  });

  it('lọc đến cuối ngày đã chọn mà không bắt buộc ngày bắt đầu', async () => {
    const { calls } = await renderPage(['activities:read'], { 'GET /activities?*': () => page([]) });
    await click(screen.getByRole('button', { name: /Khoảng ngày/ }));
    const day = screen.getByRole('button', { current: 'date' });
    const iso = day.getAttribute('data-date');
    await click(day);
    await click(screen.getByRole('button', { name: 'Chỉ đến ngày này' }));
    const requests = calls.filter(c => c.route.startsWith('GET /activities?'));
    expect(requests).toHaveLength(2);
    const query = new URLSearchParams(requests[1].route.split('?')[1]);
    expect(query.has('from')).toBe(false);
    expect(query.get('to')).toBe(new Date(`${iso}T23:59:59.999`).toISOString());
  });

  it('thiếu activities:read và activities:read-all thì hiện trang từ chối và không gọi API', async () => {
    const { calls } = await renderPage([], {});
    expect(screen.queryByRole('heading', { name: 'Hoạt động' })).not.toBeInTheDocument();
    expect(screen.getByText(/không có quyền/i)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('cho phép truy cập với activities:read và chỉ tải hoạt động defined', async () => {
    const { calls } = await renderPage(['activities:read'], {
      'GET /activities?kind=defined&limit=20': () => page([entry()]),
    });
    expect(screen.getByRole('heading', { name: 'Hoạt động' })).toBeInTheDocument();
    expect(screen.getByText('Trần Anh')).toBeInTheDocument();
    expect(calls.map((c) => c.route)).toContain('GET /activities?kind=defined&limit=20');
  });

  it('hiển thị tên người thực hiện và đi tới trang sau bằng con trỏ', async () => {
    const { calls } = await renderPage(['activities:read-all'], {
      'GET /activities?kind=defined&limit=20': () => page([entry()], 'next1'),
      'GET /activities?kind=defined&limit=20&cursor=next1': () => page([entry({ id: 'a2' })]),
    });
    expect(screen.getByText('Trần Anh')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Viết báo cáo' })).toHaveAttribute('href', '/tasks/t1');
    await click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(screen.getByText('Trang 2')).toBeInTheDocument();
    expect(calls.map((c) => c.route)).toContain('GET /activities?kind=defined&limit=20');
    expect(calls.map((c) => c.route)).toContain('GET /activities?kind=defined&limit=20&cursor=next1');
  });

  it('tải thêm dự án cho bộ lọc theo con trỏ', async () => {
    const project = (id: string) => ({ id, key: id.toUpperCase(), name: `Dự án ${id}` });
    const { calls } = await renderPage(['activities:read-all'], {
      'GET /activities?*': () => page([]),
      'GET /projects?sort=name&order=asc&limit=100': () => page([project('p1')] as never, 'more'),
      'GET /projects?sort=name&order=asc&limit=100&cursor=more': () => page([project('p101')] as never),
    });
    await click(screen.getByRole('button', { name: 'Tải thêm dự án' }));
    expect(calls.map((c) => c.route)).toContain('GET /projects?sort=name&order=asc&limit=100&cursor=more');
    expect(screen.queryByRole('button', { name: 'Tải thêm dự án' })).not.toBeInTheDocument();
    await click(screen.getByRole('combobox', { name: 'Dự án' }));
    expect(screen.getByRole('option', { name: /Dự án p1$/ })).toBeInTheDocument();
    await click(screen.getByRole('option', { name: /Dự án p101/ }));
    expect(calls.map((c) => c.route)).toContain('GET /activities?projectId=p101&kind=defined&limit=20');
  });

  it('lọc theo loại dự án và loại công việc', async () => {
    const { calls } = await renderPage(['activities:read-all'], { 'GET /activities?*': () => page([]) });
    for (const [type, label] of [['project_type', 'Loại dự án'], ['task_type', 'Loại công việc']]) {
      await click(screen.getByRole('combobox', { name: 'Loại hoạt động' }));
      await click(screen.getByRole('option', { name: label }));
      expect(calls.map((c) => c.route)).toContain(`GET /activities?type=${type}&kind=defined&limit=20`);
    }
  });

  it('hiện trạng thái rỗng', async () => {
    await renderPage(['activities:read-all'], { 'GET /activities?*': () => page([]) });
    expect(screen.getByText('Chưa có hoạt động nào')).toBeInTheDocument();
  });

  it('hiện lỗi và cho thử lại', async () => {
    let attempt = 0;
    await renderPage(['activities:read-all'], {
      'GET /activities?*': () => {
        attempt += 1;
        if (attempt === 1) throw new ApiError({ status: 503, code: 'DEPENDENCY_UNAVAILABLE' });
        return page([]);
      },
    });
    await click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(screen.getByText('Chưa có hoạt động nào')).toBeInTheDocument();
  });
});

it('has a Vietnamese label for every activity type', () => {
  ['project', 'task', 'timesheet', 'time_entry', 'approval_request', 'project_type', 'task_type', 'user'].forEach((type) =>
    expect(typeLabel(type)).not.toBe(type),
  );
});
