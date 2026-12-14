import { fireEvent, render, screen, within } from '@testing-library/react';
import { fakeApi, renderWithAccess } from '../../../testUtils';
import type { ResourceApi, TaskListItem, TaskStatus } from '../../../api/resourceApi';
import { useTaskBoard } from '../../../hooks/useTaskBoard';
import { TaskBoard } from './TaskBoard';

jest.mock('../../../hooks/useTaskBoard');
const mocked = useTaskBoard as jest.MockedFunction<typeof useTaskBoard>;
const task = { id: '1', projectId: 'p', projectKey: 'PR', key: 'PR-1', title: 'Test task', type: null, status: 'in_progress', priority: 'high', assigneeId: null, version: 1, canChangeStatus: true, createdAt: '', updatedAt: '' } as TaskListItem;
const move = jest.fn();
const retry = jest.fn();
const loadMore = jest.fn();
function setup(item = task, projectId: string | null = 'p', extra: TaskListItem[] = []) {
  const fake = fakeApi({ 'GET /directory/users*': () => ({ items: [{ userId: 'u1', username: 'bob', displayName: 'Bob Tran' }, { userId: 'u2', username: 'alice', displayName: 'Alice' }] }) });
  const column = { items: [], loading: false, error: null, hasMore: false, cursor: null, pages: 1 };
  mocked.mockReturnValue({ columns: { todo: { ...column, hasMore: true }, in_progress: { ...column, items: [item, ...extra] }, in_review: { ...column, error: 'error' }, done: column }, move, retry, loadMore, pendingIds: new Set() });
  render(renderWithAccess(<TaskBoard resource={{} as ResourceApi} projectId={projectId ?? undefined} filters={{}} onCreate={jest.fn()} />, { permissions: [], api: fake.api }).element);
  return fake;
}
beforeEach(() => { jest.clearAllMocks(); move.mockResolvedValue(undefined); });
it('renders columns, pagination, retry and task details', () => {
  setup();
  expect(screen.getByRole('link', { name: 'Test task' })).toHaveAttribute('href', '/tasks/1');
  expect(screen.getByText('0+')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Tải thêm' }));
  expect(loadMore).toHaveBeenCalledWith('todo');
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(retry).toHaveBeenCalledWith('in_review');
});
it('confirms review before moving and permits cancellation', () => {
  setup();
  fireEvent.click(screen.getByRole('button', { name: 'Chuyển PR-1' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Chờ duyệt' }));
  expect(move).not.toHaveBeenCalled();
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy' }));
  expect(move).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Chuyển PR-1' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Chờ duyệt' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xác nhận gửi duyệt' }));
  expect(move).toHaveBeenCalledWith(task, 'in_review' as TaskStatus);
});
it('locks tasks without a version or permission', () => {
  setup({ ...task, version: undefined });
  expect(screen.queryByRole('button', { name: 'Chuyển PR-1' })).not.toBeInTheDocument();
});
it('shows a localized error after a failed move', async () => {
  move.mockRejectedValueOnce(new Error('failure'));
  setup();
  fireEvent.click(screen.getByRole('button', { name: 'Chuyển PR-1' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Cần làm' }));
  expect(await screen.findByText('Không thể chuyển công việc. Vui lòng thử lại.')).toBeInTheDocument();
});

it('resolves missing project assignee names in one batch and preserves supplied names', async () => {
  const fake = setup({ ...task, assigneeId: 'u1', assigneeName: null }, 'p', [
    { ...task, id: '2', key: 'PR-2', assigneeId: 'u2', assigneeName: '  ' },
    { ...task, id: '3', key: 'PR-3', assigneeId: 'u3', assigneeName: 'Known name' },
    { ...task, id: '4', key: 'PR-4', assigneeId: 'u1', assigneeName: null },
  ]);
  expect(await screen.findAllByText('Bob Tran')).toHaveLength(2);
  expect(screen.getByText('Alice')).toBeInTheDocument();
  expect(screen.getByText('Known name')).toBeInTheDocument();
  expect(fake.calls).toHaveLength(1);
  const query = new URLSearchParams(fake.calls[0].route.split('?')[1]);
  expect(query.getAll('ids')).toEqual(['u1', 'u2']);
});
it('does not resolve assignees on My Tasks cards', () => {
  const fake = setup({ ...task, assigneeId: 'u1', assigneeName: null }, null);
  expect(screen.getByText('PR')).toBeInTheDocument();
  expect(fake.calls).toHaveLength(0);
});
