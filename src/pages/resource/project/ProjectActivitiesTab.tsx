import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { activityApi } from '../../../api/activityApi';
import { Alert } from '../../../components/kit/Alert';
import { Avatar } from '../../../components/kit/Avatar';
import { Badge } from '../../../components/kit/Badge';
import { Button } from '../../../components/kit/Button';
import { EmptyState } from '../../../components/kit/EmptyState';
import { CursorPagination } from '../../../components/kit/Pagination';
import { Select, type SelectOption } from '../../../components/kit/Select';
import { Skeleton } from '../../../components/kit/Skeleton';
import { IconActivity, IconRefresh } from '../../../components/kit/icons';
import { fullTime, isoTime, relativeTime } from '../../../components/kit/time';
import { useLoad } from '../../../hooks/useLoad';
import { useUserNames } from '../../../hooks/useUserNames';
import { typeLabel } from '../../activities/activityQuery';
import { usePermissions } from '../../../permissions/PermissionsProvider';
import { useProject } from '../projectContext';
import {
  ACTIVITY_TYPE_OPTIONS,
  formatActivityAction,
  resolveActivityActor,
  resolveActivityLink,
} from './activityFormat';

const LIMIT = 20;

/** Tab Hoạt động của dự án: nhật ký sự kiện theo con trỏ (GET /projects/:projectId/activities). */
export function ProjectActivitiesTab() {
  const { project, members } = useProject();
  const { api, can } = usePermissions();
  const activity = useMemo(() => activityApi(api), [api]);
  const [typeFilter, setTypeFilter] = useState('');
  const [actorId, setActorId] = useState('');
  const [cursorStack, setCursorStack] = useState<string[]>([]);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const canReadAllTimesheets = can('timesheets:read-all');

  const load = useCallback(
    () =>
      activity.listByProject(project.id, {
        type: typeFilter || undefined,
        actorId: actorId || undefined,
        limit: LIMIT,
        cursor: currentCursor,
      }),
    [activity, project.id, typeFilter, actorId, currentCursor],
  );
  const { data, error, loading, reload } = useLoad(load);

  const actorIdsToResolve = useMemo(() => {
    const ids = members.map((m) => m.userId);
    for (const entry of data?.items ?? []) {
      if (entry.actor.type === 'user' && !entry.actor.label?.trim() && !entry.actor.username?.trim()) {
        ids.push(entry.actor.id);
      }
    }
    return ids;
  }, [members, data?.items]);
  const nameOf = useUserNames(actorIdsToResolve);

  const actorOptions = useMemo<SelectOption[]>(
    () => [
      { value: '', label: 'Mọi người thực hiện' },
      ...members.map((m) => ({ value: m.userId, label: nameOf(m.userId) })),
    ],
    [members, nameOf],
  );

  const hasFilters = Boolean(typeFilter || actorId);

  function clearFilters() {
    setTypeFilter('');
    setActorId('');
    setCursorStack([]);
  }

  return (
    <div>
      <div className="pm-tab-head">
        <h2>Hoạt động</h2>
        <Button variant="secondary" size="sm" onClick={reload} disabled={loading}>
          <IconRefresh aria-hidden="true" />
          Làm mới
        </Button>
      </div>

      <div className="pm-toolbar pm-tab-toolbar">
        <div className="pm-toolbar__select">
          <Select
            aria-label="Lọc theo loại hoạt động"
            items={ACTIVITY_TYPE_OPTIONS}
            value={typeFilter}
            onValueChange={(next) => {
              setCursorStack([]);
              setTypeFilter(next ?? '');
            }}
          />
        </div>
        <div className="pm-toolbar__select">
          <Select
            aria-label="Lọc theo người thực hiện"
            items={actorOptions}
            value={actorId}
            onValueChange={(next) => {
              setCursorStack([]);
              setActorId(next ?? '');
            }}
          />
        </div>
        {hasFilters && (
          <div className="pm-toolbar__actions">
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Xóa bộ lọc
            </Button>
          </div>
        )}
      </div>

      {error && (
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
      )}

      {!error && loading && !data && (
        <div className="dtx-skeleton-stack" aria-busy="true" aria-label="Đang tải hoạt động">
          {Array.from({ length: 4 }, (_, idx) => (
            <div key={idx} className="pm-activity-item">
              <Skeleton width={28} height={28} />
              <div className="pm-activity-item__body">
                <Skeleton width="72%" height={14} />
                <Skeleton width="35%" height={12} />
              </div>
            </div>
          ))}
        </div>
      )}

      {!error && data && data.items.length === 0 && (
        <EmptyState
          icon={<IconActivity />}
          title={hasFilters ? 'Không có hoạt động khớp bộ lọc' : 'Chưa có hoạt động nào'}
          action={
            hasFilters ? (
              <Button variant="secondary" size="sm" onClick={clearFilters}>
                Xóa bộ lọc
              </Button>
            ) : undefined
          }
        >
          {hasFilters
            ? 'Thử thay đổi loại hoạt động hoặc người thực hiện.'
            : 'Các thay đổi trong dự án sẽ được ghi nhận tại đây.'}
        </EmptyState>
      )}

      {!error && data && data.items.length > 0 && (
        <>
          <ul className="pm-activity-list" aria-label="Nhật ký hoạt động dự án">
            {data.items.map((entry) => {
              const actorName = resolveActivityActor(entry.actor, nameOf);
              const actionText = formatActivityAction(entry);
              const targetLink = resolveActivityLink(entry, project.id, canReadAllTimesheets);
              const targetLabel = entry.target?.label || entry.target?.id;

              return (
                <li key={entry.id} className="pm-activity-item">
                  <Avatar size="sm" shape="circle" name={actorName} title="" />
                  <div className="pm-activity-item__body">
                    <p className="pm-activity-item__line">
                      <strong>{actorName}</strong> {actionText}
                      {targetLabel && (
                        <>
                          {' '}
                          {targetLink ? <Link to={targetLink}>{targetLabel}</Link> : <span>{targetLabel}</span>}
                        </>
                      )}
                    </p>
                    <div className="pm-activity-item__meta">
                      <time dateTime={isoTime(entry.occurredAt)} title={fullTime(entry.occurredAt)}>
                        {relativeTime(entry.occurredAt)}
                      </time>
                      <Badge size="sm" tone="neutral">
                        {typeLabel(entry.type)}
                      </Badge>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="pm-card-foot pm-tab-foot">
            <CursorPagination
              hasPrev={cursorStack.length > 0}
              hasNext={Boolean(data.pageInfo?.hasNext && data.pageInfo?.nextCursor)}
              loading={loading}
              pageLabel={`Trang ${cursorStack.length + 1}`}
              summary={`Đang hiển thị ${data.items.length} hoạt động`}
              onPrev={() => setCursorStack((stack) => stack.slice(0, -1))}
              onNext={() => {
                const next = data.pageInfo?.nextCursor;
                if (next) setCursorStack((stack) => [...stack, next]);
              }}
            />
          </div>
        </>
      )}
    </div>
  );
}
