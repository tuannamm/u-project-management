import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { ApiError } from '../../../api/apiClient';
import type {
  Project,
  ProjectMember,
  ProjectReviewEntry,
  ProjectReviewResponse,
  Task,
} from '../../../api/resourceApi';
import * as week from '../../../lib/week';
import { fakeApi, renderWithAccess } from '../../../testUtils';
import { resourceRoutes } from '../routes';
import {
  applyReviewEntryMutation,
  buildReadinessChecklist,
  computeEntryDeltaMinutes,
  computeSettlementSummary,
  extractNotReadyReasons,
  groupReviewEntries,
  isStaleReviewError,
  validateReviewEntryForm,
} from './projectReviewLogic';

let mockMe = 'boss';
jest.mock('../../../auth/AuthProvider', () => ({
  useAuth: () => ({ status: 'authenticated', user: { id: mockMe }, logout: jest.fn() }),
}));

const makeProject = (over: Partial<Project> = {}): Project => ({
  id: 'p1',
  key: 'DXPM',
  name: 'Nâng cấp cổng DXPM',
  description: 'Mô tả',
  type: null,
  status: 'active',
  reviewRound: 0,
  submittedAt: null,
  submittedBy: null,
  decision: null,
  statusBeforeArchive: null,
  currentApprovalRequestId: null,
  managerId: 'boss',
  memberCount: 2,
  createdBy: 'boss',
  createdAt: '2026-03-01T08:00:00Z',
  updatedAt: '2026-03-01T08:00:00Z',
  version: 1,
  myRole: 'manager',
  budgetMinutes: 600,
  consumedMinutes: 240,
  reservedMinutes: 60,
  ...over,
});

