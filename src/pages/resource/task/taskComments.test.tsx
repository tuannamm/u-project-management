import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { ApiError, createApiClient } from '../../../api/apiClient';
import type { Project, ProjectMember, Task, TaskComment } from '../../../api/resourceApi';
import { Drawer } from '../../../components/kit/Overlays';
import i18n from '../../../i18n';
import { fakeApi, renderWithAccess } from '../../../testUtils';
import { resourceRoutes } from '../routes';
import { COMMENT_MAX_LENGTH, COMMENT_WARN_THRESHOLD, mergeComments, TaskComments } from './TaskComments';
import { formatCommentRelativeTime, formatTaskDate, formatTaskDateTime } from './taskDate';

jest.mock('../../../auth/AuthProvider', () => ({
  useAuth: () => ({ status: 'authenticated', user: { id: 'dev1' }, logout: jest.fn() }),
}));

const makeComment = (over: Partial<TaskComment> = {}): TaskComment => ({
  id: 'c1',
  taskId: 't1',
  authorId: 'dev1',
  authorName: 'Trần Anh',
  body: 'Bình luận đầu tiên',
  createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  editedAt: null,
  deleted: false,
  version: 1,
  canEdit: true,
  canDelete: true,
  ...over,
});

function renderComments(handlers: Parameters<typeof fakeApi>[0]) {
  const fake = fakeApi(handlers);
  const { element } = renderWithAccess(<TaskComments taskId="t1" />, {
    permissions: [],
    api: fake.api,
    path: '/tasks/t1',
  });
  render(element);
  return fake;
}

const makeProject = (): Project => ({
  id: 'p1',
  key: 'DXPM',
  name: 'Dự án thử',
  type: null,
  status: 'active',
  managerId: 'boss',
  memberCount: 2,
  createdBy: 'boss',
  createdAt: '2026-12-15T06:45:00Z',
  updatedAt: '2026-12-15T06:45:00Z',
  version: 1,
  myRole: 'member',
});

const makeTask = (over: Partial<Task> = {}): Task => ({
  id: 't1',
  projectId: 'p1',
  projectKey: 'DXPM',
  number: 4,
  key: 'DXPM-4',
  title: 'Kiểm tra ngày tháng',
  description: 'Mô tả.',
  type: null,
  status: 'todo',
  priority: 'medium',
  assigneeId: 'dev1',
  reporterId: 'boss',
  dueDate: '2026-12-09',
  labels: [],
  createdAt: '2026-12-15T06:48:00.000Z',
  updatedAt: '2026-12-15T07:12:00.000Z',
  version: 1,
  ...over,
});

const membersPayload: { items: ProjectMember[] } = {
  items: [
    { userId: 'boss', role: 'manager', addedBy: 'boss', addedAt: '2026-12-01T00:00:00Z' },
    { userId: 'dev1', role: 'member', addedBy: 'boss', addedAt: '2026-12-01T00:00:00Z' },
  ],
};

