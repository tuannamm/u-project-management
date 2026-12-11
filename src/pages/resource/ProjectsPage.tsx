import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { resourceApi, type ProjectStatus } from '../../api/resourceApi';
import { Alert } from '../../components/kit/Alert';
import { Avatar } from '../../components/kit/Avatar';
import { Badge } from '../../components/kit/Badge';
import { Button } from '../../components/kit/Button';
import { Card } from '../../components/kit/Card';
import { DataTable } from '../../components/kit/DataTable';
import { EmptyState } from '../../components/kit/EmptyState';
import { Input } from '../../components/kit/Field';
import { CursorPagination, Pagination } from '../../components/kit/Pagination';
import { Select, type SelectOption } from '../../components/kit/Select';
import { shortTime } from '../../components/kit/time';
import { IconFolderKanban, IconPlus, IconSearch } from '../../components/kit/icons';
import { LinkButton } from '../../components/resource/LinkButton';
import { PROJECT_STATUS_TONE, StatusBadge } from '../../components/resource/StatusBadge';
import { TypeBadge } from '../../components/resource/TypeBadge';
import { TypeFilter } from '../../components/resource/TypeSelect';
import { PROJECT_STATUSES, PROJECT_STATUS_LABEL } from '../../components/resource/labels';
import { useLoad } from '../../hooks/useLoad';
import { useUserNames } from '../../hooks/useUserNames';
import { formatDate } from '../../lib/week';
import { Can, usePermissions } from '../../permissions/PermissionsProvider';
import './project/resource-pages.css';

const LIMIT = 10;

type ProjectSortKey =
  | 'createdAt:desc'
  | 'createdAt:asc'
  | 'name:asc'
  | 'name:desc'
  | 'key:asc'
  | 'key:desc';

const STATUS_OPTIONS: SelectOption[] = [
  { value: '', label: 'Mọi trạng thái' },
  ...PROJECT_STATUSES.map((s) => ({ value: s, label: PROJECT_STATUS_LABEL[s] })),
];

const SORT_OPTIONS: SelectOption[] = [
  { value: 'createdAt:desc', label: 'Ngày tạo mới nhất' },
  { value: 'createdAt:asc', label: 'Ngày tạo cũ nhất' },
  { value: 'name:asc', label: 'Tên dự án (A → Z)' },
  { value: 'name:desc', label: 'Tên dự án (Z → A)' },
  { value: 'key:asc', label: 'Mã dự án (A → Z)' },
  { value: 'key:desc', label: 'Mã dự án (Z → A)' },
];

