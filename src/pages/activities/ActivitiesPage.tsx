import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { activityApi, type ActivityLog } from '../../api/activityApi';
import type { Project } from '../../api/resourceApi';
import { Alert } from '../../components/kit/Alert';
import { Avatar } from '../../components/kit/Avatar';
import { Badge } from '../../components/kit/Badge';
import { Button } from '../../components/kit/Button';
import { Card } from '../../components/kit/Card';
import { DataTable } from '../../components/kit/DataTable';
import { DatePicker } from '../../components/kit/DatePicker';
import { EmptyState } from '../../components/kit/EmptyState';
import { Field } from '../../components/kit/Field';
import { CursorPagination } from '../../components/kit/Pagination';
import { Select, type SelectOption } from '../../components/kit/Select';
import { IconActivity, IconRefresh } from '../../components/kit/icons';
import { fullTime, isoTime, relativeTime, shortTime } from '../../components/kit/time';
import { UserPicker } from '../../components/resource/UserPicker';
import { useLoad } from '../../hooks/useLoad';
import { useUserNames } from '../../hooks/useUserNames';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { resolveActivityActor } from '../resource/project/activityFormat';
import { usePickerPages } from '../resource/timesheet/usePickerPages';
import {
  EMPTY_FILTERS,
  TYPE_OPTIONS,
  activityTargetLink,
  buildActivityParams,
  describeActivity,
  hasActiveFilters,
  typeLabel,
  type ActivityFilters,
} from './activityQuery';
import './activities.css';

