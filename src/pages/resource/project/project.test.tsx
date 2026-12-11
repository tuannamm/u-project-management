import { act, render, screen, waitFor, within } from '@testing-library/react';
import i18n from '../../../i18n';
import userEvent from '@testing-library/user-event';
import { useMemo, useState, type ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import { ApiError } from '../../../api/apiClient';
import type { ActivityLog } from '../../../api/activityApi';
import type { Project, ProjectMember } from '../../../api/resourceApi';
import { Breadcrumb } from '../../../components/kit/Breadcrumb';
import { DataTable } from '../../../components/kit/DataTable';
import {
  BreadcrumbContext,
  breadcrumbsForPath,
  projectBreadcrumbs,
  taskBreadcrumbs,
  type CrumbDef,
} from '../../../components/layout/breadcrumbs';
import { fakeApi, renderWithAccess } from '../../../testUtils';
import { resourceRoutes } from '../routes';
import { formatActivityAction, resolveActivityActor, resolveActivityLink } from './activityFormat';
import { computeProjectBudget, formatHoursValue, isQuarterHour } from './budgetMath';
import { validateCreateProject, validateEditProject } from './projectValidation';

let mockMe = 'boss';
jest.mock('../../../auth/AuthProvider', () => ({
  useAuth: () => ({ status: 'authenticated', user: { id: mockMe }, logout: jest.fn() }),
}));

const makeProject = (over: Partial<Project> = {}): Project => ({
  id: 'p1',
  key: 'DXPM',
  name: 'Nâng cấp cổng quản lý dự án',
  description: 'Mô tả dự án',
  type: null,
  status: 'active',
  managerId: 'boss',
  managerName: 'Nguyễn Minh',
  memberCount: 2,
  createdBy: 'boss',
  createdAt: '2026-04-01T08:00:00Z',
  updatedAt: '2026-04-02T08:00:00Z',
  version: 1,
  myRole: 'manager',
  budgetMinutes: 6000,
  consumedMinutes: 1500,
  reservedMinutes: 300,
  ...over,
});

const membersPayload: { items: ProjectMember[] } = {
  items: [
    { userId: 'boss', role: 'manager', addedBy: 'boss', addedAt: '2026-04-01T00:00:00Z' },
    { userId: 'dev1', role: 'member', addedBy: 'boss', addedAt: '2026-04-01T00:00:00Z' },
  ],
};

const directoryPayload = () => ({
  items: [
    { userId: 'boss', username: 'boss', displayName: 'Nguyễn Minh' },
    { userId: 'dev1', username: 'dev1', displayName: 'Trần Anh' },
    { userId: 'sm1', username: 'sm1', displayName: 'Lê Quản Lý' },
  ],
  total: 3,
  page: 1,
  limit: 20,
});

function BreadcrumbHost({ children }: { children: ReactNode }) {
  const [crumbs, setCrumbs] = useState<CrumbDef[] | null>(null);
  const ctx = useMemo(() => ({ setCrumbs }), []);
  return (
    <BreadcrumbContext.Provider value={ctx}>
      {crumbs && <Breadcrumb items={crumbs.map((c) => ({ label: c.label, href: c.to }))} />}
      {children}
    </BreadcrumbContext.Provider>
  );
}

function renderProjectApp(path: string, permissions: string[], handlers: Parameters<typeof fakeApi>[0]) {
  const fake = fakeApi({ 'GET /directory/users*': directoryPayload, ...handlers });
  const { element } = renderWithAccess(
    <BreadcrumbHost>
      <Routes>
        {resourceRoutes}
        <Route path="*" element={null} />
      </Routes>
    </BreadcrumbHost>,
    { permissions, api: fake.api, path },
  );
  render(element);
  return fake;
}

describe('budgetMath', () => {
  it('computes remaining, utilization, and threshold flags from API minutes', () => {
    const ok = computeProjectBudget({ budgetMinutes: 600, consumedMinutes: 300, reservedMinutes: 60 });
    expect(ok).toMatchObject({
      hasBudget: true,
      remainingMinutes: 240,
      utilizationPct: 60,
      overBudget: false,
      nearLimit: false,
    });

    const near = computeProjectBudget({ budgetMinutes: 600, consumedMinutes: 480, reservedMinutes: 30 });
    expect(near.nearLimit).toBe(true);
    expect(near.overBudget).toBe(false);

    const over = computeProjectBudget({ budgetMinutes: 600, consumedMinutes: 540, reservedMinutes: 120 });
    expect(over.overBudget).toBe(true);
    expect(over.remainingMinutes).toBe(-60);

    const unlimited = computeProjectBudget({ budgetMinutes: null, consumedMinutes: 90, reservedMinutes: 0 });
    expect(unlimited.hasBudget).toBe(false);
    expect(unlimited.remainingMinutes).toBeNull();
  });

  it('formats minutes to Vietnamese hours and validates quarter hours', () => {
    expect(formatHoursValue(90)).toBe('1,5');
    expect(formatHoursValue(120)).toBe('2');
    expect(isQuarterHour(0.25)).toBe(true);
    expect(isQuarterHour(12.75)).toBe(true);
    expect(isQuarterHour(1.1)).toBe(false);
    expect(isQuarterHour(0)).toBe(false);
  });
});

describe('projectValidation', () => {
  it('validates create project fields inline', () => {
    const invalid = validateCreateProject({
      key: '1a',
      name: '   ',
      description: '',
      typeId: '',
      managerId: '',
      startDate: '2026-05-10',
      endDate: '2026-05-01',
      budgetHours: '1.3',
    });
    expect(invalid.key).toBeTruthy();
    expect(invalid.name).toBeTruthy();
    expect(invalid.managerId).toBeTruthy();
    expect(invalid.endDate).toBeTruthy();
    expect(invalid.budgetHours).toBeTruthy();

    expect(
      validateCreateProject({
        key: 'dxpm',
        name: 'Cổng DXPM',
        description: 'Mô tả',
        typeId: 'ty1',
        managerId: 'boss',
        startDate: '2026-05-01',
        endDate: '2026-05-30',
        budgetHours: '40.5',
      }),
    ).toEqual({});
  });

  it('validates edit project dates and name', () => {
    expect(validateEditProject({ name: '', description: '', startDate: '2026-05-10', endDate: '2026-05-01' })).toEqual({
      name: 'Vui lòng nhập tên dự án.',
      endDate: 'Ngày kết thúc không được trước ngày bắt đầu.',
    });
  });
});

describe('activityFormat & breadcrumbs', () => {
  it('formats actions, actor labels, and target links', () => {
    expect(formatActivityAction({ type: 'task', action: 'review_requested' })).toBe('đã gửi duyệt công việc');
    expect(resolveActivityActor({ type: 'system', id: 'sys', label: null }, () => 'x')).toBe('Hệ thống');
    expect(
      resolveActivityActor({ type: 'user', id: 'u1', label: null, username: 'alice' }, () => 'Alice'),
    ).toBe('alice');
    expect(resolveActivityActor({ type: 'user', id: 'u1', label: null }, () => 'Nguyễn Lan')).toBe('Nguyễn Lan');

    expect(resolveActivityLink({ target: { type: 'task', id: 't1', label: 'T1' } }, 'p1', false)).toBe('/tasks/t1');
    expect(resolveActivityLink({ target: { type: 'approval_request', id: 'a1', label: 'A1' } }, 'p1', false)).toBe(
      '/approvals/a1',
    );
    expect(resolveActivityLink({ target: { type: 'timesheet', id: 'ts1', label: 'TS' } }, 'p1', false)).toBe(
      '/projects/p1/time',
    );
    expect(resolveActivityLink({ target: { type: 'timesheet', id: 'ts1', label: 'TS' } }, 'p1', true)).toBe(
      '/timesheet-review/ts1',
    );
  });

  it('builds real breadcrumb trails for routes and loaded entities', () => {
    expect(breadcrumbsForPath('/projects')).toEqual([{ label: 'Tổng quan', to: '/dashboard' }, { label: 'Dự án' }]);
    expect(projectBreadcrumbs({ id: 'p1', key: 'DXPM' }, 'activities')).toEqual([
      { label: 'Dự án', to: '/projects' },
      { label: 'DXPM', to: '/projects/p1/tasks' },
      { label: 'Hoạt động' },
    ]);
    expect(taskBreadcrumbs({ id: 'p1', key: 'DXPM' }, { key: 'DXPM-12' })).toEqual([
      { label: 'Dự án', to: '/projects' },
      { label: 'DXPM', to: '/projects/p1/tasks' },
      { label: 'Công việc', to: '/projects/p1/tasks' },
      { label: 'DXPM-12' },
    ]);
  });
});

describe('DataTable stacked card attributes', () => {
  it('renders ARIA roles, data-label attributes, and data-empty for null cells', () => {
    render(
      <DataTable
        caption="Bảng thử nghiệm"
        rows={[{ id: 'r1', name: 'DXPM', action: false }]}
        rowKey={(r) => r.id}
        columns={[
          { key: 'name', header: 'Tên dự án', render: (r) => r.name },
          {
            key: 'act',
            header: <span className="dtx-sr">Thao tác</span>,
            render: (r) => (r.action ? <button type="button">Sửa</button> : null),
          },
        ]}
      />,
    );

    expect(screen.getByRole('table')).toBeInTheDocument();
    const cells = screen.getAllByRole('cell');
    expect(cells[0]).toHaveAttribute('data-label', 'Tên dự án');
    expect(cells[0]).not.toHaveAttribute('data-empty');
    expect(cells[1]).toHaveAttribute('data-label', 'Thao tác');
    expect(cells[1]).toHaveAttribute('data-empty', '');
  });
});

describe('ProjectsPage', () => {
  it('translates project filters and table headings when the language changes', async () => {
    renderProjectApp('/projects', [], { 'GET /projects*': () => ({ items: [], pageInfo: {} }) });
    await screen.findByText('Chưa có dự án nào');
    await act(async () => { await i18n.changeLanguage('en'); });
    expect(screen.getByRole('heading', { name: 'Projects' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Filter by status' })).toBeInTheDocument();
    expect(screen.getByText('No projects yet')).toBeInTheDocument();
  });
  it('shows manager display name (read-model or directory fallback), Ngày tạo header, and cursor/sort params', async () => {
    const view = renderProjectApp('/projects', [], {
      'GET /projects*': () => ({
        items: [
          makeProject({ id: 'p1', key: 'DXPM', managerName: 'Nguyễn Minh' }),
          makeProject({ id: 'p2', key: 'DXOCR', managerId: 'dev1', managerName: null }),
        ],
        pageInfo: { limit: 10, hasNext: true, hasPrev: false, nextCursor: 'cur2', prevCursor: null },
      }),
    });

    expect(await screen.findByText('Nguyễn Minh')).toBeInTheDocument();
    expect(await screen.findByText('Trần Anh')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Ngày tạo' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Thời gian' })).not.toBeInTheDocument();

    const firstCall = view.calls.find((c) => c.route.startsWith('GET /projects'))?.route;
    expect(firstCall).toContain('sort=createdAt&order=desc&limit=10');
    expect(firstCall).not.toContain('page=');

    userEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() =>
      expect(view.calls.some((c) => c.route.includes('cursor=cur2'))).toBe(true),
    );
  });

  it('offers all four project statuses in filter and renders submitted/completed badges', async () => {
    const view = renderProjectApp('/projects', [], {
      'GET /projects*': () => ({
        items: [
          makeProject({ id: 'p1', key: 'DX1', status: 'submitted' }),
          makeProject({ id: 'p2', key: 'DX2', status: 'completed' }),
        ],
        pageInfo: { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
      }),
    });

    expect(await screen.findByText('Chờ duyệt')).toBeInTheDocument();
    expect(screen.getByText('Hoàn tất')).toBeInTheDocument();

    userEvent.click(screen.getByRole('combobox', { name: 'Lọc theo trạng thái' }));
    expect(screen.getByRole('option', { name: 'Đang hoạt động' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Chờ duyệt' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Hoàn tất' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Đã lưu trữ' })).toBeInTheDocument();

    userEvent.click(screen.getByRole('option', { name: 'Chờ duyệt' }));
    await waitFor(() =>
      expect(view.calls.some((c) => c.route.includes('status=submitted'))).toBe(true),
    );
  });
});

describe('CreateProjectPage', () => {
  it('validates inline, submits budgetHours + idempotency key, and maps SENIOR_MANAGER_NOT_ALLOWED', async () => {
    let shouldFailSm = true;
    const view = renderProjectApp('/projects/new', ['projects:create'], {
      'GET /project-types': () => ({
        items: [
          { id: 'ty1', code: 'INT', name: 'Nội bộ', color: 'violet', icon: 'folder', active: true, description: null, version: 1 },
          { id: 'ty2', code: 'OLD', name: 'Cũ', color: 'neutral', icon: 'folder', active: false, description: null, version: 2 },
        ],
      }),
      'POST /projects': () => {
        if (shouldFailSm) throw new ApiError({ status: 409, code: 'SENIOR_MANAGER_NOT_ALLOWED' });
        return makeProject({ id: 'p99', key: 'DXNEW' });
      },
      'GET /projects/p99': () => makeProject({ id: 'p99', key: 'DXNEW' }),
      'GET /projects/p99/members': () => membersPayload,
      'GET /projects/p99/tasks*': () => ({
        items: [],
        pageInfo: { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
      }),
    });

    userEvent.click(screen.getByRole('button', { name: 'Tạo dự án' }));
    expect(await screen.findByText('Vui lòng nhập mã dự án.')).toBeInTheDocument();
    expect(screen.getByText('Vui lòng nhập tên dự án.')).toBeInTheDocument();
    expect(screen.getByText('Vui lòng chọn quản lý dự án.')).toBeInTheDocument();

    expect(screen.getByText('Vui lòng chọn loại dự án.')).toBeInTheDocument();
    userEvent.click(screen.getByRole('combobox', { name: 'Loại dự án' }));
    expect(screen.queryByRole('option', { name: /Cũ/ })).not.toBeInTheDocument();
    userEvent.click(await screen.findByRole('option', { name: 'Nội bộ' }));

    userEvent.type(screen.getByLabelText('Mã dự án *'), 'dxnew');
    userEvent.type(screen.getByLabelText('Tên dự án *'), 'Dự án mới');
    userEvent.type(screen.getByLabelText('Ngân sách giờ (tùy chọn)'), '40.5');

    await waitFor(() => {
      expect(view.calls.some((c) => c.route.startsWith('GET /directory/users'))).toBe(true);
    });
    userEvent.click(screen.getByRole('combobox', { name: 'Quản lý dự án' }));
    userEvent.click(await screen.findByRole('option', { name: /Lê Quản Lý/ }));

    userEvent.click(screen.getByRole('button', { name: 'Tạo dự án' }));
    expect(await screen.findByText(/Quản lý cấp cao không thể trở thành quản lý/)).toBeInTheDocument();

    shouldFailSm = false;
    userEvent.click(screen.getByRole('button', { name: 'Tạo dự án' }));
    await waitFor(() =>
      expect(view.calls.filter((c) => c.route === 'POST /projects')).toHaveLength(2),
    );
    const createdBody = view.calls.filter((c) => c.route === 'POST /projects')[1].body as Record<string, unknown>;
    expect(createdBody).toMatchObject({
      key: 'DXNEW',
      name: 'Dự án mới',
      managerId: 'sm1',
      typeId: 'ty1',
      budgetHours: 40.5,
    });
  });
});

describe('ProjectDetailPage & ProjectActivitiesTab', () => {
  const emptyTasks = {
    'GET /projects/p1/tasks*': () => ({
      items: [],
      pageInfo: { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
    }),
  };

  it('shows 4 read-only budget KPI cards, dynamic breadcrumb, and 4 tabs', async () => {
    renderProjectApp('/projects/p1/tasks', [], {
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      ...emptyTasks,
    });

    const kpiSection = await screen.findByRole('region', { name: 'Ngân sách giờ dự án' });
    expect(within(kpiSection).getByText('100')).toBeInTheDocument();
    expect(within(kpiSection).getByText('25')).toBeInTheDocument();
    expect(within(kpiSection).getByText('5')).toBeInTheDocument();
    expect(within(kpiSection).getByText('70')).toBeInTheDocument();

    const crumbs = await screen.findByRole('navigation', { name: 'Đường dẫn' });
    expect(within(crumbs).getByText('DXPM')).toBeInTheDocument();
    expect(within(crumbs).getByText('Công việc')).toBeInTheDocument();

    expect(screen.getByRole('tab', { name: 'Công việc' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Thành viên' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Chấm công' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Hoạt động' })).toBeInTheDocument();
  });

  it('loads project activities with actor names, relative time, links, filter, and cursor paging', async () => {
    const sampleActivities: ActivityLog[] = [
      {
        id: 'act1',
        kind: 'defined',
        type: 'task',
        action: 'review_requested',
        version: 1,
        source: 'w-resource-management',
        occurredAt: new Date(Date.now() - 120_000).toISOString(),
        receivedAt: new Date().toISOString(),
        correlationId: 'c1',
        actor: { type: 'user', id: 'dev1', label: 'Trần Anh' },
        target: { type: 'task', id: 't10', label: 'DXPM-10 Thiết kế API' },
        scope: { projectId: 'p1', label: 'Nâng cấp cổng quản lý dự án' },
      },
    ];

    const view = renderProjectApp('/projects/p1/activities', [], {
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/activities*': () => ({
        items: sampleActivities,
        pageInfo: { limit: 20, hasNext: true, hasPrev: false, nextCursor: 'next-act', prevCursor: null },
      }),
    });

    const list = await screen.findByRole('list', { name: 'Nhật ký hoạt động dự án' });
    expect(within(list).getByText('Trần Anh')).toBeInTheDocument();
    expect(within(list).getByText(/đã gửi duyệt công việc/)).toBeInTheDocument();
    const link = within(list).getByRole('link', { name: 'DXPM-10 Thiết kế API' });
    expect(link).toHaveAttribute('href', '/tasks/t10');

    userEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() =>
      expect(view.calls.some((c) => c.route.includes('/projects/p1/activities') && c.route.includes('cursor=next-act'))).toBe(true),
    );
  });
});
