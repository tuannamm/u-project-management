import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { ThemeProvider } from '../kit/ThemeProvider';
import { Avatar } from '../kit/Avatar';
import { NotificationsProvider } from '../../realtime/NotificationsProvider';
import { AppShell } from './AppShell';

const mockLogout = jest.fn().mockResolvedValue(undefined);
const mockGetToken = jest.fn().mockResolvedValue('test-token');

jest.mock('centrifuge', () => ({
  Centrifuge: class {
    on() {}
    newSubscription() { return { on() {}, subscribe() {} }; }
    connect() {}
    disconnect() {}
  },
}));

jest.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'authenticated',
    user: { id: 'u1', username: 'alice', name: 'Alice Fallback' },
    logout: mockLogout,
    getToken: mockGetToken,
  }),
}));

function renderShell(
  permissions: string[],
  {
    path = '/projects',
    unread = 0,
    me = {
      userId: 'u1',
      username: 'alice',
      firstName: 'Lan',
      lastName: 'Nguyễn',
      enabled: true,
      emailVerified: true,
      profile: null,
    },
  } = {},
) {
  const fake = fakeApi({
    'GET /me': () => me,
    'GET /notifications/unread-count': () => ({ count: unread }),
    'GET /notifications?limit=5': () => ({ items: [{ id: 'n1', title: 'Thông báo mới', body: 'Nội dung', readAt: null }], pageInfo: {} }),
  });
  const { element } = renderWithAccess(
    <ThemeProvider>
      <NotificationsProvider>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/projects" element={<h1>Trang dự án</h1>} />
          <Route path="/approvals" element={<h1>Trang phê duyệt</h1>} />
          <Route path="/activities" element={<h1>Trang hoạt động</h1>} />
          <Route path="/notifications" element={<h1>Trang thông báo</h1>} />
        </Route>
      </Routes>
      </NotificationsProvider>
    </ThemeProvider>,
    { permissions, api: fake.api, path },
  );
  render(element);
  return fake;
}

