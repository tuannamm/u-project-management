import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ExportButton } from '../../components/resource/ExportButton';
import { resourceApi, type SortOrder, type TaskSort, type TaskStatus } from '../../api/resourceApi';
import { Alert } from '../../components/kit/Alert';
import { Button } from '../../components/kit/Button';
import { Card } from '../../components/kit/Card';
import { DataTable } from '../../components/kit/DataTable';
import { EmptyState } from '../../components/kit/EmptyState';
import { CursorPagination, Pagination } from '../../components/kit/Pagination';
import { Select, type SelectOption } from '../../components/kit/Select';
import { IconCheckSquare } from '../../components/kit/icons';
import { LinkButton } from '../../components/resource/LinkButton';
import { PRIORITY_LABEL, PRIORITY_TONE, TASK_STATUSES, TASK_STATUS_LABEL } from '../../components/resource/labels';
import { StatusBadge, TASK_TONE } from '../../components/resource/StatusBadge';
import { TypeBadge } from '../../components/resource/TypeBadge';
import { TypeFilter } from '../../components/resource/TypeSelect';
import { useLoad } from '../../hooks/useLoad';
import { formatDate } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { TaskBoard } from '../../components/resource/kanban/TaskBoard';
import { TaskViewSwitcher, useTaskView } from './TaskViewSwitcher';
import './project/resource-pages.css';

const LIMIT = 10;

type TaskSortKey = 'number:desc' | 'number:asc' | 'createdAt:desc' | 'createdAt:asc';

/** Công việc được giao cho tôi, ở các dự án tôi còn tham gia. */
export function MyTasksPage() {
  const { t } = useTranslation('tasks');
  const statusOptions: SelectOption[] = [{ value: '', label: t('allStatuses') }, ...TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABEL[s] }))];
  const sortOptions: SelectOption[] = [
    { value: 'number:desc', label: t('newestKey') }, { value: 'number:asc', label: t('oldestKey') },
    { value: 'createdAt:desc', label: t('newest') }, { value: 'createdAt:asc', label: t('oldest') },
  ];
  const { api } = usePermissions();
  const [view, setView] = useTaskView('my-tasks');
  const resource = useMemo(() => resourceApi(api), [api]);
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [sortKey, setSortKey] = useState<TaskSortKey>('number:desc');
  const [typeId, setTypeId] = useState('');
  const [cursorStack, setCursorStack] = useState<string[]>([]);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const [sort, order] = sortKey.split(':') as [TaskSort, SortOrder];

  const boardFilters = useMemo(() => ({ typeId: typeId || undefined, sort, order }), [typeId, sort, order]);

  const load = useCallback(
    () => view === 'board' ? Promise.resolve(null) :
      resource.listMyTasks({
        status: status || undefined,
        typeId: typeId || undefined,
        sort,
        order,
        limit: LIMIT,
        cursor: currentCursor,
      }),
    [resource, status, typeId, sort, order, currentCursor, view],
  );
  const { data, error, loading, reload } = useLoad(load);

  const hasFilters = Boolean((view === 'list' && status) || typeId || sortKey !== 'number:desc');

  function clearFilters() {
    if (view === 'list') setStatus('');
    setTypeId('');
    setSortKey('number:desc');
    setCursorStack([]);
  }

  const emptyNode = status || typeId ? (
    <EmptyState
      icon={<IconCheckSquare />}
      title={t('noFilterMatch')}
      action={
        <Button variant="secondary" size="sm" onClick={clearFilters}>
          {t('clearFilters')}
        </Button>
      }
    >
      {t('tryFilters')}
    </EmptyState>
  ) : (
    <EmptyState
      icon={<IconCheckSquare />}
      title={t('noneAssigned')}
      action={
        <LinkButton to="/projects" variant="secondary" size="sm">
          {t('viewProjects')}
        </LinkButton>
      }
    >
      {t('assignedAppear')}
    </EmptyState>
  );

  const pageInfo = data?.pageInfo;

  return (
    <div className="pm-page">
      <div className="pm-page-head">
        <div>
          <h1>{t('myTasks')}</h1>
          <p className="hint">{t('myTasksDescription')}</p>
        </div>
        <div className="pm-task-header-actions">
          <ExportButton type="my-tasks" filters={{ ...boardFilters, status: view === 'list' ? status || undefined : undefined }} />
          <TaskViewSwitcher view={view} onChange={(next) => { setCursorStack([]); setView(next); }} />
        </div>
      </div>

      <Card>
        <div className="pm-toolbar">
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
          {hasFilters && (
            <div className="pm-toolbar__actions">
              <Button variant="ghost" onClick={clearFilters}>
                {t('clearFilters')}
              </Button>
            </div>
          )}
        </div>

        {view === 'board' && <TaskBoard resource={resource} filters={boardFilters} />}

        {view === 'list' && error && (
          <div className="pm-alert-wrap">
            <Alert
              tone="err"
              title={t('myTasksError')}
              action={
                <Button variant="secondary" size="sm" onClick={reload}>
                  {t('retry')}
                </Button>
              }
            >
              {error}
            </Alert>
          </div>
        )}

        {view === 'list' && !error && (
          <DataTable
            caption={t('myTasks')}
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
                key: 'project',
                header: t('project'),
                render: (task) => (
                  <Link to={`/projects/${task.projectId}/tasks`}>
                    {task.projectName ? `${task.projectKey} · ${task.projectName}` : task.projectKey}
                  </Link>
                ),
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
          <div className="pm-card-foot">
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
      </Card>
    </div>
  );
}
