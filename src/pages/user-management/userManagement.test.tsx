import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import type { Role } from '../../api/authorizationApi';
import { ToastProvider } from '../../components/kit/Overlays';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { userManagementRoutes } from './routes';

// UserDetailPage cần danh tính người đăng nhập (chặn tự đổi role của mình); module test không dựng Keycloak.
jest.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));

function Where() {
  const { pathname } = useLocation();
  return <output data-testid="where">{pathname}</output>;
}

const role = (over: Partial<Role> = {}): Role => ({
  key: 'editor', name: 'Biên tập viên', kind: 'custom', permissionKeys: ['users:read'], userCount: 0,
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...over,
});
const catalog = { items: [{ key: 'users:read' }, { key: 'users:write' }, { key: 'roles:read' }] };
const noUsers = { items: [], total: 0, page: 1, limit: 10 };

function renderModule(path: string, permissions: string[], handlers: Parameters<typeof fakeApi>[0] = {}) {
  const fake = fakeApi({ 'GET /users?offset=0&limit=10': () => ({ items: [], offset: 0, limit: 10 }), 'GET /roles': () => ({ items: [role()] }), 'GET /users/abc': () => ({ userId: 'abc', username: 'abc', enabled: true, emailVerified: true }), ...handlers });
  const { element } = renderWithAccess(<ToastProvider><Routes>{userManagementRoutes}<Route path="*" element={null} /></Routes><Where /></ToastProvider>, { permissions, api: fake.api, path });
  render(element);
  return fake;
}

