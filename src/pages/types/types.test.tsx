import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Routes, useLocation } from 'react-router-dom';
import { breadcrumbsForPath } from '../../components/layout/breadcrumbs';
import i18n from '../../i18n';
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

function Location() { return <span data-testid="location">{useLocation().pathname}</span>; }

function renderAt(path: string, permissions: string[], handlers: Parameters<typeof fakeApi>[0]) {
  const utils = fakeApi({ 'GET /directory/users*': () => ({ items: [] }), ...handlers });
  const { element } = renderWithAccess(
    <ToastProvider>
      <Location />
      <Routes>
        {typeRoutes}
        {resourceRoutes}
      </Routes>
    </ToastProvider>,
    { permissions, api: utils.api, path },
  );
  render(element);
  return utils;
}

const page = { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null };
const project = (over = {}) => ({
  id: 'p1', key: 'PM', name: 'Dự án A', status: 'active', managerId: 'boss', managerName: 'Sếp', memberCount: 1,
  createdAt: '2026-03-01T00:00:00Z', version: 4, myRole: 'manager', type: retired, ...over,
});

describe('type admin pages', () => {
  const typed = (over: Partial<CatalogType>) => type({ schemaVersion: 1, ...over });
  const def = (key: string, label: string, order: number, extra = {}) => ({ key, label, type: 'text' as const, required: false, defaultValue: null, helpText: null, order, active: true, config: {}, options: [], ...extra });
  const taskHandlers = (state: { current: CatalogType }, failOn?: string) => ({
    'GET /task-types': () => ({ items: [state.current] }),
    'POST /task-types': (body: unknown) => { state.current = typed({ id: 'new1', code: (body as { code: string }).code, name: (body as { name: string }).name, version: 1, fields: [] }); return state.current; },
    'PATCH /task-types/new1': () => { state.current = { ...state.current, version: state.current.version + 1 }; return state.current; },
    'POST /task-types/new1/fields': (body: unknown) => {
      const input = body as { key: string; label: string };
      if (input.key === failOn) throw new ApiError({ status: 422, code: 'CUSTOM_FIELD_INVALID' });
      state.current = { ...state.current, version: state.current.version + 1, fields: [...(state.current.fields ?? []), def(input.key, input.label, state.current.fields?.length ?? 0, body as object)] };
      return state.current;
    },
  });
  const addField = async (label: string, key?: string) => {
    userEvent.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Thêm trường' })[0]);
    const form = await screen.findByRole('form', { name: 'Thêm trường' });
    userEvent.type(within(form).getByLabelText('Tên trường'), label);
    if (key) { userEvent.clear(within(form).getByLabelText('Mã trường')); userEvent.type(within(form).getByLabelText('Mã trường'), key); }
    return form;
  };
  const fillBasics = (dialog: HTMLElement) => {
    userEvent.type(within(dialog).getByLabelText('Mã *'), 'bug');
    userEvent.type(within(dialog).getByLabelText('Tên *'), 'Lỗi');
  };

  it('creates a task type with two fields (one select) in order: type, then fields', async () => {
    const state = { current: typed({}) };
    const utils = renderAt('/task-types', ['types:manage'], taskHandlers(state));
    userEvent.click(await screen.findByRole('button', { name: 'Thêm loại' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Chưa có trường nào/)).toBeInTheDocument();
    fillBasics(dialog);
    let form = await addField('Khách hàng');
    expect(within(form).getByLabelText('Mã trường')).toHaveValue('khach_hang'); // key suggested from label
    userEvent.click(within(form).getByRole('button', { name: 'Thêm vào loại' }));
    form = await addField('Mức độ', 'severity');
    userEvent.click(within(form).getByRole('combobox', { name: 'Kiểu trường' }));
    userEvent.click(await screen.findByRole('option', { name: /^Một lựa chọn/ }));
    userEvent.click(within(form).getByRole('button', { name: 'Thêm lựa chọn' }));
    userEvent.type(within(form).getByLabelText('Tên lựa chọn 1'), 'Cao');
    expect(within(form).getByLabelText('Giá trị lựa chọn 1')).toHaveValue('cao');
    userEvent.click(within(form).getByRole('button', { name: 'Thêm vào loại' }));
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const writes = utils.calls.filter((c) => !c.route.startsWith('GET')).map((c) => c.route);
    expect(writes).toEqual(['POST /task-types', 'POST /task-types/new1/fields', 'POST /task-types/new1/fields']);
    const posts = utils.calls.filter((c) => c.route === 'POST /task-types/new1/fields').map((c) => c.body);
    expect(posts[0]).toMatchObject({ key: 'khach_hang', label: 'Khách hàng', version: 1 });
    expect(posts[1]).toMatchObject({ key: 'severity', type: 'select', version: 2, options: [{ value: 'cao', label: 'Cao', active: true }] });
  });

  it('validates the type and the field inline before calling the API', async () => {
    const state = { current: typed({}) };
    const utils = renderAt('/task-types', ['types:manage'], taskHandlers(state));
    userEvent.click(await screen.findByRole('button', { name: 'Thêm loại' }));
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText(/Mã gồm 2–20 ký tự/)).toBeInTheDocument();
    expect(screen.getByText('Vui lòng nhập tên loại.')).toBeInTheDocument();
    const form = await addField('', 'Bad Key');
    userEvent.click(within(form).getByRole('button', { name: 'Thêm vào loại' }));
    expect(await within(form).findByText('Nhập tên trường.')).toBeInTheDocument();
    expect(within(form).getByText(/Dùng 2–40 chữ thường/)).toBeInTheDocument();
    expect(utils.calls.filter((c) => !c.route.startsWith('GET'))).toHaveLength(0);
  });

  it('keeps the drawer open in edit mode when a field fails after the type was created, then retries only the rest', async () => {
    const state = { current: typed({}) };
    let failOn: string | undefined = 'second';
    const handlers = taskHandlers(state);
    const utils = renderAt('/task-types', ['types:manage'], { ...handlers, 'POST /task-types/new1/fields': (body: unknown) => taskHandlers(state, failOn)['POST /task-types/new1/fields'](body) });
    userEvent.click(await screen.findByRole('button', { name: 'Thêm loại' }));
    fillBasics(screen.getByRole('dialog'));
    userEvent.click(within(await addField('One', 'first')).getByRole('button', { name: 'Thêm vào loại' }));
    userEvent.click(within(await addField('Two', 'second')).getByRole('button', { name: 'Thêm vào loại' }));
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Lưu' }));
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText(/Đã tạo loại “Lỗi” nhưng không lưu được “Two”/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Mã *')).toBeDisabled(); // now editing the created type
    expect(within(dialog).getByText(/1\. One/)).toHaveTextContent('1. One');
    expect(within(dialog).getByText(/second · .* · mới/)).toBeInTheDocument();
    failOn = undefined;
    userEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const writes = utils.calls.filter((c) => !c.route.startsWith('GET')).map((c) => `${c.route} ${(c.body as { key?: string }).key ?? ''}`.trim());
    // The type step already succeeded and is not replayed on retry.
    expect(writes).toEqual(['POST /task-types', 'POST /task-types/new1/fields first', 'POST /task-types/new1/fields second', 'POST /task-types/new1/fields second']);
  });

  it('blocks saving after a version conflict until the latest server values are reloaded', async () => {
    let current = typed({ fields: [def('first', 'First', 0)] });
    let conflict = true;
    const utils = renderAt('/task-types', ['types:manage'], {
      'GET /task-types': () => ({ items: [current] }),
      'PATCH /task-types/ty1': () => {
        if (conflict) {
          conflict = false;
          current = typed({ name: 'Của người khác', version: 9, fields: [def('first', 'First (server)', 0)] });
          throw new ApiError({ status: 409, code: 'CONCURRENT_UPDATE' });
        }
        return current;
      },
      'POST /task-types/ty1/fields': (body) => { current = { ...current, version: 10, fields: [...current.fields!, def((body as { key: string }).key, 'Mine', 1)] }; return current; },
    });
    userEvent.click(await screen.findByRole('button', { name: 'Sửa Nội bộ' }));
    userEvent.click(within(await addField('Mine')).getByRole('button', { name: 'Thêm vào loại' }));
    userEvent.type(screen.getByLabelText('Tên *'), ' (của tôi)');
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText(/vừa được người khác thay đổi/)).toBeInTheDocument();
    const save = within(screen.getByRole('dialog')).getByRole('button', { name: 'Lưu' });
    await waitFor(() => expect(save).toBeDisabled());
    expect(screen.getByLabelText('Tên *')).toHaveValue('Nội bộ (của tôi)'); // nothing silently replaced yet
    userEvent.click(screen.getByRole('button', { name: 'Tải lại bản mới nhất' }));
    await waitFor(() => expect(screen.getByLabelText('Tên *')).toHaveValue('Của người khác'));
    expect(screen.getByText(/1\. First \(server\)/)).toBeInTheDocument();
    expect(screen.getByText(/2\. Mine/)).toBeInTheDocument(); // new unsaved field survives
    expect(save).toBeEnabled();
    userEvent.click(save);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const writes = utils.calls.filter((c) => !c.route.startsWith('GET'));
    expect(writes.map((c) => c.route)).toEqual(['PATCH /task-types/ty1', 'POST /task-types/ty1/fields']); // no second PATCH of the stale form
    expect(writes[1].body).toMatchObject({ key: 'mine', version: 9 });
  });

  it('after a lost response on add field, retry does not re-add the field nor re-update the type', async () => {
    const state = { current: typed({}) };
    let lose = true;
    const handlers = taskHandlers(state);
    const utils = renderAt('/task-types', ['types:manage'], {
      ...handlers,
      'POST /task-types/new1/fields': (body: unknown) => {
        const result = handlers['POST /task-types/new1/fields'](body);
        if ((body as { key: string }).key === 'second' && lose) { lose = false; throw new ApiError({ status: 504, code: 'GATEWAY_TIMEOUT' }); }
        return result;
      },
    });
    userEvent.click(await screen.findByRole('button', { name: 'Thêm loại' }));
    fillBasics(screen.getByRole('dialog'));
    userEvent.click(within(await addField('One', 'first')).getByRole('button', { name: 'Thêm vào loại' }));
    userEvent.click(within(await addField('Two', 'second')).getByRole('button', { name: 'Thêm vào loại' }));
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Lưu' }));
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText(/không lưu được “Two”/)).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).queryByText(/mới/)).not.toBeInTheDocument()); // both rows now known as saved
    userEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const writes = utils.calls.filter((c) => !c.route.startsWith('GET')).map((c) => `${c.route} ${(c.body as { key?: string }).key ?? ''}`.trim());
    expect(writes).toEqual(['POST /task-types', 'POST /task-types/new1/fields first', 'POST /task-types/new1/fields second']);
  });

  it('edits a task type: adds a field, deactivates an existing one and reorders', async () => {
    const first = def('first', 'First', 0);
    const second = def('second', 'Second', 1);
    let current = typed({ fields: [first, second] });
    const utils = renderAt('/task-types', ['types:manage'], {
      'GET /task-types': () => ({ items: [current] }),
      'PATCH /task-types/ty1': () => { current = { ...current, version: 4 }; return current; },
      'POST /task-types/ty1/fields': (body) => { current = { ...current, version: 5, fields: [...current.fields!, def((body as { key: string }).key, 'Third', 2)] }; return current; },
      'PATCH /task-types/ty1/fields/first': () => { current = { ...current, version: 6, fields: current.fields!.map((f) => (f.key === 'first' ? { ...f, active: false } : f)) }; return current; },
      'POST /task-types/ty1/fields/reorder': () => current,
    });
    userEvent.click(await screen.findByRole('button', { name: 'Sửa Nội bộ' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Phiên bản biểu mẫu 1/)).toBeInTheDocument();
    expect(within(dialog).getByText(/chỉ áp dụng cho công việc được tạo sau đó/)).toBeInTheDocument();
    userEvent.click(within(dialog).getByRole('button', { name: 'Ngừng dùng trường First' }));
    userEvent.click(within(dialog).getByRole('button', { name: 'Đưa Second lên' }));
    userEvent.click(within(await addField('Third')).getByRole('button', { name: 'Thêm vào loại' }));
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const writes = utils.calls.filter((c) => !c.route.startsWith('GET'));
    expect(writes.map((c) => c.route)).toEqual(['PATCH /task-types/ty1', 'POST /task-types/ty1/fields', 'PATCH /task-types/ty1/fields/first', 'POST /task-types/ty1/fields/reorder']);
    expect(writes[1].body).toMatchObject({ key: 'third', version: 4 });
    expect(writes[2].body).toEqual({ label: 'First', required: false, defaultValue: null, helpText: null, active: false, config: {}, options: [], version: 5 });
    expect(writes[3].body).toEqual({ version: 6, keys: ['second', 'first', 'third'] });
  });

  it('asks before discarding unsaved changes on Cancel, close button and Esc, but not when clean', async () => {
    renderAt('/task-types', ['types:manage'], { 'GET /task-types': () => ({ items: [typed({ fields: [def('first', 'First', 0)] })] }) });
    userEvent.click(await screen.findByRole('button', { name: 'Sửa Nội bộ' }));
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Hủy' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); // clean: closes at once

    userEvent.click(screen.getByRole('button', { name: 'Sửa Nội bộ' }));
    userEvent.type(within(screen.getByRole('dialog')).getByLabelText('Tên *'), ' x');
    for (const close of [
      () => userEvent.click(within(screen.getByRole('dialog', { name: 'Sửa loại công việc' })).getByRole('button', { name: 'Hủy' })),
      () => userEvent.click(within(screen.getByRole('dialog', { name: 'Sửa loại công việc' })).getByRole('button', { name: 'Đóng' })),
      () => userEvent.keyboard('{esc}'),
    ]) {
      close();
      const confirm = await screen.findByRole('dialog', { name: 'Bỏ các thay đổi chưa lưu?' });
      userEvent.click(within(confirm).getByRole('button', { name: 'Không' })); // keep editing
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Bỏ các thay đổi chưa lưu?' })).not.toBeInTheDocument());
      expect(screen.getByRole('dialog', { name: 'Sửa loại công việc' })).toBeInTheDocument();
    }

    // Unsaved edit inside the field editor: Back asks, then returns to the type with its changes intact.
    userEvent.click(screen.getByRole('button', { name: 'Sửa trường First' }));
    const editor = screen.getByRole('form', { name: 'Sửa trường' });
    userEvent.type(within(editor).getByLabelText('Tên trường'), 'Z');
    userEvent.click(within(editor).getByRole('button', { name: 'Quay lại loại' }));
    userEvent.click(within(await screen.findByRole('dialog', { name: 'Bỏ các thay đổi chưa lưu?' })).getByRole('button', { name: 'Bỏ thay đổi' }));
    expect(await screen.findByLabelText('Tên *')).toHaveValue('Nội bộ x');
    expect(screen.getByText(/1\. First/)).toBeInTheDocument();

    userEvent.click(within(screen.getByRole('dialog', { name: 'Sửa loại công việc' })).getByRole('button', { name: 'Hủy' }));
    userEvent.click(within(await screen.findByRole('dialog', { name: 'Bỏ các thay đổi chưa lưu?' })).getByRole('button', { name: 'Bỏ thay đổi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('shows no fields section for project types', async () => {
    renderAt('/project-types', ['types:manage'], { 'GET /project-types': () => ({ items: [type()] }) });
    userEvent.click(await screen.findByRole('button', { name: 'Sửa Nội bộ' }));
    expect(screen.queryByRole('button', { name: 'Thêm trường' })).not.toBeInTheDocument();
    expect(screen.queryByText('Trường tùy chỉnh')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Quản lý trường/ })).not.toBeInTheDocument();
  });

  it('shows one settings navigation item only with types:manage', () => {
    const paths = (permissions: string[]) => navEntries((p) => permissions.includes(p)).map((e) => e.to);
    expect(paths(['projects:manage-all', 'users:read'])).not.toContain('/settings');
    expect(paths(['types:manage']).filter((path) => path.includes('types') || path === '/settings')).toEqual(['/settings']);
  });

  it.each(['/settings', '/settings/project-types', '/settings/task-types', '/project-types', '/task-types'])('denies %s without permission', (path) => {
    const utils = renderAt(path, ['projects:manage-all'], {});
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(utils.calls).toHaveLength(0);
  });

  it.each([['/settings', '/settings/project-types'], ['/project-types', '/settings/project-types'], ['/task-types', '/settings/task-types']])('redirects %s to %s', async (path, target) => {
    renderAt(path, ['types:manage'], {});
    expect(screen.getByTestId('location')).toHaveTextContent(target);
    expect(screen.getByRole('tab', { selected: true })).toHaveAttribute('href', target);
    await waitFor(() => undefined); // let the initial load settle inside act
  });

  it('navigates tabs with the keyboard and supplies settings breadcrumbs', async () => {
    renderAt('/settings/project-types', ['types:manage'], {});
    const projectTab = screen.getByRole('tab', { name: 'Loại dự án' });
    projectTab.focus();
    userEvent.keyboard('{ArrowRight}');
    expect(screen.getByTestId('location')).toHaveTextContent('/settings/task-types');
    expect(screen.getByRole('tab', { name: 'Loại công việc', selected: true })).toHaveFocus();
    expect(breadcrumbsForPath('/dead-letters')[1].label).toBe(i18n.t('dlq:title'));
    expect(breadcrumbsForPath('/dead-letters')[1].label).not.toBe(i18n.t('layout:s28'));
    expect(breadcrumbsForPath('/settings/task-types')).toEqual([
      { label: 'Cài đặt', to: '/settings' }, { label: 'Loại công việc' },
    ]);
    await waitFor(() => undefined); // let the initial load settle inside act
  });

  it('lists active first, keeps code immutable, sends version and reports a taken code', async () => {
    const utils = renderAt('/project-types', ['types:manage'], {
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
    expect(utils.calls.find((c) => c.route === 'PATCH /project-types/ty1')?.body).toEqual({
      name: 'Nội bộ', description: '', color: 'err', icon: 'folder', version: 3,
    });

    userEvent.click(screen.getByRole('button', { name: 'Thêm loại' }));
    dialog = screen.getByRole('dialog');
    userEvent.type(within(dialog).getByLabelText('Mã *'), 'int');
    userEvent.type(within(dialog).getByLabelText('Tên *'), 'Khác');
    userEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Mã loại đã tồn tại.')).toBeInTheDocument();
    userEvent.click(within(dialog).getByRole('button', { name: 'Hủy' }));
    userEvent.click(within(await screen.findByRole('dialog', { name: 'Bỏ các thay đổi chưa lưu?' })).getByRole('button', { name: 'Bỏ thay đổi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    userEvent.click(await screen.findByRole('button', { name: 'Ngừng dùng Nội bộ' }));
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ngừng dùng' }));
    await waitFor(() =>
      expect(utils.calls).toContainEqual({ route: 'POST /project-types/ty1/deactivate', body: { version: 3 } }),
    );
  });
});

describe('type on projects and tasks', () => {
  it('renders badge with icon and text, and "Chưa phân loại" for old data', () => {
    const { rerender } = render(<TypeBadge type={type()} />);
    const badge = screen.getByText('Nội bộ');
    expect(badge).toHaveClass('dtx-tone-violet');
    expect(badge).toContainHTML('<svg');
    rerender(<TypeBadge type={null} />);
    expect(screen.getByText('Chưa phân loại')).toBeInTheDocument();
  });

  it.each([
    ['/projects', 'GET /projects*', 'Lọc theo loại dự án', 'project'],
    ['/my-tasks', 'GET /me/tasks*', 'Lọc theo loại công việc', 'task'],
    ['/projects/p1/tasks', 'GET /projects/p1/tasks*', 'Lọc theo loại công việc', 'task'],
  ])('filters %s by typeId, including inactive types', async (path, list, label, kind) => {
    const utils = renderAt(path, [], {
      [`GET /${kind}-types`]: () => ({ items: [type(), retired] }),
      'GET /projects/p1': () => project(),
      'GET /projects/p1/members': () => ({ items: [] }),
      [list]: () => ({ items: [], pageInfo: page }),
    });
    if (path === '/projects/p1/tasks') userEvent.click(await screen.findByRole('button', { name: 'Bộ lọc' }));
    userEvent.click(await screen.findByRole('combobox', { name: label }));
    userEvent.click(await screen.findByRole('option', { name: 'Cũ (ngừng dùng)' }));
    await waitFor(() => expect(utils.calls.some((c) => c.route.includes('typeId=ty0'))).toBe(true));
  });

  it.each([
    ['/projects/new', 'project', 'Tạo dự án', 'loại dự án', 'Loại dự án', false],
    ['/projects/new', 'project', 'Tạo dự án', 'loại dự án', 'Loại dự án', true],
    ['/projects/p1/tasks', 'task', 'Tạo công việc', 'loại công việc', 'Loại công việc', false],
    ['/projects/p1/tasks', 'task', 'Tạo công việc', 'loại công việc', 'Loại công việc', true],
  ])('%s with no active %s type explains why and disables submit (admin: %s)', async (path, kind, submit, noun, title, admin) => {
    renderAt(path, admin ? ['projects:create', 'types:manage'] : ['projects:create'], {
      [`GET /${kind}-types`]: () => ({ items: [retired] }),
      'GET /projects/p1': () => project(),
      'GET /projects/p1/members': () => ({ items: [] }),
      'GET /projects/p1/tasks*': () => ({ items: [], pageInfo: page }),
    });
    if (kind === 'task') userEvent.click((await screen.findAllByRole('button', { name: 'Thêm công việc' }))[0]);
    expect(await screen.findByText(new RegExp(`Chưa có ${noun} nào đang dùng`))).toBeInTheDocument();
    const link = screen.queryByRole('link', { name: `Mở trang ${title}` });
    const contact = screen.queryByText(/liên hệ quản trị viên/);
    expect(link !== null).toBe(admin);
    expect(contact !== null).toBe(!admin);
    expect(link?.getAttribute('href') ?? `/${kind}-types`).toBe(`/${kind}-types`);
    // The form learns about the empty catalog in an effect, one tick after the message.
    await waitFor(() => expect(screen.getByRole('button', { name: submit })).toBeDisabled());
  });

  it('keeps submit enabled when an active type exists', async () => {
    renderAt('/projects/new', ['projects:create'], { 'GET /project-types': () => ({ items: [type()] }) });
    userEvent.click(screen.getByRole('combobox', { name: 'Loại dự án' }));
    expect(await screen.findByRole('option', { name: 'Nội bộ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo dự án' })).toBeEnabled();
  });

  it('edit keeps the current inactive type unless changed, and recovers from TYPE_INACTIVE', async () => {
    let reject = false;
    const utils = renderAt('/projects/p1/tasks', ['projects:manage-all'], {
      'GET /project-types': () => ({ items: [type(), type({ id: 'ty9', name: 'Tắt khác', active: false })] }),
      'GET /projects/p1': () => project(),
      'GET /projects/p1/members': () => ({ items: [] }),
      'GET /projects/p1/tasks*': () => ({ items: [], pageInfo: page }),
      'PATCH /projects/p1': () => {
        if (reject) throw new ApiError({ status: 422, code: 'TYPE_INACTIVE' });
        return project();
      },
    });
    const patches = () => utils.calls.filter((c) => c.route === 'PATCH /projects/p1').map((c) => c.body);
    // Dialog loads the catalog on a microtask, so clicks that (re)mount it stay inside act until it settles.
    const click = async (element: Element) => { userEvent.click(element); await waitFor(() => undefined); };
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
    expect(utils.calls.filter((c) => c.route === 'GET /project-types')).toHaveLength(3);
  });
});
