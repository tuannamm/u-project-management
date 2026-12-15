import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMemo, useState, type ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import { ApiError } from '../../../api/apiClient';
import type { ApprovalRequest } from '../../../api/approvalApi';
import { resourceApi } from '../../../api/resourceApi';
import type { Project, ProjectMember, Task } from '../../../api/resourceApi';
import { Breadcrumb } from '../../../components/kit/Breadcrumb';
import { BreadcrumbContext, type CrumbDef } from '../../../components/layout/breadcrumbs';
import i18n from '../../../i18n';
import { fakeApi, renderWithAccess } from '../../../testUtils';
import { resourceRoutes } from '../routes';
import { formatAllowedTypes, formatFileSize, isTaskOverdue } from './attachmentFormat';
import { parseTaskLabels, validateTaskForm } from './taskValidation';

let mockMe = 'dev1';
jest.mock('../../../auth/AuthProvider', () => ({
  useAuth: () => ({ status: 'authenticated', user: { id: mockMe }, logout: jest.fn() }),
}));

const makeProject = (over: Partial<Project> = {}): Project => ({
  id: 'p1',
  key: 'DXPM',
  name: 'Cổng quản lý dự án',
  type: null,
  status: 'active',
  managerId: 'boss',
  memberCount: 3,
  createdBy: 'boss',
  createdAt: '2026-04-01T00:00:00Z',
  updatedAt: '2026-04-01T00:00:00Z',
  version: 1,
  myRole: 'member',
  ...over,
});

const membersPayload: { items: ProjectMember[] } = {
  items: [
    { userId: 'boss', role: 'manager', addedBy: 'boss', addedAt: '2026-04-01T00:00:00Z' },
    { userId: 'dev1', role: 'member', addedBy: 'boss', addedAt: '2026-04-01T00:00:00Z' },
    { userId: 'bob', role: 'member', addedBy: 'boss', addedAt: '2026-04-01T00:00:00Z' },
  ],
};

const directoryPayload = () => ({
  items: [
    { userId: 'boss', username: 'boss', displayName: 'Nguyễn Minh' },
    { userId: 'dev1', username: 'dev1', displayName: 'Trần Anh' },
    { userId: 'bob', username: 'bob', displayName: 'Lê Bob' },
    { userId: 'newu', username: 'newu', displayName: 'Phạm Mới' },
  ],
  total: 4,
  page: 1,
  limit: 20,
});

const makeTask = (over: Partial<Task> = {}): Task => ({
  id: 't1',
  projectId: 'p1',
  projectKey: 'DXPM',
  number: 12,
  key: 'DXPM-12',
  title: 'Hoàn thiện màn chi tiết công việc',
  description: 'Chi tiết nghiệp vụ duyệt qua approval.',
  type: null,
  status: 'in_progress',
  priority: 'high',
  assigneeId: 'dev1',
  reporterId: 'boss',
  labels: ['frontend'],
  createdAt: '2026-04-02T00:00:00Z',
  updatedAt: '2026-04-03T00:00:00Z',
  version: 3,
  ...over,
});

function BreadcrumbHost({ children }: { children: ReactNode }) {
  const [crumbs, setCrumbs] = useState<CrumbDef[] | null>(null);
  const ctx = useMemo(() => ({ setCrumbs }), []);
  return (
    <BreadcrumbContext.Provider value={ctx}>
      {crumbs && <Breadcrumb items={crumbs.map((c) => ({ label: c.label, href: c.to }))} />}
      {children}
    </BreadcrumbContext.Provider>
  );
}

function renderTaskApp(path: string, permissions: string[], handlers: Parameters<typeof fakeApi>[0]) {
  const emptyComments = () => ({ items: [], pageInfo: { limit: 50, hasNext: false, nextCursor: null } });
  const fake = fakeApi({
    'GET /directory/users*': directoryPayload,
    'GET /tasks/t1/comments*': emptyComments,
    'GET /tasks/t2/comments*': emptyComments,
    ...handlers,
  });
  const { element } = renderWithAccess(
    <BreadcrumbHost>
      <Routes>
        {resourceRoutes}
        <Route path="*" element={null} />
      </Routes>
    </BreadcrumbHost>,
    { permissions, api: fake.api, path },
  );
  render(element);
  return fake;
}

beforeEach(() => {
  mockMe = 'dev1';
  localStorage.clear();
  localStorage.setItem('task-view:project:dev1', 'list');
  localStorage.setItem('task-view:project:boss', 'list');
  localStorage.setItem('task-view:my-tasks:dev1', 'list');
});

