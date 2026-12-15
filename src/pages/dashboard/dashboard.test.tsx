import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import type {
  DashboardAdminResponse,
  DashboardCompanyResponse,
  DashboardMeResponse,
  DashboardProjectCard,
  DashboardProjectsResponse,
} from '../../api/dashboardApi';
import {
  createDashboardRealtimeBus,
  DashboardRealtimeProvider,
  type DashboardRealtimeBus,
} from '../../realtime/dashboardRealtime';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { describeActivity } from '../activities/activityQuery';
import { DashboardPage } from './DashboardPage';
import i18n from '../../i18n';

function makeMeData(): DashboardMeResponse {
  return {
    tasksByStatus: { todo: 3, in_progress: 2, in_review: 1, done: 4 },
    weekDays: [
      { date: '2026-12-07', minutes: 90 },
      { date: '2026-12-08', minutes: 450 },
      { date: '2026-12-09', minutes: 0 },
      { date: '2026-12-10', minutes: 120 },
      { date: '2026-12-11', minutes: 0 },
      { date: '2026-12-12', minutes: 0 },
      { date: '2026-12-13', minutes: 0 },
    ],
    rejectedTimesheets: [
      {
        timesheetId: 'ts-1',
        projectId: 'p1',
        projectName: 'Dự án Alpha',
        weekStart: '2026-11-30',
      },
    ],
    trend: [
      { weekStart: '2026-11-23', loggedMinutes: 600, approvedMinutes: 480 },
      { weekStart: '2026-11-30', loggedMinutes: 750, approvedMinutes: 600 },
      { weekStart: '2026-12-07', loggedMinutes: 660, approvedMinutes: 90 },
    ],
    asOf: '2026-12-10T10:00:00Z',
  };
}

function makeProjectCard(over: Partial<DashboardProjectCard> = {}): DashboardProjectCard {
  return {
    projectId: 'p1',
    projectName: 'Dự án Alpha',
    key: 'ALP',
    status: 'active',
    taskCounts: { todo: 1, in_progress: 2, in_review: 1, done: 6 },
    budget: {
      budgetMinutes: 6000,
      consumedMinutes: 4500,
      reservedMinutes: 600,
      remainingMinutes: 900,
      usageRatio: 0.85,
      level: 'warn',
    },
    weeksNeedingAction: [{ weekStart: '2026-11-30', status: 'rejected' }],
    submitReady: false,
    readinessReasons: ['TASK_NOT_DONE', 'WEEK_NOT_APPROVED'],
    ...over,
  };
}

function makeCompanyData(): DashboardCompanyResponse {
  return {
    pendingApprovals: {
      byType: [
        { type: 'timesheet', count: 3 },
        { type: 'project', count: 1 },
      ],
      byAge: [
        { bucket: 'lt1d', count: 2 },
        { bucket: '1to3d', count: 1 },
        { bucket: '3to7d', count: 1 },
        { bucket: 'gt7d', count: 0 },
      ],
      total: 4,
    },
    budgetAlerts: [
      { projectId: 'p2', projectName: 'Dự án Beta', usageRatio: 1.12, level: 'over' },
      { projectId: 'p1', projectName: 'Dự án Alpha', usageRatio: 0.85, level: 'warn' },
    ],
    awaitingReview: [
      { projectId: 'p3', projectName: 'Dự án Gamma', submittedAt: '2026-12-09T09:00:00Z' },
    ],
    trend: [
      { weekStart: '2026-11-30', loggedMinutes: 3000, approvedMinutes: 2400 },
      { weekStart: '2026-12-07', loggedMinutes: 3600, approvedMinutes: 3000 },
    ],
    topProjects: [
      { projectId: 'p1', projectName: 'Dự án Alpha', minutes: 4500 },
      { projectId: 'p2', projectName: 'Dự án Beta', minutes: 1500 },
    ],
    asOf: '2026-12-10T10:00:00Z',
  };
}

