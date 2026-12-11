import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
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
import './project/resource-pages.css';

const LIMIT = 10;

type TaskSortKey = 'number:desc' | 'number:asc' | 'createdAt:desc' | 'createdAt:asc';

const STATUS_OPTIONS: SelectOption[] = [
  { value: '', label: 'Mọi trạng thái' },
  ...TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABEL[s] })),
];

const SORT_OPTIONS: SelectOption[] = [
  { value: 'number:desc', label: 'Mã mới nhất' },
  { value: 'number:asc', label: 'Mã cũ nhất' },
  { value: 'createdAt:desc', label: 'Ngày tạo mới nhất' },
  { value: 'createdAt:asc', label: 'Ngày tạo cũ nhất' },
];

/** Công việc được giao cho tôi, ở các dự án tôi còn tham gia. */
export function MyTasksPage() {
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [sortKey, setSortKey] = useState<TaskSortKey>('number:desc');
  const [typeId, setTypeId] = useState('');
  const [cursorStack, setCursorStack] = useState<string[]>([]);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const [sort, order] = sortKey.split(':') as [TaskSort, SortOrder];

  const load = useCallback(
    () =>
      resource.listMyTasks({
        status: status || undefined,
        typeId: typeId || undefined,
        sort,
        order,
        limit: LIMIT,
        cursor: currentCursor,
      }),
    [resource, status, typeId, sort, order, currentCursor],
  );
  const { data, error, loading, reload } = useLoad(load);

  const hasFilters = Boolean(status || typeId || sortKey !== 'number:desc');

  function clearFilters() {
    setStatus('');
    setTypeId('');
    setSortKey('number:desc');
    setCursorStack([]);
  }

  const emptyNode = status || typeId ? (
    <EmptyState
      icon={<IconCheckSquare />}
      title="Không có công việc khớp bộ lọc"
      action={
        <Button variant="secondary" size="sm" onClick={clearFilters}>
          Xóa bộ lọc
        </Button>
      }
    >
      Thử đổi bộ lọc để xem thêm công việc của bạn.
    </EmptyState>
  ) : (
    <EmptyState
      icon={<IconCheckSquare />}
      title="Bạn chưa được giao công việc nào."
      action={
        <LinkButton to="/projects" variant="secondary" size="sm">
          Xem danh sách dự án
        </LinkButton>
      }
    >
      Các công việc được giao cho bạn sẽ xuất hiện tại đây.
    </EmptyState>
  );

  const pageInfo = data?.pageInfo;

  return (
    <div className="pm-page">
      <div className="pm-page-head">
        <div>
          <h1>Công việc của tôi</h1>
          <p className="hint">Theo dõi các công việc đang được giao cho bạn trên toàn bộ dự án tham gia.</p>
        </div>
      </div>

      <Card>
        <div className="pm-toolbar">
          <div className="pm-toolbar__select">
            <Select
              aria-label="Lọc theo trạng thái"
              items={STATUS_OPTIONS}
              value={status}
              onValueChange={(next) => {
                setCursorStack([]);
                setStatus((next ?? '') as TaskStatus | '');
              }}
            />
          </div>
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
              aria-label="Sắp xếp công việc"
              items={SORT_OPTIONS}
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
                Xóa bộ lọc
              </Button>
            </div>
          )}
        </div>

        {error && (
          <div className="pm-alert-wrap">
            <Alert
              tone="err"
              title="Không tải được công việc của tôi"
              action={
                <Button variant="secondary" size="sm" onClick={reload}>
                  Thử lại
                </Button>
              }
            >
              {error}
            </Alert>
          </div>
        )}

        {!error && (
          <DataTable
            caption="Công việc của tôi"
            loading={loading && !data}
            loadingRows={5}
            rows={data?.items ?? []}
            rowKey={(task) => task.id}
            empty={emptyNode}
            columns={[
              {
                key: 'key',
                header: 'Mã',
                render: (task) => (
                  <Link className="dtx-id" to={`/tasks/${task.id}`}>
                    {task.key}
                  </Link>
                ),
              },
              {
                key: 'title',
                header: 'Tiêu đề',
                render: (task) => <Link to={`/tasks/${task.id}`}>{task.title}</Link>,
              },
              {
                key: 'project',
                header: 'Dự án',
                render: (task) => (
                  <Link to={`/projects/${task.projectId}/tasks`}>
                    {task.projectName ? `${task.projectKey} · ${task.projectName}` : task.projectKey}
                  </Link>
                ),
              },
              {
                key: 'type',
                header: 'Loại',
                render: (task) => <TypeBadge type={task.type} />,
              },
              {
                key: 'status',
                header: 'Trạng thái',
                render: (task) => (
                  <StatusBadge tone={TASK_TONE[task.status]} dot>
                    {TASK_STATUS_LABEL[task.status]}
                  </StatusBadge>
                ),
              },
              {
                key: 'priority',
                header: 'Ưu tiên',
                render: (task) => (
                  <StatusBadge tone={PRIORITY_TONE[task.priority]}>
                    {PRIORITY_LABEL[task.priority]}
                  </StatusBadge>
                ),
              },
              {
                key: 'due',
                header: 'Hạn',
                render: (task) => (
                  <span className="dtx-num">{formatDate(task.dueDate ?? undefined)}</span>
                ),
              },
            ]}
          />
        )}

        {!error && data && (data.items.length > 0 || cursorStack.length > 0) && (
          <div className="pm-card-foot">
            {pageInfo ? (
              <CursorPagination
                hasPrev={cursorStack.length > 0}
                hasNext={Boolean(pageInfo.hasNext && pageInfo.nextCursor)}
                loading={loading}
                pageLabel={`Trang ${cursorStack.length + 1}`}
                summary={`Đang hiển thị ${data.items.length} công việc`}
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
                  itemLabel="công việc"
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
