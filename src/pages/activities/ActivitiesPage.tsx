import i18n from '../../i18n';
import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { activityApi, type ActivityLog } from '../../api/activityApi';
import { useTranslation } from 'react-i18next';
import { ExportButton } from '../../components/resource/ExportButton';
import { activityDetailLabel } from './activityDetail';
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
  typeOptions,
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
  useTranslation();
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
  const projectOptions = ([
      { value: '', label: i18n.t('activity:ui0') },
      ...projects.items.map((p) => ({ value: p.id, label: `${p.key} · ${p.name}` })),
    ] as SelectOption[]);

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
      {i18n.t('activity:ui1')}
    </Button>
  );

  const columns = [
    {
      key: 'time',
      header: i18n.t('activity:ui2'),
      render: (entry: ActivityLog) => (
        <time className="pm-activities__time" dateTime={isoTime(entry.occurredAt)} title={fullTime(entry.occurredAt)}>
          <span>{relativeTime(entry.occurredAt)}</span>
          <span className="hint dtx-num">{shortTime(entry.occurredAt)}</span>
        </time>
      ),
    },
    {
      key: 'activity',
      header: i18n.t('activity:ui3'),
      render: (entry: ActivityLog) => {
        const actor = resolveActivityActor(entry.actor, nameOf);
        const link = activityTargetLink(entry, canReadAllTimesheets);
        const label = activityDetailLabel(entry) || entry.target?.id;
        return (
          <span className="pm-activities__line">
            <Avatar size="sm" shape="circle" name={actor} title="" />
            <span>
              <strong>{actor}</strong> {describeActivity(entry)}
              {label && <> {link ? <Link to={link}>{label}</Link> : <span>{label}</span>}{entry.type === 'user' && entry.action === 'password_reset' && i18n.t('activity:passwordResetSuffix')}</>}
            </span>
          </span>
        );
      },
    },
    {
      key: 'project',
      header: i18n.t('activity:ui4'),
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
      header: i18n.t('activity:ui5'),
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
          <h1>{i18n.t('activity:ui3')}</h1>
          <p className="hint">{i18n.t('activity:ui6')}</p>
        </div>
        <Button variant="secondary" onClick={reload} disabled={loading}>
          <IconRefresh aria-hidden="true" />
          {i18n.t('activity:ui7')}
        </Button>
      </div>

      <Card>
        <ExportButton type="activities" filters={(({ limit, cursor, ...rest }) => rest)(buildActivityParams(filters))} />
        <div className="pm-activities__filters" role="search" aria-label={i18n.t('activity:ui8')}>
          <Field label={i18n.t('activity:ui9')}>
            <Select
              aria-label={i18n.t('activity:ui9')}
              items={typeOptions()}
              value={filters.type}
              onValueChange={(next) => update({ type: next ?? '' })}
            />
          </Field>
          <div className="pm-activities__project-filter">
            <Field label={i18n.t('activity:ui4')}>
              <Select
                aria-label={i18n.t('activity:ui4')}
                items={projectOptions}
                value={filters.projectId}
                onValueChange={(next) => update({ projectId: next ?? '' })}
              />
            </Field>
            {projects.error ? (
              <>
                <p role="alert" className="hint">
                  {i18n.t('activity:ui10')} {projects.error}
                </p>
                <Button variant="ghost" size="sm" onClick={projects.retry} disabled={projects.loading}>
                  {i18n.t('activity:ui11')}
                </Button>
              </>
            ) : (
              projects.cursor && (
                <Button variant="ghost" size="sm" onClick={projects.loadMore} disabled={projects.loading}>
                  {projects.loading ? i18n.t('activity:ui12') : i18n.t('activity:ui13')}
                </Button>
              )
            )}
          </div>
          <Field label={i18n.t('activity:ui14')}>
            <DatePicker
              aria-label={i18n.t('activity:ui14')}
              value={filters.from}
              max={filters.to ?? undefined}
              onValueChange={(from) => update({ from })}
            />
          </Field>
          <Field label={i18n.t('activity:ui15')}>
            <DatePicker
              aria-label={i18n.t('activity:ui15')}
              value={filters.to}
              min={filters.from ?? undefined}
              onValueChange={(to) => update({ to })}
            />
          </Field>
          <div className="pm-activities__actor">
            <UserPicker
              key={pickerKey}
              label={i18n.t('activity:ui16')}
              placeholder={i18n.t('activity:ui17')}
              onChange={(user) => update({ actorId: user?.userId ?? '' })}
            />
          </div>
          {filtered && <div className="pm-activities__clear">{clearButton}</div>}
        </div>

        {error && (
          <div className="pm-alert-wrap">
            <Alert
              tone="err"
              title={i18n.t('activity:ui18')}
              action={
                <Button variant="secondary" size="sm" onClick={reload}>
                  {i18n.t('activity:ui19')}
                </Button>
              }
            >
              {error}
            </Alert>
          </div>
        )}

        {!error && (
          <DataTable
            caption={i18n.t('activity:ui20')}
            loading={loading}
            loadingRows={5}
            rows={data?.items ?? []}
            rowKey={(entry) => entry.id}
            columns={columns}
            empty={
              <EmptyState
                icon={<IconActivity />}
                title={filtered ? i18n.t('activity:ui21') : i18n.t('activity:ui22')}
                action={filtered ? clearButton : undefined}
              >
                {filtered
                  ? i18n.t('activity:ui23')
                  : i18n.t('activity:ui24')}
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
              summary={i18n.t('activity:summary', { count: data.items.length })}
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
