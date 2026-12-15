import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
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
import { ExportButton } from '../../components/resource/ExportButton';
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

/** Danh sách dự án: ai cũng thấy dự án mình tham gia, projects:read-all thấy tất cả (gateway/service lọc). */
export function ProjectsPage() {
  const { t } = useTranslation('projects');
  const statusOptions: SelectOption[] = [
    { value: '', label: t('allStatuses') },
    ...PROJECT_STATUSES.map((s) => ({ value: s, label: PROJECT_STATUS_LABEL[s] })),
  ];
  const sortOptions: SelectOption[] = [
    { value: 'createdAt:desc', label: t('newest') },
    { value: 'createdAt:asc', label: t('oldest') },
    { value: 'name:asc', label: t('nameAsc') },
    { value: 'name:desc', label: t('nameDesc') },
    { value: 'key:asc', label: t('keyAsc') },
    { value: 'key:desc', label: t('keyDesc') },
  ];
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
        icon={<IconFolderKanban />}
        title={t('noProjects')}
        action={
          <Can permission="projects:create">
            <LinkButton to="/projects/new" size="sm">
              <IconPlus aria-hidden="true" />
              {t('create')}
            </LinkButton>
          </Can>
        }
      >
        {t('projectsAppear')}
      </EmptyState>
    );

  return (
    <div className="pm-page">
      <div className="pm-page-head pm-page-head--actions">
        <h1>{t('projects')}</h1>
        <p className="hint">{t('description')}</p>
        <div className="pm-toolbar__actions">
          <Can permission="projects:create">
            <LinkButton to="/projects/new">
              <IconPlus aria-hidden="true" />
              {t('create')}
            </LinkButton>
          </Can>
          <ExportButton align="end" type="projects" filters={{ status: status || undefined, typeId: typeId || undefined, search: search || undefined, sort, order }} />
        </div>
      </div>

      <Card>
        <form className="pm-toolbar" role="search" onSubmit={submit}>
          <div className="pm-toolbar__search">
            <IconSearch aria-hidden="true" />
            <Input
              aria-label={t('searchProjects')}
              placeholder={t('searchPlaceholder')}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </div>
          <div className="pm-toolbar__select">
            <Select
              aria-label={t('filterStatus')}
              items={statusOptions}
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
              aria-label={t('sortProjects')}
              items={sortOptions}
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
              {t('search')}
            </Button>
            {hasFilters && (
              <Button type="button" variant="ghost" onClick={clearFilters}>
                {t('clearFilters')}
              </Button>
            )}
          </div>
        </form>

        {error && (
          <div className="pm-alert-wrap">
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
          </div>
        )}

        {!error && (
          <DataTable
            caption={t('projectList')}
            loading={loading && !data}
            loadingRows={5}
            rows={data?.items ?? []}
            rowKey={(project) => project.id}
            empty={emptyNode}
            columns={[
              {
                key: 'key',
                header: t('key'),
                render: (project) => (
                  <Link className="dtx-id" to={`/projects/${project.id}`}>
                    {project.key}
                  </Link>
                ),
              },
              {
                key: 'name',
                header: t('name'),
                render: (project) => <Link to={`/projects/${project.id}`}>{project.name}</Link>,
              },
              {
                key: 'type',
                header: t('type'),
                render: (project) => <TypeBadge type={project.type} />,
              },
              {
                key: 'manager',
                header: t('manager'),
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
                header: t('members'),
                align: 'right',
                render: (project) => <span className="dtx-num">{project.memberCount}</span>,
              },
              {
                key: 'createdAt',
                header: t('created'),
                render: (project) => (
                  <span className="dtx-num" title={shortTime(project.createdAt)}>
                    {formatDate(project.createdAt.slice(0, 10))}
                  </span>
                ),
              },
              {
                key: 'status',
                header: t('status'),
                render: (project) => (
                  <div className="pm-entry-badges">
                    <StatusBadge tone={PROJECT_STATUS_TONE[project.status]} dot>
                      {PROJECT_STATUS_LABEL[project.status]}
                    </StatusBadge>
                    {(project.reviewRound ?? 0) > 0 && (
                      <Badge size="sm" tone="neutral">
                        {t('round', { number: project.reviewRound })}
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
                  page={data.page ?? legacyPage}
                  total={data.total}
                  pageSize={data.limit}
                  itemLabel={t('projectItem')}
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