describe('taskDate dd/MM/yyyy consistency', () => {
  it('formats dates as dd/MM/yyyy and timestamps as dd/MM/yyyy HH:mm in both English and Vietnamese', async () => {
    const sample = new Date(2026, 11, 15, 13, 48);
    expect(formatTaskDate('2026-12-09')).toBe('09/12/2026');
    expect(formatTaskDate(sample)).toBe('15/12/2026');
    expect(formatTaskDateTime(sample)).toBe('15/12/2026 13:48');

    const older = new Date(2026, 10, 1, 9, 15);
    await i18n.changeLanguage('en');
    expect(formatCommentRelativeTime(older, sample.getTime())).toBe('01/11/2026');
    expect(formatCommentRelativeTime(new Date(sample.getTime() - 5 * 60_000), sample.getTime())).toBe('5 minutes ago');

    await i18n.changeLanguage('vi');
    expect(formatCommentRelativeTime(older, sample.getTime())).toBe('01/11/2026');
    expect(formatCommentRelativeTime(new Date(sample.getTime() - 5 * 60_000), sample.getTime())).toBe('5 phút trước');
  });

  it('renders Created, Updated, and Due date in dd/MM/yyyy on TaskDetailPanel even when UI language is English', async () => {
    await i18n.changeLanguage('en');
    const created = new Date(2026, 11, 15, 13, 48).toISOString();
    const updated = new Date(2026, 11, 15, 14, 5).toISOString();
    const fake = fakeApi({
      'GET /directory/users*': () => ({
        items: [
          { userId: 'boss', username: 'boss', displayName: 'Nguyễn Minh' },
          { userId: 'dev1', username: 'dev1', displayName: 'Trần Anh' },
        ],
      }),
      'GET /tasks/t1': () => makeTask({ createdAt: created, updatedAt: updated, dueDate: '2026-12-09' }),
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'GET /tasks/t1/attachments': () => ({
        items: [],
        limits: { maxSizeBytes: 1024, maxFilesPerOwner: 5, allowedMimeTypes: ['text/plain'], inlineMimeTypes: [] },
      }),
      'GET /tasks/t1/comments*': () => ({ items: [], pageInfo: { limit: 50, hasNext: false, nextCursor: null } }),
    });
    const { element } = renderWithAccess(
      <Routes>
        {resourceRoutes}
        <Route path="*" element={null} />
      </Routes>,
      { permissions: [], api: fake.api, path: '/tasks/t1' },
    );
    render(element);

    expect(await screen.findByText('09/12/2026')).toBeInTheDocument();
    expect(screen.getByText('15/12/2026 13:48')).toBeInTheDocument();
    expect(screen.getByText('15/12/2026 14:05')).toBeInTheDocument();
    expect(screen.queryByText(/12\/15\/2026|12\/09\/2026/)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Comments' })).toBeInTheDocument();
  });
});

describe('createApiClient delete with optional body', () => {
  it('sends JSON body when provided and omits body when omitted', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce({ status: 204, ok: true, headers: { get: () => null }, json: async () => null })
      .mockResolvedValueOnce({ status: 200, ok: true, headers: { get: () => null }, json: async () => ({ deleted: true }) });
    const client = createApiClient({
      baseUrl: 'http://gw',
      getToken: async () => 'tok',
      forceRefresh: async () => false,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await client.delete('/tasks/t1');
    expect(fetchImpl.mock.calls[0][1].body).toBeUndefined();
    expect(fetchImpl.mock.calls[0][1].headers['content-type']).toBeUndefined();

    await client.delete('/tasks/t1/comments/c1', { version: 2 });
    expect(fetchImpl.mock.calls[1][1].method).toBe('DELETE');
    expect(fetchImpl.mock.calls[1][1].headers['content-type']).toBe('application/json');
    expect(fetchImpl.mock.calls[1][1].body).toBe('{"version":2}');
  });
});

describe('TaskComments', () => {
  it('shows a loading skeleton, handles load errors with retry, and renders empty state', async () => {
    let fail = true;
    let resolveList!: (value: unknown) => void;
    const deferred = new Promise((resolve) => {
      resolveList = resolve;
    });
    renderComments({
      'GET /tasks/t1/comments*': () => {
        if (fail) throw new ApiError({ status: 503, code: 'DEPENDENCY_UNAVAILABLE' });
        return deferred;
      },
    });

    expect(await screen.findByText(/tạm thời/)).toBeInTheDocument();
    fail = false;
    userEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(screen.getByLabelText('Đang tải bình luận')).toBeInTheDocument();

    await act(async () => {
      resolveList({ items: [], pageInfo: { limit: 50, hasNext: false, nextCursor: null } });
    });
    expect(await screen.findByText('Chưa có bình luận nào. Hãy bắt đầu cuộc trò chuyện.')).toBeInTheDocument();
    expect(screen.getByText('(đã tải 0)')).toBeInTheDocument();
  });

  it('renders deleted and edited items with tooltips, initials, and permission-driven actions', async () => {
    await i18n.changeLanguage('en');
    const created = new Date(Date.now() - 5 * 60_000).toISOString();
    const edited = new Date(2026, 11, 15, 10, 30).toISOString();
    renderComments({
      'GET /tasks/t1/comments*': () => ({
        items: [
          makeComment({
            id: 'c1',
            authorName: 'Alice Nguyen',
            body: 'First comment',
            createdAt: created,
            editedAt: edited,
            canEdit: true,
            canDelete: true,
          }),
          makeComment({
            id: 'c2',
            authorId: 'u2',
            authorName: 'Bob Tran',
            body: null,
            deleted: true,
            canEdit: false,
            canDelete: false,
          }),
          makeComment({
            id: 'c3',
            authorId: 'u3',
            authorName: 'Carol Le',
            body: 'Managed item',
            canEdit: false,
            canDelete: true,
          }),
          makeComment({
            id: 'c4',
            authorId: 'u4',
            authorName: 'Dan Pham',
            body: 'Read only',
            canEdit: false,
            canDelete: false,
          }),
        ],
        pageInfo: { limit: 50, hasNext: false, nextCursor: null },
      }),
    });

    expect(await screen.findByText('First comment')).toBeInTheDocument();
    expect(screen.getByText('(4 loaded)')).toBeInTheDocument();
    expect(screen.getByText('Alice Nguyen')).toBeInTheDocument();
    expect(screen.getAllByText('5 minutes ago')[0]).toHaveAttribute('title', formatTaskDateTime(created));
    expect(screen.getByText('(edited)')).toHaveAttribute('title', `Edited ${formatTaskDateTime(edited)}`);

    expect(screen.getByText('This comment was deleted')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit comment by Bob Tran' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete comment by Bob Tran' })).not.toBeInTheDocument();

    expect(screen.queryByRole('button', { name: 'Edit comment by Carol Le' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete comment by Carol Le' })).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: 'Edit comment by Dan Pham' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete comment by Dan Pham' })).not.toBeInTheDocument();
  });

  it('loads additional pages oldest-to-newest using cursor and hides Load more at end', async () => {
    const view = renderComments({
      'GET /tasks/t1/comments?limit=50': () => ({
        items: [makeComment({ id: 'c1', authorName: 'Trần Anh', body: 'Bình luận thứ nhất' })],
        pageInfo: { limit: 50, hasNext: true, nextCursor: 'cur-2' },
      }),
      'GET /tasks/t1/comments?cursor=cur-2&limit=50': () => ({
        items: [makeComment({ id: 'c2', authorName: 'Lê Minh', body: 'Bình luận thứ hai' })],
        pageInfo: { limit: 50, hasNext: false, nextCursor: null },
      }),
    });

    expect(await screen.findByText('Bình luận thứ nhất')).toBeInTheDocument();
    expect(screen.getByText('(đã tải 1)')).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Tải thêm' }));

    expect(await screen.findByText('Bình luận thứ hai')).toBeInTheDocument();
    expect(screen.getByText('(đã tải 2)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tải thêm' })).not.toBeInTheDocument();

    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Bình luận thứ nhất');
    expect(items[1]).toHaveTextContent('Bình luận thứ hai');
    expect(view.calls[1].route).toBe('GET /tasks/t1/comments?cursor=cur-2&limit=50');
  });

  it('adds a trimmed comment via Send and Ctrl+Enter, scrolls to it, and supports retry keeping draft on error', async () => {
    let failAdd = true;
    const scrollSpy = jest.fn();
    const origScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollSpy;
    let nextSeq = 0;
    try {
      const view = renderComments({
        'GET /tasks/t1/comments*': () => ({ items: [], pageInfo: { limit: 50, hasNext: false, nextCursor: null } }),
        'POST /tasks/t1/comments': (body) => {
          if (failAdd) throw new ApiError({ status: 503, code: 'WRITE_CONTENTION' });
          const text = (body as { body: string }).body;
          return makeComment({ id: `c-new-${++nextSeq}`, body: text, version: 1 });
        },
      });

      const input = await screen.findByLabelText('Thêm bình luận');
      const sendBtn = screen.getByRole('button', { name: 'Gửi' });
      expect(sendBtn).toBeDisabled();

      userEvent.type(input, '   Nội dung mới   ');
      expect(sendBtn).toBeEnabled();
      userEvent.click(sendBtn);

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(input).toHaveValue('   Nội dung mới   ');
      expect(view.calls.filter((c) => c.route === 'POST /tasks/t1/comments')).toHaveLength(1);

      failAdd = false;
      userEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
      expect(await screen.findByText('Nội dung mới')).toBeInTheDocument();
      expect(input).toHaveValue('');
      await waitFor(() => expect(scrollSpy).toHaveBeenCalledTimes(1));
      expect(view.calls.find((c) => c.route === 'POST /tasks/t1/comments')?.body).toEqual({
        body: 'Nội dung mới',
      });

      userEvent.type(input, 'Gửi bằng phím tắt');
      fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
      await waitFor(() =>
        expect(view.calls.filter((c) => c.route === 'POST /tasks/t1/comments')).toHaveLength(3),
      );
      expect(await screen.findByText('Gửi bằng phím tắt')).toBeInTheDocument();
      await waitFor(() => expect(scrollSpy).toHaveBeenCalledTimes(2));
    } finally {
      HTMLElement.prototype.scrollIntoView = origScrollIntoView;
    }
  });

  it('supports inline edit, Esc cancellation without closing an enclosing Drawer, and delete confirmation', async () => {
    const onDrawerChange = jest.fn();
    let current = makeComment({ id: 'c1', body: 'Bản gốc', version: 2 });
    const fake = fakeApi({
      'GET /tasks/t1/comments*': () => ({ items: [current], pageInfo: { limit: 50, hasNext: false, nextCursor: null } }),
      'PATCH /tasks/t1/comments/c1': (body) => {
        const { body: nextBody } = body as { body: string; version: number };
        current = { ...current, body: nextBody, editedAt: new Date().toISOString(), version: 3 };
        return current;
      },
      'DELETE /tasks/t1/comments/c1': () => {
        current = { ...current, body: null, deleted: true, version: 4, canEdit: false, canDelete: false };
        return current;
      },
    });
    const { element } = renderWithAccess(
      <Drawer open title="Task Drawer" onOpenChange={onDrawerChange}>
        <TaskComments taskId="t1" />
      </Drawer>,
      { permissions: [], api: fake.api, path: '/tasks/t1' },
    );
    render(element);

    expect(await screen.findByText('Bản gốc')).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Sửa bình luận của Trần Anh' }));
    const editBox = screen.getByLabelText('Nội dung bình luận đang sửa');
    userEvent.type(editBox, ' nháp');
    fireEvent.keyDown(editBox, { key: 'Escape' });
    expect(screen.queryByLabelText('Nội dung bình luận đang sửa')).not.toBeInTheDocument();
    expect(onDrawerChange).not.toHaveBeenCalled();

    userEvent.click(screen.getByRole('button', { name: 'Sửa bình luận của Trần Anh' }));
    const editBox2 = screen.getByLabelText('Nội dung bình luận đang sửa');
    userEvent.clear(editBox2);
    userEvent.type(editBox2, '  Bản đã sửa  ');
    userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(fake.calls.some((c) => c.route === 'PATCH /tasks/t1/comments/c1')).toBe(true));

    expect(await screen.findByText('Bản đã sửa')).toBeInTheDocument();
    expect(screen.getByText('(đã sửa)')).toBeInTheDocument();
    expect(fake.calls.find((c) => c.route === 'PATCH /tasks/t1/comments/c1')?.body).toEqual({
      body: 'Bản đã sửa',
      version: 2,
    });

    userEvent.click(screen.getByRole('button', { name: 'Xóa bình luận của Trần Anh' }));
    const dialog = await screen.findByRole('dialog', { name: 'Xóa bình luận' });
    userEvent.click(within(dialog).getByRole('button', { name: 'Hủy' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Xóa bình luận' })).not.toBeInTheDocument());
    expect(fake.calls.some((c) => c.route.startsWith('DELETE'))).toBe(false);

    userEvent.click(screen.getByRole('button', { name: 'Xóa bình luận của Trần Anh' }));
    const confirmDlg = await screen.findByRole('dialog', { name: 'Xóa bình luận' });
    userEvent.click(within(confirmDlg).getByRole('button', { name: 'Xóa bình luận' }));
    expect(await screen.findByText('Bình luận đã bị xoá')).toBeInTheDocument();
    expect(fake.calls.find((c) => c.route === 'DELETE /tasks/t1/comments/c1')?.body).toEqual({
      version: 3,
    });
    expect(screen.queryByRole('button', { name: 'Sửa bình luận của Trần Anh' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xóa bình luận của Trần Anh' })).not.toBeInTheDocument();
  });

  it('validates blank and over-5000 character drafts with near-limit character counter', async () => {
    const view = renderComments({
      'GET /tasks/t1/comments*': () => ({
        items: [makeComment({ id: 'c1', body: 'Có sẵn', version: 1 })],
        pageInfo: { limit: 50, hasNext: false, nextCursor: null },
      }),
    });

    const input = await screen.findByLabelText('Thêm bình luận');
    const sendBtn = screen.getByRole('button', { name: 'Gửi' });

    fireEvent.change(input, { target: { value: '   \n\t  ' } });
    expect(sendBtn).toBeDisabled();

    fireEvent.change(input, { target: { value: 'a'.repeat(COMMENT_WARN_THRESHOLD) } });
    expect(screen.getByText(`${COMMENT_WARN_THRESHOLD} / ${COMMENT_MAX_LENGTH}`)).toBeInTheDocument();
    expect(sendBtn).toBeEnabled();

    fireEvent.change(input, { target: { value: 'a'.repeat(COMMENT_MAX_LENGTH + 1) } });
    expect(screen.getByText(`${COMMENT_MAX_LENGTH + 1} / ${COMMENT_MAX_LENGTH}`)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Bình luận không được vượt quá 5000 ký tự.');
    expect(sendBtn).toBeDisabled();

    userEvent.click(screen.getByRole('button', { name: 'Sửa bình luận của Trần Anh' }));
    const editBox = screen.getByLabelText('Nội dung bình luận đang sửa');
    fireEvent.change(editBox, { target: { value: '   ' } });
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
    fireEvent.change(editBox, { target: { value: 'b'.repeat(COMMENT_MAX_LENGTH + 2) } });
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
    expect(view.calls.filter((c) => c.route.startsWith('POST') || c.route.startsWith('PATCH'))).toHaveLength(0);
  });

  it('reloads list and preserves draft on CONCURRENT_UPDATE conflict during edit and delete', async () => {
    await i18n.changeLanguage('en');
    let serverComment = makeComment({ id: 'c1', authorName: 'Alice', body: 'Server v1', version: 1 });
    const view = renderComments({
      'GET /tasks/t1/comments*': () => ({ items: [serverComment], pageInfo: { limit: 50, hasNext: false, nextCursor: null } }),
      'PATCH /tasks/t1/comments/c1': () => {
        serverComment = makeComment({ id: 'c1', authorName: 'Alice', body: 'Server v2', version: 2 });
        throw new ApiError({ status: 409, code: 'CONCURRENT_UPDATE' });
      },
      'DELETE /tasks/t1/comments/c1': () => {
        serverComment = makeComment({ id: 'c1', authorName: 'Alice', body: 'Server v3', version: 3 });
        throw new ApiError({ status: 409, code: 'CONCURRENT_UPDATE' });
      },
    });

    expect(await screen.findByText('Server v1')).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Edit comment by Alice' }));
    const editBox = screen.getByLabelText('Edit comment text');
    userEvent.clear(editBox);
    userEvent.type(editBox, 'My unsaved edit');
    userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('This comment was changed, reload to see the latest')).toBeInTheDocument();
    expect(screen.getByLabelText('Edit comment text')).toHaveValue('My unsaved edit');
    await waitFor(() =>
      expect(view.calls.filter((c) => c.route.startsWith('GET /tasks/t1/comments'))).toHaveLength(2),
    );

    userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Server v2')).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Delete comment by Alice' }));
    const dlg = await screen.findByRole('dialog', { name: 'Delete comment' });
    userEvent.click(within(dlg).getByRole('button', { name: 'Delete comment' }));

    expect(await screen.findByText('This comment was changed, reload to see the latest')).toBeInTheDocument();
    expect(await screen.findByText('Server v3')).toBeInTheDocument();
  });

  it('renders HTML-like content literally as plain text with preserved line breaks', async () => {
    renderComments({
      'GET /tasks/t1/comments*': () => ({
        items: [makeComment({ id: 'c1', body: '<b>x</b>\nline 2' })],
        pageInfo: { limit: 50, hasNext: false, nextCursor: null },
      }),
    });

    const node = await screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === '<b>x</b>\nline 2');
    expect(node).toBeInTheDocument();
    expect(screen.queryByText('x', { selector: 'b' })).not.toBeInTheDocument();
  });

  it('preserves loaded pages beyond 100 items and active edit draft when refreshing a conflicted comment', async () => {
    const baseMs = Date.UTC(2026, 11, 1, 10, 0, 0);
    const makeSeq = (index: number, over: Partial<TaskComment> = {}): TaskComment => ({
      id: `c${String(index).padStart(3, '0')}`,
      taskId: 't1',
      authorId: 'dev1',
      authorName: `User ${index}`,
      body: `Comment ${index}`,
      createdAt: new Date(baseMs + index * 60_000).toISOString(),
      editedAt: null,
      deleted: false,
      version: 1,
      canEdit: true,
      canDelete: true,
      ...over,
    });
    const all = Array.from({ length: 105 }, (_, i) => makeSeq(i + 1));
    let c105Version = 1;
    let c105Body = 'Comment 105';

    const view = renderComments({
      'GET /tasks/t1/comments?limit=50': () => ({
        items: all.slice(0, 50),
        pageInfo: { limit: 50, hasNext: true, nextCursor: 'cur-50' },
      }),
      'GET /tasks/t1/comments?cursor=cur-50&limit=50': () => ({
        items: all.slice(50, 100),
        pageInfo: { limit: 50, hasNext: true, nextCursor: 'cur-100' },
      }),
      'GET /tasks/t1/comments?cursor=cur-100&limit=50': () => ({
        items: all.slice(100, 105),
        pageInfo: { limit: 50, hasNext: false, nextCursor: null },
      }),
      'GET /tasks/t1/comments?limit=100': () => ({
        items: all.slice(0, 100),
        pageInfo: { limit: 100, hasNext: true, nextCursor: 'cur-100' },
      }),
      'GET /tasks/t1/comments?cursor=cur-100&limit=100': () => ({
        items: all.slice(100, 104).concat([
          makeSeq(105, { body: c105Body, version: c105Version, editedAt: new Date(baseMs + 200 * 60_000).toISOString() }),
        ]),
        pageInfo: { limit: 100, hasNext: false, nextCursor: null },
      }),
      'PATCH /tasks/t1/comments/c105': (body) => {
        const req = body as { body: string; version: number };
        if (req.version === 1) {
          c105Version = 2;
          c105Body = 'Bản mới từ người khác';
          throw new ApiError({ status: 409, code: 'CONCURRENT_UPDATE' });
        }
        return makeSeq(105, { body: req.body, version: 3, editedAt: new Date(baseMs + 201 * 60_000).toISOString() });
      },
    });

    expect(await screen.findByText('Comment 1')).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Tải thêm' }));
    expect(await screen.findByText('Comment 100')).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Tải thêm' }));
    expect(await screen.findByText('Comment 105')).toBeInTheDocument();
    expect(screen.getByText('(đã tải 105)')).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Sửa bình luận của User 105' }));
    const editBox = screen.getByLabelText('Nội dung bình luận đang sửa');
    userEvent.clear(editBox);
    userEvent.type(editBox, 'Nháp chưa lưu 105');
    userEvent.click(screen.getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText('Bình luận này đã thay đổi, hãy tải lại để xem bản mới nhất')).toBeInTheDocument();
    expect(screen.getByText('(đã tải 105)')).toBeInTheDocument();
    expect(screen.getByLabelText('Nội dung bình luận đang sửa')).toHaveValue('Nháp chưa lưu 105');
    await waitFor(() =>
      expect(view.calls.some((c) => c.route === 'GET /tasks/t1/comments?cursor=cur-100&limit=100')).toBe(true),
    );
    expect(view.calls.some((c) => c.route === 'GET /tasks/t1/comments?limit=100')).toBe(true);

    userEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(await screen.findByText('Bản mới từ người khác')).toBeInTheDocument();
    expect(screen.getByText('(đã tải 105)')).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Sửa bình luận của User 105' }));
    const retryBox = screen.getByLabelText('Nội dung bình luận đang sửa');
    userEvent.clear(retryBox);
    userEvent.type(retryBox, 'Bản lưu lại sau xung đột');
    userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() =>
      expect(view.calls.filter((c) => c.route === 'PATCH /tasks/t1/comments/c105')).toHaveLength(2),
    );
    expect(await screen.findByText('Bản lưu lại sau xung đột')).toBeInTheDocument();
    expect(view.calls.filter((c) => c.route === 'PATCH /tasks/t1/comments/c105')[1]?.body).toEqual({
      body: 'Bản lưu lại sau xung đột',
      version: 2,
    });
  });

  it('merges newly posted comments and subsequent pages in (createdAt, id) order without duplicates', async () => {
    const c1 = makeComment({ id: 'c1', body: 'Item 1', createdAt: '2026-12-15T10:00:00.000Z' });
    const c2 = makeComment({ id: 'c2', body: 'Item 2', createdAt: '2026-12-15T10:01:00.000Z' });
    const c3a = makeComment({ id: 'c3a', body: 'Item 3a', createdAt: '2026-12-15T10:02:00.000Z' });
    const c3b = makeComment({ id: 'c3b', body: 'Item 3b', createdAt: '2026-12-15T10:02:00.000Z' });
    const c4 = makeComment({ id: 'c4', body: 'Item 4', createdAt: '2026-12-15T10:03:00.000Z' });
    const c5 = makeComment({ id: 'c5', body: 'Item 5 posted early', createdAt: '2026-12-15T10:05:00.000Z' });

    expect(mergeComments([c1, c5], [c3b, c3a, c5]).map((item) => item.id)).toEqual(['c1', 'c3a', 'c3b', 'c5']);

    renderComments({
      'GET /tasks/t1/comments?limit=50': () => ({
        items: [c1, c2],
        pageInfo: { limit: 50, hasNext: true, nextCursor: 'cur-1' },
      }),
      'POST /tasks/t1/comments': () => c5,
      'GET /tasks/t1/comments?cursor=cur-1&limit=50': () => ({
        items: [c3b, c3a, c4, c5],
        pageInfo: { limit: 50, hasNext: false, nextCursor: null },
      }),
    });

    expect(await screen.findByText('Item 1')).toBeInTheDocument();
    userEvent.type(screen.getByLabelText('Thêm bình luận'), 'Item 5 posted early');
    userEvent.click(screen.getByRole('button', { name: 'Gửi' }));
    expect(await screen.findByText('Item 5 posted early')).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Tải thêm' }));
    expect(await screen.findByText('Item 4')).toBeInTheDocument();
    expect(screen.getByText('(đã tải 6)')).toBeInTheDocument();

    const orderedTexts = screen.getAllByRole('listitem').map((li) => li.textContent ?? '');
    expect(orderedTexts.map((txt) => txt.match(/Item [^\s]+/)?.[0])).toEqual([
      'Item 1',
      'Item 2',
      'Item 3a',
      'Item 3b',
      'Item 4',
      'Item 5',
    ]);
  });

  it('keeps higher-version comment when an older-version duplicate arrives after an edit', async () => {
    const v1 = makeComment({ id: 'c2', authorName: 'Lê Minh', body: 'Bản cũ v1', version: 1, createdAt: '2026-12-15T10:01:00.000Z' });
    const v2 = makeComment({
      id: 'c2',
      authorName: 'Lê Minh',
      body: 'Bản đã sửa v2',
      version: 2,
      createdAt: '2026-12-15T10:01:00.000Z',
      editedAt: '2026-12-15T10:02:00.000Z',
    });
    const v2Incoming = makeComment({ ...v2, body: 'Bản v2 mới hơn cùng version' });
    expect(mergeComments([v2], [v1])[0].body).toBe('Bản đã sửa v2');
    expect(mergeComments([v2], [v2Incoming])[0].body).toBe('Bản v2 mới hơn cùng version');
    expect(mergeComments([v1], [v2])[0].version).toBe(2);

    const c1 = makeComment({ id: 'c1', authorName: 'Trần Anh', body: 'Mục 1', version: 1, createdAt: '2026-12-15T10:00:00.000Z' });
    const c3 = makeComment({ id: 'c3', authorName: 'Phạm Hà', body: 'Mục 3', version: 1, createdAt: '2026-12-15T10:03:00.000Z' });

    const view = renderComments({
      'GET /tasks/t1/comments?limit=50': () => ({
        items: [c1, v1],
        pageInfo: { limit: 50, hasNext: true, nextCursor: 'cur-1' },
      }),
      'PATCH /tasks/t1/comments/c2': () => v2,
      'GET /tasks/t1/comments?cursor=cur-1&limit=50': () => ({
        items: [v1, c3],
        pageInfo: { limit: 50, hasNext: false, nextCursor: null },
      }),
      'DELETE /tasks/t1/comments/c2': () => ({ ...v2, body: null, deleted: true, version: 3, canEdit: false, canDelete: false }),
    });

    expect(await screen.findByText('Bản cũ v1')).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Sửa bình luận của Lê Minh' }));
    const editBox = screen.getByLabelText('Nội dung bình luận đang sửa');
    userEvent.clear(editBox);
    userEvent.type(editBox, 'Bản đã sửa v2');
    userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(view.calls.some((c) => c.route === 'PATCH /tasks/t1/comments/c2')).toBe(true));
    expect(await screen.findByText('Bản đã sửa v2')).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Tải thêm' }));
    expect(await screen.findByText('Mục 3')).toBeInTheDocument();
    expect(screen.getByText('Bản đã sửa v2')).toBeInTheDocument();
    expect(screen.queryByText('Bản cũ v1')).not.toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Xóa bình luận của Lê Minh' }));
    const dlg = await screen.findByRole('dialog', { name: 'Xóa bình luận' });
    userEvent.click(within(dlg).getByRole('button', { name: 'Xóa bình luận' }));
    await waitFor(() => expect(view.calls.some((c) => c.route === 'DELETE /tasks/t1/comments/c2')).toBe(true));
    expect(view.calls.find((c) => c.route === 'DELETE /tasks/t1/comments/c2')?.body).toEqual({ version: 2 });
  });
});