const membersPayload: { items: ProjectMember[] } = {
  items: [
    { userId: 'boss', role: 'manager', addedBy: 'boss', addedAt: '2026-03-01T00:00:00Z' },
    { userId: 'dev1', role: 'member', addedBy: 'boss', addedAt: '2026-03-01T00:00:00Z' },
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

const emptyTasks = {
  items: [] as Task[],
  pageInfo: { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
};

const makeTask = (over: Partial<Task> = {}): Task => ({
  id: 't1',
  projectId: 'p1',
  projectKey: 'DXPM',
  number: 1,
  key: 'DXPM-1',
  type: null,
  title: 'Thiết kế hệ thống',
  status: 'done',
  priority: 'medium',
  assigneeId: 'dev1',
  reporterId: 'boss',
  labels: [],
  createdAt: '2026-03-01T00:00:00Z',
  updatedAt: '2026-03-02T00:00:00Z',
  version: 1,
  ...over,
});

const makeEntry = (over: Partial<ProjectReviewEntry> = {}): ProjectReviewEntry => ({
  id: 'e1',
  userId: 'dev1',
  projectId: 'p1',
  taskId: 't1',
  workDate: '2026-03-09',
  weekStart: '2026-03-09',
  durationMinutes: 120,
  billable: false,
  note: 'Code backend',
  createdAt: '2026-03-09T09:00:00Z',
  updatedAt: '2026-03-09T09:00:00Z',
  version: 1,
  approval: null,
  original: null,
  addedBySm: false,
  editedBySm: false,
  pendingChange: false,
  ...over,
});

function setupResourceApp(path: string, permissions: string[], handlers: Parameters<typeof fakeApi>[0]) {
  const fake = fakeApi({ 'GET /directory/users*': directoryPayload, ...handlers });
  const { element } = renderWithAccess(
    <Routes>
      {resourceRoutes}
      <Route path="*" element={null} />
    </Routes>,
    { permissions, api: fake.api, path },
  );
  render(element);
  return fake;
}

beforeEach(() => {
  mockMe = 'boss';
  jest.spyOn(week, 'today').mockReturnValue('2026-03-11');
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('projectReviewLogic unit calculations', () => {
  it('builds readiness checklist from final PS1 reason union and extracts 409 PROJECT_NOT_READY reasons', () => {
    const reasons = extractNotReadyReasons({
      reasons: [
        { code: 'NO_TASKS' },
        { code: 'TASK_NOT_DONE', taskId: 't2', key: 'DXPM-2', status: 'in_progress' },
        { code: 'TASK_NOT_DONE', taskId: 't2', key: 'DXPM-2', status: 'in_progress' },
        { code: 'WEEK_NOT_APPROVED', weekStart: '2026-03-02', status: 'submitted' },
        { code: 'APPROVAL_PENDING', subjectType: 'task', subjectId: 't3', requestId: 'apr1' },
      ],
    });
    const checklist = buildReadinessChecklist(false, reasons);

    expect(checklist).toEqual({
      ready: false,
      noTasks: true,
      incompleteTasks: [{ taskId: 't2', key: 'DXPM-2', status: 'in_progress' }],
      unapprovedWeeks: [{ weekStart: '2026-03-02', status: 'submitted' }],
      pendingApprovals: [{ subjectType: 'task', subjectId: 't3', requestId: 'apr1' }],
    });
    expect(buildReadinessChecklist(true, [])).toMatchObject({ ready: true, noTasks: false });
    expect(extractNotReadyReasons(null)).toEqual([]);
  });

  it('computes settlement panel math from final ProjectReviewBudget shape', () => {
    const entryNew = makeEntry({ durationMinutes: 120, approval: null });
    const entryReduced = makeEntry({
      id: 'e2',
      durationMinutes: 60,
      approval: { approvedAt: '2026-03-09T10:00:00Z', approvedBy: 'sm1', approvedMinutes: 120 },
    });
    const entryDeleted = makeEntry({
      id: 'e3',
      durationMinutes: 180,
      deletedAt: '2026-03-10T00:00:00Z',
      approval: { approvedAt: '2026-03-09T10:00:00Z', approvedBy: 'sm1', approvedMinutes: 180 },
    });

    expect(computeEntryDeltaMinutes(entryNew)).toBe(120);
    expect(computeEntryDeltaMinutes(entryReduced)).toBe(-60);
    expect(computeEntryDeltaMinutes(entryDeleted)).toBe(-180);

    const over = computeSettlementSummary({
      projectId: 'p1',
      budgetMinutes: 600,
      consumedMinutes: 480,
      reservedMinutes: 60,
      pendingSettlementDelta: 150,
      overBudget: true,
      shortfallMinutes: 90,
    });
    expect(over).toMatchObject({
      hasBudget: true,
      deltaMinutes: 150,
      projectedUsedMinutes: 690,
      remainingBeforeMinutes: 60,
      remainingAfterMinutes: -90,
      shortfallMinutes: 90,
      overBudget: true,
    });

    const refunded = computeSettlementSummary({
      projectId: 'p1',
      budgetMinutes: 600,
      consumedMinutes: 300,
      reservedMinutes: 0,
      pendingSettlementDelta: -120,
      overBudget: false,
      shortfallMinutes: 0,
    });
    expect(refunded).toMatchObject({
      deltaMinutes: -120,
      projectedUsedMinutes: 180,
      remainingAfterMinutes: 420,
      shortfallMinutes: 0,
      overBudget: false,
    });

    const unlimited = computeSettlementSummary({
      projectId: 'p1',
      budgetMinutes: null,
      consumedMinutes: 120,
      reservedMinutes: 0,
      pendingSettlementDelta: 90,
      overBudget: false,
      shortfallMinutes: 0,
    });
    expect(unlimited.hasBudget).toBe(false);
    expect(unlimited.remainingAfterMinutes).toBeNull();
    expect(unlimited.overBudget).toBe(false);
  });

  it('applies add/edit/delete mutation results in-place and detects stale review errors', () => {
    const e1 = makeEntry({ id: 'e1', userId: 'dev1', taskId: 't1', workDate: '2026-03-09', weekStart: '2026-03-09', durationMinutes: 90 });
    const baseReview: ProjectReviewResponse = {
      project: makeProject({ status: 'submitted', reviewRound: 1 }),
      reviewRound: 1,
      entries: {
        items: [e1],
        pageInfo: { limit: 50, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
      },
      totals: {
        totalMinutes: 90,
        byMember: [{ userId: 'dev1', durationMinutes: 90 }],
        byTask: [{ taskId: 't1', durationMinutes: 90 }],
        byWeek: [{ weekStart: '2026-03-09', durationMinutes: 90 }],
      },
      budget: {
        projectId: 'p1',
        budgetMinutes: 600,
        consumedMinutes: 0,
        reservedMinutes: 0,
        pendingSettlementDelta: 90,
        overBudget: false,
        shortfallMinutes: 0,
      },
    };

    const e2 = makeEntry({ id: 'e2', userId: 'sm1', taskId: 't2', workDate: '2026-03-03', weekStart: '2026-03-02', durationMinutes: 60, addedBySm: true });
    const afterAdd = applyReviewEntryMutation(baseReview, 'add', {
      entry: e2,
      budget: { ...baseReview.budget, pendingSettlementDelta: 150 },
    });
    expect(afterAdd.entries.items).toHaveLength(2);
    expect(afterAdd.totals.totalMinutes).toBe(150);
    expect(afterAdd.budget.pendingSettlementDelta).toBe(150);

    const byWeek = groupReviewEntries(afterAdd.entries.items, 'week');
    expect(byWeek.map((g) => [g.key, g.totalMinutes])).toEqual([
      ['2026-03-02', 60],
      ['2026-03-09', 90],
    ]);

    const editedE1 = { ...e1, taskId: 't2', durationMinutes: 120, version: 2, editedBySm: true };
    const afterEdit = applyReviewEntryMutation(afterAdd, 'edit', {
      entry: editedE1,
      budget: { ...baseReview.budget, pendingSettlementDelta: 180 },
    });
    expect(afterEdit.totals.totalMinutes).toBe(180);
    expect(afterEdit.totals.byTask).toEqual([{ taskId: 't2', durationMinutes: 180 }]);

    const afterDelete = applyReviewEntryMutation(afterEdit, 'delete', {
      entry: { ...editedE1, deletedAt: '2026-03-11T10:00:00Z', version: 3 },
      budget: { ...baseReview.budget, pendingSettlementDelta: 60 },
    });
    expect(afterDelete.totals.totalMinutes).toBe(60);
    expect(afterDelete.totals.byMember).toEqual([{ userId: 'sm1', durationMinutes: 60 }]);

    expect(isStaleReviewError(new ApiError({ status: 409, code: 'CONCURRENT_UPDATE' }))).toBe(true);
    expect(isStaleReviewError(new ApiError({ status: 409, code: 'PROJECT_NOT_SUBMITTED' }))).toBe(true);
    expect(isStaleReviewError(new ApiError({ status: 409, code: 'PROJECT_COMPLETED' }))).toBe(true);
    expect(isStaleReviewError(new ApiError({ status: 409, code: 'BUDGET_RESERVED' }))).toBe(true);
    expect(isStaleReviewError(new ApiError({ status: 400, code: 'VALIDATION_ERROR' }))).toBe(false);
    expect(isStaleReviewError(new Error('network'))).toBe(false);
  });

  it('validates review entry form inputs (required fields, quarter hours, future date)', () => {
    expect(
      validateReviewEntryForm({ taskId: '', workDate: '', hours: '', note: '', billable: false }, '2026-03-11'),
    ).toEqual({
      taskId: 'Vui lòng chọn công việc.',
      workDate: 'Vui lòng chọn ngày làm việc.',
      hours: 'Số giờ phải từ 0,25 đến 24 và là bội số của 0,25.',
    });

    expect(
      validateReviewEntryForm(
        { taskId: 't1', workDate: '2026-03-12', hours: '0.1', note: '', billable: false },
        '2026-03-11',
      ),
    ).toEqual({
      workDate: 'Không thể chọn ngày trong tương lai.',
      hours: 'Số giờ phải từ 0,25 đến 24 và là bội số của 0,25.',
    });

    expect(
      validateReviewEntryForm(
        { taskId: 't1', workDate: '2026-03-11', hours: '1.75', note: 'OK', billable: true },
        '2026-03-11',
      ),
    ).toEqual({});
  });
});

describe('ProjectDetailPage submit flow & readiness checklist', () => {
  it('renders readiness blockers with links, blocks submit until ready, and shows PROJECT_NOT_READY reasons on submit failure', async () => {
    let readinessCalls = 0;
    const fake = setupResourceApp('/projects/p1/tasks', [], {
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/tasks*': () => emptyTasks,
      'GET /tasks/t3': () => makeTask({ id: 't3', key: 'DXPM-3', title: 'Kiểm thử' }),
      'GET /projects/p1/submit-readiness': () => {
        readinessCalls += 1;
        if (readinessCalls === 1) {
          return {
            projectId: 'p1',
            status: 'active',
            reviewRound: 0,
            ready: false,
            reasons: [
              { code: 'NO_TASKS' },
              { code: 'TASK_NOT_DONE', taskId: 't2', key: 'DXPM-2', status: 'in_progress' },
              { code: 'WEEK_NOT_APPROVED', weekStart: '2026-03-02', status: 'submitted' },
              { code: 'APPROVAL_PENDING', subjectType: 'task', subjectId: 't3', requestId: 'apr9' },
            ],
          };
        }
        return { projectId: 'p1', status: 'active', reviewRound: 0, ready: true, reasons: [] };
      },
      'POST /projects/p1/submit': () => {
        throw new ApiError({
          status: 409,
          code: 'PROJECT_NOT_READY',
          details: { reasons: [{ code: 'TASK_NOT_DONE', taskId: 't3', key: 'DXPM-3', status: 'todo' }] },
        });
      },
    });

    userEvent.click(await screen.findByRole('button', { name: 'Nộp dự án' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nộp dự án' });

    expect(await within(dialog).findByRole('link', { name: 'Đi tới danh sách công việc' })).toHaveAttribute(
      'href',
      '/projects/p1/tasks',
    );
    expect(within(dialog).getByRole('link', { name: 'DXPM-2' })).toHaveAttribute('href', '/tasks/t2');
    expect(within(dialog).getByRole('link', { name: 'Tuần 02/03/2026' })).toHaveAttribute(
      'href',
      '/projects/p1/time?week=2026-03-02',
    );
    expect(await within(dialog).findByRole('link', { name: 'Duyệt công việc DXPM-3 · Kiểm thử' })).toHaveAttribute(
      'href',
      '/approvals/apr9',
    );
    expect(within(dialog).getByRole('button', { name: 'Tiếp tục nộp dự án' })).toBeDisabled();

    userEvent.click(within(dialog).getByRole('button', { name: 'Kiểm tra lại' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Tiếp tục nộp dự án' })).toBeEnabled(),
    );

    userEvent.click(within(dialog).getByRole('button', { name: 'Tiếp tục nộp dự án' }));
    userEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận nộp dự án' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Dự án chưa đủ điều kiện để nộp duyệt.');
    expect(within(dialog).getByRole('link', { name: 'DXPM-3' })).toHaveAttribute('href', '/tasks/t3');
    expect(fake.calls.some((c) => c.route === 'POST /projects/p1/submit')).toBe(true);
  });

  it('submits a ready project, displays submitted/completed badges, round, and last decision', async () => {
    let currentProject = makeProject({
      status: 'active',
      reviewRound: 1,
      decision: { by: 'sm1', at: '2026-03-10T10:00:00Z', note: 'Bổ sung ghi chú giờ làm', decision: 'rejected' },
    });

    const fake = setupResourceApp('/projects/p1/tasks', ['projects:manage-all'], {
      'GET /projects/p1': () => currentProject,
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/tasks*': () => emptyTasks,
      'GET /projects/p1/submit-readiness': () => ({
        projectId: 'p1',
        status: 'active',
        reviewRound: 1,
        ready: true,
        reasons: [],
      }),
      'POST /projects/p1/submit': () => {
        currentProject = makeProject({
          status: 'submitted',
          reviewRound: 2,
          submittedBy: 'boss',
          submittedAt: '2026-03-11T09:00:00Z',
          currentApprovalRequestId: 'apr-p1-r2',
          decision: currentProject.decision,
        });
        return currentProject;
      },
    });

    expect(await screen.findByText('Vòng duyệt 1')).toBeInTheDocument();
    expect(screen.getByText(/Quyết định xem xét gần nhất: Đã từ chối/)).toBeInTheDocument();
    expect(await screen.findByText(/Lê Quản Lý/)).toBeInTheDocument();
    expect(screen.getByText(/Bổ sung ghi chú giờ làm/)).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Nộp dự án' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nộp dự án' });
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Tiếp tục nộp dự án' })).toBeEnabled(),
    );
    userEvent.click(within(dialog).getByRole('button', { name: 'Tiếp tục nộp dự án' }));
    userEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận nộp dự án' }));

    await waitFor(() => expect(fake.calls.some((c) => c.route === 'POST /projects/p1/submit')).toBe(true));
    expect(await screen.findByText('Vòng duyệt 2')).toBeInTheDocument();
    expect(screen.getByText('Dự án đang chờ duyệt (Vòng 2)')).toBeInTheDocument();
    expect(screen.getAllByText('Chờ duyệt').length).toBeGreaterThanOrEqual(1);
    // Không cho lưu trữ khi đang submitted
    expect(screen.queryByRole('button', { name: 'Lưu trữ' })).not.toBeInTheDocument();
  });

  it('hides Nộp dự án from non-PM members', async () => {
    mockMe = 'dev1';
    setupResourceApp('/projects/p1/tasks', [], {
      'GET /projects/p1': () => makeProject({ myRole: 'member' }),
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/tasks*': () => emptyTasks,
    });
    await screen.findByRole('heading', { name: 'Nâng cấp cổng DXPM' });
    expect(screen.queryByRole('button', { name: 'Nộp dự án' })).not.toBeInTheDocument();
  });
});

describe('Lock behaviour across project, task, and timesheet pages', () => {
  it.each(['submitted', 'completed'] as const)(
    'locks project detail, tasks, members, and project time tab when status is %s',
    async (status) => {
      const proj = makeProject({
        status,
        reviewRound: 1,
        decision: status === 'completed' ? { by: 'sm1', at: '2026-03-11T12:00:00Z', note: 'OK', decision: 'approved' } : undefined,
      });
      const expectedBanner = status === 'submitted' ? 'Dự án đang chờ duyệt' : 'Dự án đã hoàn tất';

      const view1 = setupResourceApp('/projects/p1/tasks', ['projects:manage-all'], {
        'GET /projects/p1': () => proj,
        'GET /projects/p1/members': () => membersPayload,
        'GET /projects/p1/tasks*': () => emptyTasks,
        'GET /projects/p1/timesheets/weeks/2026-03-09': () => ({
          id: 'ts1',
          projectId: 'p1',
          weekStart: '2026-03-09',
          weekEnd: '2026-03-15',
          status: 'approved',
          totalMinutes: 60,
          dailyMinutes: {},
          entries: [],
          round: 1,
          includeApproved: false,
          currentApprovalRequestId: null,
          version: 1,
        }),
      });

      expect((await screen.findAllByText(new RegExp(expectedBanner))).length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByRole('button', { name: 'Nộp dự án' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Sửa dự án' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Thêm thành viên' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Đổi quản lý' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Thêm công việc' })).not.toBeInTheDocument();
      expect(Boolean(screen.queryByRole('button', { name: 'Lưu trữ' }))).toBe(status === 'completed');

      userEvent.click(screen.getByRole('tab', { name: 'Thành viên' }));
      await screen.findByRole('table', { name: 'Thành viên dự án' });
      expect(screen.queryByRole('button', { name: 'Thêm thành viên' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Gỡ/ })).not.toBeInTheDocument();

      userEvent.click(screen.getByRole('tab', { name: 'Chấm công' }));
      await screen.findByRole('heading', { name: 'Thời gian theo tuần' });
      expect(screen.queryByRole('button', { name: /Gửi.*bảng công/ })).not.toBeInTheDocument();
      expect(view1.calls.some((c) => c.route === 'POST /projects/p1/timesheets/2026-03-09/submit')).toBe(false);
    },
  );

  it('locks task detail when project is submitted or completed', async () => {
    setupResourceApp('/tasks/t1', [], {
      'GET /tasks/t1': () => makeTask({ status: 'in_progress' }),
      'GET /projects/p1': () => makeProject({ status: 'submitted', reviewRound: 1 }),
      'GET /projects/p1/members': () => membersPayload,
      'GET /approvals*': () => ({ items: [], pageInfo: { limit: 50, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null } }),
    });

    expect(await screen.findByText('Dự án đang chờ duyệt nên công việc chỉ xem được.')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Chuyển trạng thái' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sửa công việc' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xóa' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Giao cho')).not.toBeInTheDocument();
  });

  it('handles PROJECT_LOCKED gracefully on TimesheetPage and locks TimesheetReviewDetailPage', async () => {
    mockMe = 'dev1';
    const tsHandlers = {
      'GET /projects?limit=100': () => ({
        items: [makeProject({ myRole: 'member' })],
        pageInfo: { limit: 100, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
      }),
      'GET /projects/p1/tasks?limit=100': () => ({
        items: [makeTask()],
        pageInfo: { limit: 100, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
      }),
      'GET /projects/p1/timesheets/weeks/2026-03-09': () => ({
        id: 'ts1',
        projectId: 'p1',
        weekStart: '2026-03-09',
        weekEnd: '2026-03-15',
        status: 'draft',
        totalMinutes: 0,
        dailyMinutes: {},
        entries: [],
        round: 1,
        includeApproved: false,
        currentApprovalRequestId: null,
        version: 1,
      }),
      'POST /me/time-entries': () => {
        throw new ApiError({ status: 409, code: 'PROJECT_LOCKED' });
      },
    };
    const { unmount } = render(
      (() => {
        const fake = fakeApi({ 'GET /directory/users*': directoryPayload, ...tsHandlers });
        return renderWithAccess(
          <Routes>
            {resourceRoutes}
            <Route path="*" element={null} />
          </Routes>,
          { permissions: [], api: fake.api, path: '/timesheet' },
        ).element;
      })(),
    );

    userEvent.click(await screen.findByRole('combobox', { name: 'Dự án' }));
    userEvent.click(await screen.findByRole('option', { name: /DXPM/ }));
    const hourInput = await screen.findByLabelText('DXPM-1, 09/03/2026, giờ');
    fireEvent.change(hourInput, { target: { value: '1' } });
    fireEvent.blur(hourInput);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Dự án đang chờ duyệt hoặc đã hoàn tất nên không thể chỉnh sửa.',
    );
    unmount();

    mockMe = 'sm1';
    setupResourceApp('/timesheet-review/ts1', ['timesheets:read-all', 'approvals:decide'], {
      'GET /timesheets/ts1': () => ({
        id: 'ts1',
        projectId: 'p1',
        weekStart: '2026-03-09',
        weekEnd: '2026-03-15',
        status: 'submitted',
        totalMinutes: 60,
        dailyMinutes: { '2026-03-09': 60 },
        entries: [makeEntry()],
        round: 1,
        includeApproved: false,
        currentApprovalRequestId: 'apr1',
        version: 1,
      }),
      'GET /timesheets/ts1/budget-impact': () => ({
        budgetMinutes: 600,
        consumedMinutes: 240,
        reservedMinutes: 60,
        remainingMinutes: 300,
        shortfallMinutes: 0,
        exceedsBudget: false,
      }),
      'GET /projects/p1': () => makeProject({ status: 'submitted', reviewRound: 1, myRole: null }),
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/tasks*': () => ({
        items: [makeTask()],
        pageInfo: { limit: 100, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
      }),
      'GET /tasks/t1': () => makeTask(),
    });

    expect(await screen.findByText('Dự án đang chờ duyệt (Vòng 1)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đi tới màn xem xét dự án' })).toHaveAttribute('href', '/projects/p1/review');
    expect(screen.queryByRole('button', { name: 'Thêm bản ghi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Điều chỉnh' })).not.toBeInTheDocument();
  });
});

describe('ProjectReviewPage (/projects/:projectId/review)', () => {
  it('requires approvals:decide permission', async () => {
    mockMe = 'dev1';
    const fake = setupResourceApp('/projects/p1/review', [], {});
    expect(await screen.findByText('Không có quyền truy cập')).toBeInTheDocument();
    expect(fake.calls).toHaveLength(0);
  });

  it('displays entries across weeks, cursor paging, filters/grouping, SM badges & original, and updates settlement directly from mutation results', async () => {
    mockMe = 'sm1';
    const initialEntries: ProjectReviewEntry[] = [
      makeEntry({
        id: 'e1',
        userId: 'dev1',
        taskId: 't1',
        workDate: '2026-03-09',
        weekStart: '2026-03-09',
        durationMinutes: 120,
        version: 2,
        approval: { approvedAt: '2026-03-09T18:00:00Z', approvedBy: 'sm1', approvedMinutes: 60 },
        original: { taskId: 't1', workDate: '2026-03-09', durationMinutes: 60 },
        editedBySm: true,
      }),
      makeEntry({
        id: 'e2',
        userId: 'sm1',
        taskId: 't2',
        workDate: '2026-03-03',
        weekStart: '2026-03-02',
        durationMinutes: 480,
        version: 4,
        addedBySm: true,
        original: null,
      }),
    ];

    const buildBudget = (delta: number) => {
      const shortfall = Math.max(0, 120 + delta - 600);
      return {
        projectId: 'p1',
        budgetMinutes: 600,
        consumedMinutes: 120,
        reservedMinutes: 0,
        pendingSettlementDelta: delta,
        overBudget: shortfall > 0,
        shortfallMinutes: shortfall,
      };
    };

    const initialPayload = {
      project: makeProject({
        status: 'submitted',
        version: 3,
        reviewRound: 1,
        submittedAt: '2026-03-11T08:00:00Z',
        submittedBy: 'boss',
        decision: null,
        statusBeforeArchive: null,
        currentApprovalRequestId: 'apr-proj-1',
        myRole: null,
        budgetMinutes: 600,
        consumedMinutes: 120,
        reservedMinutes: 0,
      }),
      reviewRound: 1,
      entries: {
        items: initialEntries,
        pageInfo: {
          limit: 50,
          hasNext: true,
          hasPrev: false,
          nextCursor: 'cur2',
          prevCursor: null,
        },
      },
      totals: {
        totalMinutes: 600,
        byMember: [
          { userId: 'dev1', durationMinutes: 120 },
          { userId: 'sm1', durationMinutes: 480 },
        ],
        byTask: [
          { taskId: 't1', durationMinutes: 120 },
          { taskId: 't2', durationMinutes: 480 },
        ],
        byWeek: [
          { weekStart: '2026-03-09', durationMinutes: 120 },
          { weekStart: '2026-03-02', durationMinutes: 480 },
        ],
      },
      budget: buildBudget(540),
    };

    let createdEntry: ProjectReviewEntry | null = null;
    const fake = setupResourceApp('/projects/p1/review', ['approvals:decide'], {
      'GET /projects/p1/review?limit=50': () => initialPayload,
      'GET /projects/p1/review?limit=50&cursor=cur2': () => ({
        ...initialPayload,
        entries: {
          items: [],
          pageInfo: { limit: 50, hasNext: false, hasPrev: true, nextCursor: null, prevCursor: 'prev1' },
        },
      }),
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/tasks?limit=100': () => ({
        items: [makeTask({ id: 't1', key: 'DXPM-1', title: 'Backend' }), makeTask({ id: 't2', key: 'DXPM-2', title: 'Frontend' })],
        pageInfo: { limit: 100, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
      }),
      'POST /projects/p1/review/entries': (body) => {
        const payload = body as {
          reviewRound: number;
          version: number;
          taskId: string;
          workDate: string;
          durationMinutes: number;
          note?: string;
          billable?: boolean;
        };
        createdEntry = makeEntry({
          id: 'e3',
          userId: 'sm1',
          taskId: payload.taskId,
          workDate: payload.workDate,
          weekStart: week.weekStartOf(payload.workDate),
          durationMinutes: payload.durationMinutes,
          note: payload.note ?? '',
          billable: Boolean(payload.billable),
          version: 1,
          addedBySm: true,
          original: null,
        });
        return { entry: createdEntry, budget: buildBudget(570) };
      },
      'DELETE /projects/p1/review/entries/e2?version=4&reviewRound=1': () => ({
        entry: { ...initialEntries[1], deletedAt: '2026-03-11T10:00:00Z', deletedBy: 'sm1', version: 5 },
        budget: buildBudget(90),
      }),
      'PATCH /projects/p1/review/entries/e1': (body) => {
        const patch = body as { durationMinutes?: number; note?: string };
        return {
          entry: { ...initialEntries[0], ...patch, version: 3, editedBySm: true },
          budget: buildBudget(60),
        };
      },
    });

    // Settlement panel initially over-budget (120 consumed + 540 delta = 660 > 600)
    expect(await screen.findByText('Cảnh báo vượt ngân sách dự án')).toBeInTheDocument();
    const settlementRegion = screen.getByRole('region', { name: 'Quyết toán ngân sách dự án' });
    expect(within(settlementRegion).getByText('+9')).toBeInTheDocument();
    expect(within(settlementRegion).getByText('Thiếu 1 giờ để duyệt')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đi tới yêu cầu phê duyệt' })).toHaveAttribute('href', '/approvals/apr-proj-1');

    // SM markers and original values rendered
    expect(screen.getByText('SM sửa')).toBeInTheDocument();
    expect(screen.getByText('SM thêm')).toBeInTheDocument();
    const originalLine = await screen.findByText(/Ban đầu: DXPM-1 · Backend/);
    expect(originalLine).toHaveTextContent('Ban đầu: DXPM-1 · Backend · 09/03/2026 · 1g');

    // Filter & grouping
    userEvent.click(screen.getByRole('combobox', { name: 'Nhóm bản ghi' }));
    userEvent.click(screen.getByRole('option', { name: 'Theo tuần' }));
    expect(await screen.findByRole('heading', { name: /Tuần 09\/03\/2026/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Tuần 02\/03\/2026/ })).toBeInTheDocument();

    userEvent.click(screen.getByRole('combobox', { name: 'Nhóm bản ghi' }));
    userEvent.click(screen.getByRole('option', { name: 'Không nhóm' }));

    // Add dialog validation (empty, quarter hours, future day disabled, Escape)
    userEvent.click(screen.getByRole('button', { name: 'Thêm bản ghi' }));
    const addDialog = await screen.findByRole('dialog', { name: 'Thêm bản ghi chấm công' });
    userEvent.click(within(addDialog).getByRole('button', { name: 'Lưu bản ghi' }));
    expect(await within(addDialog).findByText('Vui lòng chọn công việc.')).toBeInTheDocument();
    expect(within(addDialog).getByText('Vui lòng chọn ngày làm việc.')).toBeInTheDocument();
    expect(within(addDialog).getByText('Số giờ phải từ 0,25 đến 24 và là bội số của 0,25.')).toBeInTheDocument();

    // Calendar disables future date (2026-03-12)
    userEvent.click(within(addDialog).getByRole('button', { name: 'Mở lịch' }));
    const futureBtn = screen.getByRole('button', { name: /12.*tháng 3.*2026/i });
    expect(futureBtn).toBeDisabled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: 'Thêm bản ghi chấm công' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Thêm bản ghi chấm công' })).not.toBeInTheDocument();

    // Re-open add dialog and submit valid 0.5h entry (sends project.version = 3 and reviewRound = 1)
    userEvent.click(screen.getByRole('button', { name: 'Thêm bản ghi' }));
    const dialog2 = await screen.findByRole('dialog', { name: 'Thêm bản ghi chấm công' });
    userEvent.click(within(dialog2).getByRole('combobox', { name: 'Công việc' }));
    userEvent.click(within(dialog2).getByRole('option', { name: 'DXPM-1 · Backend' }));
    userEvent.type(within(dialog2).getByLabelText('Ngày làm việc'), '10/03/2026');
    fireEvent.change(within(dialog2).getByLabelText('Số giờ'), { target: { value: '0.1' } });
    userEvent.click(within(dialog2).getByRole('button', { name: 'Lưu bản ghi' }));
    expect(await within(dialog2).findByText('Số giờ phải từ 0,25 đến 24 và là bội số của 0,25.')).toBeInTheDocument();
    fireEvent.change(within(dialog2).getByLabelText('Số giờ'), { target: { value: '0.5' } });
    userEvent.click(within(dialog2).getByRole('button', { name: 'Lưu bản ghi' }));

    await waitFor(() =>
      expect(fake.calls.some((c) => c.route === 'POST /projects/p1/review/entries')).toBe(true),
    );
    expect(fake.calls.find((c) => c.route === 'POST /projects/p1/review/entries')?.body).toEqual({
      reviewRound: 1,
      version: 3,
      taskId: 't1',
      workDate: '2026-03-10',
      durationMinutes: 30,
      billable: false,
    });
    expect(await within(settlementRegion).findByText('+9,5')).toBeInTheDocument();

    // Delete e2 (8h) -> sends ?version=4&reviewRound=1 and updates settlement from { entry, budget }
    const deleteButtons = screen.getAllByRole('button', { name: 'Xóa' });
    userEvent.click(deleteButtons[2]);
    const deleteDialog = await screen.findByRole('dialog', { name: 'Xóa bản ghi chấm công' });
    userEvent.click(within(deleteDialog).getByRole('button', { name: 'Xác nhận xóa' }));

    await waitFor(() =>
      expect(fake.calls.some((c) => c.route === 'DELETE /projects/p1/review/entries/e2?version=4&reviewRound=1')).toBe(
        true,
      ),
    );
    expect(await screen.findByText('Trong hạn mức ngân sách')).toBeInTheDocument();
    expect(within(settlementRegion).getByText('+1,5')).toBeInTheDocument();

    // Edit e1 -> sends entry.version = 2 and reviewRound = 1, updates settlement from { entry, budget }
    const editButtons = screen.getAllByRole('button', { name: 'Sửa' });
    userEvent.click(editButtons[1]);
    const editDialog = await screen.findByRole('dialog', { name: 'Điều chỉnh bản ghi chấm công' });
    fireEvent.change(within(editDialog).getByLabelText('Số giờ'), { target: { value: '1.5' } });
    userEvent.click(within(editDialog).getByRole('button', { name: 'Lưu bản ghi' }));
    await waitFor(() =>
      expect(fake.calls.some((c) => c.route === 'PATCH /projects/p1/review/entries/e1')).toBe(true),
    );
    expect(fake.calls.find((c) => c.route === 'PATCH /projects/p1/review/entries/e1')?.body).toEqual({
      reviewRound: 1,
      version: 2,
      taskId: 't1',
      workDate: '2026-03-09',
      durationMinutes: 90,
      note: 'Code backend',
      billable: false,
    });
    expect(await within(settlementRegion).findByText('+1')).toBeInTheDocument();

    // Settlement & totals updated from { entry, budget } without extra GET /review refetches
    expect(fake.calls.filter((c) => c.route === 'GET /projects/p1/review?limit=50')).toHaveLength(1);

    // Cursor pagination
    userEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() =>
      expect(fake.calls.some((c) => c.route === 'GET /projects/p1/review?limit=50&cursor=cur2')).toBe(true),
    );
  });

  it('prompts for refresh on stale version/round error during review mutation and reloads on click', async () => {
    mockMe = 'sm1';
    let reviewLoads = 0;
    const entry1 = makeEntry({ id: 'e1', version: 2, durationMinutes: 120 });
    const fake = setupResourceApp('/projects/p1/review', ['approvals:decide'], {
      'GET /projects/p1/review?limit=50': () => {
        reviewLoads += 1;
        return {
          project: makeProject({ status: 'submitted', version: 1, reviewRound: reviewLoads, myRole: null }),
          reviewRound: reviewLoads,
          entries: {
            items: [{ ...entry1, version: reviewLoads === 1 ? 2 : 3 }],
            pageInfo: { limit: 50, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
          },
          totals: {
            totalMinutes: 120,
            byMember: [{ userId: 'dev1', durationMinutes: 120 }],
            byTask: [{ taskId: 't1', durationMinutes: 120 }],
            byWeek: [{ weekStart: '2026-03-09', durationMinutes: 120 }],
          },
          budget: {
            projectId: 'p1',
            budgetMinutes: 600,
            consumedMinutes: 120,
            reservedMinutes: 0,
            pendingSettlementDelta: 120,
            overBudget: false,
            shortfallMinutes: 0,
          },
        };
      },
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/tasks?limit=100': () => ({
        items: [makeTask()],
        pageInfo: { limit: 100, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
      }),
      'PATCH /projects/p1/review/entries/e1': () => {
        throw new ApiError({ status: 409, code: 'CONCURRENT_UPDATE' });
      },
      'DELETE /projects/p1/review/entries/e1?version=3&reviewRound=2': () => {
        throw new ApiError({ status: 409, code: 'PROJECT_NOT_SUBMITTED' });
      },
    });

    // Edit fails with CONCURRENT_UPDATE -> refresh prompt reloads data
    userEvent.click(await screen.findByRole('button', { name: 'Sửa' }));
    const editDialog = await screen.findByRole('dialog', { name: 'Điều chỉnh bản ghi chấm công' });
    userEvent.click(within(editDialog).getByRole('button', { name: 'Lưu bản ghi' }));

    expect(await within(editDialog).findByText('Dữ liệu đã thay đổi')).toBeInTheDocument();
    userEvent.click(within(editDialog).getByRole('button', { name: 'Tải lại dữ liệu' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Điều chỉnh bản ghi chấm công' })).not.toBeInTheDocument());
    expect(await screen.findByText('Vòng duyệt 2')).toBeInTheDocument();

    // Delete fails with PROJECT_NOT_SUBMITTED -> refresh prompt reloads data
    userEvent.click(screen.getByRole('button', { name: 'Xóa' }));
    const deleteDialog = await screen.findByRole('dialog', { name: 'Xóa bản ghi chấm công' });
    userEvent.click(within(deleteDialog).getByRole('button', { name: 'Xác nhận xóa' }));

    expect(await within(deleteDialog).findByText('Dữ liệu đã thay đổi')).toBeInTheDocument();
    userEvent.click(within(deleteDialog).getByRole('button', { name: 'Tải lại dữ liệu' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Xóa bản ghi chấm công' })).not.toBeInTheDocument());
    expect(await screen.findByText('Vòng duyệt 3')).toBeInTheDocument();
    expect(fake.calls.filter((c) => c.route === 'GET /projects/p1/review?limit=50')).toHaveLength(3);
  });

  it('locks review mutations when project is completed', async () => {
    mockMe = 'sm1';
    setupResourceApp('/projects/p1/review', ['approvals:decide'], {
      'GET /projects/p1/review?limit=50': () => ({
        project: makeProject({ status: 'completed', reviewRound: 1, myRole: null }),
        reviewRound: 1,
        entries: { items: [makeEntry()], pageInfo: { limit: 50, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null } },
        totals: { totalMinutes: 120, byMember: [], byTask: [], byWeek: [] },
        budget: { projectId: 'p1', budgetMinutes: 600, consumedMinutes: 120, reservedMinutes: 0, pendingSettlementDelta: 0, overBudget: false, shortfallMinutes: 0 },
      }),
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/tasks?limit=100': () => ({
        items: [makeTask()],
        pageInfo: { limit: 100, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
      }),
    });

    expect(await screen.findByText('Dự án đã hoàn tất')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thêm bản ghi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sửa' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xóa' })).not.toBeInTheDocument();
  });
});

describe('ProjectDetailPage alignment with backend rules', () => {
  const routes = (over: Partial<Project>) => ({
    'GET /projects/p1': () => makeProject(over),
    'GET /projects/p1/members': () => membersPayload,
    'GET /projects/p1/tasks*': () => emptyTasks,
    'GET /directory/users*': directoryPayload,
  });

  it('does not offer Nộp dự án to a PM holding approvals:decide', async () => {
    setupResourceApp('/projects/p1/tasks', ['approvals:decide'], routes({}));
    await screen.findByRole('heading', { name: 'Nâng cấp cổng DXPM' });
    expect(screen.queryByRole('button', { name: 'Nộp dự án' })).not.toBeInTheDocument();
  });

  it.each([
    ['completed', null, false],
    ['archived', 'completed', false],
    ['archived', 'active', true],
  ] as const)('delete offer for %s (before archive: %s) is %s', async (status, statusBeforeArchive, offered) => {
    setupResourceApp('/projects/p1/tasks', ['projects:delete'], routes({ status, statusBeforeArchive }));
    await screen.findByRole('heading', { name: 'Nâng cấp cổng DXPM' });
    expect(screen.queryAllByRole('button', { name: 'Xóa dự án' })).toHaveLength(offered ? 1 : 0);
  });

  it('shows the system rejection reason of an unsettleable approval', async () => {
    const note =
      'Approval could not be applied because the project budget is short by 90 minutes. Adjust the entries and submit again.';
    setupResourceApp(
      '/projects/p1/tasks',
      [],
      routes({
        reviewRound: 1,
        decision: { by: 'sm1', at: '2026-03-10T10:00:00Z', note, decision: 'rejected' },
      }),
    );
    expect(await screen.findByText('Quyết định xem xét gần nhất: Đã từ chối')).toBeInTheDocument();
    expect(screen.getByText(`Lý do / ghi chú: ${note}`)).toBeInTheDocument();
  });

  it('shows the senior-manager message when submit is refused', async () => {
    setupResourceApp('/projects/p1/tasks', [], {
      ...routes({}),
      'GET /projects/p1/submit-readiness': () => ({ projectId: 'p1', status: 'active', reviewRound: 0, ready: true, reasons: [] }),
      'POST /projects/p1/submit': () => {
        throw new ApiError({ status: 409, code: 'SENIOR_MANAGER_NOT_ALLOWED' });
      },
    });
    userEvent.click(await screen.findByRole('button', { name: 'Nộp dự án' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nộp dự án' });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Tiếp tục nộp dự án' })).toBeEnabled());
    userEvent.click(within(dialog).getByRole('button', { name: 'Tiếp tục nộp dự án' }));
    userEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận nộp dự án' }));
    expect(await within(dialog).findByText(/cũng không thể nộp dự án/)).toBeInTheDocument();
  });
});

describe('SM review entry add Idempotency-Key', () => {
  it('reuses the key when retrying the same input, renews it on changed input and after IDEMPOTENCY_KEY_USED', async () => {
    mockMe = 'sm1';
    const failures = [
      new ApiError({ status: 0 }),
      new ApiError({ status: 0 }),
      new ApiError({ status: 409, code: 'IDEMPOTENCY_KEY_USED' }),
      new ApiError({ status: 0 }),
    ];
    const keys: Array<string | undefined> = [];
    const fake = fakeApi({
      'GET /projects/p1/review?limit=50': () => ({
        project: makeProject({ status: 'submitted', reviewRound: 1, myRole: null }),
        reviewRound: 1,
        entries: { items: [], pageInfo: { limit: 50, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null } },
        totals: { totalMinutes: 0, byMember: [], byTask: [], byWeek: [] },
        budget: { projectId: 'p1', budgetMinutes: 600, consumedMinutes: 0, reservedMinutes: 0, pendingSettlementDelta: 0, overBudget: false, shortfallMinutes: 0 },
      }),
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/tasks?limit=100': () => ({
        items: [makeTask({ id: 't1', key: 'DXPM-1', title: 'Backend' })],
        pageInfo: { limit: 100, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
      }),
      'GET /directory/users*': directoryPayload,
      'POST /projects/p1/review/entries': () => {
        throw failures.shift();
      },
    });
    const post = fake.api.post;
    fake.api.post = ((path, body, options) => {
      keys.push(options?.idempotencyKey);
      return post(path, body, options);
    }) as typeof post;
    const { element } = renderWithAccess(<Routes>{resourceRoutes}</Routes>, {
      permissions: ['approvals:decide'],
      api: fake.api,
      path: '/projects/p1/review',
    });
    render(element);

    userEvent.click(await screen.findByRole('button', { name: 'Thêm bản ghi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm bản ghi chấm công' });
    userEvent.click(within(dialog).getByRole('combobox', { name: 'Công việc' }));
    userEvent.click(within(dialog).getByRole('option', { name: 'DXPM-1 · Backend' }));
    userEvent.type(within(dialog).getByLabelText('Ngày làm việc'), '10/03/2026');
    fireEvent.change(within(dialog).getByLabelText('Số giờ'), { target: { value: '0.5' } });

    const save = async (count: number) => {
      await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Lưu bản ghi' })).toBeEnabled());
      userEvent.click(within(dialog).getByRole('button', { name: 'Lưu bản ghi' }));
      await waitFor(() => expect(keys).toHaveLength(count));
    };
    await save(1);
    await save(2);
    fireEvent.change(within(dialog).getByLabelText('Số giờ'), { target: { value: '1' } });
    await save(3);
    expect(
      await within(dialog).findByText('Yêu cầu trước đó đã được xử lý và bản tạo ra đã bị xóa. Hãy bấm tạo lại.'),
    ).toBeInTheDocument();
    await save(4);

    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[1]);
    expect(keys[3]).not.toBe(keys[2]);
  });
});

describe('System decisions', () => {
  it.each([
    ['SETTLEMENT_FAILED', 'Điều chỉnh giờ chấm công cho vừa ngân sách trước khi nộp lại.'],
    ['APPROVAL_REJECTED', 'Rà soát lại dự án rồi nộp lại.'],
    ['APPROVAL_EXPIRED', 'Nộp lại để tạo yêu cầu duyệt mới.'],
    ['SELF_APPROVAL_NOT_ALLOWED', 'Đổi quản lý dự án sang người không có quyền phê duyệt rồi nộp lại.'],
  ] as const)('shows Hệ thống and the %s hint without looking the system id up', async (reasonCode, hint) => {
    const fake = setupResourceApp('/projects/p1/tasks', [], {
      'GET /projects/p1': () =>
        makeProject({
          reviewRound: 1,
          decision: { by: 'system:reservation-cleanup', at: '2026-03-10T10:00:00Z', note: 'Lý do', decision: 'rejected', reasonCode },
        }),
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/tasks*': () => emptyTasks,
    });
    expect(await screen.findByText('Người quyết định: Hệ thống')).toBeInTheDocument();
    expect(screen.getByText(`Gợi ý: ${hint}`)).toBeInTheDocument();
    await waitFor(() => expect(fake.calls.some((c) => c.route.startsWith('GET /directory/users'))).toBe(true));
    expect(fake.calls.filter((c) => decodeURIComponent(c.route).includes('system:'))).toEqual([]);
  });
});

describe('live verification follow-ups', () => {
  const page = (over: Record<string, unknown> = {}) => ({
    limit: 50, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null, ...over,
  });
  const reviewPayload = (
    entries: ProjectReviewEntry[],
    over: { status?: Project['status']; hasNext?: boolean; byWeek?: Array<{ weekStart: string; durationMinutes: number }> } = {},
  ): ProjectReviewResponse => ({
    project: makeProject({ status: over.status ?? 'submitted', reviewRound: 1, myRole: null, currentApprovalRequestId: 'apr1' }),
    reviewRound: 1,
    entries: { items: entries, pageInfo: page(over.hasNext ? { hasNext: true, nextCursor: 'n' } : {}) },
    totals: {
      totalMinutes: 600,
      byMember: [{ userId: 'dev1', durationMinutes: 600 }],
      byTask: [{ taskId: 't1', durationMinutes: 600 }],
      byWeek: over.byWeek ?? [{ weekStart: '2026-03-09', durationMinutes: 600 }],
    },
    budget: { projectId: 'p1', budgetMinutes: 900, consumedMinutes: 0, reservedMinutes: 0, pendingSettlementDelta: 0, overBudget: false, shortfallMinutes: 0 },
  });
  const openReview = (review: ProjectReviewResponse, extra: Parameters<typeof fakeApi>[0] = {}) => {
    mockMe = 'sm1';
    return setupResourceApp('/projects/p1/review', ['approvals:decide'], {
      'GET /projects/p1/review?limit=50': () => review,
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/tasks?limit=100': () => ({ items: [makeTask()], pageInfo: page() }),
      ...extra,
    });
  };

  it('filters on the server, shows filteredTotals and restarts paging when a filter changes', async () => {
    const first = reviewPayload([makeEntry({ durationMinutes: 120 })], { hasNext: true });
    const filtered = (minutes: number) => ({ ...first, filteredTotals: { totalMinutes: minutes } });
    const fake = openReview(first, {
      'GET /projects/p1/review?limit=50&cursor=n': () => first,
      'GET /projects/p1/review?limit=50&userId=dev1': () => filtered(450),
      'GET /projects/p1/review?limit=50&cursor=n&userId=dev1': () => filtered(450),
      'GET /projects/p1/review?limit=50&userId=dev1&weekStart=2026-03-09': () => ({
        ...filtered(0),
        entries: { items: [], pageInfo: page() },
      }),
    });
    const routes = () => fake.calls.map((c) => c.route).filter((r) => r.includes('/review?'));
    userEvent.click(await screen.findByRole('button', { name: 'Trang sau' }));
    await waitFor(() => expect(routes()).toContain('GET /projects/p1/review?limit=50&cursor=n'));
    expect(screen.queryByText(/Theo bộ lọc:/)).not.toBeInTheDocument();

    userEvent.click(screen.getByRole('combobox', { name: 'Lọc theo thành viên' }));
    userEvent.click(screen.getByRole('option', { name: 'Trần Anh' }));
    expect(await screen.findByText('Theo bộ lọc: 7g 30p')).toBeInTheDocument();
    expect(screen.getByText('Tổng hiện tại: 10g')).toBeInTheDocument();
    expect(screen.getByText('Trang 1')).toBeInTheDocument();
    expect(routes().at(-1)).toBe('GET /projects/p1/review?limit=50&userId=dev1');
    expect(screen.queryByText(/chỉ lọc và nhóm/)).not.toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() => expect(routes().at(-1)).toBe('GET /projects/p1/review?limit=50&cursor=n&userId=dev1'));
    userEvent.click(screen.getByRole('combobox', { name: 'Lọc theo tuần' }));
    userEvent.click(screen.getByRole('option', { name: '09/03/2026 – 15/03/2026' }));
    expect(await screen.findByText('Không có bản ghi khớp bộ lọc')).toBeInTheDocument();
    expect(routes().at(-1)).toBe('GET /projects/p1/review?limit=50&userId=dev1&weekStart=2026-03-09');

    userEvent.click(screen.getAllByRole('button', { name: 'Xóa bộ lọc' })[0]);
    await waitFor(() => expect(routes().at(-1)).toBe('GET /projects/p1/review?limit=50'));
    // Không lần nào dùng lại cursor cũ với bộ lọc mới.
    expect(routes().some((r) => r.includes('cursor=n&userId=dev1&weekStart'))).toBe(false);
  });

  it('uses project-wide totals for group headings when no filter is set', async () => {
    openReview(reviewPayload([makeEntry({ durationMinutes: 120 })], { hasNext: true }));
    userEvent.click(await screen.findByRole('combobox', { name: 'Nhóm bản ghi' }));
    userEvent.click(screen.getByRole('option', { name: 'Theo tuần' }));
    expect(screen.getByText('Tổng toàn dự án: 10g')).toBeInTheDocument();
    expect(screen.getByText('1 bản ghi trên trang này')).toBeInTheDocument();
  });

  it('reloads the filtered view after a mutation so filteredTotals stays right', async () => {
    let deleted = false;
    const entry = makeEntry({ durationMinutes: 120 });
    const base = reviewPayload([entry]);
    openReview(base, {
      'GET /projects/p1/review?limit=50&taskId=t1': () => ({ ...base, filteredTotals: { totalMinutes: deleted ? 0 : 120 } }),
      'DELETE /projects/p1/review/entries/e1*': () => {
        deleted = true;
        return { entry: { ...entry, deletedAt: '2026-03-11T00:00:00Z' }, budget: base.budget };
      },
    });
    userEvent.click(await screen.findByRole('combobox', { name: 'Lọc theo công việc' }));
    userEvent.click(screen.getByRole('option', { name: 'DXPM-1 · Thiết kế hệ thống' }));
    expect(await screen.findByText('Theo bộ lọc: 2g')).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Xóa' }));
    const dialog = await screen.findByRole('dialog', { name: 'Xóa bản ghi chấm công' });
    userEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận xóa' }));
    expect(await screen.findByText('Theo bộ lọc: 0p')).toBeInTheDocument();
  });

  it('lists week totals chronologically', async () => {
    openReview(
      reviewPayload([], {
        byWeek: [
          { weekStart: '2026-02-23', durationMinutes: 60 },
          { weekStart: '2026-03-09', durationMinutes: 60 },
          { weekStart: '2026-02-16', durationMinutes: 60 },
        ],
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Theo tuần' })).toBeInTheDocument();
    const totalsCard = screen.getAllByText('', { selector: '.pm-review-totals-card' }).find(card => within(card).queryByRole('heading', { name: 'Theo tuần' }))!;
    const rows = within(totalsCard).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent?.slice(0, 10))).toEqual(['16/02/2026', '23/02/2026', '09/03/2026']);
  });

  it('moves focus to the next row after a delete, then to the list heading, never onto table structure', async () => {
    const entries = [makeEntry({ id: 'e1' }), makeEntry({ id: 'e2', workDate: '2026-03-10' })];
    const removed = (entry: ProjectReviewEntry) => () => ({
      entry: { ...entry, deletedAt: '2026-03-11T00:00:00Z' },
      budget: reviewPayload(entries).budget,
    });
    openReview(reviewPayload(entries), {
      'DELETE /projects/p1/review/entries/e1*': removed(entries[0]),
      'DELETE /projects/p1/review/entries/e2*': removed(entries[1]),
    });
    const confirm = async () => {
      const dialog = await screen.findByRole('dialog', { name: 'Xóa bản ghi chấm công' });
      // The delete resolves on a microtask, so the click must stay inside act until it settles.
      // userEvent wraps the click; the following act flushes the pending microtask.
      userEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận xóa' }));
      await act(async () => { await Promise.resolve(); });
    };
    userEvent.click((await screen.findAllByRole('button', { name: 'Xóa' }))[0]);
    await confirm();
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Sửa' })).toHaveLength(1));
    expect(screen.getByRole('button', { name: 'Sửa' })).toHaveFocus();
    userEvent.click(screen.getByRole('button', { name: 'Xóa' }));
    await confirm();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Bản ghi chấm công' })).toHaveFocus());
    expect(screen.queryAllByText(() => true, { selector: 'table[tabindex], caption[tabindex], thead[tabindex], tbody[tabindex], tr[tabindex]' })).toHaveLength(0);
  });

  it('has no decision copy or approval links on a completed review page', async () => {
    openReview(reviewPayload([], { status: 'completed' }));
    expect(await screen.findByText(/số liệu quyết toán của dự án \(chỉ xem\)/)).toBeInTheDocument();
    expect(screen.queryByText(/điều chỉnh nếu cần/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /phê duyệt/i })).not.toBeInTheDocument();
  });

  it('shows the future-date message for a typed future date', async () => {
    openReview(reviewPayload([]));
    userEvent.click(await screen.findByRole('button', { name: 'Thêm bản ghi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm bản ghi chấm công' });
    userEvent.type(within(dialog).getByLabelText('Ngày làm việc'), '12/03/2026');
    userEvent.click(within(dialog).getByRole('button', { name: 'Lưu bản ghi' }));
    expect(await within(dialog).findByText('Không thể chọn ngày trong tương lai.')).toBeInTheDocument();
    expect(within(dialog).queryByText('Vui lòng chọn ngày làm việc.')).not.toBeInTheDocument();
  });

  it('keeps deleted entry text readable: no opacity, muted token and strikethrough', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const css: string = require('fs').readFileSync(`${__dirname}/resource-pages.css`, 'utf8');
    const rule = css.slice(css.indexOf('.pm-entry-deleted {'), css.indexOf('}', css.indexOf('.pm-entry-deleted {')));
    expect(rule).not.toContain('opacity');
    expect(rule).toContain('color: var(--dtx-fg-muted)');
    expect(rule).toContain('line-through');
  });

  const detail = (over: Partial<Project>, permissions: string[] = []) =>
    setupResourceApp('/projects/p1/tasks', permissions, {
      'GET /projects/p1': () => makeProject(over),
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/tasks*': () => emptyTasks,
    });
  const rejected = { by: 'sm1', at: '2026-03-10T10:00:00Z', note: 'Sửa lại', decision: 'rejected' as const };

  it('labels the previous decision with its own round while a new round is pending', async () => {
    detail({ status: 'submitted', reviewRound: 2, decision: rejected });
    expect(await screen.findByText('Vòng duyệt: 1')).toBeInTheDocument();
  });

  it.each([
    ['a plain member', 'dev1', [], false],
    ['the submitter', 'boss', [], true],
    ['a senior manager', 'sm1', ['approvals:decide'], true],
  ] as const)('shows the approval link to %s: %s', async (_label, me, permissions, visible) => {
    mockMe = me;
    detail(
      { status: 'submitted', reviewRound: 1, submittedBy: 'boss', currentApprovalRequestId: 'apr1', myRole: null },
      [...permissions],
    );
    await screen.findByText('Dự án đang chờ duyệt (Vòng 1)');
    await waitFor(() =>
      expect(screen.queryAllByRole('link', { name: 'Xem yêu cầu duyệt' })).toHaveLength(visible ? 1 : 0),
    );
    expect(screen.queryByRole('link', { name: 'Mở màn xem xét dự án' })).not.toBeInTheDocument();
  });

  it('shows the change description of a review entry activity', async () => {
    const label = 'Sửa giờ ngày 07/12/2026: 1 giờ → 1,5 giờ · DXPM';
    setupResourceApp('/projects/p1/activities', [], {
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/activities*': () => ({
        items: [
          { id: 'a1', type: 'project', action: 'review_entry_changed', occurredAt: '2026-03-10T00:00:00Z', actor: { type: 'user', id: 'sm1', label: 'Lê' }, target: { type: 'project', id: 'p1', label } },
        ],
        pageInfo: page(),
      }),
    });
    const list = await screen.findByRole('list', { name: 'Nhật ký hoạt động dự án' });
    expect(within(list).getByRole('listitem')).toHaveTextContent(`đã thay đổi chấm công khi xem xét dự án: ${label}`);
  });

  it('translates activity type tags on the project activity tab', async () => {
    setupResourceApp('/projects/p1/activities', [], {
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/activities*': () => ({
        items: [
          { id: 'a1', type: 'approval_request', action: 'approved', occurredAt: '2026-03-10T00:00:00Z', actor: { type: 'user', id: 'sm1', label: 'Lê' } },
        ],
        pageInfo: page(),
      }),
    });
    const list = await screen.findByRole('list', { name: 'Nhật ký hoạt động dự án' });
    expect(within(list).getByText('Phê duyệt')).toBeInTheDocument();
    expect(within(list).queryByText('approval_request')).not.toBeInTheDocument();
  });
});
