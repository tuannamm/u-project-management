import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { fakeApi, renderWithAccess } from '../../../testUtils';
import type { ResourceApi, TaskListItem, TaskStatus } from '../../../api/resourceApi';
import { useTaskBoard } from '../../../hooks/useTaskBoard';
import { TaskBoard } from './TaskBoard';

jest.mock('../../../hooks/useTaskBoard');
const mocked = useTaskBoard as jest.MockedFunction<typeof useTaskBoard>;
const task = { id: '1', projectId: 'p', projectKey: 'PR', key: 'PR-1', title: 'Test task', type: null, status: 'in_progress', priority: 'high', assigneeId: null, version: 1, canChangeStatus: true, createdAt: '', updatedAt: '' } as TaskListItem;
const todoTask = { ...task, id: 't-todo', key: 'PR-2', title: 'Todo task', status: 'todo' as TaskStatus };
const move = jest.fn();
const retry = jest.fn();
const loadMore = jest.fn();
const refresh = jest.fn();

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="loc">{location.pathname + location.search}</div>;
}

function setup(
  item: TaskListItem | null = task,
  projectId: string | null = 'p',
  extra: TaskListItem[] = [],
  { todoItems = [] as TaskListItem[], projectLocked = false } = {},
) {
  const fake = fakeApi({ 'GET /directory/users*': () => ({ items: [{ userId: 'u1', username: 'bob', displayName: 'Bob Tran' }, { userId: 'u2', username: 'alice', displayName: 'Alice' }] }) });
  const column = { items: [], loading: false, error: null, hasMore: false, cursor: null, pages: 1 };
  mocked.mockReturnValue({
    columns: {
      todo: { ...column, items: todoItems, hasMore: true },
      in_progress: { ...column, items: item ? [item, ...extra] : extra },
      in_review: { ...column, error: 'error' },
      done: column,
    },
    move,
    retry,
    refresh,
    loadMore,
    pendingIds: new Set(),
  });
  render(
    renderWithAccess(
      <>
        <TaskBoard resource={{} as ResourceApi} projectId={projectId ?? undefined} projectLocked={projectLocked} filters={{}} onCreate={jest.fn()} />
        <LocationProbe />
      </>,
      { permissions: [], api: fake.api, path: projectId ? '/projects/p/tasks' : '/my-tasks' },
    ).element,
  );
  return fake;
}

function mockColumnRects() {
  const rects: Record<string, DOMRect> = {
    'Cần làm': { left: 0, right: 150, top: 0, bottom: 400, width: 150, height: 400, x: 0, y: 0, toJSON: () => ({}) },
    'Đang làm': { left: 160, right: 310, top: 0, bottom: 400, width: 150, height: 400, x: 160, y: 0, toJSON: () => ({}) },
    'Chờ duyệt': { left: 320, right: 470, top: 0, bottom: 400, width: 150, height: 400, x: 320, y: 0, toJSON: () => ({}) },
    'Hoàn thành': { left: 480, right: 630, top: 0, bottom: 400, width: 150, height: 400, x: 480, y: 0, toJSON: () => ({}) },
  };
  screen.getAllByRole('region').forEach((el) => {
    const label = el.getAttribute('aria-label') || '';
    if (rects[label]) {
      // The drop target is inside the scroll container.
      // eslint-disable-next-line testing-library/no-node-access
      Object.defineProperty(el.querySelector('.kanban-column__items'), 'getBoundingClientRect', { configurable: true, value: () => ({ ...rects[label], top: 40, height: 360 }) });
      // eslint-disable-next-line testing-library/no-node-access
      Object.defineProperty(el.querySelector('.kanban-column__header'), 'getBoundingClientRect', { configurable: true, value: () => ({ ...rects[label], bottom: 40, height: 40 }) });
    }
  });
  screen.getAllByRole('article').forEach((card) => {
    Object.defineProperty(card, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ left: 10, right: 140, top: 40, bottom: 140, width: 130, height: 100, x: 10, y: 40, toJSON: () => ({}) }),
    });
  });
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

it('locks tasks without a version or permission and explains why', () => {
  setup({ ...task, canChangeStatus: false }, 'p', [
    { ...task, id: '2', key: 'PR-2', title: 'Locked review', status: 'in_review', canChangeStatus: false },
    { ...task, id: '3', key: 'PR-3', title: 'Done task', status: 'done', canChangeStatus: false },
  ]);
  expect(screen.queryByRole('button', { name: 'Chuyển PR-1' })).not.toBeInTheDocument();
  const cards = within(screen.getByRole('region', { name: 'Đang làm' })).getAllByRole('article');
  expect(cards[0]).toHaveClass('kanban-card--locked');
  expect(cards[0]).toHaveAttribute('title', 'Bạn không có quyền đổi trạng thái công việc này.');
  expect(cards[1]).toHaveAttribute('title', 'Đang chờ phê duyệt — không thể đổi trạng thái thủ công.');
  expect(cards[2]).toHaveAttribute('title', 'Công việc đã hoàn thành không thể di chuyển.');
});

