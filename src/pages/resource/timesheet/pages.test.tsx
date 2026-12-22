import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { ApiError } from '../../../api/apiClient';
import * as week from '../../../lib/week';
import { fakeApi, renderWithAccess } from '../../../testUtils';
import { resourceRoutes } from '../routes';
import i18n from '../../../i18n';

jest.mock('../../../auth/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
const pageInfo = { limit: 100, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null };
const project = { id: 'p1', key: 'PM', name: 'Dự án A', status: 'active', managerId: 'boss', memberCount: 1, createdAt: '', myRole: 'member' };
const task = { id: 't1', projectId: 'p1', key: 'PM-1', title: 'Làm việc' };
const entry = { id: 'e1', userId: 'bob', projectId: 'p1', taskId: 't1', workDate: '2026-03-09', durationMinutes: 60, billable: false, createdAt: '', updatedAt: '', approval: null, addedBySm: false, editedBySm: false, pendingChange: false };
const sheet = (status = 'draft') => ({ id: 'ts1', projectId: 'p1', weekStart: '2026-03-09', weekEnd: '2026-03-15', status, totalMinutes: 60, dailyMinutes: { '2026-03-09': 60 }, entries: [entry], version: 1, round: 1, includeApproved: false, currentApprovalRequestId: 'approval1' });
const member = { userId: 'bob', role: 'member', addedBy: 'boss', addedAt: '' };
const budget = { budgetMinutes: 60, consumedMinutes: 60, reservedMinutes: 0, remainingMinutes: 0, shortfallMinutes: 30, exceedsBudget: true };

function setup(path: string, permissions: string[], handlers: Parameters<typeof fakeApi>[0]) {
  const fake = fakeApi({ 'GET /directory/users*': () => ({ items: [] }), ...handlers });
  const { element } = renderWithAccess(<Routes>{resourceRoutes}<Route path="*" element={null} /></Routes>, { api: fake.api, permissions, path });
  render(element);
  return fake;
}
const memberHandlers = () => ({
  'GET /projects?limit=100*': () => ({ items: [project], pageInfo }),
  'GET /projects/p1/tasks*': () => ({ items: [task], pageInfo }),
  'GET /projects/p1/timesheets/weeks/2026-03-09': () => sheet(),
  'POST /me/time-entries': () => entry,
});

async function pickProject() {
  userEvent.click(await screen.findByRole('combobox', { name: 'Dự án' }));
  const option = await screen.findByRole('option', { name: /PM · Dự án A/ });
  // act async để các lần tải công việc sau khi chọn được xả trong act.
  // userEvent wraps the click; the following act flushes the pending microtask.
  userEvent.click(option);
  await act(async () => { await Promise.resolve(); });
}

beforeEach(() => { jest.spyOn(week, 'today').mockReturnValue('2026-03-11'); });
afterEach(() => jest.restoreAllMocks());

test('switches timesheet labels and dates when language changes', async () => {
  setup('/timesheet', [], memberHandlers());
  await pickProject();
  await screen.findByLabelText('PM-1, 09/03/2026, giờ');
  await act(async () => { await i18n.changeLanguage('en'); });
  expect(screen.getByRole('heading', { name: 'My timesheet' })).toBeInTheDocument();
  expect(screen.getByLabelText('PM-1, 09/03/2026, hours')).toBeInTheDocument();
});

test('member logs quarter hours, future days are disabled, and approval is read only', async () => {
  const fake = setup('/timesheet', [], memberHandlers());
  await pickProject();
  const input = await screen.findByLabelText('PM-1, 09/03/2026, giờ');
  expect(input).toHaveAttribute('step', '0.25');
  expect(screen.getByLabelText('PM-1, 12/03/2026, giờ')).toBeDisabled();
  fireEvent.change(input, { target: { value: '1.25' } });
  fireEvent.blur(input);
  await waitFor(() => expect(fake.calls).toContainEqual({ route: 'POST /me/time-entries', body: { projectId: 'p1', taskId: 't1', workDate: '2026-03-09', durationMinutes: 75, billable: false } }));
  expect(await screen.findByRole('link', { name: 'Xem yêu cầu duyệt' })).toHaveAttribute('href', '/approvals/approval1');
  expect(screen.queryByRole('button', { name: /^(Duyệt|Mở lại|Gửi duyệt tuần này)$/ })).not.toBeInTheDocument();
});

test('member sees rejection reason, approved marker, and cannot edit approved entries', async () => {
  setup('/timesheet', [], {
    ...memberHandlers(),
    'GET /projects/p1/timesheets/weeks/2026-03-09': () => ({
      ...sheet('rejected'), reviewNote: 'Thiếu thông tin',
      entries: [{ ...entry, userId: 'me', approval: { approvedAt: '', approvedBy: 'sm', approvedMinutes: 60 } }],
    }),
  });
  await pickProject();
  expect(await screen.findByText(/Thiếu thông tin/)).toBeInTheDocument();
  expect(screen.getByText('Đã duyệt')).toBeInTheDocument();
  expect(screen.getByLabelText('PM-1, 09/03/2026, giờ')).toBeDisabled();
  expect(screen.getByLabelText('PM-1, 10/03/2026, giờ')).toBeEnabled();
});

test('week navigator moves by week, returns to this week, and totals stay visible', async () => {
  setup('/timesheet', [], {
    ...memberHandlers(),
    'GET /projects/p1/timesheets/weeks/2026-03-02': () => ({ ...sheet(), entries: [] }),
    'GET /projects/p1/timesheets/weeks/2026-03-09': () => ({ ...sheet(), entries: [{ ...entry, userId: 'me' }] }),
  });
  expect(screen.getByText('Chọn dự án để xem bảng công')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Tuần này' })).toBeDisabled();
  await pickProject();
  expect(await screen.findByRole('row', { name: /Tổng ngày 1g/ })).toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Tuần trước' }));
  expect(await screen.findByLabelText('PM-1, 02/03/2026, giờ')).toBeEnabled();
  userEvent.click(screen.getByRole('button', { name: 'Tuần này' }));
  expect(await screen.findByLabelText('PM-1, 09/03/2026, giờ')).toHaveValue(1);
});

test('invalid quarter hours are rejected', async () => {
  const handlers = memberHandlers();
  const fake = setup('/timesheet', [], handlers);
  await pickProject();
  const input = await screen.findByLabelText('PM-1, 09/03/2026, giờ');
  fireEvent.change(input, { target: { value: '0.1' } });
  fireEvent.blur(input);
  expect(await screen.findByRole('alert')).toHaveTextContent('bội số của 0,25');
  expect(fake.calls.some(call => call.route === 'POST /me/time-entries')).toBe(false);
});

test('submitted week prevents member edits', async () => {
  setup('/timesheet', [], { ...memberHandlers(), 'GET /projects/p1/timesheets/weeks/2026-03-09': () => sheet('submitted') });
  await pickProject();
  expect(await screen.findByLabelText('PM-1, 09/03/2026, giờ')).toBeDisabled();
});

test.each(['draft', 'approved'])('PM confirms %s timesheet with either approved-entry option', async status => {
  const fake = setup('/projects/p1/time', [], {
    'GET /projects/p1': () => ({ ...project, myRole: 'manager', managerId: 'me' }),
    'GET /projects/p1/members': () => ({ items: [member] }),
    'GET /projects/p1/timesheets/weeks/2026-03-09': () => sheet(status),
    'POST /projects/p1/timesheets/2026-03-09/submit': () => sheet('submitted'),
  });
  const label = status === 'draft' ? 'Gửi duyệt bảng công' : 'Gửi lại bảng công';
  const button = await screen.findByRole('button', { name: label });
  // The toolbar is a layout container without an accessible role.
  // eslint-disable-next-line testing-library/no-node-access
  expect(button.closest('.pm-tab-head__actions')).toContainElement(screen.getByRole('button', { name: 'Xuất file' }));
  userEvent.click(button);
  let dialog = screen.getByRole('dialog', { name: label });
  const checkbox = within(dialog).getByLabelText('Bao gồm bản ghi đã duyệt');
  expect(checkbox).not.toBeChecked();
  userEvent.click(checkbox);
  userEvent.click(within(dialog).getByRole('button', { name: 'Hủy' }));
  expect(fake.calls.some(call => call.route === 'POST /projects/p1/timesheets/2026-03-09/submit')).toBe(false);
  userEvent.click(button);
  dialog = screen.getByRole('dialog', { name: label });
  expect(within(dialog).getByLabelText('Bao gồm bản ghi đã duyệt')).not.toBeChecked();
  if (status === 'approved') userEvent.click(within(dialog).getByLabelText('Bao gồm bản ghi đã duyệt'));
  userEvent.click(within(dialog).getByRole('button', { name: 'Gửi duyệt' }));
  await waitFor(() => expect(fake.calls).toContainEqual({ route: 'POST /projects/p1/timesheets/2026-03-09/submit', body: { includeApproved: status === 'approved' } }));
});

test.each([
  ['member', 'active', 'draft'],
  ['manager', 'completed', 'draft'],
  ['manager', 'active', 'submitted'],
])('hides submit for role %s, project %s, sheet %s', async (myRole, projectStatus, sheetStatus) => {
  setup('/projects/p1/time', [], {
    'GET /projects/p1': () => ({ ...project, myRole, status: projectStatus }),
    'GET /projects/p1/members': () => ({ items: [member] }),
    'GET /projects/p1/timesheets/weeks/2026-03-09': () => sheet(sheetStatus),
  });
  await screen.findByRole('table', { name: 'Thời gian theo tuần' });
  expect(screen.queryByRole('button', { name: /Gửi.*bảng công/ })).not.toBeInTheDocument();
});

test('senior manager adjusts entry, sees budget warning and approval link', async () => {
  const fake = setup('/timesheet-review/ts1', ['timesheets:read-all', 'approvals:decide'], {
    'GET /timesheets/ts1': () => sheet('submitted'),
    'GET /timesheets/ts1/budget-impact': () => budget,
    'GET /projects/p1': () => project,
    'GET /projects/p1/members': () => ({ items: [member] }),
    'GET /projects/p1/tasks*': () => ({ items: [task], pageInfo }),
    'GET /tasks/t1': () => task,
    'PATCH /timesheets/ts1/entries/e1': () => ({ entry, budgetImpact: budget }),
  });
  expect(await screen.findByText('Vượt ngân sách')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Xem yêu cầu duyệt' })).toHaveAttribute('href', '/approvals/approval1');
  userEvent.click(screen.getByRole('button', { name: 'Điều chỉnh' }));
  const hours = screen.getByLabelText('Giờ');
  fireEvent.change(hours, { target: { value: '1.5' } });
  userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(fake.calls).toContainEqual({ route: 'PATCH /timesheets/ts1/entries/e1', body: { taskId: 't1', workDate: '2026-03-09', durationMinutes: 90, note: '', billable: false } }));
  expect(screen.queryByRole('button', { name: /^(Duyệt|Từ chối|Mở lại)$/ })).not.toBeInTheDocument();
  await waitFor(() => expect(fake.calls.filter(call => call.route === 'GET /timesheets/ts1/budget-impact').length).toBeGreaterThan(1));
});

test.each(['add', 'adjust'])('senior manager cannot submit %s twice while pending', async mode => {
  let finish!: (value: unknown) => void;
  const pending = new Promise(resolve => { finish = resolve; });
  const route = mode === 'add' ? 'POST /timesheets/ts1/entries' : 'PATCH /timesheets/ts1/entries/e1';
  const fake = setup('/timesheet-review/ts1', ['timesheets:read-all', 'approvals:decide'], {
    'GET /timesheets/ts1': () => sheet('submitted'),
    'GET /timesheets/ts1/budget-impact': () => budget,
    'GET /projects/p1': () => project,
    'GET /projects/p1/members': () => ({ items: [member] }),
    'GET /projects/p1/tasks*': () => ({ items: [task], pageInfo }),
    'GET /tasks/t1': () => task,
    [route]: () => pending,
  });
  await screen.findByText('Vượt ngân sách');
  userEvent.click(screen.getByRole('button', { name: mode === 'add' ? 'Thêm bản ghi' : 'Điều chỉnh' }));
  if (mode === 'add') {
    userEvent.selectOptions(await screen.findByLabelText('Công việc'), 't1');
    userEvent.selectOptions(screen.getByLabelText('Ngày'), '2026-03-09');
    fireEvent.change(screen.getByLabelText('Giờ'), { target: { value: '1' } });
  }
  const button = screen.getByRole('button', { name: 'Lưu' });
  const form = screen.getByText('', { selector: 'form:has(button[type=submit])' }) as HTMLFormElement;
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(button).toBeDisabled();
  expect(fake.calls.filter(call => call.route === route)).toHaveLength(1);
  await act(async () => { finish({ entry, budgetImpact: budget }); await pending; });
});

test('PM cannot submit the same week twice while pending', async () => {
  let finish!: (value: unknown) => void;
  const pending = new Promise(resolve => { finish = resolve; });
  const route = 'POST /projects/p1/timesheets/2026-03-09/submit';
  const fake = setup('/projects/p1/time', [], {
    'GET /projects/p1': () => ({ ...project, myRole: 'manager', managerId: 'me' }),
    'GET /projects/p1/members': () => ({ items: [member] }),
    'GET /projects/p1/timesheets/weeks/2026-03-09': () => sheet(),
    [route]: () => pending,
  });
  const button = await screen.findByRole('button', { name: 'Gửi duyệt bảng công' });
  fireEvent.click(button);
  const confirm = within(screen.getByRole('dialog')).getByRole('button', { name: 'Gửi duyệt' });
  fireEvent.click(confirm); fireEvent.click(confirm);
  expect(confirm).toBeDisabled();
  expect(fake.calls.filter(call => call.route === route)).toHaveLength(1);
  await act(async () => { finish(sheet('submitted')); await pending; });
});

test('member cannot submit the same entry twice while pending', async () => {
  let finish!: (value: unknown) => void;
  const pending = new Promise(resolve => { finish = resolve; });
  const fake = setup('/timesheet', [], { ...memberHandlers(), 'POST /me/time-entries': () => pending });
  await pickProject();
  const input = await screen.findByLabelText('PM-1, 09/03/2026, giờ');
  fireEvent.change(input, { target: { value: '1' } });
  fireEvent.blur(input); fireEvent.blur(input);
  expect(input).toBeDisabled();
  expect(fake.calls.filter(call => call.route === 'POST /me/time-entries')).toHaveLength(1);
  await act(async () => { finish(entry); await pending; });
});

test('review list requires read-all permission', async () => {
  setup('/timesheet-review', [], {});
  expect(await screen.findByText('Không có quyền truy cập')).toBeInTheDocument();
});

test('project and task pickers fetch later cursor pages on demand', async () => {
  const fake = setup('/timesheet', [], {
    ...memberHandlers(),
    'GET /projects?limit=100': () => ({ items: [], pageInfo: { ...pageInfo, hasNext: true, nextCursor: 'pnext' } }),
    'GET /projects?limit=100&cursor=pnext': () => ({ items: [project], pageInfo }),
    'GET /projects/p1/tasks?limit=100': () => ({ items: [], pageInfo: { ...pageInfo, hasNext: true, nextCursor: 'tnext' } }),
    'GET /projects/p1/tasks?limit=100&cursor=tnext': () => ({ items: [task], pageInfo }),
  });
  userEvent.click(await screen.findByRole('button', { name: 'Tải thêm dự án' }));
  await pickProject();
  userEvent.click(await screen.findByRole('button', { name: 'Tải thêm công việc' }));
  expect(await screen.findByLabelText('PM-1, 09/03/2026, giờ')).toBeInTheDocument();
  expect(fake.calls.some(call => call.route.endsWith('cursor=tnext'))).toBe(true);
});

test.each([
  ['submitted', 'Chờ duyệt', 'Dự án đang chờ duyệt'],
  ['completed', 'Hoàn tất', 'Dự án đã hoàn tất'],
])('lists a %s project read-only with the lock banner and hides archived ones', async (status, label, banner) => {
  setup('/timesheet', [], {
    ...memberHandlers(),
    'GET /projects?limit=100*': () => ({
      items: [{ ...project, status }, { ...project, id: 'p2', key: 'OLD', status: 'archived' }],
      pageInfo,
    }),
  });
  userEvent.click(await screen.findByRole('combobox', { name: 'Dự án' }));
  const option = await screen.findByRole('option', { name: /PM · Dự án A \(.*\)/ });
  expect(screen.queryByRole('option', { name: /OLD/ })).not.toBeInTheDocument();
  userEvent.click(option);
  expect(await screen.findByText(banner)).toBeInTheDocument();
  expect(await screen.findByLabelText('PM-1, 10/03/2026, giờ')).toBeDisabled();
  expect(screen.queryByText('Chỉ thành viên dự án được ghi giờ của mình.')).not.toBeInTheDocument();
});

test('a PROJECT_LOCKED write disables the inputs and shows the banner', async () => {
  setup('/timesheet', [], {
    ...memberHandlers(),
    'POST /me/time-entries': () => {
      throw new ApiError({ status: 409, code: 'PROJECT_LOCKED' });
    },
    'GET /projects/p1': () => ({ ...project, status: 'submitted' }),
  });
  await pickProject();
  const input = await screen.findByLabelText('PM-1, 10/03/2026, giờ');
  fireEvent.change(input, { target: { value: '1' } });
  fireEvent.blur(input);
  expect(await screen.findByText('Dự án đang chờ duyệt')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText('PM-1, 10/03/2026, giờ')).toBeDisabled());
});

test('project week totals include former members and omit deleted time', async () => {
  setup('/projects/p1/time', [], {
    'GET /projects/p1': () => project,
    'GET /projects/p1/members': () => ({ items: [member] }),
    'GET /projects/p1/timesheets/weeks/2026-03-09': () => ({
      ...sheet(),
      entries: [entry, { ...entry, userId: 'former', durationMinutes: 30 }, { ...entry, deletedAt: '2026-03-10' }],
    }),
  });
  const table = await screen.findByRole('table', { name: 'Thời gian theo tuần' });
  expect(within(table).getAllByText(() => true, { selector: 'tbody tr' })).toHaveLength(2);
  expect(within(table).getAllByText('', { selector: 'tbody td:empty' })).toHaveLength(12);
  expect(within(table).getAllByText('', { selector: 'tfoot td:empty' })).toHaveLength(6);
  expect(within(table).getAllByText(() => true, { selector: 'tfoot td' })[0]).toHaveTextContent('1g 30p');
  expect(within(table).getByText('1g 30p', { selector: 'tfoot td:last-child' })).toHaveTextContent('1g 30p');
});
