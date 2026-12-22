import { act, renderHook, waitFor } from '@testing-library/react';
import type { ResourceApi, TaskListItem, TaskStatus } from '../api/resourceApi';
import { useTaskBoard } from './useTaskBoard';
import { ApiError } from '../api/apiClient';

const task = (id: string, status: TaskStatus = 'todo') => ({ id, status, version: 1, canChangeStatus: true } as TaskListItem);
const page = (items: TaskListItem[] = [], cursor: string | null = null) => ({ items, pageInfo: { limit: 20, hasNext: !!cursor, hasPrev: false, nextCursor: cursor, prevCursor: null } });
const deferred = <T,>() => { let resolve!: (value: T) => void; let reject!: (error: Error) => void; const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const filters = {};

it('loads four columns independently, deduplicates pages and retries failures', async () => {
  const second = deferred<ReturnType<typeof page>>();
  const listTasks = jest.fn((_id, params) => {
    if (params.status === 'done') return Promise.reject(new Error('offline'));
    if (params.status === 'todo' && params.cursor) return second.promise;
    return Promise.resolve(params.status === 'todo' ? page([task('a')], 'next') : page());
  });
  const resource = { listTasks } as unknown as ResourceApi;
  const { result } = renderHook(() => useTaskBoard({ resource, projectId: 'p', filters }));
  await waitFor(() => expect(result.current.columns.todo.hasMore).toBe(true));
  expect(listTasks).toHaveBeenCalledTimes(4);
  expect(listTasks).toHaveBeenCalledWith('p', expect.objectContaining({ status: 'todo', limit: 20 }));
  act(() => { result.current.loadMore('todo'); result.current.loadMore('todo'); });
  expect(listTasks).toHaveBeenCalledTimes(5);
  await act(async () => second.resolve(page([task('a'), task('b')])));
  expect(result.current.columns.todo.items.map(item => item.id)).toEqual(['a', 'b']);
  expect(result.current.columns.todo.hasMore).toBe(false);
  await waitFor(() => expect(result.current.columns.done.error).toBe('offline'));
  act(() => result.current.retry('done'));
  await waitFor(() => expect(listTasks).toHaveBeenCalledTimes(6));
});

it('ignores responses from the previous project and uses the My Tasks endpoint', async () => {
  const old = deferred<ReturnType<typeof page>>();
  const resource = { listTasks: jest.fn(() => old.promise), listMyTasks: jest.fn(p => Promise.resolve(page(p.status === 'todo' ? [task('new')] : []))) } as unknown as ResourceApi;
  const { result, rerender } = renderHook(({ projectId }) => useTaskBoard({ resource, projectId, filters }), { initialProps: { projectId: 'old' as string | undefined } });
  rerender({ projectId: undefined });
  await waitFor(() => expect(result.current.columns.todo.items[0]?.id).toBe('new'));
  await act(async () => old.resolve(page([task('old')])));
  expect(result.current.columns.todo.items[0].id).toBe('new');
  expect(resource.listMyTasks).toHaveBeenCalledTimes(4);
});

it('locks missing permission or version and rejects invalid or repeated moves', async () => {
  const save = deferred<any>();
  const items = [task('a'), { ...task('b'), canChangeStatus: false }, { ...task('c'), version: undefined }];
  const resource = { listTasks: jest.fn((_id, p) => Promise.resolve(page(p.status === 'todo' ? items : []))), changeStatus: jest.fn(() => save.promise) } as unknown as ResourceApi;
  const { result } = renderHook(() => useTaskBoard({ resource, projectId: 'p', filters }));
  await waitFor(() => expect(result.current.columns.todo.items).toHaveLength(3));
  await expect(result.current.move(items[1], 'in_progress')).rejects.toThrow();
  await expect(result.current.move(items[2], 'in_progress')).rejects.toThrow();
  await expect(result.current.move(items[0], 'done')).rejects.toThrow();
  let moving!: Promise<void>;
  act(() => { moving = result.current.move(items[0], 'in_progress'); });
  expect(result.current.pendingIds.has('a')).toBe(true);
  await expect(result.current.move(items[0], 'in_progress')).rejects.toThrow();
  expect(resource.changeStatus).toHaveBeenCalledWith('a', 'in_progress', 1);
  await act(async () => { save.resolve({ version: 2 }); await moving; });
});

it('reconciles an ambiguous failed save from the server and preserves the original error', async () => {
  let saved = false;
  const error = new Error('network lost');
  const resource = { listTasks: jest.fn((_id, p) => Promise.resolve(page((saved ? p.status === 'in_progress' : p.status === 'todo') ? [task('a', saved ? 'in_progress' : 'todo')] : []))), changeStatus: jest.fn(() => { saved = true; return Promise.reject(error); }) } as unknown as ResourceApi;
  const { result } = renderHook(() => useTaskBoard({ resource, projectId: 'p', filters }));
  await waitFor(() => expect(result.current.columns.todo.items).toHaveLength(1));
  await act(async () => { await expect(result.current.move(task('a'), 'in_progress')).rejects.toBe(error); });
  expect(result.current.columns.todo.items).toHaveLength(0);
  expect(result.current.columns.in_progress.items.map(item => item.id)).toEqual(['a']);
});

it('keeps concurrent optimistic moves while earlier reconciliation is in flight', async () => {
  const a = deferred<any>(); const b = deferred<any>();
  const refresh = deferred<ReturnType<typeof page>>();
  let calls = 0;
  const resource = { listTasks: jest.fn((_id, p) => { if (++calls > 4 && p.status === 'todo' && calls === 5) return refresh.promise; return Promise.resolve(page(p.status === 'todo' ? [task('a'), task('b')] : [])); }), changeStatus: jest.fn(id => id === 'a' ? a.promise : b.promise) } as unknown as ResourceApi;
  const { result } = renderHook(() => useTaskBoard({ resource, projectId: 'p', filters }));
  await waitFor(() => expect(result.current.columns.todo.items).toHaveLength(2));
  let first!: Promise<void>; let second!: Promise<void>;
  act(() => { first = result.current.move(task('a'), 'in_progress'); second = result.current.move(task('b'), 'in_progress'); });
  await act(async () => { a.resolve({ version: 2 }); await Promise.resolve(); });
  await act(async () => { b.resolve({ version: 2 }); await Promise.resolve(); });
  expect(result.current.columns.in_progress.items.some(item => item.id === 'b')).toBe(true);
  await act(async () => { refresh.resolve(page([task('a'), task('b')])); await Promise.all([first, second]); });
  expect(result.current.pendingIds.size).toBe(0);
});

it.each(['todo', 'in_progress'] as const)('keeps a locked fallback when the %s refresh fails, then recovers on retry', async failedStatus => {
  let moved = false;
  let fail = true;
  const error = new Error('network lost');
  const resource = { listTasks: jest.fn((_id, p) => {
    if (moved && fail && p.status === failedStatus) return Promise.reject(new Error('refresh failed'));
    return Promise.resolve(page((moved ? p.status === 'in_progress' : p.status === 'todo') ? [task('a', moved ? 'in_progress' : 'todo')] : []));
  }), changeStatus: jest.fn(() => { moved = true; return Promise.reject(error); }) } as unknown as ResourceApi;
  const { result } = renderHook(() => useTaskBoard({ resource, projectId: 'p', filters }));
  await waitFor(() => expect(result.current.columns.todo.items).toHaveLength(1));
  await act(async () => { await expect(result.current.move(task('a'), 'in_progress')).rejects.toBe(error); });
  const visible = [...result.current.columns.todo.items, ...result.current.columns.in_progress.items];
  expect(visible).toHaveLength(1);
  expect(failedStatus !== 'in_progress' || visible[0].canChangeStatus === false).toBe(true);
  fail = false;
  act(() => result.current.retry(failedStatus));
  await waitFor(() => expect(result.current.columns[failedStatus].loading).toBe(false));
  expect(result.current.columns[failedStatus].error).toBeNull();
  expect(result.current.columns.todo.items).toHaveLength(0);
  expect(result.current.columns.in_progress.items.map(item => item.id)).toEqual(['a']);
  expect(result.current.columns.in_progress.items[0].canChangeStatus).toBe(true);
});


it('discards unresolved cards on access denial and after filter or project changes', async () => {
  let mode = 'initial';
  const resource = { listTasks: jest.fn((_id, p) => {
    if (mode === 'denied') return Promise.reject(new ApiError({ status: 403 }));
    if (mode === 'empty') return Promise.resolve(page());
    if (mode === 'failed' && p.status === 'in_progress') return Promise.reject(new Error('offline'));
    return Promise.resolve(page(mode === 'initial' && p.status === 'todo' ? [task('a')] : []));
  }), changeStatus: jest.fn(() => { mode = 'failed'; return Promise.reject(new Error('lost')); }) } as unknown as ResourceApi;
  const { result, rerender } = renderHook(({ projectId, selectedFilters }) => useTaskBoard({ resource, projectId, filters: selectedFilters }), { initialProps: { projectId: 'p', selectedFilters: filters } });
  await waitFor(() => expect(result.current.columns.todo.items).toHaveLength(1));
  await act(async () => { await expect(result.current.move(task('a'), 'in_progress')).rejects.toThrow('lost'); });
  expect(result.current.columns.todo.items).toHaveLength(1);
  mode = 'denied';
  act(() => result.current.retry('in_progress'));
  await waitFor(() => expect(result.current.columns.in_progress.error).not.toBeNull());
  expect(result.current.columns.todo.items).toHaveLength(0);
  mode = 'empty';
  rerender({ projectId: 'p', selectedFilters: { search: 'new' } });
  await waitFor(() => expect(result.current.columns.todo.loading).toBe(false));
  expect(result.current.columns.todo.items).toHaveLength(0);
  rerender({ projectId: 'other', selectedFilters: filters });
  await waitFor(() => expect(result.current.columns.todo.loading).toBe(false));
  expect(result.current.columns.todo.items).toHaveLength(0);
});

it.each([401, 403, 404])('reloads all columns after access error %s without accepting stale replies or retrying automatically', async status => {
  const stale = deferred<ReturnType<typeof page>>();
  let mode = 'ready';
  const selectedFilters = { search: 'current' };
  const listTasks = jest.fn((_id, params) => {
    if (mode === 'stale' && params.status === 'done') return stale.promise;
    if (mode === 'denied' && params.status === 'todo') return Promise.reject(new ApiError({ status }));
    return Promise.resolve(page([task(`${mode}-${params.status}`, params.status)]));
  });
  const resource = { listTasks } as unknown as ResourceApi;
  const { result } = renderHook(() => useTaskBoard({ resource, projectId: 'p', filters: selectedFilters }));
  await waitFor(() => expect(result.current.columns.in_progress.items).toHaveLength(1));
  mode = 'stale';
  act(() => result.current.retry('done'));
  mode = 'denied';
  act(() => result.current.retry('todo'));
  await waitFor(() => expect(result.current.columns.todo.error).not.toBeNull());
  expect(Object.values(result.current.columns).flatMap(column => column.items)).toHaveLength(0);
  await act(async () => { stale.resolve(page([task('stale', 'done')])); });
  expect(Object.values(result.current.columns).flatMap(column => column.items)).toHaveLength(0);
  const before = listTasks.mock.calls.length;
  act(() => result.current.retry('todo'));
  await waitFor(() => expect(result.current.columns.todo.error).not.toBeNull());
  expect(listTasks.mock.calls.length - before).toBe(4);
  const afterDenial = listTasks.mock.calls.length;
  await act(async () => { await Promise.resolve(); });
  expect(listTasks).toHaveBeenCalledTimes(afterDenial);
  mode = 'restored';
  act(() => result.current.retry('todo'));
  await waitFor(() => expect(result.current.columns.done.items.map(item => item.id)).toEqual(['restored-done']));
  expect(listTasks.mock.calls.length - afterDenial).toBe(4);
  for (const column of ['todo', 'in_progress', 'in_review', 'done'] as const) {
    expect(result.current.columns[column].items.map(item => item.id)).toEqual([`restored-${column}`]);
    expect(listTasks).toHaveBeenCalledWith('p', expect.objectContaining({ search: 'current', status: column, limit: 20 }));
  }
});
