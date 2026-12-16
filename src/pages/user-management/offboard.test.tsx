import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { ToastProvider } from '../../components/kit/Overlays';
import i18n from '../../i18n';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { userManagementRoutes } from './routes';

jest.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));

const activeUser = { userId: 'u1', username: 'alice', firstName: 'Alice', lastName: 'Nguyen', enabled: true, emailVerified: true };
const inactiveUser = { ...activeUser, userId: 'u2', username: 'bob', enabled: false };

const managedProjects = {
  items: [
    {
      projectId: 'p1',
      key: 'PRJ1',
      name: 'Alpha Project',
      members: [
        { userId: 'u1', name: 'Alice Nguyen', active: true },
        { userId: 'm1', name: 'Minh Tran', active: true },
        { userId: 'm2', name: 'Inactive Member', active: false },
      ],
    },
  ],
};

function setupUserPage(path: string, permissions: string[], handlers: Parameters<typeof fakeApi>[0] = {}) {
  const fake = fakeApi({
    'GET /users?offset=0&limit=10': () => ({ items: [activeUser, inactiveUser], offset: 0, limit: 10 }),
    'GET /users/u1': () => activeUser,
    'GET /users/u2': () => inactiveUser,
    'GET /users/u1/managed-projects': () => managedProjects,
    ...handlers,
  });
  const { element } = renderWithAccess(
    <ToastProvider>
      <Routes>
        {userManagementRoutes}
        <Route path="/workflows/:id" element={<div>Workflow detail route</div>} />
        <Route path="*" element={null} />
      </Routes>
    </ToastProvider>,
    { permissions, api: fake.api, path },
  );
  render(element);
  return fake;
}

describe('user offboarding action and dialog', () => {
  afterEach(async () => {
    await act(async () => {
      await i18n.changeLanguage('vi');
    });
  });

  it('shows Offboard only with workflows:manage on active users', async () => {
    const view1 = setupUserPage('/user-management/users/u1', ['users:read', 'users:write']);
    await screen.findByRole('heading', { name: 'alice' });
    expect(screen.queryByRole('button', { name: 'Cho nghỉ việc' })).not.toBeInTheDocument();
    expect(view1.calls.length).toBeGreaterThan(0);

    const view2 = setupUserPage('/user-management/users/u2', ['users:read', 'workflows:manage']);
    await screen.findByRole('heading', { name: 'bob' });
    expect(screen.queryByRole('button', { name: 'Cho nghỉ việc' })).not.toBeInTheDocument();
    expect(view2.calls.length).toBeGreaterThan(0);

    setupUserPage('/user-management/users/u1', ['users:read', 'workflows:manage']);
    expect(await screen.findByRole('button', { name: 'Cho nghỉ việc' })).toBeInTheDocument();
  });

  it('shows Offboard in the users table menu only for active users when workflows:manage is granted', async () => {
    setupUserPage('/user-management/users', ['users:read', 'workflows:manage']);
    await screen.findByText('alice');
    userEvent.click(screen.getByRole('button', { name: 'Thao tác cho alice' }));
    expect(await screen.findByRole('menuitem', { name: 'Cho nghỉ việc' })).toBeInTheDocument();
    userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Thao tác cho bob' })).not.toBeInTheDocument();
  });

  it('loads managed projects, validates required new PM, submits, and links to workflow detail', async () => {
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    const fake = setupUserPage('/user-management/users/u1', ['users:read', 'workflows:manage'], {
      'POST /workflows/offboarding': () => ({ id: 'wf-123' }),
    });

    userEvent.click(await screen.findByRole('button', { name: 'Offboard' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Login is disabled immediately/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Managed projects are transferred/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Open tasks assigned to this user are moved/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Pending approval requests submitted by this user are withdrawn/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/role is revoked/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/reverted automatically/i)).toBeInTheDocument();

    const picker = await within(dialog).findByRole('combobox', { name: /New PM for PRJ1 — Alpha Project/i });
    userEvent.click(within(dialog).getByRole('button', { name: 'Start offboarding' }));
    expect(await within(dialog).findByText('Please select a new project manager for every managed project.')).toBeInTheDocument();
    expect(fake.calls.some((c) => c.route === 'POST /workflows/offboarding')).toBe(false);

    userEvent.click(picker);
    expect(screen.queryByRole('option', { name: 'Inactive Member' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Alice Nguyen' })).not.toBeInTheDocument();
    userEvent.click(await screen.findByRole('option', { name: 'Minh Tran' }));

    userEvent.click(within(dialog).getByRole('button', { name: 'Start offboarding' }));
    await waitFor(() => {
      expect(fake.calls.find((c) => c.route === 'POST /workflows/offboarding')?.body).toEqual({
        userId: 'u1',
        newManagers: { p1: 'm1' },
      });
    });

    expect(await within(dialog).findByText(/Workflow wf-123 is now running/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'View workflow details' })).toHaveAttribute('href', '/workflows/wf-123');
  });

  it.each([
    { status: 422, code: 'VALIDATION_ERROR', detail: 'Selected user is not an active project member', expected: /Selected user is not an active project member/i },
    { status: 422, code: 'USER_NOT_ACTIVE', detail: 'User is not active', expected: /not active and cannot be offboarded/i },
    { status: 422, code: 'MANAGER_INACTIVE', detail: 'New PM is inactive', expected: /not an active user or active project member/i },
    { status: 422, code: 'LAST_ADMIN', detail: 'Cannot revoke last admin', expected: /last remaining administrator/i },
    { status: 409, code: 'WORKFLOW_ALREADY_ACTIVE', detail: 'Conflict', expected: /already exists/i },
  ])('displays HTTP $status ($code) errors clearly', async ({ status, code, detail, expected }) => {
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    setupUserPage('/user-management/users/u1', ['users:read', 'workflows:manage'], {
      'POST /workflows/offboarding': () => {
        throw new ApiError({ status, code, detail });
      },
    });

    userEvent.click(await screen.findByRole('button', { name: 'Offboard' }));
    const dialog = await screen.findByRole('dialog');
    const picker = await within(dialog).findByRole('combobox', { name: /New PM for PRJ1 — Alpha Project/i });
    userEvent.click(picker);
    userEvent.click(await screen.findByRole('option', { name: 'Minh Tran' }));
    userEvent.click(within(dialog).getByRole('button', { name: 'Start offboarding' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(expected);
  });
});
