import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Outlet, Route, Routes } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { ToastProvider } from '../../components/kit/Overlays';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { accountRoutes } from './routes';

const me = {
  userId: 'u1', username: 'alice', email: 'alice@dtx.vn', enabled: true, emailVerified: true,
  profile: { userId: 'u1', phoneNumber: '0901', createdAt: '', updatedAt: '' },
};

function setup(path: string, permissions: string[], handlers: Parameters<typeof fakeApi>[0] = {}) {
  const fake = fakeApi({ 'GET /me': () => me, ...handlers });
  render(renderWithAccess(<ToastProvider><Routes>{accountRoutes}</Routes></ToastProvider>, { permissions, api: fake.api, path }).element);
  return fake;
}

it('shows role and permissions grouped by area, with the key as fallback label', () => {
  setup('/app', ['users:read', 'projects:create', 'new:thing']);
  expect(screen.getByRole('heading', { name: 'Quyền của tôi' })).toBeInTheDocument();
  expect(screen.getByText('Tester')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Dự án' })).getByText('Tạo dự án')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Người dùng và phân quyền' })).getByText('Xem người dùng')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Khác' })).getByText('new:thing')).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Nhật ký hoạt động' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('saves only changed profile fields and shows a toast', async () => {
  const fake = setup('/me/profile', [], {
    'PATCH /me': () => ({ ...me.profile, phoneNumber: '0902' }),
  });
  const phone = await screen.findByLabelText('Số điện thoại');
  expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
  userEvent.clear(phone);
  userEvent.type(phone, '0902');
  userEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  expect(await screen.findByText('Đã lưu hồ sơ.')).toBeInTheDocument();
  expect(fake.calls).toContainEqual({ route: 'PATCH /me', body: { phoneNumber: '0902' } });
});

it('saves trimmed names and keeps them in the shell across a later save', async () => {
  const shell = jest.fn();
  const fake = fakeApi({
    'GET /me': () => ({ ...me, firstName: 'Alice', lastName: 'Tran' }),
    'PATCH /me': () => me.profile,
  });
  const routes = <Routes><Route element={<Outlet context={shell} />}>{accountRoutes}</Route></Routes>;
  render(renderWithAccess(<ToastProvider>{routes}</ToastProvider>, { permissions: [], api: fake.api, path: '/me/profile' }).element);
  const first = await screen.findByLabelText('Tên');
  userEvent.clear(first);
  expect(screen.getByText('Không được để trống.')).toBeInTheDocument();
  userEvent.type(first, '  Alicia ');
  userEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  await waitFor(() => expect(shell).toHaveBeenLastCalledWith(expect.objectContaining({ firstName: 'Alicia', lastName: 'Tran' })));
  expect(fake.calls).toContainEqual({ route: 'PATCH /me', body: { firstName: 'Alicia' } });
  expect(first).toHaveValue('Alicia');
  userEvent.type(screen.getByLabelText('Số điện thoại'), '9');
  userEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  await waitFor(() => expect(shell).toHaveBeenCalledTimes(2));
  expect(shell).toHaveBeenLastCalledWith(expect.objectContaining({ firstName: 'Alicia', lastName: 'Tran' }));
});

it('validates inline, cancels, and maps API errors', async () => {
  const fake = setup('/me/profile', [], {
    'PATCH /me': () => { throw new ApiError({ status: 400, code: 'INVALID_PROFILE' }); },
  });
  const phone = await screen.findByLabelText('Số điện thoại');
  userEvent.clear(phone);
  expect(screen.getByRole('alert')).toHaveTextContent('Chưa hỗ trợ xoá');
  userEvent.type(screen.getByLabelText('Ảnh đại diện (đường dẫn)'), 'ftp://x');
  expect(screen.getByText(/Đường dẫn ảnh không hợp lệ/)).toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  expect(fake.calls.some((c) => c.route === 'PATCH /me')).toBe(false);
  userEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
  expect(phone).toHaveValue('0901');
  userEvent.type(phone, '9');
  userEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Thông tin hồ sơ không hợp lệ'));
});
