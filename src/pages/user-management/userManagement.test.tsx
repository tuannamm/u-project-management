import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import type { Role } from '../../api/authorizationApi';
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
  const { element } = renderWithAccess(<><Routes>{userManagementRoutes}<Route path="*" element={null} /></Routes><Where /></>, { permissions, api: fake.api, path });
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
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    const fake = renderModule('/user-management/roles/editor', base, {
      'GET /roles/editor': () => role(),
      'GET /permissions': () => catalog,
      'GET /roles/editor/users?page=1&limit=10': () => noUsers,
      'DELETE /roles/editor': () => null,
    });
    userEvent.click(await screen.findByRole('button', { name: 'Xoá vai trò' }));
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
    expect(screen.queryByRole('button', { name: 'Lưu quyền' })).not.toBeInTheDocument();
  });

  it('maps a business error code to its message', async () => {
    const { ApiError } = await import('../../api/apiClient');
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    renderModule('/user-management/roles/editor', base, {
      'GET /roles/editor': () => role(),
      'GET /permissions': () => catalog,
      'GET /roles/editor/users?page=1&limit=10': () => noUsers,
      'DELETE /roles/editor': () => { throw new ApiError({ status: 409, code: 'ROLE_IN_USE' }); },
    });
    userEvent.click(await screen.findByRole('button', { name: 'Xoá vai trò' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Vai trò đang được gán cho người dùng');
  });
});