/** Danh sách dự án: ai cũng thấy dự án mình tham gia, projects:read-all thấy tất cả (gateway/service lọc). */
export function ProjectsPage() {
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [status, setStatus] = useState<ProjectStatus | ''>('');
  const [sortKey, setSortKey] = useState<ProjectSortKey>('createdAt:desc');
  const [typeId, setTypeId] = useState('');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [legacyPage, setLegacyPage] = useState(1);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const [sort, order] = sortKey.split(':') as ['createdAt' | 'name' | 'key', 'asc' | 'desc'];

  const load = useCallback(
    () =>
      resource.listProjects({
        status: status || undefined,
        typeId: typeId || undefined,
        search: search || undefined,
        sort,
        order,
        limit: LIMIT,
        cursor: currentCursor,
      }),
    [resource, status, typeId, search, sort, order, currentCursor],
  );
  const { data, error, loading, reload } = useLoad(load);

  const missingManagerIds = useMemo(
    () => (data?.items ?? []).filter((p) => !p.managerName?.trim()).map((p) => p.managerId),
    [data?.items],
  );
  const nameOf = useUserNames(missingManagerIds);

  const hasFilters = Boolean(status || typeId || search || draft || sortKey !== 'createdAt:desc');

  function submit(event: FormEvent) {
    event.preventDefault();
    setCursorStack([]);
    setLegacyPage(1);
    setSearch(draft.trim());
  }

  function clearFilters() {
    setDraft('');
    setSearch('');
    setStatus('');
    setTypeId('');
    setSortKey('createdAt:desc');
    setCursorStack([]);
    setLegacyPage(1);
  }

  const pageInfo = data?.pageInfo;

  const emptyNode =
    status || typeId || search ? (
      <EmptyState
        icon={<IconFolderKanban />}
        title="Không tìm thấy dự án phù hợp"
        action={
          <Button variant="secondary" size="sm" onClick={clearFilters}>
            Xóa bộ lọc
          </Button>
        }
      >
        Thử điều chỉnh từ khóa hoặc bộ lọc khác.
      </EmptyState>
    ) : (
      <EmptyState
        icon={<IconFolderKanban />}
        title="Chưa có dự án nào"
        action={
          <Can permission="projects:create">
            <LinkButton to="/projects/new" size="sm">
              <IconPlus aria-hidden="true" />
              Tạo dự án
            </LinkButton>
          </Can>
        }
      >
        Các dự án bạn quản lý hoặc tham gia sẽ hiển thị tại đây.
      </EmptyState>
    );

  return (
    <div className="pm-page">
      <div className="pm-page-head">
        <div>
          <h1>Dự án</h1>
          <p className="hint">Theo dõi tiến độ, thành viên và thời gian của các dự án.</p>
        </div>
        <Can permission="projects:create">
          <LinkButton to="/projects/new">
            <IconPlus aria-hidden="true" />
            Tạo dự án
          </LinkButton>
        </Can>
      </div>

      <Card>
        <form className="pm-toolbar" role="search" onSubmit={submit}>
          <div className="pm-toolbar__search">
            <IconSearch aria-hidden="true" />
            <Input
              aria-label="Tìm dự án"
              placeholder="Mã hoặc tên dự án…"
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
                setLegacyPage(1);
                setStatus((next ?? '') as ProjectStatus | '');
              }}
            />
          </div>
          <TypeFilter
            kind="project"
            value={typeId}
            onChange={(next) => {
              setCursorStack([]);
              setLegacyPage(1);
              setTypeId(next);
            }}
          />
          <div className="pm-toolbar__select">
            <Select
              aria-label="Sắp xếp dự án"
              items={SORT_OPTIONS}
              value={sortKey}
              onValueChange={(next) => {
                setCursorStack([]);
                setLegacyPage(1);
                setSortKey((next ?? 'createdAt:desc') as ProjectSortKey);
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
          <div className="pm-alert-wrap">
            <Alert
              tone="err"
              title="Không tải được danh sách dự án"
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
            caption="Danh sách dự án"
            loading={loading && !data}
            loadingRows={5}
            rows={data?.items ?? []}
            rowKey={(project) => project.id}
            empty={emptyNode}
            columns={[
              {
                key: 'key',
                header: 'Mã',
                render: (project) => (
                  <Link className="dtx-id" to={`/projects/${project.id}`}>
                    {project.key}
                  </Link>
                ),
              },
              {
                key: 'name',
                header: 'Tên dự án',
                render: (project) => <Link to={`/projects/${project.id}`}>{project.name}</Link>,
              },
              {
                key: 'type',
                header: 'Loại',
                render: (project) => <TypeBadge type={project.type} />,
              },
              {
                key: 'manager',
                header: 'Quản lý',
                render: (project) => {
                  const managerLabel = project.managerName?.trim() || nameOf(project.managerId);
                  return (
                    <span className="pm-user-cell">
                      <Avatar size="sm" shape="circle" name={managerLabel} title="" />
                      <span className="pm-user-cell__name">{managerLabel}</span>
                    </span>
                  );
                },
              },
              {
                key: 'members',
                header: 'Thành viên',
                align: 'right',
                render: (project) => <span className="dtx-num">{project.memberCount}</span>,
              },
              {
                key: 'createdAt',
                header: 'Ngày tạo',
                render: (project) => (
                  <span className="dtx-num" title={shortTime(project.createdAt)}>
                    {formatDate(project.createdAt.slice(0, 10))}
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Trạng thái',
                render: (project) => (
                  <div className="pm-entry-badges">
                    <StatusBadge tone={PROJECT_STATUS_TONE[project.status]} dot>
                      {PROJECT_STATUS_LABEL[project.status]}
                    </StatusBadge>
                    {(project.reviewRound ?? 0) > 0 && (
                      <Badge size="sm" tone="neutral">
                        Vòng {project.reviewRound}
                      </Badge>
                    )}
                  </div>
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
                summary={`Đang hiển thị ${data.items.length} dự án`}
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
                  page={data.page ?? legacyPage}
                  total={data.total}
                  pageSize={data.limit}
                  itemLabel="dự án"
                  onPageChange={setLegacyPage}
                />
              )
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
