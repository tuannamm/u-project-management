import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { fakeApi, renderWithAccess } from '../../testUtils';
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
  render(element); fireEvent.click(await screen.findByRole('button', { name: 'Phê duyệt' }));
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
  expect(Boolean(screen.queryByRole('button', { name: 'Phê duyệt' }))).toBe(allowed);
  expect(Boolean(screen.queryByRole('button', { name: 'Từ chối' }))).toBe(allowed);
});

it('shows the inbox and assigned requests without decide permission', async () => {
  const fake = fakeApi({ 'GET /approvals?limit=10': () => ({ items: [{ ...request, approvers: ['me'] }], pageInfo: { hasNext: false, nextCursor: null } }) });
  const { element } = renderWithAccess(<ApprovalsPage />, { permissions: [], api: fake.api, path: '/approvals' });
  render(element);
  expect(await screen.findByRole('link', { name: 'Review task' })).toHaveAttribute('href', '/approvals/a');
  expect(screen.getByRole('button', { name: 'Cần tôi duyệt' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: 'Tất cả' })).not.toBeInTheDocument();
});

it('renders requester and decision maker display names from the directory', async () => {
  const fake = fakeApi({
    'GET /approvals/a': () => ({ ...request, status: 'approved', decision: { by: 'reviewer', at: '2026-01-02T00:00:00Z', auto: false, note: 'Đồng ý' } }),
    'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }),
    'GET /directory/users?*': () => ({ items: [{ userId: 'u', displayName: 'Nguyễn An' }, { userId: 'reviewer', displayName: 'Trần Bình' }] }),
  });
  const { element } = renderWithAccess(<Routes><Route path="/approvals/:id" element={<ApprovalDetailPage />} /></Routes>, { permissions: [], api: fake.api, path: '/approvals/a' });
  render(element);
  expect(await screen.findByText('Người gửi: Nguyễn An')).toBeInTheDocument();
  expect(await screen.findByText(/Trần Bình.*Đồng ý/)).toBeInTheDocument();
});

it('labels system requesters and automatic decisions', async () => {
  const fake = fakeApi({
    'GET /approvals/a': () => ({ ...request, requestedBy: { type: 'system', id: 'system-id' }, status: 'approved', decision: { by: 'system-id', at: '2026-01-02T00:00:00Z', auto: true } }),
    'GET /tasks/t': () => ({ key: 'P-1', title: 'Task' }),
  });
  const { element } = renderWithAccess(<Routes><Route path="/approvals/:id" element={<ApprovalDetailPage />} /></Routes>, { permissions: [], api: fake.api, path: '/approvals/a' });
  render(element);
  expect(await screen.findByText('Người gửi: Hệ thống')).toBeInTheDocument();
  expect(screen.getByText(/Tự động duyệt/)).toBeInTheDocument();
  expect(fake.calls.some(call => call.route.startsWith('GET /directory/users'))).toBe(false);
});