describe('module routing and tabs', () => {
  it('redirects /user-management to the first allowed tab', async () => {
    renderModule('/user-management', ['roles:read']);
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/user-management/roles'));
    expect(screen.queryByRole('tab', { name: 'Người dùng' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Vai trò' })).toHaveAttribute('aria-selected', 'true');
  });

  it('hides the Roles tab without roles:read', async () => {
    renderModule('/user-management', ['users:read']);
    await screen.findByRole('tab', { name: 'Người dùng' });
    expect(screen.queryByRole('tab', { name: 'Vai trò' })).not.toBeInTheDocument();
  });

  it('shows 403 when neither tab is allowed', async () => {
    renderModule('/user-management/users', []);
    expect(await screen.findByText('Không có quyền truy cập')).toBeInTheDocument();
  });

  it('redirects legacy routes', async () => {
    renderModule('/users/abc', ['users:read']);
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/user-management/users/abc'));
  });

  it('labels the tab panel with the selected tab', async () => {
    renderModule('/user-management/roles', ['users:read', 'roles:read']);
    const roles = await screen.findByRole('tab', { name: 'Vai trò' });
    const panel = screen.getByRole('tabpanel', { name: 'Vai trò' });
    expect(roles).toHaveAttribute('aria-controls', panel.id);
  });

  it('moves between tabs with arrow keys, Home and End', async () => {
    renderModule('/user-management/users', ['users:read', 'roles:read']);
    const users = await screen.findByRole('tab', { name: 'Người dùng' });
    expect(users).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Vai trò' })).toHaveAttribute('tabindex', '-1');
    users.focus();
    userEvent.keyboard('{arrowright}');
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/user-management/roles'));
    expect(screen.getByRole('tab', { name: 'Vai trò' })).toHaveFocus();
    userEvent.keyboard('{home}');
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/user-management/users'));
    userEvent.keyboard('{end}');
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/user-management/roles'));
  });
});

describe('role detail', () => {
  const base = ['roles:read', 'roles:write', 'permissions:read'];

  it('saves only the diff: one add call and one remove call', async () => {
    const updated = role({ permissionKeys: ['users:write'] });
    const fake = renderModule('/user-management/roles/editor', base, {
      'GET /roles/editor': () => role(),
      'GET /permissions': () => catalog,
      'GET /roles/editor/users?page=1&limit=10': () => noUsers,
      'POST /roles/editor/permissions': () => role({ permissionKeys: ['users:read', 'users:write'] }),
      'POST /roles/editor/permissions/remove': () => updated,
    });
    await screen.findByText('Chưa có người dùng nào.');
    userEvent.click(await screen.findByRole('checkbox', { name: /users:write/ }));
    userEvent.click(screen.getByRole('checkbox', { name: /users:read/ }));
    expect(screen.getByText(/2 thay đổi chưa lưu/)).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Lưu quyền' }));
    expect(await screen.findByText('Đã lưu quyền.')).toBeInTheDocument();
    expect(fake.calls.filter((c) => c.route.startsWith('POST'))).toEqual([
      { route: 'POST /roles/editor/permissions', body: { permissionKeys: ['users:write'] } },
      { route: 'POST /roles/editor/permissions/remove', body: { permissionKeys: ['users:read'] } },
    ]);
    expect(screen.getByRole('checkbox', { name: /users:write/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /users:read/ })).not.toBeChecked();
  });

  it('cancel reverts unsaved changes', async () => {
    renderModule('/user-management/roles/editor', base, {
      'GET /roles/editor': () => role(),
      'GET /permissions': () => catalog,
      'GET /roles/editor/users?page=1&limit=10': () => noUsers,
    });
    await screen.findByText('Chưa có người dùng nào.');
    userEvent.click(await screen.findByRole('checkbox', { name: /roles:read/ }));
    expect(screen.getByText(/1 thay đổi chưa lưu/)).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(screen.getByRole('checkbox', { name: /roles:read/ })).not.toBeChecked();
    expect(screen.getByText('Chưa có thay đổi')).toBeInTheDocument();
  });

  it('shows admin as read-only "Toàn bộ quyền"', async () => {
    renderModule('/user-management/roles/admin', base, {
      'GET /roles/admin': () => role({ key: 'admin', name: 'Quản trị viên', kind: 'system', permissionKeys: [] }),
      'GET /permissions': () => catalog,
      'GET /roles/admin/users?page=1&limit=10': () => noUsers,
    });
    expect(await screen.findByText('Toàn bộ quyền')).toBeInTheDocument();
    await screen.findByText('Chưa có người dùng nào.');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lưu quyền' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xoá vai trò' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Tên hiển thị')).toBeDisabled();
  });

  it('disables delete while the role still has users', async () => {
    renderModule('/user-management/roles/editor', base, {
      'GET /roles/editor': () => role({ userCount: 2 }),
      'GET /permissions': () => catalog,
      'GET /roles/editor/users?page=1&limit=10': () => ({ items: [{ userId: 'u1', assignedAt: '2026-01-01T00:00:00Z', assignedBy: 'x' }], total: 2, page: 1, limit: 10 }),
    });
    expect(await screen.findByRole('button', { name: 'Xoá vai trò' })).toBeDisabled();
    expect(screen.getByText(/vẫn còn 2 người dùng/)).toBeInTheDocument();
    expect(await screen.findByText('u1')).toBeInTheDocument(); // không có users:read → chỉ hiện userId
  });

  it('allows delete for an empty custom role and returns to the list', async () => {
    const fake = renderModule('/user-management/roles/editor', base, {
      'GET /roles/editor': () => role(),
      'GET /permissions': () => catalog,
      'GET /roles/editor/users?page=1&limit=10': () => noUsers,
      'DELETE /roles/editor': () => null,
    });
    await screen.findByText('Chưa có người dùng nào.');
    userEvent.click(await screen.findByRole('button', { name: 'Xoá vai trò' }));
    expect(fake.calls.some((c) => c.route === 'DELETE /roles/editor')).toBe(false);
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xoá' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/user-management/roles'));
    expect(fake.calls.some((c) => c.route === 'DELETE /roles/editor')).toBe(true);
  });

  it('read-only users see disabled checkboxes and no save bar', async () => {
    renderModule('/user-management/roles/editor', ['roles:read', 'permissions:read'], {
      'GET /roles/editor': () => role(),
      'GET /permissions': () => catalog,
      'GET /roles/editor/users?page=1&limit=10': () => noUsers,
    });
    expect(await screen.findByRole('checkbox', { name: /users:read/ })).toBeDisabled();
    await screen.findByText('Chưa có người dùng nào.');
    expect(screen.queryByRole('button', { name: 'Lưu quyền' })).not.toBeInTheDocument();
  });

  it('maps a business error code to its message', async () => {
    const { ApiError } = await import('../../api/apiClient');
    renderModule('/user-management/roles/editor', base, {
      'GET /roles/editor': () => role(),
      'GET /permissions': () => catalog,
      'GET /roles/editor/users?page=1&limit=10': () => noUsers,
      'DELETE /roles/editor': () => { throw new ApiError({ status: 409, code: 'ROLE_IN_USE' }); },
    });
    await screen.findByText('Chưa có người dùng nào.');
    userEvent.click(await screen.findByRole('button', { name: 'Xoá vai trò' }));
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xoá' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Vai trò đang được gán cho người dùng');
  });
});

