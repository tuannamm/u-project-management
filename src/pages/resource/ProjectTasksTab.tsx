import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ExportButton } from '../../components/resource/ExportButton';
import {
  resourceApi,
  type SortOrder,
  type TaskPriority,
  type TaskSort,
  type TaskStatus,
} from '../../api/resourceApi';
import { Alert } from '../../components/kit/Alert';
import { Avatar } from '../../components/kit/Avatar';
import { Button } from '../../components/kit/Button';
import { DataTable } from '../../components/kit/DataTable';
import { EmptyState } from '../../components/kit/EmptyState';
import { Input } from '../../components/kit/Field';
import { CursorPagination, Pagination } from '../../components/kit/Pagination';
import { Select, type SelectOption } from '../../components/kit/Select';
import { IconCheckSquare, IconPlus, IconSearch } from '../../components/kit/icons';
import {
  PRIORITIES,
  PRIORITY_LABEL,
  PRIORITY_TONE,
  TASK_STATUSES,
  TASK_STATUS_LABEL,
} from '../../components/resource/labels';
import { StatusBadge, TASK_TONE } from '../../components/resource/StatusBadge';
import { TypeBadge } from '../../components/resource/TypeBadge';
import { TypeFilter } from '../../components/resource/TypeSelect';
import { useLoad } from '../../hooks/useLoad';
import { useUserNames } from '../../hooks/useUserNames';
import { formatDate } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { useProject } from './projectContext';
import { useAuth } from '../../auth/AuthProvider';
import { TaskBoard } from '../../components/resource/kanban/TaskBoard';
import { TaskViewSwitcher, useTaskView } from './TaskViewSwitcher';
import { CreateTaskDialog } from './task/CreateTaskDialog';

const LIMIT = 10;

type TaskSortKey = 'number:desc' | 'number:asc' | 'createdAt:desc' | 'createdAt:asc';

