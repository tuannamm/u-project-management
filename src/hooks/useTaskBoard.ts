import { useCallback, useEffect, useRef, useState } from 'react';
import type { ResourceApi, TaskFilters, TaskListItem, TaskStatus } from '../api/resourceApi';
import { ApiError } from '../api/apiClient';
import { nextStatuses } from '../components/resource/taskRules';

const statuses: TaskStatus[] = ['todo', 'in_progress', 'in_review', 'done'];
type BoardItem = TaskListItem & { version?: number; canChangeStatus?: boolean };
type Column = { items: TaskListItem[]; loading: boolean; error: string | null; hasMore: boolean; cursor: string | null; pages: number };
type Columns = Record<TaskStatus, Column>;
const empty = (): Columns => {
  const column = (): Column => ({ items: [], loading: false, error: null, hasMore: false, cursor: null, pages: 0 });
  return { todo: column(), in_progress: column(), in_review: column(), done: column() };
};

export function useTaskBoard({ resource, projectId, filters }: { resource: ResourceApi; projectId?: string; filters: TaskFilters }) {
  const [columns, setColumns] = useState<Columns>(empty);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());
  const state = useRef(columns);
  const generation = useRef(0);
  const accessDenied = useRef(false);
  const requests = useRef<Record<TaskStatus, number>>({ todo: 0, in_progress: 0, in_review: 0, done: 0 });
  const pending = useRef(new Map<string, BoardItem>());
  const busy = useRef(new Set<string>());
  const unresolved = useRef(new Map<string, { item: BoardItem; from: TaskStatus; to: TaskStatus; checked: Set<TaskStatus> }>());
  const reconciliation = useRef<Promise<void>>(Promise.resolve());
  const update = useCallback((fn: (current: Columns) => Columns) => {
    state.current = fn(state.current);
    setColumns(state.current);
  }, []);

  const fetchColumn = useCallback(async (status: TaskStatus, refresh = false) => {
    const current = state.current[status];
    if (!refresh && (current.loading || (current.pages > 0 && !current.hasMore))) return;
    const request = ++requests.current[status];
    const epoch = generation.current;
    const count = refresh ? Math.max(current.pages, 1) : 1;
    let cursor = refresh ? null : current.cursor;
    let items: TaskListItem[] = refresh ? [] : current.items;
    let pages = refresh ? 0 : current.pages;
    let hasMore = false;
    update(board => ({ ...board, [status]: { ...board[status], loading: true, error: null } }));
    try {
      for (let i = 0; i < count; i++) {
        const params = { ...filters, status, limit: 20, cursor: cursor || undefined, anchor: undefined };
        const result = projectId ? await resource.listTasks(projectId, params) : await resource.listMyTasks(params);
        if (epoch !== generation.current || request !== requests.current[status]) return;
        const seen = new Set(items.map(item => item.id));
        items = [...items, ...result.items.filter(item => !seen.has(item.id) && !!seen.add(item.id))];
        pages++;
        cursor = result.pageInfo?.nextCursor || null;
        hasMore = Boolean(result.pageInfo?.hasNext && cursor);
        if (!hasMore) break;
      }
      const resolved = new Set<string>();
      unresolved.current.forEach((entry, id) => {
        if (status !== entry.from && status !== entry.to) return;
        entry.checked.add(status);
        if (items.some(item => item.id === id) || (entry.checked.has(entry.from) && entry.checked.has(entry.to))) {
          unresolved.current.delete(id);
          resolved.add(id);
        }
      });
      update(board => {
        const overlays = [...pending.current.values(), ...[...unresolved.current.values()].map(entry => entry.item)];
        const ids = new Set(overlays.map(item => item.id));
        const visible = items.filter(item => !ids.has(item.id));
        visible.unshift(...overlays.filter(item => item.status === status));
        const visibleIds = new Set(visible.map(item => item.id));
        const next = { ...board };
        statuses.forEach(other => {
          if (other !== status) next[other] = { ...board[other], items: board[other].items.filter(item => !visibleIds.has(item.id) && !resolved.has(item.id)) };
        });
        next[status] = { items: visible, loading: false, error: null, hasMore, cursor, pages };
        return next;
      });
    } catch (error) {
      if (epoch !== generation.current || request !== requests.current[status]) return;
      const denied = error instanceof ApiError && [401, 403, 404].includes(error.status);
      if (denied) {
        accessDenied.current = true;
        generation.current++;
        unresolved.current.clear();
        pending.current.clear();
        busy.current.clear();
        setPendingIds(new Set());
      }
      update(board => {
        const next = denied ? empty() : { ...board };
        next[status] = { ...next[status], loading: false, error: error instanceof Error ? error.message : String(error) };
        return next;
      });
    }
  }, [filters, projectId, resource, update]);

  useEffect(() => {
    const currentGeneration = generation;
    currentGeneration.current++;
    accessDenied.current = false;
    pending.current.clear();
    unresolved.current.clear();
    busy.current.clear();
    setPendingIds(new Set());
    state.current = empty();
    setColumns(state.current);
    statuses.forEach(status => { void fetchColumn(status); });
    return () => { currentGeneration.current++; };
  }, [fetchColumn]);

  const move = useCallback(async (input: TaskListItem, to: TaskStatus) => {
    const item = state.current[input.status].items.find(task => task.id === input.id) as BoardItem | undefined;
    if (!item || busy.current.has(input.id) || item.canChangeStatus !== true || typeof item.version !== 'number' || !Number.isFinite(item.version) || !nextStatuses(item.status).includes(to)) {
      throw new Error('Task status change is not allowed');
    }
    const epoch = generation.current;
    busy.current.add(item.id);
    const optimistic = { ...item, status: to };
    pending.current.set(item.id, optimistic);
    setPendingIds(new Set(busy.current));
    update(board => ({ ...board,
      [item.status]: { ...board[item.status], items: board[item.status].items.filter(task => task.id !== item.id) },
      [to]: { ...board[to], items: [optimistic, ...board[to].items.filter(task => task.id !== item.id)] },
    }));
    let failure: unknown;
    let failed = false;
    try {
      const saved = await resource.changeStatus(item.id, to, item.version);
      if (epoch === generation.current) pending.current.set(item.id, { ...optimistic, version: saved.version, canChangeStatus: false });
    } catch (error) {
      failed = true;
      failure = error;
      if (epoch === generation.current) pending.current.set(item.id, { ...item, canChangeStatus: false });
    }
    const reconcile = reconciliation.current.then(async () => {
      if (epoch !== generation.current) return;
      const fallback = pending.current.get(item.id)!;
      pending.current.delete(item.id);
      unresolved.current.set(item.id, { item: fallback, from: item.status, to, checked: new Set() });
      update(board => {
        const next = { ...board };
        statuses.forEach(status => { next[status] = { ...board[status], items: board[status].items.filter(task => task.id !== item.id) }; });
        next[fallback.status] = { ...next[fallback.status], items: [fallback, ...next[fallback.status].items] };
        return next;
      });
      await Promise.all([fetchColumn(item.status, true), fetchColumn(to, true)]);
      if (epoch === generation.current) {
        busy.current.delete(item.id);
        setPendingIds(new Set(busy.current));
      }
    });
    reconciliation.current = reconcile;
    await reconcile;
    if (failed) throw failure;
  }, [fetchColumn, resource, update]);

  const refresh = useCallback(() => {
    if (accessDenied.current) accessDenied.current = false;
    statuses.forEach(column => { void fetchColumn(column, true); });
  }, [fetchColumn]);

  return { columns, loadMore: (status: TaskStatus) => { void fetchColumn(status); }, retry: (status: TaskStatus) => {
    if (accessDenied.current) {
      accessDenied.current = false;
      statuses.forEach(column => { void fetchColumn(column, true); });
    } else {
      void fetchColumn(status, true);
    }
  }, refresh, move, pendingIds };
}