describe('AppShell', () => {
  beforeEach(() => {
    localStorage.clear();
    mockLogout.mockResolvedValue(undefined);
    mockGetToken.mockResolvedValue('test-token');
  });

  it('updates navigation labels when the language changes', async () => {
    renderShell([]);
    await screen.findByRole('button', { name: 'Tài khoản: Nguyễn Lan' });
    userEvent.click(screen.getByRole('button', { name: 'Ngôn ngữ' }));
    expect(await screen.findByRole('link', { name: 'Projects' })).toBeInTheDocument();
    // English name order is first name then last name.
    expect(screen.getByRole('button', { name: 'Account: Lan Nguyễn' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Language' }));
    expect(await screen.findByRole('link', { name: 'Dự án' })).toBeInTheDocument();
  });

  it('renders plain app title without company logo in sidebar and mobile drawer', async () => {
    renderShell(['activities:read-all']);
    await screen.findByRole('button', { name: 'Tài khoản: Nguyễn Lan' });
    const sidebar = screen.getByRole('complementary', { name: 'Thanh bên' });
    const brandLink = within(sidebar).getByRole('link', { name: 'Quản lý dự án' });
    expect(brandLink).toHaveAttribute('href', '/dashboard');
    expect(within(brandLink).queryAllByText(() => true, { selector: 'img' })).toHaveLength(0);
    expect(screen.queryByRole('img', { name: /DIGI-TEXX/i })).not.toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Mở menu điều hướng' }));
    const dialog = await screen.findByRole('dialog', { name: 'Menu điều hướng' });
    const drawerBrandLink = within(dialog).getByRole('link', { name: 'Quản lý dự án' });
    expect(drawerBrandLink).toHaveAttribute('href', '/dashboard');
    expect(within(drawerBrandLink).queryAllByText(() => true, { selector: 'img' })).toHaveLength(0);
  });

  it('renders skip-to-content link, breadcrumb, user name from /me, and logout', async () => {
    renderShell([]);
    expect(screen.getByRole('link', { name: 'Chuyển tới nội dung chính' })).toHaveAttribute('href', '#main-content');
    const crumbs = screen.getByRole('navigation', { name: 'Đường dẫn' });
    expect(within(crumbs).getByText('Dự án')).toBeInTheDocument();

    const userBtn = await screen.findByRole('button', { name: 'Tài khoản: Nguyễn Lan' });
    expect(userBtn.textContent).toBe('Nguyễn Lan');
    const decorativeAvatar = within(userBtn).getByText('', { selector: '.dtx-avatar' });
    expect(decorativeAvatar).toHaveAttribute('aria-hidden', 'true');
    expect(decorativeAvatar).toHaveAttribute('data-initials', 'NL');
    userEvent.click(userBtn);
    userEvent.click(screen.getByRole('menuitem', { name: 'Đăng xuất' }));
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it('keeps standalone Avatar accessible while exposing initials via data attribute', () => {
    render(<Avatar name="Nguyễn Lan" />);
    const img = screen.getByRole('img', { name: 'Nguyễn Lan' });
    expect(img).toHaveAttribute('data-initials', 'NL');
    expect(img.textContent).toBe('');
  });

  it('shows sidebar items gated by permission and always includes Phê duyệt', async () => {
    renderShell([]);
    await screen.findByRole('button', { name: 'Tài khoản: Nguyễn Lan' });
    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    expect(within(nav).getByRole('link', { name: 'Dự án' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Công việc của tôi' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Chấm công' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Phê duyệt' })).toHaveAttribute('href', '/approvals');
    expect(within(nav).queryByRole('link', { name: 'Duyệt chấm công' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Hoạt động' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Quản lý người dùng' })).not.toBeInTheDocument();
  });

  it('shows Hoạt động and Quản lý người dùng when permitted', async () => {
    renderShell(['activities:read-all', 'timesheets:read-all', 'roles:read']);
    await screen.findByRole('button', { name: 'Tài khoản: Nguyễn Lan' });
    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    expect(within(nav).getByRole('link', { name: 'Hoạt động' })).toHaveAttribute('href', '/activities');
    expect(within(nav).queryByRole('link', { name: 'Duyệt chấm công' })).not.toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Quản lý người dùng' })).toHaveAttribute('href', '/user-management');
  });

  it('shows Hoạt động when granted activities:read without activities:read-all', async () => {
    renderShell(['activities:read']);
    await screen.findByRole('button', { name: 'Tài khoản: Nguyễn Lan' });
    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    expect(within(nav).getByRole('link', { name: 'Hoạt động' })).toHaveAttribute('href', '/activities');
    expect(within(nav).queryByRole('link', { name: 'Duyệt chấm công' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Quản lý người dùng' })).not.toBeInTheDocument();
  });

  it('wires notification bell unread badge from GET /notifications/unread-count', async () => {
    renderShell([], { unread: 120 });
    await screen.findByRole('button', { name: 'Tài khoản: Nguyễn Lan' });
    const bell = await screen.findByRole('button', { name: 'Thông báo, 120 chưa đọc' });
    expect(within(bell).getByText('99+')).toBeInTheDocument();
    expect(bell).toHaveAttribute('aria-expanded', 'false');
    userEvent.click(bell);
    expect(bell).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByRole('button', { name: /Thông báo mới/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem tất cả' })).toHaveAttribute('href', '/notifications');
  });

  it('account menu links to profile and permissions, without a notification item', async () => {
    renderShell([]);
    userEvent.click(await screen.findByRole('button', { name: 'Tài khoản: Nguyễn Lan' }));
    expect(screen.getByRole('menuitem', { name: 'Thông tin cá nhân' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Quyền của tôi' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Thông báo' })).not.toBeInTheDocument();
  });

  it('opens and closes mobile drawer via button and Escape key', async () => {
    renderShell(['activities:read-all']);
    await screen.findByRole('button', { name: 'Tài khoản: Nguyễn Lan' });
    const menuBtn = screen.getByRole('button', { name: 'Mở menu điều hướng' });
    userEvent.click(menuBtn);
    const dialog = await screen.findByRole('dialog', { name: 'Menu điều hướng' });
    expect(within(dialog).getByRole('link', { name: 'Hoạt động' })).toBeInTheDocument();

    userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu điều hướng' })).not.toBeInTheDocument());
  });
});