describe('user account actions', () => {
  const account = { userId: 'abc', username: 'abc', email: 'abc@dtx.vn', enabled: true, emailVerified: true };

  it('locks the account only after confirmation', async () => {
    const fake = renderModule('/user-management/users/abc', ['users:read', 'users:write'], {
      'GET /users/abc': () => account,
      'PATCH /users/abc/status': () => ({ ...account, enabled: false }),
    });
    userEvent.click(await screen.findByRole('button', { name: 'Vô hiệu hoá tài khoản' }));
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Không' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fake.calls.some((c) => c.route === 'PATCH /users/abc/status')).toBe(false);
    userEvent.click(screen.getByRole('button', { name: 'Vô hiệu hoá tài khoản' }));
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Vô hiệu hoá' }));
    expect(await screen.findByText('Đã vô hiệu hoá tài khoản.')).toBeInTheDocument();
    expect(fake.calls).toContainEqual({ route: 'PATCH /users/abc/status', body: { enabled: false } });
  });

  it('hides reset without permission', async () => {
    renderModule('/user-management/users/abc', ['users:read', 'users:write'], { 'GET /users/abc': () => account });
    await screen.findByRole('button', { name: 'Vô hiệu hoá tài khoản' });
    expect(screen.queryByRole('button', { name: 'Reset mật khẩu' })).not.toBeInTheDocument();
  });

  it('confirms reset, copies the password, and clears it on close', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const view = renderModule('/user-management/users/abc', ['users:read', 'users:reset-password'], {
      'GET /users/abc': () => account,
      'POST /users/abc/password-reset': () => ({ userId: 'abc', temporaryPassword: 'Secret123ABC', sessionsRevoked: true }),
    });
    userEvent.click(await screen.findByRole('button', { name: 'Reset mật khẩu' }));
    expect(view.calls.some((c) => c.route.startsWith('POST'))).toBe(false);
    expect(screen.getByRole('dialog')).toHaveTextContent('đăng xuất khỏi mọi phiên');
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reset mật khẩu' }));
    expect(await screen.findByText('Secret123ABC')).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Sao chép' }));
    expect(await screen.findByText('Đã sao chép.')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith('Secret123ABC');
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Đóng' }));
    expect(screen.queryByText('Secret123ABC')).not.toBeInTheDocument();
  });

  it('warns when existing sessions could not be signed out', async () => {
    renderModule('/user-management/users/abc', ['users:read', 'users:reset-password'], {
      'GET /users/abc': () => account,
      'POST /users/abc/password-reset': () => ({ userId: 'abc', temporaryPassword: 'Secret123ABC', sessionsRevoked: false }),
    });
    userEvent.click(await screen.findByRole('button', { name: 'Reset mật khẩu' }));
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reset mật khẩu' }));
    expect(await screen.findByText(/Không thể đăng xuất các phiên hiện có/)).toBeInTheDocument();
    expect(screen.getByText('Secret123ABC')).toBeInTheDocument();
  });

  it('shows a reset error without exposing a password', async () => {
    const { ApiError } = await import('../../api/apiClient');
    renderModule('/user-management/users/abc', ['users:read', 'users:reset-password'], {
      'GET /users/abc': () => account,
      'POST /users/abc/password-reset': () => { throw new ApiError({ status: 403, code: 'FORBIDDEN' }); },
    });
    userEvent.click(await screen.findByRole('button', { name: 'Reset mật khẩu' }));
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reset mật khẩu' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Mật khẩu tạm')).not.toBeInTheDocument();
  });

});