function makeAdminData(): DashboardAdminResponse {
  return {
    users: { active: 24, disabled: 3 },
    activityByDay: [
      { day: '2026-12-09', count: 14 },
      { day: '2026-12-10', count: 22 },
    ],
    asOf: '2026-12-10T10:00:00Z',
  };
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

function defaultHandlers(projects: DashboardProjectCard[] = []) {
  const me = makeMeData();
  const company = makeCompanyData();
  const admin = makeAdminData();

  return {
    'GET /dashboard/me?widgets=tasksByStatus': () => ({ tasksByStatus: me.tasksByStatus, asOf: me.asOf }),
    'GET /dashboard/me?widgets=weekDays': () => ({ weekDays: me.weekDays, asOf: me.asOf }),
    'GET /dashboard/me?widgets=rejectedTimesheets': () => ({
      rejectedTimesheets: me.rejectedTimesheets,
      asOf: me.asOf,
    }),
    'GET /dashboard/me?widgets=trend': () => ({ trend: me.trend, asOf: me.asOf }),
    'GET /dashboard/projects?limit=10': (): DashboardProjectsResponse => ({
      items: projects,
      pageInfo: { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
      asOf: '2026-12-10T10:00:00Z',
    }),
    'GET /dashboard/projects/p1?widgets=trend': () => ({ trend: me.trend, asOf: me.asOf }),
    'GET /dashboard/projects/p2?widgets=trend': () => ({ trend: me.trend, asOf: me.asOf }),
    'GET /dashboard/company?widgets=pendingApprovals': () => ({
      pendingApprovals: company.pendingApprovals,
      asOf: company.asOf,
    }),
    'GET /dashboard/company?widgets=budgetAlerts': () => ({
      budgetAlerts: company.budgetAlerts,
      asOf: company.asOf,
    }),
    'GET /dashboard/company?widgets=awaitingReview': () => ({
      awaitingReview: company.awaitingReview,
      asOf: company.asOf,
    }),
    'GET /dashboard/company?widgets=trend': () => ({ trend: company.trend, asOf: company.asOf }),
    'GET /dashboard/company?widgets=topProjects': () => ({
      topProjects: company.topProjects,
      asOf: company.asOf,
    }),
    'GET /dashboard/company?widgets=projectsByType': () => ({
      projectsByType: [
        { typeId: 'ty1', name: 'Nội bộ', color: 'violet', count: 5 },
        { typeId: null, name: null, color: null, count: 2 },
      ],
      asOf: company.asOf,
    }),
    'GET /dashboard/company?widgets=tasksByType': () => ({
      tasksByType: [{ typeId: 'tt1', name: 'Lỗi', color: 'err', todo: 4, in_progress: 3, in_review: 2, done: 8 }],
      asOf: company.asOf,
    }),
    'GET /dashboard/admin?widgets=users': () => ({ users: admin.users, asOf: admin.asOf }),
    'GET /dashboard/admin?widgets=activityByDay': () => ({
      activityByDay: admin.activityByDay,
      asOf: admin.asOf,
    }),
    'GET /activities?kind=defined&limit=10': () => ({
      items: [
        {
          id: 'act-1',
          kind: 'defined',
          type: 'project',
          action: 'budget_changed',
          version: 1,
          source: 'w-resource-management',
          occurredAt: '2026-12-10T09:30:00Z',
          receivedAt: '2026-12-10T09:30:01Z',
          correlationId: 'c1',
          actor: { type: 'user', id: 'u1', label: 'Nguyễn Lan' },
          target: { type: 'project', id: 'p1', label: 'Dự án Alpha' },
          scope: { projectId: 'p1', label: 'ALP' },
        },
      ],
      pageInfo: { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
    }),
  };
}

async function renderDashboard(
  permissions: string[],
  handlers: Record<string, () => unknown> = defaultHandlers(),
  { path = '/dashboard', bus }: { path?: string; bus?: DashboardRealtimeBus } = {},
) {
  const fake = fakeApi(handlers);
  const { element } = renderWithAccess(
    <DashboardRealtimeProvider bus={bus}>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
      </Routes>
    </DashboardRealtimeProvider>,
    { permissions, api: fake.api, path },
  );
  render(element);
  await flush();
  return fake;
}

describe('DashboardPage', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('updates dashboard and widget labels when the language changes', async () => {
    await renderDashboard([], defaultHandlers([]));
    expect(screen.getByRole('img', { name: /3 Cần làm/ })).toBeInTheDocument();
    await act(async () => { await i18n.changeLanguage('en'); });
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'My overview' })).toBeInTheDocument();
    expect(screen.getByText('My tasks')).toBeInTheDocument();
    expect(screen.getByText('11 hours')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /3 To do/ })).toBeInTheDocument();
    await act(async () => { await i18n.changeLanguage('vi'); });
    expect(screen.getByRole('heading', { name: 'Tổng quan' })).toBeInTheDocument();
  });

  it('redirects / to /dashboard and shows only Của tôi when user has no PM projects or extra permissions', async () => {
    await renderDashboard([], defaultHandlers([]), { path: '/' });

    expect(screen.getByRole('heading', { name: 'Tổng quan' })).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Của tôi']);
    expect(screen.getByRole('tab', { name: 'Của tôi' })).toHaveAttribute('aria-selected', 'true');
    // Vietnamese decimal hours (90m = 1,5 giờ, 450m = 7,5 giờ, total = 660m = 11 giờ)
    expect(screen.getByText('11 giờ')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sửa chấm công' })).toHaveAttribute(
      'href',
      '/timesheet?projectId=p1&week=2026-11-30',
    );
  });

  it('gates tabs by permission and PM project ownership, with keyboard navigation', async () => {
    const fake = await renderDashboard(
      ['approvals:decide', 'users:read'],
      defaultHandlers([makeProjectCard()]),
    );

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual([
      'Của tôi',
      'Dự án tôi quản lý',
      'Toàn công ty',
      'Hệ thống',
    ]);

    // Switch to Hệ thống using keyboard End key
    const meTab = screen.getByRole('tab', { name: 'Của tôi' });
    meTab.focus();
    await act(async () => {
      userEvent.keyboard('{End}');
      await Promise.resolve();
    });
    expect(screen.getByRole('tab', { name: 'Hệ thống' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('24')).toBeInTheDocument();
    // Without activities:read or activities:read-all, does not call GET /activities
    expect(fake.calls.map((c) => c.route)).not.toContain('GET /activities?kind=defined&limit=10');
    expect(
      screen.getByText('Cần quyền activities:read hoặc activities:read-all để xem nhật ký hoạt động'),
    ).toBeInTheDocument();

    // Switch to Toàn công ty using ArrowLeft
    await act(async () => {
      userEvent.keyboard('{ArrowLeft}');
      await Promise.resolve();
    });
    expect(screen.getByRole('tab', { name: 'Toàn công ty' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Yêu cầu duyệt đang chờ')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem xét' })).toHaveAttribute('href', '/projects/p3/review');
  });

  it('loads Hệ thống recent activities when activities:read is granted without activities:read-all', async () => {
    const fake = await renderDashboard(['users:read', 'activities:read'], defaultHandlers([]), {
      path: '/dashboard?tab=admin',
    });

    expect(await screen.findByText('Nguyễn Lan')).toBeInTheDocument();
    expect(fake.calls.map((c) => c.route)).toContain('GET /activities?kind=defined&limit=10');
    expect(screen.getByRole('link', { name: 'Xem tất cả' })).toHaveAttribute('href', '/activities');
  });

  it('loads Hệ thống recent activities when activities:read-all is granted and formats new activity events', async () => {
    const fake = await renderDashboard(['users:read', 'activities:read-all'], defaultHandlers([]), {
      path: '/dashboard?tab=admin',
    });

    expect(await screen.findByText('Nguyễn Lan')).toBeInTheDocument();
    expect(fake.calls.map((c) => c.route)).toContain('GET /activities?kind=defined&limit=10');
    expect(screen.getByText(/đã cập nhật ngân sách dự án/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem tất cả' })).toHaveAttribute('href', '/activities');

    expect(describeActivity({ type: 'project', action: 'deleted' })).toBe('đã xóa dự án');
    expect(describeActivity({ type: 'task', action: 'status_changed' })).toBe(
      'đã đổi trạng thái công việc',
    );
    expect(describeActivity({ type: 'timesheet', action: 'approved' })).toBe(
      'đã phê duyệt bảng chấm công',
    );
    expect(describeActivity({ type: 'user', action: 'status_changed' })).toBe(
      'đã đổi trạng thái tài khoản',
    );
  });

  it('shows Toàn công ty tab for timesheets:read-all and links awaitingReview to project detail', async () => {
    await renderDashboard(['timesheets:read-all'], defaultHandlers([]), {
      path: '/dashboard?tab=company',
    });
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Của tôi', 'Toàn công ty']);
    expect(await screen.findByRole('link', { name: 'Chi tiết' })).toHaveAttribute('href', '/projects/p3');
  });

  it('shows projects and tasks by type as chart with an accessible table', async () => {
    await renderDashboard(['timesheets:read-all'], defaultHandlers([]), { path: '/dashboard?tab=company' });
    expect(await screen.findByText('Dự án theo loại')).toBeInTheDocument();
    expect(await screen.findByText('Chưa phân loại')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '4 Cần làm, 3 Đang làm, 2 Chờ duyệt, 8 Hoàn thành' })).toBeInTheDocument();

    screen.getAllByRole('button', { name: 'Xem bảng' }).forEach((button) => userEvent.click(button));
    const projects = screen.getByRole('table', { name: 'Dự án theo loại' });
    expect(within(projects).getByRole('row', { name: /Chưa phân loại 2/ })).toBeInTheDocument();
    const tasks = screen.getByRole('table', { name: 'Công việc theo loại' });
    expect(within(tasks).getByRole('row', { name: /Lỗi 4 3 2 8/ })).toBeInTheDocument();
  });

  it('marks deactivated types in the type widgets, in both chart and table', async () => {
    const catalog = (id: string) => () => ({ items: [{ id, active: false }] });
    await renderDashboard(
      ['timesheets:read-all'],
      { ...defaultHandlers([]), 'GET /project-types': catalog('ty1'), 'GET /task-types': catalog('tt1') },
      { path: '/dashboard?tab=company' },
    );
    expect(await screen.findByText('Nội bộ (ngừng dùng)')).toBeInTheDocument();
    expect(await screen.findByText('Lỗi (ngừng dùng)')).toBeInTheDocument();
    expect(screen.getByText('Chưa phân loại')).toBeInTheDocument();

    screen.getAllByRole('button', { name: 'Xem bảng' }).forEach((button) => userEvent.click(button));
    expect(screen.getByRole('row', { name: /Nội bộ \(ngừng dùng\) 5/ })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Lỗi \(ngừng dùng\) 4 3 2 8/ })).toBeInTheDocument();
  });

  it('fetches all widgets in a tab in parallel and isolates a failing widget with independent retry', async () => {
    let failTrend = true;
    let resolveTasks!: (value: DashboardMeResponse) => void;
    let resolveWeek!: (value: DashboardMeResponse) => void;
    const tasksPromise = new Promise<DashboardMeResponse>((r) => {
      resolveTasks = r;
    });
    const weekPromise = new Promise<DashboardMeResponse>((r) => {
      resolveWeek = r;
    });
    const me = makeMeData();

    const fake = await renderDashboard([], {
      ...defaultHandlers([]),
      'GET /dashboard/me?widgets=tasksByStatus': () => tasksPromise,
      'GET /dashboard/me?widgets=weekDays': () => weekPromise,
      'GET /dashboard/me?widgets=trend': () => {
        if (failTrend) throw new ApiError({ status: 503, code: 'DEPENDENCY_UNAVAILABLE' });
        return { trend: me.trend, asOf: me.asOf };
      },
    });

    // All 4 Me widgets + PM probe requested immediately in parallel before tasks/week resolve
    expect(fake.calls.map((c) => c.route)).toEqual(
      expect.arrayContaining([
        'GET /dashboard/me?widgets=tasksByStatus',
        'GET /dashboard/me?widgets=weekDays',
        'GET /dashboard/me?widgets=rejectedTimesheets',
        'GET /dashboard/me?widgets=trend',
        'GET /dashboard/projects?limit=10',
      ]),
    );

    await act(async () => {
      resolveTasks({ tasksByStatus: me.tasksByStatus, asOf: me.asOf });
      resolveWeek({ weekDays: me.weekDays, asOf: me.asOf });
      await Promise.resolve();
    });

    // 3 healthy widgets render while trend shows isolated error + retry
    expect(screen.getByText('công việc được giao')).toBeInTheDocument();
    expect(screen.getByText('11 giờ')).toBeInTheDocument();
    expect(screen.getByText('Dự án Alpha')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Không tải được dữ liệu');

    failTrend = false;
    await act(async () => {
      userEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
      await Promise.resolve();
    });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText(/Tổng đã ghi:/)).toBeInTheDocument();
  });

  it('keeps previous data visible while refetching and maps realtime scopes per widget', async () => {
    jest.useFakeTimers();
    try {
      const bus = createDashboardRealtimeBus(150);
      const me = makeMeData();
      let tasksFetch = 0;
      let resolveSecondTasks!: (val: DashboardMeResponse) => void;

      const fake = await renderDashboard(
        [],
        {
          ...defaultHandlers([]),
          'GET /dashboard/me?widgets=tasksByStatus': () => {
            tasksFetch += 1;
            if (tasksFetch === 1) return { tasksByStatus: me.tasksByStatus, asOf: me.asOf };
            return new Promise<DashboardMeResponse>((resolve) => {
              resolveSecondTasks = resolve;
            });
          },
        },
        { bus },
      );

      const tasksCard = screen.getByRole('heading', { name: 'Công việc của tôi' }).closest('section')!;
      expect(within(tasksCard).getByText('10')).toBeInTheDocument();
      const initialCalls = fake.calls.length;

      // Unrelated scope does not refetch Me widgets
      act(() => {
        bus.publishScopes(['company']);
        jest.advanceTimersByTime(200);
      });
      expect(fake.calls.length).toBe(initialCalls);

      // Matching 'me' scope triggers background refetch while preserving previous data
      act(() => {
        bus.publishScopes(['me']);
        jest.advanceTimersByTime(200);
      });
      expect(tasksFetch).toBe(2);
      expect(within(tasksCard).getByText('10')).toBeInTheDocument();
      expect(screen.getAllByText('Đang cập nhật').length).toBeGreaterThanOrEqual(1);

      await act(async () => {
        resolveSecondTasks({
          tasksByStatus: { todo: 5, in_progress: 3, in_review: 1, done: 6 },
          asOf: '2026-12-10T10:05:00Z',
        });
        await Promise.resolve();
      });

      expect(within(tasksCard).getByText('15')).toBeInTheDocument();
      bus.dispose();
    } finally {
      jest.useRealTimers();
    }
  });

  it('lazy-loads widgets via IntersectionObserver only when scrolled into view', async () => {
    const OriginalIO = global.IntersectionObserver;
    const observers: Array<{ callback: IntersectionObserverCallback; elements: Element[] }> = [];
    global.IntersectionObserver = class {
      private record: { callback: IntersectionObserverCallback; elements: Element[] };
      constructor(cb: IntersectionObserverCallback) {
        this.record = { callback: cb, elements: [] };
        observers.push(this.record);
      }
      observe(el: Element) {
        this.record.elements.push(el);
      }
      disconnect() {}
      unobserve() {}
      takeRecords() {
        return [];
      }
    } as unknown as typeof IntersectionObserver;

    try {
      const fake = await renderDashboard([], defaultHandlers([]));
      // Only the PM tab probe fires before any widget intersects
      expect(fake.calls.map((c) => c.route)).toEqual(['GET /dashboard/projects?limit=10']);

      // Intersect only the first widget (MyTasksWidget)
      await act(async () => {
        const first = observers[0];
        first.callback(
          [{ isIntersecting: true, target: first.elements[0] } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        );
        await Promise.resolve();
      });

      expect(fake.calls.map((c) => c.route)).toEqual([
        'GET /dashboard/projects?limit=10',
        'GET /dashboard/me?widgets=tasksByStatus',
      ]);
      expect(screen.getByText('công việc được giao')).toBeInTheDocument();
    } finally {
      global.IntersectionObserver = OriginalIO;
    }
  });

  it('renders budget level tokens + text labels, cursor pagination, per-project realtime refetch, and accessible table toggle', async () => {
    jest.useFakeTimers();
    try {
      const bus = createDashboardRealtimeBus(150);
      const p1 = makeProjectCard({
        projectId: 'p1',
        key: 'ALP',
        projectName: 'Dự án Alpha',
        budget: {
          budgetMinutes: 6000,
          consumedMinutes: 4500,
          reservedMinutes: 600,
          remainingMinutes: 900,
          usageRatio: 0.85,
          level: 'warn',
        },
      });
      const p2 = makeProjectCard({
        projectId: 'p2',
        key: 'BET',
        projectName: 'Dự án Beta',
        budget: {
          budgetMinutes: 6000,
          consumedMinutes: 6600,
          reservedMinutes: 0,
          remainingMinutes: -600,
          usageRatio: 1.1,
          level: 'over',
        },
        submitReady: true,
        readinessReasons: [],
        weeksNeedingAction: [],
      });
      const p3 = makeProjectCard({
        projectId: 'p3',
        key: 'GAM',
        projectName: 'Dự án Gamma',
        budget: {
          budgetMinutes: 6000,
          consumedMinutes: 1200,
          reservedMinutes: 0,
          remainingMinutes: 4800,
          usageRatio: 0.2,
          level: 'ok',
        },
      });
      const p4 = makeProjectCard({
        projectId: 'p4',
        key: 'DEL',
        projectName: 'Dự án Delta',
        budget: {
          budgetMinutes: null,
          consumedMinutes: 90,
          reservedMinutes: 0,
          remainingMinutes: null,
          usageRatio: null,
          level: 'none',
        },
      });

      const fake = await renderDashboard(
        [],
        {
          ...defaultHandlers(),
          'GET /dashboard/projects?limit=10': () => ({
            items: [p1, p2],
            pageInfo: { limit: 10, hasNext: true, hasPrev: false, nextCursor: 'cur-2', prevCursor: null },
            asOf: '2026-12-10T10:00:00Z',
          }),
          'GET /dashboard/projects?limit=10&cursor=cur-2': () => ({
            items: [p3, p4],
            pageInfo: { limit: 10, hasNext: false, hasPrev: true, nextCursor: null, prevCursor: 'cur-1' },
            asOf: '2026-12-10T10:00:00Z',
          }),
          'GET /dashboard/projects/p3?widgets=trend': () => ({ trend: makeMeData().trend, asOf: '2026-12-10T10:00:00Z' }),
          'GET /dashboard/projects/p4?widgets=trend': () => ({ trend: makeMeData().trend, asOf: '2026-12-10T10:00:00Z' }),
        },
        { path: '/dashboard?tab=projects', bus },
      );

      // Budget levels with explicit Vietnamese labels & semantic data-budget-level attributes
      expect(screen.getByText('Sắp vượt ngân sách')).toHaveAttribute('data-budget-level', 'warn');
      expect(screen.getByText('Vượt ngân sách')).toHaveAttribute('data-budget-level', 'over');
      expect(screen.getByText('75 giờ')).toBeInTheDocument();
      expect(screen.getByText('15 giờ')).toBeInTheDocument();
      expect(screen.getByText('110 giờ')).toBeInTheDocument();
      expect(screen.getByText('Đủ điều kiện nộp')).toBeInTheDocument();

      // Accessible SVG chart + table toggle
      const toggleButtons = screen.getAllByRole('button', { name: 'Xem bảng' });
      expect(document.querySelector('svg title')?.textContent).toContain('Giờ dự án');
      act(() => {
        userEvent.click(toggleButtons[0]);
      });
      const visibleTable = screen.getByRole('table', { name: /Xu hướng giờ dự án/ });
      expect(within(visibleTable).getByText('12,5 giờ')).toBeInTheDocument();

      // Realtime project:p1 only refetches p1 trend, NOT p2
      const beforeP1Calls = fake.calls.filter((c) => c.route === 'GET /dashboard/projects/p1?widgets=trend').length;
      const beforeP2Calls = fake.calls.filter((c) => c.route === 'GET /dashboard/projects/p2?widgets=trend').length;
      act(() => {
        bus.publishScopes(['project:p1']);
        jest.advanceTimersByTime(200);
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(fake.calls.filter((c) => c.route === 'GET /dashboard/projects/p1?widgets=trend').length).toBe(
        beforeP1Calls + 1,
      );
      expect(fake.calls.filter((c) => c.route === 'GET /dashboard/projects/p2?widgets=trend').length).toBe(
        beforeP2Calls,
      );

      // Cursor pagination to page 2 checks ok + none budget levels and Vietnamese 1,5 giờ
      await act(async () => {
        userEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
        await Promise.resolve();
      });
      expect(await screen.findByText('Dự án Gamma')).toBeInTheDocument();
      expect(screen.getByText('Trong ngân sách')).toHaveAttribute('data-budget-level', 'ok');
      expect(screen.getByText('Không giới hạn')).toHaveAttribute('data-budget-level', 'none');
      expect(screen.getByText('1,5 giờ')).toBeInTheDocument();

      bus.dispose();
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows submit readiness only for active projects and shows status instead for submitted, completed, and archived projects', async () => {
    const activeCard = makeProjectCard({
      projectId: 'p-act',
      key: 'ACT',
      projectName: 'Dự án Đang chạy',
      status: 'active',
      submitReady: false,
      readinessReasons: ['TASK_NOT_DONE'],
    });
    const submittedCard = makeProjectCard({
      projectId: 'p-sub',
      key: 'SUB',
      projectName: 'Dự án Đã nộp',
      status: 'submitted',
      submitReady: true,
      readinessReasons: [],
    });
    const completedCard = makeProjectCard({
      projectId: 'p-cmp',
      key: 'CMP',
      projectName: 'Dự án Hoàn tất',
      status: 'completed',
      submitReady: true,
      readinessReasons: ['WEEK_NOT_APPROVED'],
    });
    const archivedCard = makeProjectCard({
      projectId: 'p-arc',
      key: 'ARC',
      projectName: 'Dự án Lưu trữ',
      status: 'archived',
      submitReady: false,
      readinessReasons: ['NO_TASKS'],
    });

    await renderDashboard(
      [],
      {
        ...defaultHandlers(),
        'GET /dashboard/projects?limit=10': () => ({
          items: [activeCard, submittedCard, completedCard, archivedCard],
          pageInfo: { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
          asOf: '2026-12-10T10:00:00Z',
        }),
        'GET /dashboard/projects/p-act?widgets=trend': () => ({ trend: [], asOf: '2026-12-10T10:00:00Z' }),
        'GET /dashboard/projects/p-sub?widgets=trend': () => ({ trend: [], asOf: '2026-12-10T10:00:00Z' }),
        'GET /dashboard/projects/p-cmp?widgets=trend': () => ({ trend: [], asOf: '2026-12-10T10:00:00Z' }),
        'GET /dashboard/projects/p-arc?widgets=trend': () => ({ trend: [], asOf: '2026-12-10T10:00:00Z' }),
      },
      { path: '/dashboard?tab=projects' },
    );

    const activeSection = screen.getByRole('link', { name: 'Dự án Đang chạy' }).closest('section')!;
    expect(within(activeSection).getByText('Chưa đủ điều kiện nộp')).toBeInTheDocument();
    expect(within(activeSection).getByText('Còn công việc chưa hoàn thành')).toBeInTheDocument();

    const submittedSection = screen.getByRole('link', { name: 'Dự án Đã nộp' }).closest('section')!;
    expect(within(submittedSection).getAllByText('Chờ duyệt').length).toBeGreaterThanOrEqual(2);
    expect(within(submittedSection).getByText('Trạng thái dự án')).toBeInTheDocument();
    expect(within(submittedSection).getByText('Dự án đang chờ Quản lý cấp cao xem xét.')).toBeInTheDocument();
    expect(within(submittedSection).queryByText('Đủ điều kiện nộp')).not.toBeInTheDocument();
    expect(within(submittedSection).queryByText('Chưa đủ điều kiện nộp')).not.toBeInTheDocument();
    expect(within(submittedSection).queryByText('Điều kiện nộp dự án')).not.toBeInTheDocument();

    const completedSection = screen.getByRole('link', { name: 'Dự án Hoàn tất' }).closest('section')!;
    expect(within(completedSection).getAllByText('Hoàn tất').length).toBeGreaterThanOrEqual(2);
    expect(within(completedSection).getByText('Trạng thái dự án')).toBeInTheDocument();
    expect(within(completedSection).getByText('Dự án đã hoàn tất và ở chế độ chỉ đọc.')).toBeInTheDocument();
    expect(within(completedSection).queryByText('Đủ điều kiện nộp')).not.toBeInTheDocument();
    expect(within(completedSection).queryByText('Chưa đủ điều kiện nộp')).not.toBeInTheDocument();
    expect(within(completedSection).queryByText('Còn tuần chấm công chưa được duyệt')).not.toBeInTheDocument();

    const archivedSection = screen.getByRole('link', { name: 'Dự án Lưu trữ' }).closest('section')!;
    expect(within(archivedSection).getAllByText('Đã lưu trữ').length).toBeGreaterThanOrEqual(2);
    expect(within(archivedSection).getByText('Trạng thái dự án')).toBeInTheDocument();
    expect(within(archivedSection).getByText('Dự án đã được lưu trữ.')).toBeInTheDocument();
    expect(within(archivedSection).queryByText('Đủ điều kiện nộp')).not.toBeInTheDocument();
    expect(within(archivedSection).queryByText('Chưa đủ điều kiện nộp')).not.toBeInTheDocument();
    expect(within(archivedSection).queryByText('Dự án chưa có công việc')).not.toBeInTheDocument();
  });

  it('places dashboard-projects ExportButton in page header only on the projects tab', async () => {
    const fake = await renderDashboard([], {
      ...defaultHandlers([makeProjectCard()]),
      'POST /exports': () => ({ exportId: 'dx-dash' }),
    });

    expect(screen.queryByRole('button', { name: /Export|Xuất file/ })).not.toBeInTheDocument();

    await act(async () => {
      userEvent.click(screen.getByRole('tab', { name: 'Dự án tôi quản lý' }));
      await Promise.resolve();
    });

    const trigger = await screen.findByRole('button', { name: /Export|Xuất file/ });
    expect(trigger.closest('.pm-page-head')).toContainElement(screen.getByRole('button', { name: 'Làm mới' }));
    userEvent.click(trigger);
    userEvent.click(await screen.findByRole('menuitem', { name: 'CSV' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(fake.calls).toContainEqual({
      route: 'POST /exports',
      body: {
        type: 'dashboard-projects',
        params: {},
        filters: {},
        format: 'csv',
        locale: i18n.language === 'en' ? 'en' : 'vi',
      },
    });
  });
});
