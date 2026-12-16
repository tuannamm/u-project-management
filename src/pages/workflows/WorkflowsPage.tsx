import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import i18n from '../../i18n';
import { errorMessage } from '../../api/errorMessage';
import { workflowApi, type WorkflowInstance, type WorkflowStatus } from '../../api/workflowApi';
import { Alert, Button, Card, EmptyState, Select } from '../../components/kit';
import { StatusBadge } from '../../components/resource/StatusBadge';
import { useUserNames } from '../../hooks/useUserNames';
import { formatDateTime } from '../../i18n/format';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { WORKFLOW_STATUS_TONE, WorkflowDetailPanel } from './WorkflowDetailPanel';
import './workflows.css';

const STATUSES: WorkflowStatus[] = [
  'running',
  'completed',
  'compensating',
  'compensated',
  'compensation_incomplete',
];
const TYPES = ['offboarding'];
const PAGE_SIZE = 20;

export function WorkflowsPage() {
  const { t } = useTranslation('workflows');
  const { api } = usePermissions();
  const service = useMemo(() => workflowApi(api), [api]);
  const [params, setParams] = useSearchParams();
  const { id } = useParams();
  const navigate = useNavigate();

  const rawStatus = params.get('status');
  const status = STATUSES.includes(rawStatus as WorkflowStatus) ? (rawStatus as WorkflowStatus) : undefined;
  const rawType = params.get('type') || undefined;

  const [items, setItems] = useState<WorkflowInstance[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generationRef = useRef(0);

  const loadInitial = useCallback(async () => {
    const generation = ++generationRef.current;
    setLoading(true);
    setError(null);
    try {
      const page = await service.list({ status, type: rawType, limit: PAGE_SIZE });
      if (generation !== generationRef.current) return;
      const cursor = page.pageInfo?.nextCursor ?? page.nextCursor ?? null;
      const more = Boolean(cursor && (page.pageInfo ? page.pageInfo.hasNext !== false : true));
      setItems(page.items ?? []);
      setNextCursor(cursor);
      setHasMore(more);
    } catch (failure) {
      if (generation !== generationRef.current) return;
      setError(errorMessage(failure));
    } finally {
      if (generation === generationRef.current) setLoading(false);
    }
  }, [service, status, rawType]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    const generation = generationRef.current;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await service.list({ status, type: rawType, cursor: nextCursor, limit: PAGE_SIZE });
      if (generation !== generationRef.current) return;
      const cursor = page.pageInfo?.nextCursor ?? page.nextCursor ?? null;
      const more = Boolean(cursor && (page.pageInfo ? page.pageInfo.hasNext !== false : true));
      setItems((prev) => [...prev, ...(page.items ?? [])]);
      setNextCursor(cursor);
      setHasMore(more);
    } catch (failure) {
      if (generation !== generationRef.current) return;
      setError(errorMessage(failure));
    } finally {
      if (generation === generationRef.current) setLoadingMore(false);
    }
  };

  const userIds = useMemo(
    () => items.flatMap((item) => [item.startedBy, item.context?.userId]),
    [items],
  );
  const nameOf = useUserNames(userIds);

  const selectWorkflow = useCallback(
    (nextId?: string) => {
      navigate({
        pathname: nextId ? `/workflows/${encodeURIComponent(nextId)}` : '/workflows',
        search: params.toString(),
      });
    },
    [navigate, params],
  );

  const updateFilter = (key: 'status' | 'type', value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  };

  return (
    <div className={`pm-page pm-workflows-page${id ? ' has-selection' : ''}`}>
      <div className="pm-page-head">
        <div>
          <h1>{t('title')}</h1>
          <p className="hint">{t('subtitle')}</p>
        </div>
      </div>

      <div className="pm-workflows-split">
        <Card className="pm-workflows-list-pane">
          <div className="pm-workflows-filters">
            <Select
              aria-label={t('filterStatus')}
              value={status ?? ''}
              items={[
                { value: '', label: t('allStatuses') },
                ...STATUSES.map((value) => ({ value, label: t(`status.${value}`) })),
              ]}
              onValueChange={(next) => updateFilter('status', next)}
            />
            <Select
              aria-label={t('filterType')}
              value={rawType ?? ''}
              items={[
                { value: '', label: t('allTypes') },
                ...TYPES.map((value) => ({ value, label: t(`type.${value}`) })),
              ]}
              onValueChange={(next) => updateFilter('type', next)}
            />
          </div>

          {error && (
            <Alert
              tone="err"
              title={t('loadError')}
              action={
                <Button variant="secondary" size="sm" onClick={() => void loadInitial()}>
                  {t('retry')}
                </Button>
              }
            >
              {error}
            </Alert>
          )}

          {loading && items.length === 0 && <p>{t('loading')}</p>}
          {!loading && !error && items.length === 0 && <EmptyState title={t('empty')} />}

          <div
            className="pm-workflow-list"
            onKeyDown={(event) => {
              if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
              const index = items.findIndex((item) => item.id === id);
              const target = Math.max(
                0,
                Math.min(items.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)),
              );
              if (!items[target]) return;
              event.preventDefault();
              selectWorkflow(items[target].id);
              event.currentTarget.querySelectorAll<HTMLAnchorElement>('a')[target]?.focus();
            }}
          >
            {items.map((item) => {
              const typeLabel = i18n.exists(`workflows:type.${item.type}`) ? t(`type.${item.type}`) : item.type;
              const statusLabel = i18n.exists(`workflows:status.${item.status}`)
                ? t(`status.${item.status}`)
                : item.status;
              const targetUser =
                item.context?.userName ||
                (item.context?.userId ? nameOf(item.context.userId) : '—');
              const starter = item.startedBy ? nameOf(item.startedBy) : '—';
              return (
                <Link
                  key={item.id}
                  className={`pm-workflow-row${id === item.id ? ' is-selected' : ''}`}
                  to={{ pathname: `/workflows/${encodeURIComponent(item.id)}`, search: params.toString() }}
                  aria-current={id === item.id ? 'true' : undefined}
                >
                  <span className="pm-workflow-row-top">
                    <strong>{`${typeLabel} · ${targetUser}`}</strong>
                    <StatusBadge dot tone={WORKFLOW_STATUS_TONE[item.status] ?? 'neutral'}>
                      {statusLabel}
                    </StatusBadge>
                  </span>
                  <span className="pm-workflow-row-meta">
                    {starter} · <time dateTime={item.startedAt}>{formatDateTime(item.startedAt)}</time>
                    {item.finishedAt ? (
                      <>
                        {' → '}
                        <time dateTime={item.finishedAt}>{formatDateTime(item.finishedAt)}</time>
                      </>
                    ) : null}
                  </span>
                </Link>
              );
            })}
          </div>

          {hasMore && (
            <div className="pm-workflow-load-more">
              <Button variant="secondary" disabled={loadingMore} onClick={() => void loadMore()}>
                {t('loadMore')}
              </Button>
            </div>
          )}

          <div className="pm-workflow-detail-pane">
            {id ? (
              <>
                <Button className="pm-workflow-back" variant="secondary" onClick={() => selectWorkflow()}>
                  {t('backToList')}
                </Button>
                <WorkflowDetailPanel key={id} id={id} />
              </>
            ) : (
              <EmptyState title={t('selectWorkflow')} />
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
