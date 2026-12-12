import { act, render, screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { ApiError } from '../api/apiClient';
import { errorMessage } from '../api/errorMessage';
import { ToastProvider } from '../components/kit/Overlays';
import { ApprovalsPage } from '../pages/approvals/ApprovalsPage';
import { accountRoutes } from '../pages/account/routes';
import { userManagementRoutes } from '../pages/user-management/routes';
import { fakeApi, renderWithAccess } from '../testUtils';
import i18n from './index';
import { formatPersonName } from './format';

jest.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));

const switchTo = (language: 'vi' | 'en') => act(async () => { await i18n.changeLanguage(language); });

afterEach(() => switchTo('vi'));

it('switches the approvals page (text and dates) between Vietnamese and English without reloading', async () => {
  const request = { id: 'a', approvers: ['me'], subject: { type: 'task', id: 't', label: 'Review' }, requestedBy: { type: 'user', id: 'u' }, status: 'pending', createdAt: '2026-12-31T12:00:00Z' };
  const fake = fakeApi({ 'GET /approvals?limit=10': () => ({ items: [request], pageInfo: { hasNext: false, nextCursor: null } }) });
  render(renderWithAccess(<ApprovalsPage />, { permissions: [], api: fake.api, path: '/approvals' }).element);
  expect(await screen.findByRole('heading', { name: 'Phê duyệt' })).toBeInTheDocument();
  expect(await screen.findByText('31/12/2026')).toBeInTheDocument();
  await switchTo('en');
  expect(screen.getByRole('heading', { name: 'Approvals' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Awaiting my approval' })).toBeInTheDocument();
  expect(screen.getByText('12/31/2026')).toBeInTheDocument();
});

it('switches the user list and role pages', async () => {
  const fake = fakeApi({ 'GET /users?offset=0&limit=10': () => ({ items: [], offset: 0, limit: 10 }), 'GET /roles': () => ({ items: [] }) });
  render(renderWithAccess(<ToastProvider><Routes>{userManagementRoutes}<Route path="*" element={null} /></Routes></ToastProvider>, { permissions: ['users:read', 'roles:read'], api: fake.api, path: '/user-management/users' }).element);
  expect(await screen.findByRole('heading', { name: 'Quản lý người dùng' })).toBeInTheDocument();
  await switchTo('en');
  expect(screen.getByRole('heading', { name: 'User management' })).toBeInTheDocument();
});

it('switches the account permissions page, including area and permission names', async () => {
  const fake = fakeApi({});
  render(renderWithAccess(<Routes>{accountRoutes}</Routes>, { permissions: ['projects:create', 'dlq:manage'], api: fake.api, path: '/app' }).element);
  expect(screen.getByRole('heading', { name: 'Quyền của tôi' })).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Dự án' })).getByText('Tạo dự án')).toBeInTheDocument();
  expect(screen.getByText('Quản lý hàng đợi lỗi')).toBeInTheDocument();
  await switchTo('en');
  expect(screen.getByRole('heading', { name: 'My permissions' })).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Projects' })).getByText('Create projects')).toBeInTheDocument();
  expect(screen.getByText('Manage dead letters')).toBeInTheDocument();
});

it('localizes API error codes and status fallbacks', async () => {
  const error = new ApiError({ status: 409, code: 'PROJECT_LOCKED' });
  expect(errorMessage(error)).toBe('Dự án đang chờ duyệt hoặc đã hoàn tất nên không thể chỉnh sửa.');
  await switchTo('en');
  expect(errorMessage(error)).toBe('The project is awaiting review or completed, so it cannot be edited.');
  expect(errorMessage(new ApiError({ status: 503 }))).toBe('Temporary error. Please try again.');
  expect(errorMessage(new ApiError({ status: 409, code: 'UNKNOWN' }))).toBe('The data already exists or is in use.');
});

it('orders person names by locale', async () => {
  const name = { firstName: 'Lan', lastName: 'Nguyễn' };
  expect(formatPersonName(name)).toBe('Nguyễn Lan');
  await switchTo('en');
  expect(formatPersonName(name)).toBe('Lan Nguyễn');
  expect(formatPersonName({ firstName: ' Lan ' })).toBe('Lan');
});
