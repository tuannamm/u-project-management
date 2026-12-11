import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import type { CatalogType } from '../../api/typesApi';
import { ToastProvider } from '../../components/kit/Overlays';
import { navEntries } from '../../components/resource/MainNav';
import { TypeBadge } from '../../components/resource/TypeBadge';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { resourceRoutes } from '../resource/routes';
import { typeRoutes } from './routes';

jest.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ status: 'authenticated', user: { id: 'me' } }) }));

const type = (over: Partial<CatalogType> = {}): CatalogType => ({
  id: 'ty1', code: 'INT', name: 'Nội bộ', description: null, color: 'violet', icon: 'folder', active: true, version: 3, ...over,
});
const retired = type({ id: 'ty0', code: 'OLD', name: 'Cũ', active: false });

function renderAt(path: string, permissions: string[], handlers: Parameters<typeof fakeApi>[0]) {
  const fake = fakeApi({ 'GET /directory/users*': () => ({ items: [] }), ...handlers });
  const { element } = renderWithAccess(
    <ToastProvider>
      <Routes>
        {typeRoutes}
        {resourceRoutes}
      </Routes>
    </ToastProvider>,
    { permissions, api: fake.api, path },
  );
  render(element);
  return fake;
}

const page = { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null };
const project = (over = {}) => ({
  id: 'p1', key: 'PM', name: 'Dự án A', status: 'active', managerId: 'boss', managerName: 'Sếp', memberCount: 1,
  createdAt: '2026-03-01T00:00:00Z', version: 4, myRole: 'manager', type: retired, ...over,
});

describe('type admin pages', () => {
  it('are visible only with types:manage', () => {
    const paths = (permissions: string[]) => navEntries((p) => permissions.includes(p)).map((e) => e.to);
    expect(paths(['projects:manage-all', 'users:read'])).not.toContain('/project-types');
    expect(paths(['types:manage'])).toEqual(expect.arrayContaining(['/project-types', '/task-types']));

    const fake = renderAt('/task-types', ['projects:manage-all'], {});
    expect(screen.queryByRole('heading', { name: 'Loại công việc' })).not.toBeInTheDocument();
    expect(fake.calls).toHaveLength(0);
  });

  it('lists active first, keeps code immutable, sends version and reports a taken code', async () => {
    const fake = renderAt('/project-types', ['types:manage'], {
      'GET /project-types': () => ({ items: [retired, type()] }),
      'PATCH /project-types/ty1': () => type(),
      'POST /project-types': () => {
        throw new ApiError({ status: 409, code: 'TYPE_CODE_TAKEN' });
      },
      'POST /project-types/ty1/deactivate': () => type({ active: false }),
    });
    await screen.findByText('Nội bộ');
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent('Nội bộ');
    expect(rows[1]).toHaveTextContent('Ngừng dùng');
    expect(screen.queryByRole('button', { name: /Xóa/ })).not.toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Sửa Nội bộ' }));
    let dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('Mã *')).toBeDisabled();
    userEvent.click(within(dialog).getByRole('radio', { name: 'Đỏ' }));
    userEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(fake.calls.find((c) => c.route === 'PATCH /project-types/ty1')?.body).toEqual({
      name: 'Nội bộ', description: '', color: 'err', icon: 'folder', version: 3,
    });

    userEvent.click(screen.getByRole('button', { name: 'Thêm loại' }));
    dialog = screen.getByRole('dialog');
    userEvent.type(within(dialog).getByLabelText('Mã *'), 'int');
    userEvent.type(within(dialog).getByLabelText('Tên *'), 'Khác');
    userEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Mã loại đã tồn tại.')).toBeInTheDocument();
    userEvent.click(within(dialog).getByRole('button', { name: 'Đóng' }));

    userEvent.click(await screen.findByRole('button', { name: 'Ngừng dùng Nội bộ' }));
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ngừng dùng' }));
    await waitFor(() =>
      expect(fake.calls).toContainEqual({ route: 'POST /project-types/ty1/deactivate', body: { version: 3 } }),
    );
  });
});