describe('taskValidation', () => {
  it('validates title, estimateMinutes, and label limits', () => {
    expect(parseTaskLabels(' ui , api , ')).toEqual(['ui', 'api']);
    expect(
      validateTaskForm({
        title: '   ',
        description: '',
        estimate: '12.5',
        labels: '1,2,3,4,5,6,7,8,9,10,11',
      }),
    ).toEqual({
      title: 'Vui lòng nhập tiêu đề công việc.',
      estimate: 'Ước lượng phải là số nguyên từ 1 đến 100.000 phút.',
      labels: 'Tối đa 10 nhãn cho mỗi công việc.',
    });
    expect(
      validateTaskForm({
        title: 'Tạo API',
        description: 'OK',
        estimate: '90',
        labels: 'backend',
      }),
    ).toEqual({});
  });
});

describe('resourceApi task queries', () => {
  it('uses cursor query without page param on listTasks and listMyTasks', async () => {
    const fake = fakeApi({
      'GET /projects/p1/tasks*': () => ({ items: [] }),
      'GET /me/tasks*': () => ({ items: [] }),
    });
    const r = resourceApi(fake.api);
    await r.listTasks('p1', { sort: 'number', order: 'desc', limit: 10, cursor: 'c1' });
    await r.listMyTasks({ status: 'in_progress', sort: 'createdAt', order: 'asc', limit: 10 });
    expect(fake.calls[0].route).toBe('GET /projects/p1/tasks?sort=number&order=desc&limit=10&cursor=c1');
    expect(fake.calls[1].route).toBe('GET /me/tasks?status=in_progress&sort=createdAt&order=asc&limit=10');
  });
});