it('explains project lock when projectLocked is true', () => {
  setup({ ...task, canChangeStatus: false }, 'p', [], { projectLocked: true });
  const [card] = within(screen.getByRole('region', { name: 'Đang làm' })).getAllByRole('article');
  expect(card).toHaveAttribute('title', 'Dự án đang bị khóa — không thể đổi trạng thái công việc.');
});

it('drags a todo card by its card body to In progress and marks disallowed columns', () => {
  jest.useFakeTimers();
  try {
    setup(null, 'p', [], { todoItems: [todoTask] });
    mockColumnRects();
    const [card] = within(screen.getByRole('region', { name: 'Cần làm' })).getAllByRole('article');
    expect(card).toHaveClass('kanban-card--draggable');

    fireEvent.mouseDown(card, { button: 0, clientX: 50, clientY: 80 });
    fireEvent.mouseMove(document, { clientX: 200, clientY: 120 });
    act(() => { jest.advanceTimersByTime(60); });
    fireEvent.mouseMove(document, { clientX: 205, clientY: 120 });

    expect(screen.getByRole('region', { name: 'Đang làm' })).toHaveAttribute('data-drop-state', 'eligible');
    expect(screen.getByRole('region', { name: 'Chờ duyệt' })).toHaveAttribute('data-drop-state', 'disallowed');
    expect(screen.getByRole('region', { name: 'Hoàn thành' })).toHaveAttribute('data-drop-state', 'disallowed');

    fireEvent.mouseUp(document, { clientX: 205, clientY: 120 });
    act(() => { jest.advanceTimersByTime(60); });

    expect(move).toHaveBeenCalledWith(todoTask, 'in_progress');
  } finally {
    jest.useRealTimers();
  }
});

it('moves a todo card when dropped on the In progress header', () => {
  jest.useFakeTimers();
  try {
    setup(null, 'p', [], { todoItems: [todoTask] });
    mockColumnRects();
    const [card] = within(screen.getByRole('region', { name: 'Cần làm' })).getAllByRole('article');
    fireEvent.mouseDown(card, { button: 0, clientX: 50, clientY: 80 });
    fireEvent.mouseMove(document, { clientX: 200, clientY: 20 });
    act(() => { jest.advanceTimersByTime(60); });
    fireEvent.mouseMove(document, { clientX: 205, clientY: 20 });
    fireEvent.mouseUp(document, { clientX: 205, clientY: 20 });
    act(() => { jest.advanceTimersByTime(60); });
    expect(move).toHaveBeenCalledWith(todoTask, 'in_progress');
  } finally {
    jest.useRealTimers();
  }
});

it('does nothing when dropping a todo card onto a disallowed column', () => {
  jest.useFakeTimers();
  try {
    setup(null, 'p', [], { todoItems: [todoTask] });
    mockColumnRects();
    const [card] = within(screen.getByRole('region', { name: 'Cần làm' })).getAllByRole('article');

    fireEvent.mouseDown(card, { button: 0, clientX: 50, clientY: 80 });
    fireEvent.mouseMove(document, { clientX: 520, clientY: 120 });
    act(() => { jest.advanceTimersByTime(60); });
    fireEvent.mouseUp(document, { clientX: 520, clientY: 120 });
    act(() => { jest.advanceTimersByTime(60); });

    expect(move).not.toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});

it('confirms review when dragging an in_progress card onto In review via whole-card drag', () => {
  jest.useFakeTimers();
  try {
    setup(task, 'p');
    mockColumnRects();
    const [card] = within(screen.getByRole('region', { name: 'Đang làm' })).getAllByRole('article');

    fireEvent.mouseDown(card, { button: 0, clientX: 200, clientY: 80 });
    fireEvent.mouseMove(document, { clientX: 380, clientY: 120 });
    act(() => { jest.advanceTimersByTime(60); });
    fireEvent.mouseMove(document, { clientX: 385, clientY: 120 });
    fireEvent.mouseUp(document, { clientX: 385, clientY: 120 });
    act(() => { jest.advanceTimersByTime(60); });

    expect(move).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận gửi duyệt' }));
    expect(move).toHaveBeenCalledWith(task, 'in_review' as TaskStatus);
  } finally {
    jest.useRealTimers();
  }
});

it('shows a localized error after a failed move', async () => {
  move.mockRejectedValueOnce(new Error('failure'));
  setup();
  fireEvent.click(screen.getByRole('button', { name: 'Chuyển PR-1' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Cần làm' }));
  expect(await screen.findByText('Không thể chuyển công việc. Vui lòng thử lại.')).toBeInTheDocument();
});

it('opens ?task= drawer on normal link click while preserving href for ctrl/middle click', () => {
  setup();
  const titleLink = screen.getByRole('link', { name: 'Test task' });
  fireEvent.click(titleLink, { ctrlKey: true });
  expect(screen.getByTestId('loc')).toHaveTextContent('/projects/p/tasks');
  fireEvent.click(titleLink);
  expect(screen.getByTestId('loc')).toHaveTextContent('/projects/p/tasks?task=1');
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