describe('create forms', () => {
  it('shows inline errors and does not call the API for an invalid user', async () => {
    const fake = renderModule('/user-management/users/new', ['users:read', 'users:write']);
    userEvent.type(await screen.findByLabelText('Email'), 'sai');
    userEvent.click(screen.getByRole('button', { name: 'Tạo' }));
    expect(screen.getByText('Nhập tên đăng nhập.')).toBeInTheDocument();
    expect(screen.getByText('Email không đúng định dạng.')).toBeInTheDocument();
    expect(fake.calls.some((c) => c.route.startsWith('POST'))).toBe(false);
  });

  it('shows the temporary password after creating a user', async () => {
    renderModule('/user-management/users/new', ['users:read', 'users:write'], {
      'POST /users': () => ({ userId: 'abc', temporaryPassword: 'NewSecret123' }),
    });
    userEvent.type(await screen.findByLabelText('Tên đăng nhập'), 'abc');
    userEvent.type(screen.getByLabelText('Email'), 'abc@dtx.vn');
    userEvent.click(screen.getByRole('button', { name: 'Tạo' }));
    expect(await screen.findByText('NewSecret123')).toBeInTheDocument();
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Đóng' }));
    expect(screen.queryByText('NewSecret123')).not.toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/user-management/users/abc');
  });

  it('goes to the created account when only the initial password failed', async () => {
    const { ApiError } = await import('../../api/apiClient');
    renderModule('/user-management/users/new', ['users:read', 'users:write'], {
      'POST /users': () => { throw new ApiError({ status: 502, code: 'ACCOUNT_CREATED_PASSWORD_FAILED', details: { userId: 'abc' } }); },
    });
    userEvent.type(await screen.findByLabelText('Tên đăng nhập'), 'abc');
    userEvent.type(screen.getByLabelText('Email'), 'abc@dtx.vn');
    userEvent.click(screen.getByRole('button', { name: 'Tạo' }));
    expect(await screen.findByText(/chưa đặt được mật khẩu/)).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/user-management/users/abc');
  });

  it('keeps typing focus in the create-role dialog and flags a duplicate key', async () => {
    const { ApiError } = await import('../../api/apiClient');
    renderModule('/user-management/roles', ['roles:read', 'roles:write'], {
      'POST /roles': () => { throw new ApiError({ status: 409, code: 'ROLE_CONFLICT' }); },
    });
    userEvent.click(await screen.findByRole('link', { name: 'Tạo vai trò' }));
    const key = await screen.findByLabelText('Mã vai trò');
    userEvent.type(key, 'editor');
    expect(key).toHaveValue('editor');
    expect(key).toHaveFocus();
    userEvent.type(screen.getByLabelText('Tên hiển thị'), 'Biên tập');
    userEvent.click(screen.getByRole('button', { name: 'Tạo vai trò' }));
    expect(await screen.findByText('Mã vai trò đã tồn tại.')).toBeInTheDocument();
  });
});

describe('user list activate/disable', () => {
  const rows = [
    { userId: 'abc', username: 'abc', enabled: true, emailVerified: true },
    { userId: 'me', username: 'myself', enabled: true, emailVerified: true },
    { userId: 'off', username: 'off', enabled: false, emailVerified: true },
  ];
  const list = () => ({ items: rows, offset: 0, limit: 10 });

  it('disables a user from the row menu only after confirmation', async () => {
    const fake = renderModule('/user-management/users', ['users:read', 'users:write'], {
      'GET /users?offset=0&limit=10': list,
      'PATCH /users/abc/status': () => null,
    });
    userEvent.click(await screen.findByRole('button', { name: 'Thao tác cho abc' }));
    userEvent.click(screen.getByRole('menuitem', { name: 'Vô hiệu hoá' }));
    expect(fake.calls.some((c) => c.route.startsWith('PATCH'))).toBe(false);
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Vô hiệu hoá' }));
    expect(await screen.findByText('Đã vô hiệu hoá tài khoản.')).toBeInTheDocument();
    expect(fake.calls).toContainEqual({ route: 'PATCH /users/abc/status', body: { enabled: false } });
    await waitFor(() => expect(fake.calls.filter((c) => c.route === 'GET /users?offset=0&limit=10')).toHaveLength(2));
  });

  it('offers activate for a disabled user and blocks acting on yourself', async () => {
    renderModule('/user-management/users', ['users:read', 'users:write'], { 'GET /users?offset=0&limit=10': list });
    userEvent.click(await screen.findByRole('button', { name: 'Thao tác cho off' }));
    expect(screen.getByRole('menuitem', { name: 'Kích hoạt' })).toBeEnabled();
    userEvent.click(screen.getByRole('button', { name: 'Thao tác cho myself' }));
    expect(screen.getByRole('menuitem', { name: /Vô hiệu hoá/ })).toBeDisabled();
  });

  it('filters by status and hides row actions without users:write', async () => {
    const fake = renderModule('/user-management/users', ['users:read'], {
      'GET /users?offset=0&limit=10': list,
      'GET /users?offset=0&limit=10&enabled=false': () => ({ items: [rows[2]], offset: 0, limit: 10 }),
    });
    await screen.findByRole('link', { name: 'abc' });
    expect(screen.queryByRole('button', { name: 'Thao tác cho abc' })).not.toBeInTheDocument();
    userEvent.click(screen.getByRole('combobox', { name: 'Lọc theo trạng thái' }));
    userEvent.click(screen.getByRole('option', { name: 'Đã vô hiệu hoá' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'abc' })).not.toBeInTheDocument());
    expect(await screen.findByRole('link', { name: 'off' })).toBeInTheDocument();
    expect(fake.calls.some((c) => c.route.endsWith('enabled=false'))).toBe(true);
  });
});