describe('ProjectTasksTab & CreateTaskDialog', () => {
  it('uses the selected schema defaults and maps server field errors', async () => {
    const view = renderTaskApp('/projects/p1/tasks', [], {
      'GET /task-types': () => ({ items: [{ id: 'ty1', code: 'BUG', name: 'Bug', color: 'err', icon: 'alert', active: true, description: null, version: 2, schemaVersion: 3, fields: [{ key: 'severity', label: 'Severity', type: 'text', required: true, defaultValue: 'high', helpText: null, order: 0, active: true, config: {}, options: [] }] }] }),
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/tasks*': () => ({ items: [], pageInfo: { limit: 10, hasNext: false, hasPrev: false } }),
      'POST /projects/p1/tasks': () => { throw new ApiError({ status: 422, code: 'CUSTOM_FIELD_INVALID', details: { fields: [{ key: 'severity', rule: 'format' }] } }); },
    });
    await screen.findByRole('button', { name: 'Thêm công việc' });
    userEvent.click(screen.getByRole('button', { name: 'Thêm công việc' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm công việc' });
    userEvent.type(within(dialog).getByLabelText('Tiêu đề *'), 'Task');
    userEvent.click(within(dialog).getByRole('combobox', { name: 'Loại công việc' }));
    userEvent.click(await within(dialog).findByRole('option', { name: 'Bug' }));
    expect(within(dialog).getByLabelText('Severity *')).toHaveValue('high');
    userEvent.click(within(dialog).getByRole('button', { name: 'Tạo công việc' }));
    expect(await within(dialog).findByText('Hãy nhập giá trị hợp lệ.')).toBeInTheDocument();
    expect(view.calls.find((call) => call.route === 'POST /projects/p1/tasks')?.body).toMatchObject({ schemaVersion: 3, customFields: { severity: 'high' } });
  });

  it('uses cursor pagination (never sends page=) and creates task via dialog with idempotency retry/renew', async () => {
    let fail = true;
    const postKeys: Array<string | undefined> = [];
    const view = renderTaskApp('/projects/p1/tasks', [], {
      'GET /task-types': () => ({
        items: [{ id: 'ty1', code: 'BUG', name: 'Lỗi', color: 'err', icon: 'alert', active: true, description: null, version: 1 }],
      }),
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/tasks*': () => ({
        items: [makeTask()],
        pageInfo: { limit: 10, hasNext: true, hasPrev: false, nextCursor: 'task-c2', prevCursor: null },
      }),
    });
    const origPost = view.api.post;
    view.api.post = (async (path: string, body?: unknown, options?: { idempotencyKey?: string }) => {
      postKeys.push(options?.idempotencyKey);
      if (fail) throw new ApiError({ status: 0 });
      return origPost(path, body, options);
    }) as typeof view.api.post;

    expect(await screen.findByRole('link', { name: 'DXPM-12' })).toBeInTheDocument();
    const firstList = view.calls.find((c) => c.route.startsWith('GET /projects/p1/tasks'))?.route;
    expect(firstList).toContain('sort=number&order=desc&limit=10');
    expect(firstList).not.toContain('page=');

    userEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() =>
      expect(view.calls.some((c) => c.route.includes('cursor=task-c2'))).toBe(true),
    );

    userEvent.click(screen.getByRole('button', { name: 'Thêm công việc' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm công việc' });
    userEvent.click(within(dialog).getByRole('button', { name: 'Tạo công việc' }));
    expect(await within(dialog).findByText('Vui lòng nhập tiêu đề công việc.')).toBeInTheDocument();

    userEvent.type(within(dialog).getByLabelText('Tiêu đề *'), 'Việc mới từ dialog');
    // Loại là bắt buộc: chưa chọn thì không gửi.
    userEvent.click(within(dialog).getByRole('button', { name: 'Tạo công việc' }));
    expect(await within(dialog).findByText('Vui lòng chọn loại công việc.')).toBeInTheDocument();
    expect(postKeys).toHaveLength(0);
    userEvent.click(within(dialog).getByRole('combobox', { name: 'Loại công việc' }));
    userEvent.click(await within(dialog).findByRole('option', { name: 'Lỗi' }));
    userEvent.click(within(dialog).getByRole('button', { name: 'Tạo công việc' }));
    expect(await within(dialog).findByText(/Không kết nối|Có lỗi|tạm thời/)).toBeInTheDocument();

    fail = false;
    view.api.post = (async (_path: string, _body?: unknown, options?: { idempotencyKey?: string }) => {
      postKeys.push(options?.idempotencyKey);
      return makeTask({ id: 't2', number: 13, key: 'DXPM-13', title: 'Việc mới từ dialog' });
    }) as typeof view.api.post;
    userEvent.click(within(dialog).getByRole('button', { name: 'Tạo công việc' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Thêm công việc' })).not.toBeInTheDocument());
    expect(postKeys).toHaveLength(2);
    expect(postKeys[0]).toBeTruthy();
    expect(postKeys[1]).toBe(postKeys[0]);
  });
});

describe('MyTasksPage', () => {
  it('calls GET /me/tasks with cursor/sort params (no page=) and links to project', async () => {
    const view = renderTaskApp('/my-tasks', [], {
      'GET /me/tasks*': () => ({
        items: [{ ...makeTask(), projectName: 'Cổng quản lý dự án' }],
        pageInfo: { limit: 10, hasNext: true, hasPrev: false, nextCursor: 'my-c2', prevCursor: null },
      }),
    });

    expect(await screen.findByRole('link', { name: 'DXPM · Cổng quản lý dự án' })).toHaveAttribute(
      'href',
      '/projects/p1/tasks',
    );
    const firstCall = view.calls.find((c) => c.route.startsWith('GET /me/tasks'))?.route;
    expect(firstCall).toContain('sort=number&order=desc&limit=10');
    expect(firstCall).not.toContain('page=');

    userEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() =>
      expect(view.calls.some((c) => c.route.startsWith('GET /me/tasks') && c.route.includes('cursor=my-c2'))).toBe(true),
    );
  });
});

describe('TaskDetailPage', () => {
  const limits = { maxSizeBytes: 10, maxFilesPerOwner: 2, allowedMimeTypes: ['application/pdf'], inlineMimeTypes: ['application/pdf'] };
  it('uploads multipart fields and confirms before refreshing attachments', async () => {
    const sent: FormData[] = [];
    const original = window.XMLHttpRequest;
    class MockXhr {
      upload = { onprogress: null };
      status = 204;
      onload: (() => void) | null = null;
      onerror = null;
      onabort = null;
      open = jest.fn();
      send = (body: FormData) => { sent.push(body); this.onload?.(); };
    }
    window.XMLHttpRequest = MockXhr as unknown as typeof XMLHttpRequest;
    try {
      const view = renderTaskApp('/tasks/t1', [], {
        'GET /tasks/t1': () => makeTask(), 'GET /projects/p1': () => makeProject(),
        'GET /projects/p1/members': () => membersPayload, 'GET /tasks/t1/attachments': () => ({ items: [], limits }),
        'POST /tasks/t1/attachments': () => ({ fileId: 'fm-file', upload: { url: 'http://example.test', fields: { key: 'fm-key' } } }),
        'POST /tasks/t1/attachments/fm-file/confirm': () => ({}),
      });
      userEvent.upload(await screen.findByLabelText('Tải tệp lên'), new File(['abc'], 'fm-file.pdf', { type: 'application/pdf' }));
      await waitFor(() => expect(view.calls.filter((call) => call.route === 'GET /tasks/t1/attachments')).toHaveLength(2));
      expect(view.calls.some((call) => call.route === 'POST /tasks/t1/attachments/fm-file/confirm')).toBe(true);
      expect(Array.from(sent[0].keys())).toEqual(['key', 'file']);
    } finally { window.XMLHttpRequest = original; }
  });

  it('lists and deletes attachments after confirmation', async () => {
    const file = { fileId: 'fm-file', originalName: 'fm-file.pdf', mimeType: 'application/pdf', sizeBytes: 123, uploadedBy: 'dev1', createdAt: '2026-04-01T00:00:00Z' };
    let items = [file];
    let currentLimits = limits;
    const view = renderTaskApp('/tasks/t1', [], {
      'GET /tasks/t1': () => makeTask(),
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'GET /tasks/t1/attachments': () => ({ items, limits: currentLimits }),
      'DELETE /tasks/t1/attachments/fm-file': () => { items = []; currentLimits = { maxSizeBytes: 5, maxFilesPerOwner: 1, allowedMimeTypes: ['image/png'], inlineMimeTypes: [] }; return null; },
    });
    expect(await screen.findByText('fm-file.pdf')).toBeInTheDocument();
    expect(screen.getByText('123 B')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xem trước fm-file.pdf' })).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Xóa fm-file.pdf' }));
    let dialog = screen.getByRole('dialog', { name: 'Xóa tệp đính kèm' });
    userEvent.click(within(dialog).getByRole('button', { name: 'Hủy' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Xóa tệp đính kèm' })).not.toBeInTheDocument());
    expect(screen.getByText('fm-file.pdf')).toBeInTheDocument();
    expect(view.calls.some((call) => call.route === 'DELETE /tasks/t1/attachments/fm-file')).toBe(false);

    userEvent.click(screen.getByRole('button', { name: 'Xóa fm-file.pdf' }));
    dialog = screen.getByRole('dialog', { name: 'Xóa tệp đính kèm' });
    userEvent.click(within(dialog).getByRole('button', { name: 'Xóa tệp đính kèm' }));
    expect(await screen.findByText('Chưa có tệp đính kèm.')).toBeInTheDocument();
    expect(screen.getByLabelText('Tải tệp lên')).toHaveAttribute('accept', 'image/png');
    expect(screen.getByText('Tối đa 5 B mỗi tệp, 1 tệp')).toBeInTheDocument();
    expect(screen.getByText('Hỗ trợ: Hình ảnh')).toBeInTheDocument();
    expect(view.calls.some((call) => call.route === 'DELETE /tasks/t1/attachments/fm-file')).toBe(true);
  });

  it('uploads via button click and via drag-and-drop onto the drop zone', async () => {
    const original = window.XMLHttpRequest;
    class MockXhr {
      upload = { onprogress: null };
      status = 204;
      onload: (() => void) | null = null;
      onerror = null;
      onabort = null;
      open = jest.fn();
      send = () => { this.onload?.(); };
    }
    window.XMLHttpRequest = MockXhr as unknown as typeof XMLHttpRequest;
    try {
      const view = renderTaskApp('/tasks/t1', [], {
        'GET /tasks/t1': () => makeTask(),
        'GET /projects/p1': () => makeProject(),
        'GET /projects/p1/members': () => membersPayload,
        'GET /tasks/t1/attachments': () => ({ items: [], limits }),
        'POST /tasks/t1/attachments': () => ({ fileId: 'fm-file', upload: { url: 'http://example.test', fields: { key: 'fm-key' } } }),
        'POST /tasks/t1/attachments/fm-file/confirm': () => ({}),
      });
      const uploadButton = await screen.findByRole('button', { name: 'Tải tệp lên' });
      const fileInput = screen.getByLabelText('Tải tệp lên') as HTMLInputElement;
      const inputClick = jest.spyOn(fileInput, 'click');
      userEvent.click(uploadButton);
      expect(inputClick).toHaveBeenCalledTimes(1);

      const dropzone = screen.getByTestId('attachment-dropzone');
      const dropped = new File(['abc'], 'dropped.pdf', { type: 'application/pdf' });
      fireEvent.dragEnter(dropzone, { dataTransfer: { files: [dropped] } });
      expect(dropzone).toHaveClass('pm-dropzone--active');
      fireEvent.dragOver(dropzone, { dataTransfer: { files: [dropped] } });
      fireEvent.drop(dropzone, { dataTransfer: { files: [dropped] } });
      expect(dropzone).not.toHaveClass('pm-dropzone--active');
      await waitFor(() => expect(view.calls.filter((call) => call.route === 'POST /tasks/t1/attachments/fm-file/confirm')).toHaveLength(1));
    } finally {
      window.XMLHttpRequest = original;
    }
  });

  it('rejects oversized uploads and displays server errors', async () => {
    const view = renderTaskApp('/tasks/t1', [], {
      'GET /tasks/t1': () => makeTask(), 'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload, 'GET /tasks/t1/attachments': () => ({ items: [], limits }),
      'POST /tasks/t1/attachments': () => { throw new ApiError({ status: 409, code: 'FILE_OWNER_DELETED' }); },
    });
    const input = await screen.findByLabelText('Tải tệp lên');
    const large = new File(['x'], 'fm-large.pdf', { type: 'application/pdf' });
    Object.defineProperty(large, 'size', { value: 11 });
    userEvent.upload(input, large);
    expect(await screen.findByText('Chọn tệp có dung lượng từ 1 B đến 10 B.')).toBeInTheDocument();
    expect(view.calls.filter((call) => call.route === 'POST /tasks/t1/attachments')).toHaveLength(0);
    fireEvent.change(input, { target: { files: [new File(['x'], 'fm-file.png', { type: 'image/png' })] } });
    expect(await screen.findByText('Loại tệp này không được phép.')).toBeInTheDocument();
    expect(view.calls.filter((call) => call.route === 'POST /tasks/t1/attachments')).toHaveLength(0);
    fireEvent.change(input, { target: { files: [new File(['x'], 'fm-file.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByText('Công việc đã bị xóa; không thể tải thêm tệp đính kèm.')).toBeInTheDocument();
  });

  it('formats real attachment limits and friendly types in Vietnamese and English', async () => {
    const realLimits = {
      maxSizeBytes: 26_214_400,
      maxFilesPerOwner: 50,
      allowedMimeTypes: [
        'image/png',
        'image/jpeg',
        'image/gif',
        'image/webp',
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'text/plain',
        'text/csv',
        'application/zip',
        'application/x-zip-compressed',
      ],
      inlineMimeTypes: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'],
    };
    renderTaskApp('/tasks/t1', [], {
      'GET /tasks/t1': () => makeTask(),
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'GET /tasks/t1/attachments': () => ({ items: [], limits: realLimits }),
    });
    expect(await screen.findByText('Tối đa 25 MB mỗi tệp, 50 tệp')).toBeInTheDocument();
    expect(screen.getByText('Hỗ trợ: Hình ảnh, PDF, Word, Excel, PowerPoint, văn bản, CSV, ZIP')).toBeInTheDocument();

    expect(formatFileSize(26_214_400)).toBe('25 MB');
    expect(formatFileSize(1_536)).toBe('1.5 KB');
    expect(
      formatAllowedTypes(realLimits.allowedMimeTypes, (key) => i18n.t(`tasks:${key}`, { lng: 'en' })),
    ).toBe('Images, PDF, Word, Excel, PowerPoint, text, CSV, ZIP');
    expect(
      i18n.t('tasks:attachmentLimitsSummary', {
        lng: 'en',
        max: formatFileSize(realLimits.maxSizeBytes),
        count: realLimits.maxFilesPerOwner,
      }),
    ).toBe('Up to 25 MB per file, 50 files');
  });

  it('hides attachment upload and delete from users without permission', async () => {
    renderTaskApp('/tasks/t1', [], {
      'GET /tasks/t1': () => makeTask({ assigneeId: 'bob', reporterId: 'boss' }), 'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'GET /tasks/t1/attachments': () => ({ limits, items: [{ fileId: 'fm-file', originalName: 'fm-file.pdf', mimeType: 'application/pdf', sizeBytes: 1, uploadedBy: 'dev1', createdAt: '2026-04-01T00:00:00Z' }] }),
    });
    expect(await screen.findByText('fm-file.pdf')).toBeInTheDocument();
    expect(screen.getByText('1 B')).toBeInTheDocument();
    expect(screen.queryByLabelText('Tải tệp lên')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xóa fm-file.pdf' })).not.toBeInTheDocument();
  });

  it('hides custom fields section and schema version when task has no fields, and renders label/value pairs when fields exist', async () => {
    const emptyTask = makeTask({ schemaVersion: 1, fields: [], customFields: {} });
    const { unmount } = render(
      renderWithAccess(
        <BreadcrumbHost>
          <Routes>
            {resourceRoutes}
            <Route path="*" element={null} />
          </Routes>
        </BreadcrumbHost>,
        {
          permissions: [],
          api: fakeApi({
            'GET /directory/users*': directoryPayload,
            'GET /tasks/t1': () => emptyTask,
            'GET /projects/p1': () => makeProject(),
            'GET /projects/p1/members': () => membersPayload,
            'GET /tasks/t1/attachments': () => ({ items: [], limits }),
          }).api,
          path: '/tasks/t1',
        },
      ).element,
    );
    await screen.findByRole('heading', { name: emptyTask.title });
    expect(screen.queryByRole('heading', { name: 'Thông tin bổ sung' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Phiên bản biểu mẫu|Schema version/i)).not.toBeInTheDocument();
    unmount();

    const withFields = makeTask({
      schemaVersion: 3,
      fields: [
        {
          key: 'context',
          label: 'Bối cảnh',
          type: 'text',
          required: false,
          defaultValue: null,
          helpText: null,
          order: 0,
          active: true,
          config: {},
          options: [],
        },
        {
          key: 'score',
          label: 'Điểm đánh giá',
          type: 'number',
          required: false,
          defaultValue: null,
          helpText: null,
          order: 1,
          active: true,
          config: {},
          options: [],
        },
      ],
      customFields: { context: 'Theo dõi khách hàng', score: 9 },
    });
    renderTaskApp('/tasks/t1', [], {
      'GET /tasks/t1': () => withFields,
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'GET /tasks/t1/attachments': () => ({ items: [], limits }),
    });
    expect(await screen.findByRole('heading', { name: 'Thông tin bổ sung' })).toBeInTheDocument();
    expect(screen.getByText('Bối cảnh')).toBeInTheDocument();
    expect(screen.getByText('Theo dõi khách hàng')).toBeInTheDocument();
    expect(screen.getByText('Điểm đánh giá')).toBeInTheDocument();
    expect(screen.getByText('9')).toBeInTheDocument();
    expect(screen.queryByText(/Phiên bản biểu mẫu|Schema version/i)).not.toBeInTheDocument();
  });

  it('highlights overdue due dates only when the task is not done and handles multiline/empty descriptions', async () => {
    expect(isTaskOverdue('2020-01-01', 'todo', '2026-12-15')).toBe(true);
    expect(isTaskOverdue('2020-01-01', 'done', '2026-12-15')).toBe(false);
    expect(isTaskOverdue('2026-12-20', 'todo', '2026-12-15')).toBe(false);

    renderTaskApp('/tasks/t1', [], {
      'GET /tasks/t1': () =>
        makeTask({
          status: 'todo',
          dueDate: '2020-01-05',
          description: 'Dòng đầu\nDòng hai',
        }),
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'GET /tasks/t1/attachments': () => ({ items: [], limits }),
    });
    expect(await screen.findByText('Quá hạn')).toBeInTheDocument();
    const desc = screen.getByText(/Dòng đầu/);
    expect(desc).toHaveTextContent('Dòng đầu Dòng hai');
    expect(desc.textContent).toBe('Dòng đầu\nDòng hai');

    renderTaskApp('/tasks/t2', [], {
      'GET /tasks/t2': () =>
        makeTask({
          id: 't2',
          key: 'DXPM-13',
          status: 'done',
          dueDate: '2020-01-05',
          description: '',
        }),
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'GET /tasks/t2/attachments': () => ({ items: [], limits }),
      'GET /approvals*': () => ({ items: [], pageInfo: { limit: 50, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null } }),
    });
    expect(await screen.findByText('Chưa có mô tả cho công việc này.')).toBeInTheDocument();
    expect(screen.getAllByText('Quá hạn')).toHaveLength(1);
  });

  it('reloads the task when its schema version conflicts', async () => {
    const task = makeTask({
      schemaVersion: 2,
      fields: [{ key: 'severity', label: 'Severity', type: 'text', required: false, defaultValue: null, helpText: null, order: 0, active: true, config: {}, options: [] }],
      customFields: { severity: 'low' },
    });
    const view = renderTaskApp('/tasks/t1', [], {
      'GET /tasks/t1': () => task,
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'PATCH /tasks/t1': () => { throw new ApiError({ status: 409, code: 'SCHEMA_VERSION_CONFLICT' }); },
    });
    userEvent.click(await screen.findByRole('button', { name: 'Sửa Severity' }));
    const input = screen.getByLabelText('Severity');
    userEvent.clear(input);
    userEvent.type(input, 'high{enter}');
    expect(await screen.findByText('Biểu mẫu đã thay đổi. Công việc đã được tải lại.')).toBeInTheDocument();
    await waitFor(() => expect(view.calls.filter((call) => call.route === 'GET /tasks/t1')).toHaveLength(2));
  });

  it('shows the pinned schema and sends only changed values with task version', async () => {
    const task = makeTask({ type: { id: 'ty1', code: 'BUG', name: 'Bug', color: 'brand', icon: 'check-square', active: true }, schemaVersion: 2, fields: [{ key: 'severity', label: 'Old severity', type: 'select', required: true, defaultValue: null, helpText: null, order: 0, active: true, config: {}, options: [{ value: 'a', label: 'Old choice', active: true }, { value: 'b', label: 'New choice', active: true }] }], customFields: { severity: 'a' } });
    const view = renderTaskApp('/tasks/t1', [], {
      'GET /tasks/t1': () => task,
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'GET /task-types': () => ({ items: [{ id: 'ty1', fields: [{ ...task.fields![0], active: false, options: [{ value: 'a', label: 'Renamed', active: false }] }] }] }),
      'PATCH /tasks/t1': () => task,
    });
    expect(await screen.findByText('Old choice (ngừng dùng)')).toBeInTheDocument();
    expect(screen.getByText('Old severity (ngừng dùng)')).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Sửa Old severity (ngừng dùng) *' }));
    userEvent.click(await screen.findByRole('option', { name: 'New choice' }));
    await waitFor(() => expect(view.calls.find((call) => call.route === 'PATCH /tasks/t1')?.body).toMatchObject({ version: 3, schemaVersion: 2, customFields: { severity: 'b' } }));
  });

  it('keeps the task type read-only when editing', async () => {
    const task = makeTask({ type: { id: 'ty1', code: 'BUG', name: 'Bug', color: 'brand', icon: 'check-square', active: true } });
    const view = renderTaskApp('/tasks/t1', [], {
      'GET /tasks/t1': () => task,
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'PATCH /tasks/t1': () => ({ ...task, title: 'Bug mới', version: 4 }),
    });
    await screen.findByRole('heading', { name: task.title });
    expect(screen.getByText('Bug')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sửa Loại/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Loại công việc' })).not.toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: task.title }));
    const titleInput = screen.getByLabelText('Tiêu đề');
    userEvent.clear(titleInput);
    userEvent.type(titleInput, 'Bug mới{enter}');
    await waitFor(() => expect(view.calls.find((call) => call.route === 'PATCH /tasks/t1')).toBeDefined());
    expect(view.calls.find((call) => call.route === 'PATCH /tasks/t1')?.body).not.toHaveProperty('typeId');
  });

  it('renders task breadcrumb, sends in_review via confirmation dialog, and links pending approval', async () => {
    let currentStatus: Task['status'] = 'in_progress';
    const pendingApproval: ApprovalRequest = {
      id: 'apr-1',
      subject: { type: 'task', id: 't1', label: 'DXPM-12' },
      scope: { type: 'project', id: 'p1', label: 'Cổng quản lý dự án' },
      requestedBy: { type: 'user', id: 'dev1' },
      sourceEventId: 'ev1',
      source: 'w-resource-management',
      approvers: ['boss'],
      status: 'pending',
      createdAt: '2026-04-03T10:00:00Z',
      updatedAt: '2026-04-03T10:00:00Z',
      version: 1,
    };

    const view = renderTaskApp('/tasks/t1', [], {
      'GET /tasks/t1': () => makeTask({ status: currentStatus }),
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'POST /tasks/t1/status': () => {
        currentStatus = 'in_review';
        return makeTask({ status: 'in_review', version: 4 });
      },
      'GET /approvals*': () => ({
        items: currentStatus === 'in_review' ? [pendingApproval] : [],
        pageInfo: { limit: 50, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
      }),
    });

    await screen.findByRole('heading', { name: 'Hoàn thiện màn chi tiết công việc' });
    const crumbs = await screen.findByRole('navigation', { name: 'Đường dẫn' });
    expect(within(crumbs).getByText('DXPM')).toBeInTheDocument();
    expect(within(crumbs).getByText('DXPM-12')).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu duyệt' }));
    const confirmDialog = await screen.findByRole('dialog', { name: 'Gửi yêu cầu duyệt công việc' });
    userEvent.click(within(confirmDialog).getByRole('button', { name: 'Xác nhận gửi duyệt' }));

    await waitFor(() =>
      expect(view.calls.find((c) => c.route === 'POST /tasks/t1/status')?.body).toEqual({
        status: 'in_review',
        version: 3,
      }),
    );

    expect(await screen.findByText('Đang chờ phê duyệt')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Mở yêu cầu phê duyệt' })).toHaveAttribute('href', '/approvals/apr-1');
    expect(screen.queryByRole('group', { name: 'Chuyển trạng thái' })).not.toBeInTheDocument();
  });

  it('hides status transitions on done tasks and shows review decision details', async () => {
    renderTaskApp('/tasks/t1', [], {
      'GET /tasks/t1': () =>
        makeTask({
          status: 'done',
          reviewedBy: 'boss',
          reviewedAt: '2026-04-04T09:30:00Z',
          reviewNote: 'Đạt tiêu chuẩn',
        }),
      'GET /projects/p1': () => makeProject({ myRole: 'manager' }),
      'GET /projects/p1/members': () => membersPayload,
      'GET /approvals*': () => ({
        items: [],
        pageInfo: { limit: 50, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
      }),
    });

    expect(await screen.findByText('Đã phê duyệt hoàn thành')).toBeInTheDocument();
    expect(screen.getByText(/Đạt tiêu chuẩn/)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Chuyển trạng thái' })).not.toBeInTheDocument();
  });

  it('deletes task without refetching it', async () => {
    mockMe = 'boss';
    let deleted = false;
    const view = renderTaskApp('/tasks/t1', [], {
      'GET /tasks/t1': () => {
        if (deleted) throw new ApiError({ status: 404, code: 'TASK_NOT_FOUND' });
        return makeTask();
      },
      'GET /projects/p1': () => makeProject({ myRole: 'manager' }),
      'GET /projects/p1/members': () => membersPayload,
      'GET /projects/p1/tasks*': () => ({
        items: [],
        pageInfo: { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
      }),
      'DELETE /tasks/t1': () => {
        deleted = true;
        return null;
      },
    });

    userEvent.click(await screen.findByRole('button', { name: 'Thao tác khác' }));
    userEvent.click(screen.getByRole('menuitem', { name: 'Xóa công việc' }));
    let deleteDialog = await screen.findByRole('dialog', { name: 'Xóa công việc' });
    userEvent.click(within(deleteDialog).getByRole('button', { name: 'Hủy' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Xóa công việc' })).not.toBeInTheDocument());
    expect(view.calls.filter((c) => c.route === 'DELETE /tasks/t1')).toHaveLength(0);

    userEvent.click(screen.getByRole('button', { name: 'Thao tác khác' }));
    userEvent.click(screen.getByRole('menuitem', { name: 'Xóa công việc' }));
    deleteDialog = await screen.findByRole('dialog', { name: 'Xóa công việc' });
    userEvent.click(within(deleteDialog).getByRole('button', { name: 'Xóa công việc' }));
    expect(await screen.findByText('Chưa có công việc nào.')).toBeInTheDocument();
    const deleteIdx = view.calls.findIndex((c) => c.route === 'DELETE /tasks/t1');
    expect(deleteIdx).toBeGreaterThan(-1);
    expect(view.calls.slice(deleteIdx + 1).filter((c) => c.route === 'GET /tasks/t1')).toEqual([]);
  });
});

describe('ProjectMembersTab', () => {
  it('supports adding member with SENIOR_MANAGER_NOT_ALLOWED feedback and 2-step MEMBER_HAS_TASKS removal', async () => {
    mockMe = 'boss';
    const removeCalls: unknown[] = [];
    renderTaskApp('/projects/p1/members', [], {
      'GET /projects/p1': () => makeProject({ myRole: 'manager' }),
      'GET /projects/p1/members': () => membersPayload,
      'POST /projects/p1/members': () => {
        throw new ApiError({ status: 409, code: 'SENIOR_MANAGER_NOT_ALLOWED' });
      },
      'POST /projects/p1/members/bob/remove': (body) => {
        removeCalls.push(body);
        if (!(body as { reassignTo?: string }).reassignTo) {
          throw new ApiError({ status: 409, code: 'MEMBER_HAS_TASKS', details: { openTaskCount: 2 } });
        }
        return { reassignedTaskCount: 2 };
      },
    });

    const panel = await screen.findByRole('tabpanel');
    userEvent.click(within(panel).getByRole('button', { name: 'Thêm thành viên' }));
    const addDialog = await screen.findByRole('dialog', { name: 'Thêm thành viên' });
    userEvent.click(within(addDialog).getByRole('combobox', { name: 'Người dùng' }));
    userEvent.click(await screen.findByRole('option', { name: /Phạm Mới/ }));
    userEvent.click(within(addDialog).getByRole('button', { name: 'Thêm' }));
    expect(await within(addDialog).findByText(/Quản lý cấp cao không thể/)).toBeInTheDocument();
    userEvent.click(within(addDialog).getByRole('button', { name: 'Hủy' }));

    userEvent.click(screen.getByRole('button', { name: 'Gỡ Lê Bob' }));
    const removeDialog = await screen.findByRole('dialog', { name: 'Gỡ thành viên khỏi dự án' });
    userEvent.click(within(removeDialog).getByRole('button', { name: 'Gỡ thành viên' }));
    expect(await within(removeDialog).findByText(/còn 2 công việc chưa hoàn thành/)).toBeInTheDocument();

    userEvent.click(within(removeDialog).getByRole('combobox', { name: 'Chuyển việc cho' }));
    userEvent.click(await screen.findByRole('option', { name: 'Trần Anh' }));
    userEvent.click(within(removeDialog).getByRole('button', { name: 'Chuyển việc và gỡ' }));
    expect(await screen.findByText('Đã gỡ thành viên và chuyển 2 công việc.')).toBeInTheDocument();
    expect(removeCalls).toEqual([{}, { reassignTo: 'dev1' }]);
  });
});
