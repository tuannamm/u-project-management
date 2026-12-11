import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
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
import { CreateTaskDialog } from './task/CreateTaskDialog';

const LIMIT = 10;

type TaskSortKey = 'number:desc' | 'number:asc' | 'createdAt:desc' | 'createdAt:asc';

const STATUS_OPTIONS: SelectOption[] = [
  { value: '', label: 'Mọi trạng thái' },
  ...TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABEL[s] })),
];

const PRIORITY_OPTIONS: SelectOption[] = [
  { value: '', label: 'Mọi mức ưu tiên' },
  ...PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] })),
];

const SORT_OPTIONS: SelectOption[] = [
  { value: 'number:desc', label: 'Mã mới nhất' },
  { value: 'number:asc', label: 'Mã cũ nhất' },
  { value: 'createdAt:desc', label: 'Ngày tạo mới nhất' },
  { value: 'createdAt:asc', label: 'Ngày tạo cũ nhất' },
];

/** Tab Công việc của dự án: bộ lọc, sắp xếp, phân trang con trỏ và hộp thoại tạo mới. */
export function ProjectTasksTab() {
  const { project, members, canManage } = useProject();
  const { api } = usePermissions();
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

  const load = useCallback(
    () =>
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
    [resource, project.id, status, priority, assigneeId, typeId, search, sort, order, currentCursor],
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
      { value: '', label: 'Mọi người thực hiện' },
      ...members.map((m) => ({ value: m.userId, label: nameOf(m.userId) })),
    ],
    [members, nameOf],
  );

  const hasFilters = Boolean(status || priority || assigneeId || typeId || search || draft || sortKey !== 'number:desc');

  function submit(event: FormEvent) {
    event.preventDefault();
    setCursorStack([]);
    setSearch(draft.trim());
  }

  function clearFilters() {
    setDraft('');
    setSearch('');
    setStatus('');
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
        title="Không tìm thấy công việc phù hợp"
        action={
          <Button variant="secondary" size="sm" onClick={clearFilters}>
            Xóa bộ lọc
          </Button>
        }
      >
        Thử điều chỉnh bộ lọc hoặc từ khóa tìm kiếm.
      </EmptyState>
    ) : (
      <EmptyState
        icon={<IconCheckSquare />}
        title="Chưa có công việc nào."
        action={
          project.status === 'active' ? (
            <Button size="sm" onClick={() => setCreating(true)}>
              <IconPlus aria-hidden="true" />
              Thêm công việc
            </Button>
          ) : undefined
        }
      >
        {project.status === 'active'
          ? 'Tạo công việc đầu tiên để bắt đầu theo dõi tiến độ dự án.'
          : project.status === 'submitted'
            ? 'Dự án đang chờ duyệt nên không thể thêm công việc mới.'
            : project.status === 'completed'
              ? 'Dự án đã hoàn tất nên không thể thêm công việc mới.'
              : 'Dự án đang lưu trữ nên không thể thêm công việc mới.'}
      </EmptyState>
    );

  const pageInfo = data?.pageInfo;

  return (
    <div>
      <div className="pm-tab-head">
        <h2>Công việc</h2>
        {project.status === 'active' && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <IconPlus aria-hidden="true" />
            Thêm công việc
          </Button>
        )}
      </div>

      <form className="pm-toolbar pm-tab-toolbar" role="search" onSubmit={submit}>
        <div className="pm-toolbar__search">
          <IconSearch aria-hidden="true" />
          <Input
            aria-label="Tìm công việc"
            placeholder="Tiêu đề, mã công việc…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
        </div>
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
        <div className="pm-toolbar__select">
          <Select
            aria-label="Lọc theo độ ưu tiên"
            items={PRIORITY_OPTIONS}
            value={priority}
            onValueChange={(next) => {
              setCursorStack([]);
              setPriority((next ?? '') as TaskPriority | '');
            }}
          />
        </div>
        <div className="pm-toolbar__select">
          <Select
            aria-label="Lọc theo người thực hiện"
            items={assigneeOptions}
            value={assigneeId}
            onValueChange={(next) => {
              setCursorStack([]);
              setAssigneeId(next ?? '');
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
        <div className="pm-toolbar__actions">
          <Button type="submit" variant="secondary">
            Tìm kiếm
          </Button>
          {hasFilters && (
            <Button type="button" variant="ghost" onClick={clearFilters}>
              Xóa bộ lọc
            </Button>
          )}
        </div>
      </form>

      {error && (
        <Alert
          tone="err"
          title="Không tải được danh sách công việc"
          action={
            <Button variant="secondary" size="sm" onClick={reload}>
              Thử lại
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      {!error && (
        <DataTable
          caption="Danh sách công việc"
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
              key: 'assignee',
              header: 'Thực hiện',
              render: (task) => {
                if (!task.assigneeId) return <span className="hint">Chưa giao</span>;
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
              header: 'Hạn',
              render: (task) => (
                <span className="dtx-num">{formatDate(task.dueDate ?? undefined)}</span>
              ),
            },
          ]}
        />
      )}

      {!error && data && (data.items.length > 0 || cursorStack.length > 0) && (
        <div className="pm-card-foot pm-tab-foot">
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

      <CreateTaskDialog
        open={creating}
        onOpenChange={setCreating}
        onDone={() => {
          setCreating(false);
          setCursorStack([]);
          reload();
        }}
        canAssignAny={canManage}
      />
    </div>
  );
}