describe('type on projects and tasks', () => {
  it('renders badge with icon and text, and "Chưa phân loại" for old data', () => {
    const { container, rerender } = render(<TypeBadge type={type()} />);
    expect(container).toHaveTextContent('Nội bộ');
    expect(container.querySelector('.dtx-tone-violet svg')).toBeInTheDocument();
    rerender(<TypeBadge type={null} />);
    expect(container).toHaveTextContent('Chưa phân loại');
  });

  it.each([
    ['/projects', 'GET /projects*', 'Lọc theo loại dự án', 'project'],
    ['/my-tasks', 'GET /me/tasks*', 'Lọc theo loại công việc', 'task'],
    ['/projects/p1/tasks', 'GET /projects/p1/tasks*', 'Lọc theo loại công việc', 'task'],
  ])('filters %s by typeId, including inactive types', async (path, list, label, kind) => {
    const fake = renderAt(path, [], {
      [`GET /${kind}-types`]: () => ({ items: [type(), retired] }),
      'GET /projects/p1': () => project(),
      'GET /projects/p1/members': () => ({ items: [] }),
      [list]: () => ({ items: [], pageInfo: page }),
    });
    userEvent.click(await screen.findByRole('combobox', { name: label }));
    userEvent.click(await screen.findByRole('option', { name: 'Cũ (ngừng dùng)' }));
    await waitFor(() => expect(fake.calls.some((c) => c.route.includes('typeId=ty0'))).toBe(true));
  });

  it.each([
    ['/projects/new', 'project', 'Tạo dự án', 'loại dự án', 'Loại dự án'],
    ['/projects/p1/tasks', 'task', 'Tạo công việc', 'loại công việc', 'Loại công việc'],
  ])('%s with no active %s type explains why and disables submit', async (path, kind, submit, noun, title) => {
    for (const admin of [false, true]) {
      renderAt(path, admin ? ['projects:create', 'types:manage'] : ['projects:create'], {
        [`GET /${kind}-types`]: () => ({ items: [retired] }),
        'GET /projects/p1': () => project(),
        'GET /projects/p1/members': () => ({ items: [] }),
        'GET /projects/p1/tasks*': () => ({ items: [], pageInfo: page }),
      });
      if (kind === 'task') userEvent.click((await screen.findAllByRole('button', { name: 'Thêm công việc' }))[0]);
      expect(await screen.findByText(new RegExp(`Chưa có ${noun} nào đang dùng`))).toBeInTheDocument();
      if (admin) {
        expect(screen.getByRole('link', { name: `Mở trang ${title}` })).toHaveAttribute('href', `/${kind}-types`);
        expect(screen.queryByText(/liên hệ quản trị viên/)).not.toBeInTheDocument();
      } else {
        expect(screen.getByText(/liên hệ quản trị viên/)).toBeInTheDocument();
        expect(screen.queryByRole('link', { name: `Mở trang ${title}` })).not.toBeInTheDocument();
      }
      // The form learns about the empty catalog in an effect, one tick after the message.
      await waitFor(() => expect(screen.getByRole('button', { name: submit })).toBeDisabled());
      cleanup();
    }
  });

  it('keeps submit enabled when an active type exists', async () => {
    renderAt('/projects/new', ['projects:create'], { 'GET /project-types': () => ({ items: [type()] }) });
    userEvent.click(screen.getByRole('combobox', { name: 'Loại dự án' }));
    expect(await screen.findByRole('option', { name: 'Nội bộ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo dự án' })).toBeEnabled();
  });

  it('edit keeps the current inactive type unless changed, and recovers from TYPE_INACTIVE', async () => {
    let reject = false;
    const fake = renderAt('/projects/p1/tasks', ['projects:manage-all'], {
      'GET /project-types': () => ({ items: [type(), type({ id: 'ty9', name: 'Tắt khác', active: false })] }),
      'GET /projects/p1': () => project(),
      'GET /projects/p1/members': () => ({ items: [] }),
      'GET /projects/p1/tasks*': () => ({ items: [], pageInfo: page }),
      'PATCH /projects/p1': () => {
        if (reject) throw new ApiError({ status: 422, code: 'TYPE_INACTIVE' });
        return project();
      },
    });
    const patches = () => fake.calls.filter((c) => c.route === 'PATCH /projects/p1').map((c) => c.body);
    // Dialog loads the catalog on a microtask, so clicks that (re)mount it stay inside act until it settles.
    const click = (element: Element) => act(async () => userEvent.click(element));
    const open = async () => {
      await click(await screen.findByRole('button', { name: 'Sửa dự án' }));
      return screen.getByRole('dialog', { name: 'Sửa thông tin dự án' });
    };

    let dialog = await open();
    const select = within(dialog).getByRole('combobox', { name: 'Loại dự án' });
    expect(select).toHaveTextContent('Cũ (ngừng dùng)');
    await click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(patches()).toHaveLength(1);
    expect(patches()[0]).not.toHaveProperty('typeId');

    reject = true;
    dialog = await open();
    userEvent.click(within(dialog).getByRole('combobox', { name: 'Loại dự án' }));
    expect(screen.queryByRole('option', { name: /Tắt khác/ })).not.toBeInTheDocument();
    userEvent.click(await within(dialog).findByRole('option', { name: 'Nội bộ' }));
    await click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await within(dialog).findByText(/đã ngừng dùng, hãy chọn loại khác/)).toBeInTheDocument();
    expect(patches()[1]).toHaveProperty('typeId', 'ty1');
    const reset = within(dialog).getByRole('combobox', { name: 'Loại dự án' });
    expect(reset).toHaveTextContent('Cũ (ngừng dùng)');
    // Danh mục được tải lại sau lỗi.
    userEvent.click(reset);
    expect(await within(dialog).findByRole('option', { name: 'Nội bộ' })).toBeInTheDocument();
    expect(fake.calls.filter((c) => c.route === 'GET /project-types')).toHaveLength(3);
  });
});