/** Tab Công việc của dự án: bộ lọc, sắp xếp, phân trang con trỏ và hộp thoại tạo mới. */
export function ProjectTasksTab() {
  const { t } = useTranslation('tasks');
  const statusOptions: SelectOption[] = [{ value: '', label: t('allStatuses') }, ...TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABEL[s] }))];
  const priorityOptions: SelectOption[] = [{ value: '', label: t('allPriorities') }, ...PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))];
  const sortOptions: SelectOption[] = [
    { value: 'number:desc', label: t('newestKey') }, { value: 'number:asc', label: t('oldestKey') },
    { value: 'createdAt:desc', label: t('newest') }, { value: 'createdAt:asc', label: t('oldest') },
  ];
  const { project, members, canManage } = useProject();
  const { api } = usePermissions();
  const { user } = useAuth();
  const [view, setView] = useTaskView('project');
  const [boardKey, setBoardKey] = useState(0);
  const resource = useMemo(() => resourceApi(api), [api]);
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [priority, setPriority] = useState<TaskPriority | ''>('');
  const [assigneeId, setAssigneeId] = useState('');
  const [typeId, setTypeId] = useState('');
  const [sortKey, setSortKey] = useState<TaskSortKey>('number:desc');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const [sort, order] = sortKey.split(':') as [TaskSort, SortOrder];

  const boardFilters = useMemo(() => ({ priority: priority || undefined, assigneeId: assigneeId || undefined, typeId: typeId || undefined, search: search || undefined, sort, order }), [priority, assigneeId, typeId, search, sort, order]);

  const load = useCallback(
    () => view === 'board' ? Promise.resolve(null) :
      resource.listTasks(project.id, {
        status: status || undefined,
        priority: priority || undefined,
        assigneeId: assigneeId || undefined,
        typeId: typeId || undefined,
        search: search || undefined,
        sort,
        order,
        limit: LIMIT,
        cursor: currentCursor,
      }),
    [resource, project.id, status, priority, assigneeId, typeId, search, sort, order, currentCursor, view],
  );
  const { data, error, loading, reload } = useLoad(load);

  const missingIds = useMemo(() => {
    const ids = members.map((m) => m.userId);
    for (const task of data?.items ?? []) {
      if (task.assigneeId && !task.assigneeName?.trim()) ids.push(task.assigneeId);
    }
    return ids;
  }, [members, data?.items]);
  const nameOf = useUserNames(missingIds);

  const assigneeOptions = useMemo<SelectOption[]>(
    () => [
      { value: '', label: t('allAssignees') },
      ...members.map((m) => ({ value: m.userId, label: nameOf(m.userId) })),
    ],
    [members, nameOf, t],
  );

  const hasFilters = Boolean((view === 'list' && status) || priority || assigneeId || typeId || search || draft || sortKey !== 'number:desc');

  function submit(event: FormEvent) {
    event.preventDefault();
    setCursorStack([]);
    setSearch(draft.trim());
  }

  function clearFilters() {
    setDraft('');
    setSearch('');
    if (view === 'list') setStatus('');
    setPriority('');
    setAssigneeId('');
    setTypeId('');
    setSortKey('number:desc');
    setCursorStack([]);
  }

  const emptyNode =
    status || priority || assigneeId || typeId || search ? (
      <EmptyState
        icon={<IconCheckSquare />}
        title={t('noMatching')}
        action={
          <Button variant="secondary" size="sm" onClick={clearFilters}>
            {t('clearFilters')}
          </Button>
        }
      >
        {t('adjustFilters')}
      </EmptyState>
    ) : (
      <EmptyState
        icon={<IconCheckSquare />}
        title={t('noTasks')}
        action={
          project.status === 'active' ? (
            <Button size="sm" onClick={() => setCreating(true)}>
              <IconPlus aria-hidden="true" />
              {t('add')}
            </Button>
          ) : undefined
        }
      >
        {project.status === 'active'
          ? t('firstTask')
          : project.status === 'submitted'
            ? t('pendingLocked')
            : project.status === 'completed'
              ? t('completedLocked')
              : t('archivedLocked')}
      </EmptyState>
    );

  const pageInfo = data?.pageInfo;

  return (
    <div>
      <div className="pm-tab-head">
        <h2>{t('tasks')}</h2>
        <div className="pm-task-header-actions">
          <ExportButton type="project-tasks" params={{ projectId: project.id }} filters={{ ...boardFilters, status: view === 'list' ? status || undefined : undefined }} />
          <TaskViewSwitcher view={view} onChange={(next) => { setCursorStack([]); setView(next); }} />
          {project.status === 'active' && (
            <Button size="sm" onClick={() => setCreating(true)}>
              <IconPlus aria-hidden="true" />
              {t('add')}
            </Button>
          )}
        </div>
      </div>

      <form className="pm-toolbar pm-tab-toolbar" role="search" onSubmit={submit}>
        <div className="pm-toolbar__search">
          <IconSearch aria-hidden="true" />
          <Input
            aria-label={t('searchTasks')}
            placeholder={t('searchPlaceholder')}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
        </div>
        {view === 'list' && <div className="pm-toolbar__select">
          <Select
            aria-label={t('filterStatus')}
            items={statusOptions}
            value={status}
            onValueChange={(next) => {
              setCursorStack([]);
              setStatus((next ?? '') as TaskStatus | '');
            }}
          />
        </div>}
        <div className="pm-toolbar__select">
          <Select
            aria-label={t('filterPriority')}
            items={priorityOptions}
            value={priority}
            onValueChange={(next) => {
              setCursorStack([]);
              setPriority((next ?? '') as TaskPriority | '');
            }}
          />
        </div>
        <div className="pm-toolbar__select">
          <Select
            aria-label={t('filterAssignee')}
            items={assigneeOptions}
            value={assigneeId}
            onValueChange={(next) => {
              setCursorStack([]);
              setAssigneeId(next ?? '');
            }}
          />
        </div>
        <Button type="button" variant="secondary" aria-pressed={Boolean(user?.id && assigneeId === user.id)} disabled={!user?.id} onClick={() => { setCursorStack([]); setAssigneeId(assigneeId === user?.id ? '' : user?.id ?? ''); }}>{t('kanbanOnlyMine')}</Button>
        <TypeFilter
          kind="task"
          value={typeId}
          onChange={(next) => {
            setCursorStack([]);
            setTypeId(next);
          }}
        />
        <div className="pm-toolbar__select">
          <Select
            aria-label={t('sortTasks')}
            items={sortOptions}
            value={sortKey}
            onValueChange={(next) => {
              setCursorStack([]);
              setSortKey((next ?? 'number:desc') as TaskSortKey);
            }}
          />
        </div>
        <div className="pm-toolbar__actions">
          <Button type="submit" variant="secondary">
            {t('search')}
          </Button>
          {hasFilters && (
            <Button type="button" variant="ghost" onClick={clearFilters}>
              {t('clearFilters')}
            </Button>
          )}
        </div>
      </form>

      {view === 'board' && <TaskBoard key={boardKey} resource={resource} projectId={project.id} filters={boardFilters} onCreate={project.status === 'active' ? () => setCreating(true) : undefined} />}

      {view === 'list' && error && (
        <Alert
          tone="err"
          title={t('loadError')}
          action={
            <Button variant="secondary" size="sm" onClick={reload}>
              {t('retry')}
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      {view === 'list' && !error && (
        <DataTable
          caption={t('taskList')}
          loading={loading && !data}
          loadingRows={5}
          rows={data?.items ?? []}
          rowKey={(task) => task.id}
          empty={emptyNode}
          columns={[
            {
              key: 'key',
              header: t('key'),
              render: (task) => (
                <Link className="dtx-id" to={`/tasks/${task.id}`}>
                  {task.key}
                </Link>
              ),
            },
            {
              key: 'title',
              header: t('title'),
              render: (task) => <Link to={`/tasks/${task.id}`}>{task.title}</Link>,
            },
            {
              key: 'type',
              header: t('type'),
              render: (task) => <TypeBadge type={task.type} />,
            },
            {
              key: 'status',
              header: t('status'),
              render: (task) => (
                <StatusBadge tone={TASK_TONE[task.status]} dot>
                  {TASK_STATUS_LABEL[task.status]}
                </StatusBadge>
              ),
            },
            {
              key: 'priority',
              header: t('priority'),
              render: (task) => (
                <StatusBadge tone={PRIORITY_TONE[task.priority]}>
                  {PRIORITY_LABEL[task.priority]}
                </StatusBadge>
              ),
            },
            {
              key: 'assignee',
              header: t('assignee'),
              render: (task) => {
                if (!task.assigneeId) return <span className="hint">{t('unassigned')}</span>;
                const label = task.assigneeName?.trim() || nameOf(task.assigneeId);
                return (
                  <span className="pm-user-cell">
                    <Avatar size="sm" shape="circle" name={label} title="" />
                    <span className="pm-user-cell__name">{label}</span>
                  </span>
                );
              },
            },
            {
              key: 'due',
              header: t('due'),
              render: (task) => (
                <span className="dtx-num">{formatDate(task.dueDate ?? undefined)}</span>
              ),
            },
          ]}
        />
      )}

      {view === 'list' && !error && data && (data.items.length > 0 || cursorStack.length > 0) && (
        <div className="pm-card-foot pm-tab-foot">
          {pageInfo ? (
            <CursorPagination
              hasPrev={cursorStack.length > 0}
              hasNext={Boolean(pageInfo.hasNext && pageInfo.nextCursor)}
              loading={loading}
              pageLabel={t('page', { number: cursorStack.length + 1 })}
              summary={t('count', { count: data.items.length })}
              onPrev={() => setCursorStack((stack) => stack.slice(0, -1))}
              onNext={() => {
                const next = pageInfo.nextCursor;
                if (next) setCursorStack((stack) => [...stack, next]);
              }}
            />
          ) : (
            data.total !== undefined &&
            data.limit !== undefined && (
              <Pagination
                page={data.page ?? 1}
                total={data.total}
                pageSize={data.limit}
                itemLabel={t('taskItem')}
                onPageChange={() => undefined}
              />
            )
          )}
        </div>
      )}

      <CreateTaskDialog
        open={creating}
        onOpenChange={setCreating}
        onDone={() => {
          setCreating(false);
          setCursorStack([]);
          if (view === 'board') setBoardKey((key) => key + 1);
          else reload();
        }}
        canAssignAny={canManage}
      />
    </div>
  );
}