/** Nhật ký hoạt động toàn hệ thống (GET /activities, activities:read hoặc activities:read-all), phân trang theo con trỏ. */
export function ActivitiesPage() {
  const { api, can } = usePermissions();
  const activity = useMemo(() => activityApi(api), [api]);
  const [filters, setFilters] = useState<ActivityFilters>(EMPTY_FILTERS);
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  // UserPicker giữ lựa chọn bên trong; đổi key để đặt lại.
  const [pickerKey, setPickerKey] = useState(0);
  const cursor = cursorStack[cursorStack.length - 1];
  const canReadAllTimesheets = can('timesheets:read-all');

  const load = useCallback(() => activity.list(buildActivityParams(filters, cursor)), [activity, filters, cursor]);
  const { data, error, loading, reload } = useLoad(load);

  const projects = usePickerPages<Project>(api, '/projects?sort=name&order=asc');
  const projectOptions = useMemo<SelectOption[]>(
    () => [
      { value: '', label: 'Mọi dự án' },
      ...projects.items.map((p) => ({ value: p.id, label: `${p.key} · ${p.name}` })),
    ],
    [projects.items],
  );

  const nameOf = useUserNames(
    (data?.items ?? [])
      .filter((e) => e.actor.type === 'user' && !e.actor.label?.trim() && !e.actor.username?.trim())
      .map((e) => e.actor.id),
  );

  const filtered = hasActiveFilters(filters);

  function update(patch: Partial<ActivityFilters>) {
    setCursorStack([]);
    setFilters((current) => ({ ...current, ...patch }));
  }

  function clearFilters() {
    setCursorStack([]);
    setFilters(EMPTY_FILTERS);
    setPickerKey((key) => key + 1);
  }

  const clearButton = (
    <Button variant="secondary" size="sm" onClick={clearFilters}>
      Xóa bộ lọc
    </Button>
  );

  const columns = [
    {
      key: 'time',
      header: 'Thời gian',
      render: (entry: ActivityLog) => (
        <time className="pm-activities__time" dateTime={isoTime(entry.occurredAt)} title={fullTime(entry.occurredAt)}>
          <span>{relativeTime(entry.occurredAt)}</span>
          <span className="hint dtx-num">{shortTime(entry.occurredAt)}</span>
        </time>
      ),
    },
    {
      key: 'activity',
      header: 'Hoạt động',
      render: (entry: ActivityLog) => {
        const actor = resolveActivityActor(entry.actor, nameOf);
        const link = activityTargetLink(entry, canReadAllTimesheets);
        const label = entry.target?.label || entry.target?.id;
        return (
          <span className="pm-activities__line">
            <Avatar size="sm" shape="circle" name={actor} title="" />
            <span>
              <strong>{actor}</strong> {describeActivity(entry)}
              {label && <> {link ? <Link to={link}>{label}</Link> : <span>{label}</span>}</>}
            </span>
          </span>
        );
      },
    },
    {
      key: 'project',
      header: 'Dự án',
      render: (entry: ActivityLog) =>
        entry.scope ? (
          <Link className="pm-activities__project" to={`/projects/${encodeURIComponent(entry.scope.projectId)}`}>
            {entry.scope.label}
          </Link>
        ) : (
          '—'
        ),
    },
    {
      key: 'type',
      header: 'Loại',
      render: (entry: ActivityLog) => (
        <Badge size="sm" tone="neutral">
          {typeLabel(entry.type)}
        </Badge>
      ),
    },
  ];

  return (
    <div className="pm-page">
      <div className="pm-page-head">
        <div>
          <h1>Hoạt động</h1>
          <p className="hint">Nhật ký thao tác và thay đổi trên toàn hệ thống.</p>
        </div>
        <Button variant="secondary" onClick={reload} disabled={loading}>
          <IconRefresh aria-hidden="true" />
          Làm mới
        </Button>
      </div>

      <Card>
        <div className="pm-activities__filters" role="search" aria-label="Lọc hoạt động">
          <Field label="Loại hoạt động">
            <Select
              aria-label="Loại hoạt động"
              items={TYPE_OPTIONS}
              value={filters.type}
              onValueChange={(next) => update({ type: next ?? '' })}
            />
          </Field>
          <div className="pm-activities__project-filter">
            <Field label="Dự án">
              <Select
                aria-label="Dự án"
                items={projectOptions}
                value={filters.projectId}
                onValueChange={(next) => update({ projectId: next ?? '' })}
              />
            </Field>
            {projects.error ? (
              <>
                <p role="alert" className="hint">
                  Không tải được danh sách dự án. {projects.error}
                </p>
                <Button variant="ghost" size="sm" onClick={projects.retry} disabled={projects.loading}>
                  Tải lại dự án
                </Button>
              </>
            ) : (
              projects.cursor && (
                <Button variant="ghost" size="sm" onClick={projects.loadMore} disabled={projects.loading}>
                  {projects.loading ? 'Đang tải…' : 'Tải thêm dự án'}
                </Button>
              )
            )}
          </div>
          <Field label="Từ ngày">
            <DatePicker
              aria-label="Từ ngày"
              value={filters.from}
              max={filters.to ?? undefined}
              onValueChange={(from) => update({ from })}
            />
          </Field>
          <Field label="Đến ngày">
            <DatePicker
              aria-label="Đến ngày"
              value={filters.to}
              min={filters.from ?? undefined}
              onValueChange={(to) => update({ to })}
            />
          </Field>
          <div className="pm-activities__actor">
            <UserPicker
              key={pickerKey}
              label="Người thực hiện"
              placeholder="Mọi người thực hiện"
              onChange={(user) => update({ actorId: user?.userId ?? '' })}
            />
          </div>
          {filtered && <div className="pm-activities__clear">{clearButton}</div>}
        </div>

        {error && (
          <div className="pm-alert-wrap">
            <Alert
              tone="err"
              title="Không tải được nhật ký hoạt động"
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
            caption="Nhật ký hoạt động"
            loading={loading}
            loadingRows={5}
            rows={data?.items ?? []}
            rowKey={(entry) => entry.id}
            columns={columns}
            empty={
              <EmptyState
                icon={<IconActivity />}
                title={filtered ? 'Không có hoạt động khớp bộ lọc' : 'Chưa có hoạt động nào'}
                action={filtered ? clearButton : undefined}
              >
                {filtered
                  ? 'Thử nới khoảng thời gian hoặc bỏ bớt điều kiện lọc.'
                  : 'Các thay đổi trên hệ thống sẽ được ghi nhận tại đây.'}
              </EmptyState>
            }
          />
        )}

        {!error && data && (data.items.length > 0 || cursorStack.length > 0) && (
          <div className="pm-card-foot">
            <CursorPagination
              hasPrev={cursorStack.length > 0}
              hasNext={Boolean(data.pageInfo.hasNext && data.pageInfo.nextCursor)}
              loading={loading}
              pageLabel={`Trang ${cursorStack.length + 1}`}
              summary={`Đang hiển thị ${data.items.length} hoạt động`}
              onPrev={() => setCursorStack((stack) => stack.slice(0, -1))}
              onNext={() => {
                const next = data.pageInfo.nextCursor;
                if (next) setCursorStack((stack) => [...stack, next]);
              }}
            />
          </div>
        )}
      </Card>
    </div>
  );
}
