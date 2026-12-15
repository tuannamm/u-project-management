import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { approvalApi } from '../../api/approvalApi';
import i18n from '../../i18n';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { ProjectDetailPage } from '../resource/ProjectDetailPage';
import { TimesheetPage } from '../resource/TimesheetPage';
import { TaskDetailPanel } from '../resource/task/TaskDetailPanel';
import { ApprovalDetailPage, decisionError } from './ApprovalDetailPage';
import { ApprovalsPage } from './ApprovalsPage';

jest.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));

const request = { id: 'a', approvers: [], subject: { type: 'task', id: 't', label: 'Review task' }, requestedBy: { type: 'user', id: 'u' }, status: 'pending', createdAt: '2026-01-01T00:00:00Z' };
it('requires a nonblank rejection reason', async () => {
  const fake = fakeApi({ 'GET /approvals/a': () => request, 'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }) });
  const { element } = renderWithAccess(<Routes><Route path="/approvals/:id" element={<ApprovalDetailPage />} /></Routes>, { permissions: ['approvals:decide'], api: fake.api, path: '/approvals/a' });
  render(element); fireEvent.click(await screen.findByRole('button', { name: 'Từ chối' }));
  expect(screen.getByText('Vui lòng nhập lý do từ chối.')).toBeInTheDocument();
  expect(fake.calls.some(c => c.route.startsWith('POST'))).toBe(false);
});
it('renders budget details from the precheck problem', async () => {
  const failure = new ApiError({ status: 409, code: 'APPROVAL_PRECHECK_REJECTED', details: { reason: 'BUDGET_EXCEEDED', details: { budgetMinutes: 600, shortfallMinutes: 60 } } });
  expect(decisionError(failure)).toContain('Ngân sách: 10 giờ');
  const fake = fakeApi({ 'GET /approvals/a': () => request, 'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }), 'POST /approvals/a/approve': () => { throw failure; } });
  const { element } = renderWithAccess(<Routes><Route path="/approvals/:id" element={<ApprovalDetailPage />} /></Routes>, { permissions: ['approvals:decide'], api: fake.api, path: '/approvals/a' });
  render(element); fireEvent.click(await screen.findByRole('button', { name: 'Duyệt' }));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Vượt: 1 giờ'));
});

it.each([
  { label: 'named PM', approvers: ['me'], permissions: [], status: 'pending', allowed: true },
  { label: 'SM with permission', approvers: [], permissions: ['approvals:decide'], status: 'pending', allowed: true },
  { label: 'non-approver', approvers: ['other'], permissions: [], status: 'pending', allowed: false },
  { label: 'decided request', approvers: ['me'], permissions: ['approvals:decide'], status: 'approved', allowed: false },
  { label: 'named requester', approvers: ['me'], permissions: [], status: 'pending', allowed: true, requestedBy: { type: 'user', id: 'me' } },
])('$label sees decision controls only when eligible', async ({ approvers, permissions, status, allowed, requestedBy }) => {
  const fake = fakeApi({ 'GET /approvals/a': () => ({ ...request, approvers, status, ...(requestedBy && { requestedBy }) }), 'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }) });
  const { element } = renderWithAccess(<Routes><Route path="/approvals/:id" element={<ApprovalDetailPage />} /></Routes>, { permissions, api: fake.api, path: '/approvals/a' });
  render(element);
  await screen.findByRole('heading', { name: 'Review task' });
  expect(Boolean(screen.queryByRole('button', { name: 'Duyệt' }))).toBe(allowed);
  expect(Boolean(screen.queryByRole('button', { name: 'Từ chối' }))).toBe(allowed);
});

it('shows the inbox and assigned requests without decide permission', async () => {
  const fake = fakeApi({ 'GET /approvals?subjectType=task&limit=10': () => ({ items: [{ ...request, approvers: ['me'] }], pageInfo: { hasNext: false, nextCursor: null } }) });
  const { element } = renderWithAccess(<ApprovalsPage />, { permissions: [], api: fake.api, path: '/approvals' });
  render(element);
  expect(await screen.findByRole('link', { name: /Review task/ })).toHaveAttribute('href', '/approvals/a');
  expect(screen.getByRole('tab', { name: 'Công việc' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.queryByRole('button', { name: 'Xuất file' })).not.toBeInTheDocument();
  userEvent.click(screen.getByRole('combobox', { name: 'Phạm vi yêu cầu' }));
  expect(await screen.findByRole('option', { name: 'Cần tôi duyệt' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Tất cả' })).not.toBeInTheDocument();
});

it('shows project timesheets only to authorized reviewers and blocks forged scopes', async () => {
  const fake = fakeApi({
    'GET /approvals?subjectType=timesheet&limit=10': () => ({ items: [], pageInfo: {} }),
    'GET /projects*': () => ({ items: [], pageInfo: {} }),
  });
  const path = '/approvals?type=timesheet&scope=weeks';
  const view = render(renderWithAccess(<ApprovalsPage />, { permissions: [], api: fake.api, path }).element);
  expect(await screen.findByText('Không có yêu cầu phù hợp')).toBeInTheDocument();
  expect(fake.calls.some(c => c.route.startsWith('GET /projects'))).toBe(false);
  view.unmount();
  render(renderWithAccess(<ApprovalsPage />, { permissions: ['timesheets:read-all'], api: fake.api, path }).element);
  expect(await screen.findByText('Bảng công theo dự án')).toBeInTheDocument();
  await waitFor(() => expect(fake.calls.some(c => c.route.startsWith('GET /projects'))).toBe(true));
  expect(screen.queryByRole('button', { name: 'Xuất file' })).not.toBeInTheDocument();
});

it('renders requester and decision maker display names from the directory', async () => {
  const fake = fakeApi({
    'GET /approvals/a': () => ({ ...request, status: 'approved', decision: { by: 'reviewer', at: '2026-01-02T00:00:00Z', auto: false, note: 'Đồng ý' } }),
    'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }),
    'GET /directory/users?*': () => ({ items: [{ userId: 'u', displayName: 'Nguyễn An' }, { userId: 'reviewer', displayName: 'Trần Bình' }] }),
  });
  const { element } = renderWithAccess(<Routes><Route path="/approvals/:id" element={<ApprovalDetailPage />} /></Routes>, { permissions: [], api: fake.api, path: '/approvals/a' });
  render(element);
  expect(await screen.findByText('Nguyễn An')).toBeInTheDocument();
  expect(await screen.findByText(/Trần Bình.*Đồng ý/)).toBeInTheDocument();
});

it('labels system requesters and automatic decisions', async () => {
  const fake = fakeApi({
    'GET /approvals/a': () => ({ ...request, requestedBy: { type: 'system', id: 'system-id' }, status: 'approved', decision: { by: 'system-id', at: '2026-01-02T00:00:00Z', auto: true } }),
    'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }),
  });
  const { element } = renderWithAccess(<Routes><Route path="/approvals/:id" element={<ApprovalDetailPage />} /></Routes>, { permissions: [], api: fake.api, path: '/approvals/a' });
  render(element);
  expect((await screen.findAllByText('Hệ thống')).length).toBeGreaterThan(0);
  expect(screen.getByText(/Tự động duyệt/)).toBeInTheDocument();
  expect(fake.calls.some(call => call.route.startsWith('GET /directory/users'))).toBe(false);
});

it('filters and displays project approvals with link to the review page and formatted BUDGET_EXCEEDED details', async () => {
  const projectReq = {
    ...request,
    id: 'ap-proj',
    subject: { type: 'project', id: 'p1', label: 'Nộp dự án DXPM (Vòng 1)' },
  };
  const fakeList = fakeApi({
    'GET /approvals?subjectType=task&limit=10': () => ({ items: [], pageInfo: { hasNext: false, hasPrev: false, nextCursor: null } }),
    'GET /approvals?subjectType=project&limit=10': () => ({ items: [projectReq], pageInfo: { hasNext: false, hasPrev: false, nextCursor: null } }),
  });
  const { unmount } = render(renderWithAccess(<ApprovalsPage />, { permissions: ['approvals:decide'], api: fakeList.api, path: '/approvals' }).element);
  userEvent.click(screen.getByRole('tab', { name: 'Dự án' }));
  expect(await screen.findByRole('link', { name: /Nộp dự án DXPM/ })).toHaveAttribute('href', '/approvals/ap-proj?type=project');
  await waitFor(() => expect(fakeList.calls.some(c => c.route === 'GET /approvals?subjectType=project&limit=10')).toBe(true));
  unmount();

  const budgetFailure = new ApiError({
    status: 409,
    code: 'APPROVAL_PRECHECK_REJECTED',
    details: {
      reason: 'BUDGET_EXCEEDED',
      details: {
        projectId: 'p1',
        budgetMinutes: 600,
        consumedMinutes: 300,
        reservedMinutes: 0,
        requestedMinutes: 420,
        shortfallMinutes: 120,
      },
    },
  });
  const submittedProject = {
    id: 'p1',
    key: 'DXPM',
    name: 'Cổng DXPM',
    status: 'submitted' as const,
    managerId: 'u',
    memberCount: 3,
    reviewRound: 1,
    submittedAt: '2026-01-01T00:00:00Z',
    submittedBy: 'u',
    decision: null,
    statusBeforeArchive: null,
    currentApprovalRequestId: 'ap-proj',
    budgetMinutes: 600,
    consumedMinutes: 300,
    reservedMinutes: 0,
    createdAt: '2026-01-01T00:00:00Z',
    myRole: null,
  };
  const fakeDetail = fakeApi({
    'GET /approvals/ap-proj': () => projectReq,
    'GET /projects/p1': () => submittedProject,
    'GET /projects/p1/review?limit=1': () => ({
      project: submittedProject,
      reviewRound: 1,
      entries: { items: [], pageInfo: { limit: 1, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null } },
      totals: { totalMinutes: 0, byMember: [], byTask: [], byWeek: [] },
      budget: {
        projectId: 'p1',
        budgetMinutes: 600,
        consumedMinutes: 300,
        reservedMinutes: 0,
        pendingSettlementDelta: 420,
        overBudget: true,
        shortfallMinutes: 120,
      },
    }),
    'GET /directory/users?*': () => ({ items: [{ userId: 'u', displayName: 'Nguyễn An' }] }),
    'POST /approvals/ap-proj/approve': () => { throw budgetFailure; },
  });
  const { element } = renderWithAccess(
    <Routes><Route path="/approvals/:id" element={<ApprovalDetailPage />} /></Routes>,
    { permissions: ['approvals:decide'], api: fakeDetail.api, path: '/approvals/ap-proj' },
  );
  render(element);
  expect(await screen.findByText(/DXPM · Cổng DXPM/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Xem xét bản ghi và quyết toán dự án' })).toHaveAttribute('href', '/projects/p1/review');
  expect(screen.getByText(/Cảnh báo vượt ngân sách/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Duyệt' }));
  const errorAlert = await screen.findByText(/Vượt quá ngân sách giờ của dự án/);
  expect(errorAlert).toHaveTextContent('Ngân sách: 10 giờ');
  expect(errorAlert).toHaveTextContent('Đã dùng: 5 giờ');
  expect(errorAlert).toHaveTextContent('Đang giữ: 0 giờ');
  expect(errorAlert).toHaveTextContent('Yêu cầu: 7 giờ');
  expect(errorAlert).toHaveTextContent('Vượt: 2 giờ');
});

it('formats budget hours with the Vietnamese decimal separator', () => {
  const failure = new ApiError({ status: 409, code: 'APPROVAL_PRECHECK_REJECTED', details: { reason: 'BUDGET_EXCEEDED', details: { shortfallMinutes: 270 } } });
  expect(decisionError(failure)).toContain('Vượt: 4,5 giờ');
});

it('reloads the project summary after approving until it leaves Chờ duyệt', async () => {
  let approved = false;
  let loadsAfterApprove = 0;
  const projectRequest = { ...request, approvers: ['me'], subject: { type: 'project', id: 'p1', label: 'Nộp dự án' } };
  const fake = fakeApi({
    'GET /approvals/a': () => ({ ...projectRequest, status: approved ? 'approved' : 'pending' }),
    'GET /projects/p1': () => {
      if (approved) loadsAfterApprove += 1;
      return { id: 'p1', key: 'DXPM', name: 'Cổng', status: loadsAfterApprove > 1 ? 'completed' : 'submitted', managerId: 'u', memberCount: 1 };
    },
    'GET /directory/users?*': () => ({ items: [] }),
    'POST /approvals/a/approve': () => { approved = true; return {}; },
  });
  const { element } = renderWithAccess(<Routes><Route path="/approvals/:id" element={<ApprovalDetailPage />} /></Routes>, { permissions: [], api: fake.api, path: '/approvals/a' });
  render(element);
  await screen.findByText(/Dự án: DXPM · Cổng · Trạng thái: Chờ duyệt/);
  fireEvent.click(screen.getByRole('button', { name: 'Duyệt' }));
  expect(await screen.findByText(/Dự án: DXPM · Cổng · Trạng thái: Hoàn tất/, undefined, { timeout: 4000 })).toBeInTheDocument();
});


it('selects rows, supports keyboard navigation and browser Back, and advances after approval', async () => {
  let approved = false;
  const second = { ...request, id: 'b', subject: { ...request.subject, label: 'Second task' } };
  const fake = fakeApi({
    'GET /approvals?subjectType=task&limit=10': () => ({ items: [{ ...request, status: approved ? 'approved' : 'pending' }, second], pageInfo: {} }),
    'GET /approvals/a': () => ({ ...request, status: approved ? 'approved' : 'pending' }),
    'GET /approvals/b': () => second,
    'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }),
    'POST /approvals/a/approve': () => { approved = true; return {}; },
  });
  const { element } = renderWithAccess(<Routes><Route path="/approvals/:id?" element={<ApprovalsPage />} /></Routes>, { permissions: ['approvals:decide'], api: fake.api, path: '/approvals' });
  render(element);
  const first = await screen.findByRole('link', { name: /Review task/ });
  fireEvent.click(first);
  expect(await screen.findByRole('heading', { name: 'Review task' })).toBeInTheDocument();
  expect(first).toHaveAttribute('aria-current', 'true');
  fireEvent.keyDown(first, { key: 'ArrowDown' });
  expect(await screen.findByRole('heading', { name: 'Second task' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Quay lại phê duyệt' }));
  expect(screen.queryByRole('heading', { name: 'Second task' })).not.toBeInTheDocument();
  fireEvent.click(first);
  fireEvent.click(await screen.findByRole('button', { name: 'Duyệt' }));
  expect(await screen.findByRole('heading', { name: 'Second task' })).toBeInTheDocument();
  await waitFor(() => expect(first).toHaveTextContent('Đã duyệt'));
});

it('opens a deep link with the request selected', async () => {
  const fake = fakeApi({
    'GET /approvals?subjectType=task&limit=10': () => ({ items: [request], pageInfo: {} }),
    'GET /approvals/a': () => request,
    'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }),
  });
  render(renderWithAccess(<Routes><Route path="/approvals/:id?" element={<ApprovalsPage />} /></Routes>, { permissions: [], api: fake.api, path: '/approvals/a?type=task' }).element);
  expect(await screen.findByRole('heading', { name: 'Review task' })).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: /Review task/ })).toHaveAttribute('aria-current', 'true');
});

it('loads a deep-linked request even when it is absent from the current list page', async () => {
  const fake = fakeApi({
    'GET /approvals?subjectType=task&limit=10': () => ({ items: [], pageInfo: { hasNext: true, nextCursor: 'later' } }),
    'GET /approvals/a': () => request,
    'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }),
  });
  render(renderWithAccess(<Routes><Route path="/approvals/:id?" element={<ApprovalsPage />} /></Routes>, { permissions: [], api: fake.api, path: '/approvals/a?type=task' }).element);
  expect(await screen.findByRole('heading', { name: 'Review task' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Review task/ })).not.toBeInTheDocument();
});

it('clears selection when switching scope and when opening a weeks deep link', async () => {
  const timesheet = { ...request, subject: { ...request.subject, type: 'timesheet' } };
  const fake = fakeApi({
    'GET /approvals?subjectType=timesheet&limit=10': () => ({ items: [timesheet], pageInfo: {} }),
    'GET /approvals/a': () => timesheet,
    'GET /projects*': () => ({ items: [], pageInfo: {} }),
  });
  const Location = () => <span data-testid="location">{useLocation().pathname}</span>;
  const routes = <><Location /><Routes><Route path="/approvals/:id?" element={<ApprovalsPage />} /></Routes></>;
  const { unmount } = render(renderWithAccess(routes, { permissions: ['timesheets:read-all'], api: fake.api, path: '/approvals/a?type=timesheet' }).element);
  await screen.findByRole('heading', { name: 'Review task' });
  userEvent.click(screen.getByRole('combobox', { name: 'Phạm vi yêu cầu' }));
  userEvent.click(await screen.findByRole('option', { name: 'Bảng công theo dự án' }));
  expect(await screen.findByText('Bảng công theo dự án')).toBeInTheDocument();
  expect(screen.getByTestId('location')).toHaveTextContent(/^\/approvals$/);
  unmount();
  render(renderWithAccess(routes, { permissions: ['timesheets:read-all'], api: fake.api, path: '/approvals/a?type=timesheet&scope=weeks' }).element);
  expect(await screen.findByText('Bảng công theo dự án')).toBeInTheDocument();
  expect(screen.getByTestId('location')).toHaveTextContent(/^\/approvals$/);
});

it('keeps an off-page request selected and displays its updated status after approval', async () => {
  let approved = false;
  const other = { ...request, id: 'b', subject: { ...request.subject, label: 'Other request' } };
  const fake = fakeApi({
    'GET /approvals?subjectType=task&limit=10': () => ({ items: [other], pageInfo: {} }),
    'GET /approvals/a': () => ({ ...request, status: approved ? 'approved' : 'pending' }),
    'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }),
    'POST /approvals/a/approve': () => { approved = true; return {}; },
  });
  render(renderWithAccess(<Routes><Route path="/approvals/:id?" element={<ApprovalsPage />} /></Routes>, { permissions: ['approvals:decide'], api: fake.api, path: '/approvals/a?type=task' }).element);
  fireEvent.click(await screen.findByRole('button', { name: 'Duyệt' }));
  expect(await screen.findByText('Đã duyệt')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Review task' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Other request' })).not.toBeInTheDocument();
});

it('calls v2 approvalApi endpoints requestChanges and withdraw', async () => {
  const fake = fakeApi({
    'POST /approvals/a1/request-changes': () => ({ id: 'a1', status: 'changes_requested' }),
    'POST /approvals/a1/withdraw': () => ({ id: 'a1', status: 'withdrawn' }),
  });
  const api = approvalApi(fake.api);
  await api.requestChanges('a1', '  Need more details  ');
  await api.withdraw('a1');
  expect(fake.calls).toEqual([
    { route: 'POST /approvals/a1/request-changes', body: { note: 'Need more details' } },
    { route: 'POST /approvals/a1/withdraw', body: {} },
  ]);
});

it('renders step timeline with quorum, due date, decisions, and permission/orPermission approvers', async () => {
  const v2Request = {
    ...request,
    steps: [
      {
        key: 'manager_review',
        index: 0,
        status: 'pending',
        approverIds: ['u1'],
        approverPermission: 'approvals:decide',
        quorum: { type: 'count', n: 2 },
        approvedCount: 1,
        requiredCount: 2,
        dueAt: '2026-02-15T10:30:00Z',
        decisions: [
          { by: 'u1', decision: 'approved', at: '2026-02-01T08:00:00Z', note: 'Looks good' },
        ],
      },
      {
        key: 'director_signoff',
        index: 1,
        status: 'pending',
        approverIds: [],
        approverPermission: 'approvals:decide',
        quorum: { type: 'any' },
        approvedCount: 0,
        requiredCount: 1,
        decisions: [],
      },
    ],
    currentStepIndex: 0,
  };
  const fake = fakeApi({
    'GET /approvals/a': () => v2Request,
    'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }),
    'GET /directory/users?*': () => ({ items: [{ userId: 'u', displayName: 'Trần Văn A' }, { userId: 'u1', displayName: 'Nguyễn An' }] }),
  });
  const { element } = renderWithAccess(<Routes><Route path="/approvals/:id" element={<ApprovalDetailPage />} /></Routes>, { permissions: [], api: fake.api, path: '/approvals/a' });
  render(element);
  expect(await screen.findByText('Bước 1: manager_review')).toBeInTheDocument();
  expect((await screen.findAllByText(/Nguyễn An hoặc bất kỳ ai có quyền phê duyệt/)).length).toBeGreaterThan(0);
  expect(screen.getByText('1/2 đã duyệt')).toBeInTheDocument();
  expect(screen.getByText(/Hạn: 15\/02\/2026/)).toBeInTheDocument();
  expect(screen.getByText(/Looks good/)).toBeInTheDocument();
  expect(screen.getByText('Bước 2: director_signoff')).toBeInTheDocument();
  expect(screen.getByText(/Bất kỳ ai có quyền phê duyệt/)).toBeInTheDocument();
  await act(async () => { await i18n.changeLanguage('en'); });
  expect(screen.getByText('Step 1: manager_review')).toBeInTheDocument();
  expect(screen.getAllByText(/Nguyễn An or anyone with approval permission/).length).toBeGreaterThan(0);
  expect(screen.getByText('1/2 approved')).toBeInTheDocument();
  expect(screen.getByText(/Anyone with approval permission/)).toBeInTheDocument();
  await act(async () => { await i18n.changeLanguage('vi'); });
});

it('controls action visibility via canDecide, canRequestChanges, and canWithdraw flags', async () => {
  const fake1 = fakeApi({
    'GET /approvals/a': () => ({ ...request, canDecide: true, canRequestChanges: true, canWithdraw: false }),
    'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }),
  });
  const { unmount: unmount1 } = render(renderWithAccess(<Routes><Route path="/approvals/:id" element={<ApprovalDetailPage />} /></Routes>, { permissions: [], api: fake1.api, path: '/approvals/a' }).element);
  await screen.findByRole('button', { name: 'Duyệt' });
  expect(screen.getByRole('button', { name: 'Yêu cầu chỉnh sửa' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Từ chối' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Rút lại' })).not.toBeInTheDocument();
  unmount1();

  const fake2 = fakeApi({
    'GET /approvals/a': () => ({ ...request, canDecide: false, canRequestChanges: false, canWithdraw: true }),
    'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }),
  });
  render(renderWithAccess(<Routes><Route path="/approvals/:id" element={<ApprovalDetailPage />} /></Routes>, { permissions: [], api: fake2.api, path: '/approvals/a' }).element);
  expect(await screen.findByRole('button', { name: 'Rút lại' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Duyệt' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Yêu cầu chỉnh sửa' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Từ chối' })).not.toBeInTheDocument();
});

it('validates note requirement and 1000-char limit and executes request_changes and withdraw', async () => {
  let status = 'pending';
  const fake = fakeApi({
    'GET /approvals/a': () => ({ ...request, status, canDecide: true, canRequestChanges: true, canWithdraw: true }),
    'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }),
    'POST /approvals/a/request-changes': () => { status = 'changes_requested'; return { ...request, status }; },
    'POST /approvals/a/withdraw': () => { status = 'withdrawn'; return { ...request, status }; },
  });
  const { element } = renderWithAccess(<Routes><Route path="/approvals/:id" element={<ApprovalDetailPage />} /></Routes>, { permissions: ['approvals:decide'], api: fake.api, path: '/approvals/a' });
  const { unmount: unmountFirst } = render(element);
  fireEvent.click(await screen.findByRole('button', { name: 'Yêu cầu chỉnh sửa' }));
  expect(screen.getByText('Vui lòng nhập lý do.')).toBeInTheDocument();

  const textarea = screen.getByRole('textbox');
  fireEvent.change(textarea, { target: { value: 'a'.repeat(1001) } });
  fireEvent.click(screen.getByRole('button', { name: 'Duyệt' }));
  expect(screen.getByText('Ghi chú tối đa 1.000 ký tự.')).toBeInTheDocument();
  expect(fake.calls.some(c => c.route.startsWith('POST'))).toBe(false);

  fireEvent.change(textarea, { target: { value: 'Cần bổ sung' } });
  fireEvent.click(screen.getByRole('button', { name: 'Yêu cầu chỉnh sửa' }));
  expect(await screen.findByText('Yêu cầu chỉnh sửa')).toBeInTheDocument();
  expect(fake.calls).toContainEqual({ route: 'POST /approvals/a/request-changes', body: { note: 'Cần bổ sung' } });
  unmountFirst();

  status = 'pending';
  const fakeW = fakeApi({
    'GET /approvals/a': () => ({ ...request, status, canDecide: false, canWithdraw: true }),
    'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }),
    'POST /approvals/a/withdraw': () => { status = 'withdrawn'; return { ...request, status }; },
  });
  render(renderWithAccess(<Routes><Route path="/approvals/:id" element={<ApprovalDetailPage />} /></Routes>, { permissions: [], api: fakeW.api, path: '/approvals/a' }).element);
  fireEvent.click(await screen.findByRole('button', { name: 'Rút lại' }));
  expect(fakeW.calls.some(c => c.route.startsWith('POST'))).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận rút lại' }));
  await waitFor(() => expect(fakeW.calls).toContainEqual({ route: 'POST /approvals/a/withdraw', body: {} }));
});

it('displays changes_requested and withdrawn status badges, filters, and scope.label in list rows', async () => {
  const items = [
    { ...request, id: 'a1', status: 'changes_requested', scope: { type: 'project', id: 'p1', label: 'Dự án Alpha' } },
    { ...request, id: 'a2', status: 'withdrawn', subject: { ...request.subject, label: 'Withdrawn task' }, scope: { type: 'project', id: 'p2', label: 'Dự án Beta' } },
  ];
  const fake = fakeApi({
    'GET /approvals?subjectType=task&limit=10': () => ({ items, pageInfo: {} }),
    'GET /approvals?status=changes_requested&subjectType=task&limit=10': () => ({ items: [items[0]], pageInfo: {} }),
  });
  render(renderWithAccess(<ApprovalsPage />, { permissions: [], api: fake.api, path: '/approvals' }).element);
  expect(await screen.findByText('Yêu cầu chỉnh sửa')).toBeInTheDocument();
  expect(screen.getByText('Đã rút lại')).toBeInTheDocument();
  expect(screen.getByText(/Dự án Alpha/)).toBeInTheDocument();
  expect(screen.getByText(/Dự án Beta/)).toBeInTheDocument();
  userEvent.click(screen.getByRole('combobox', { name: 'Lọc theo trạng thái' }));
  expect(await screen.findByRole('option', { name: 'Yêu cầu chỉnh sửa' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Đã rút lại' })).toBeInTheDocument();
  userEvent.click(screen.getByRole('option', { name: 'Yêu cầu chỉnh sửa' }));
  await waitFor(() => expect(fake.calls.some(c => c.route.includes('status=changes_requested'))).toBe(true));
});

it('allows requester to withdraw from task detail, project detail, and timesheet views', async () => {
  const taskFake = fakeApi({
    'GET /tasks/t1': () => ({ id: 't1', key: 'P-1', title: 'Task 1', projectId: 'p1', status: 'in_review', priority: 'medium', labels: [], version: 1, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }),
    'GET /projects/p1': () => ({ id: 'p1', key: 'P', name: 'Proj', status: 'active', managerId: 'pm', memberCount: 1 }),
    'GET /projects/p1/members': () => ({ items: [] }),
    'GET /types*': () => ({ items: [] }),
    'GET /tasks/t1/comments*': () => ({ items: [] }),
    'GET /tasks/t1/attachments*': () => ({ items: [] }),
    'GET /approvals*': () => ({ items: [{ ...request, id: 'ap-task', subject: { type: 'task', id: 't1', label: 'Task 1' }, canWithdraw: true }], pageInfo: {} }),
    'POST /approvals/ap-task/withdraw': () => ({ id: 'ap-task', status: 'withdrawn' }),
  });
  const { unmount: unmountTask } = render(renderWithAccess(<TaskDetailPanel taskId="t1" />, { permissions: [], api: taskFake.api, path: '/tasks/t1' }).element);
  fireEvent.click(await screen.findByRole('button', { name: 'Rút lại' }));
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận rút lại' }));
  await waitFor(() => expect(taskFake.calls).toContainEqual({ route: 'POST /approvals/ap-task/withdraw', body: {} }));
  unmountTask();

  const projFake = fakeApi({
    'GET /projects/p1': () => ({ id: 'p1', key: 'P', name: 'Proj', status: 'submitted', managerId: 'me', submittedBy: 'me', memberCount: 1, myRole: 'manager', currentApprovalRequestId: 'ap-proj', createdAt: '2026-01-01T00:00:00Z' }),
    'GET /projects/p1/members*': () => ({ items: [] }),
    'GET /approvals/ap-proj': () => ({ ...request, id: 'ap-proj', status: 'pending', canWithdraw: true }),
    'POST /approvals/ap-proj/withdraw': () => ({ id: 'ap-proj', status: 'withdrawn' }),
  });
  const { unmount: unmountProj } = render(renderWithAccess(<Routes><Route path="/projects/:projectId/*" element={<ProjectDetailPage />} /></Routes>, { permissions: [], api: projFake.api, path: '/projects/p1' }).element);
  fireEvent.click(await screen.findByRole('button', { name: 'Rút lại' }));
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận rút lại' }));
  await waitFor(() => expect(projFake.calls).toContainEqual({ route: 'POST /approvals/ap-proj/withdraw', body: {} }));
  unmountProj();

  const tsFake = fakeApi({
    'GET /projects/p1/tasks*': () => ({ items: [], pageInfo: {} }),
    'GET /projects/p1/timesheets/weeks/*': () => ({ id: 'ts1', projectId: 'p1', weekStart: '2026-03-09', weekEnd: '2026-03-15', status: 'submitted', totalMinutes: 60, dailyMinutes: {}, entries: [], version: 1, round: 1, includeApproved: false, currentApprovalRequestId: 'ap-ts' }),
    'GET /projects*': () => ({ items: [{ id: 'p1', key: 'P', name: 'Proj', status: 'active', managerId: 'pm', memberCount: 1, myRole: 'member' }], pageInfo: {} }),
    'GET /approvals/ap-ts': () => ({ ...request, id: 'ap-ts', status: 'pending', canWithdraw: true }),
    'POST /approvals/ap-ts/withdraw': () => ({ id: 'ap-ts', status: 'withdrawn' }),
  });
  render(renderWithAccess(<TimesheetPage />, { permissions: [], api: tsFake.api, path: '/timesheet?projectId=p1&week=2026-03-09' }).element);
  fireEvent.click(await screen.findByRole('button', { name: 'Rút lại' }));
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận rút lại' }));
  await waitFor(() => expect(tsFake.calls).toContainEqual({ route: 'POST /approvals/ap-ts/withdraw', body: {} }));
});

it('fetches task approval by exact subjectType and subjectId so older tasks outside the first 50 still show Withdraw', async () => {
  const olderApproval = {
    ...request,
    id: 'ap-old',
    subject: { type: 'task', id: 'old-t', label: 'Older task' },
    canWithdraw: true,
  };
  const fake = fakeApi({
    'GET /tasks/old-t': () => ({ id: 'old-t', key: 'P-99', title: 'Older task', projectId: 'p1', status: 'in_review', priority: 'medium', labels: [], version: 1, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }),
    'GET /projects/p1': () => ({ id: 'p1', key: 'P', name: 'Proj', status: 'active', managerId: 'pm', memberCount: 1 }),
    'GET /projects/p1/members': () => ({ items: [] }),
    'GET /types*': () => ({ items: [] }),
    'GET /tasks/old-t/comments*': () => ({ items: [] }),
    'GET /tasks/old-t/attachments*': () => ({ items: [] }),
    'GET /approvals?subjectType=task&subjectId=old-t&limit=50': () => ({ items: [olderApproval], pageInfo: {} }),
    'GET /approvals/mine?subjectType=task&subjectId=old-t&limit=50': () => ({ items: [olderApproval], pageInfo: {} }),
    'GET /approvals*': () => ({ items: [], pageInfo: { hasNext: true } }),
    'POST /approvals/ap-old/withdraw': () => ({ ...olderApproval, status: 'withdrawn' }),
  });
  render(renderWithAccess(<TaskDetailPanel taskId="old-t" />, { permissions: [], api: fake.api, path: '/tasks/old-t' }).element);
  fireEvent.click(await screen.findByRole('button', { name: 'Rút lại' }));
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận rút lại' }));
  await waitFor(() => expect(fake.calls).toContainEqual({ route: 'POST /approvals/ap-old/withdraw', body: {} }));
  expect(fake.calls.some(c => c.route.includes('/approvals/mine?subjectType=task&subjectId=old-t'))).toBe(true);
});
