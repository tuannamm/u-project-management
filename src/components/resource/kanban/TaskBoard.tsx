import { useRef, useState, type MouseEvent, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from '@dnd-kit/core';
import { useTranslation } from 'react-i18next';
import type { ResourceApi, TaskFilters, TaskListItem, TaskStatus } from '../../../api/resourceApi';
import { useTaskBoard } from '../../../hooks/useTaskBoard';
import { useUserNames } from '../../../hooks/useUserNames';
import { Button } from '../../kit/Button';
import { Menu } from '../../kit/Menu';
import { Dialog } from '../../kit/Overlays';
import { formatDate } from '../../kit/date';
import { PRIORITY_LABEL, PRIORITY_TONE, TASK_STATUSES, TASK_STATUS_LABEL } from '../labels';
import { StatusBadge } from '../StatusBadge';
import { TaskLink } from '../TaskLink';
import { useTaskMutationRefresh } from '../taskDrawerState';
import { TypeBadge } from '../TypeBadge';
import { nextStatuses } from '../taskRules';
import './kanban.css';

const collisionDetection: CollisionDetection = args => args.pointerCoordinates ? pointerWithin(args) : closestCenter(args);

type Props = { resource: ResourceApi; projectId?: string; projectLocked?: boolean; filters: TaskFilters; onCreate?: () => void };
type CardProps = { task: TaskListItem; projectId?: string; projectLocked?: boolean; pending: boolean; nameOf: (id: string | null | undefined) => string; onMove: (task: TaskListItem, status: TaskStatus) => void; shouldSuppressClick: () => boolean };

function Card({ task, projectId, projectLocked, pending, nameOf, onMove, shouldSuppressClick }: CardProps) {
  const { t } = useTranslation('tasks');
  const hasVersion = typeof task.version === 'number' && Number.isFinite(task.version);
  const allowed = task.canChangeStatus === true && hasVersion && !pending ? nextStatuses(task.status) : [];
  const canDrag = allowed.length > 0;
  const lockReason = !canDrag && !pending
    ? task.status === 'in_review'
      ? t('kanbanLockReview')
      : task.status === 'done'
        ? t('kanbanLockDone')
        : projectLocked
          ? t('kanbanLockProject')
          : task.canChangeStatus === false
            ? t(projectId ? 'kanbanLockPermission' : 'kanbanLockPermissionOrProject')
            : t('kanbanLockUnavailable')
    : undefined;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id: task.id, data: { task }, disabled: !canDrag });

  const isInteractive = (target: EventTarget | null) =>
    target instanceof HTMLElement && Boolean(target.closest('button, [role="menu"], [role="menuitem"], input, select, textarea'));

  const onCardMouseDown = (event: MouseEvent<HTMLElement>) => {
    if (!canDrag || event.button !== 0 || isInteractive(event.target)) return;
    listeners?.onMouseDown?.(event);
  };

  const onCardTouchStart = (event: TouchEvent<HTMLElement>) => {
    if (!canDrag || isInteractive(event.target)) return;
    listeners?.onTouchStart?.(event);
  };

  const onLinkClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (shouldSuppressClick()) event.preventDefault();
  };

  return <article
    ref={setNodeRef}
    onMouseDown={onCardMouseDown}
    onTouchStart={onCardTouchStart}
    title={lockReason}
    className={`kanban-card${canDrag ? ' kanban-card--draggable' : ''}${!canDrag && !pending ? ' kanban-card--locked' : ''}${isDragging ? ' kanban-card--dragging' : ''}`}
  >
    <div className="kanban-card__top">
      <TaskLink taskId={task.id} draggable={false} onClick={onLinkClick}>{task.key}</TaskLink>
      {canDrag && <div className="kanban-card__actions">
        <button ref={setActivatorNodeRef} type="button" className="kanban-card__drag" aria-label={t('kanbanDrag', { key: task.key })} {...attributes} {...listeners}>⠿</button>
        <Menu trigger={<Button variant="ghost" size="sm" aria-label={t('kanbanMove', { key: task.key })}>⋯</Button>} items={allowed.map(status => ({ label: TASK_STATUS_LABEL[status], onSelect: () => onMove(task, status) }))} />
      </div>}
      {!canDrag && !pending && lockReason && (
        <span className="kanban-card__lock" title={lockReason} aria-label={lockReason}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        </span>
      )}
      {pending && <span role="status">{t('saving')}</span>}
    </div>
    <TaskLink className="kanban-card__title" taskId={task.id} draggable={false} onClick={onLinkClick}>{task.title}</TaskLink>
    <div className="kanban-card__meta"><TypeBadge type={task.type} /><StatusBadge tone={PRIORITY_TONE[task.priority]}>{PRIORITY_LABEL[task.priority]}</StatusBadge></div>
    <div className="kanban-card__foot"><span>{projectId ? (task.assigneeName?.trim() || (task.assigneeId ? nameOf(task.assigneeId) : t('unassigned'))) : (task.projectName ? `${task.projectKey} · ${task.projectName}` : task.projectKey)}</span>{task.dueDate && <span>{t('due')}: {formatDate(task.dueDate)}</span>}</div>
  </article>;
}

function Column({ status, column, dragging, eligible, isOrigin, projectId, projectLocked, pendingIds, nameOf, onMove, onCreate, retry, loadMore, shouldSuppressClick }: { status: TaskStatus; column: ReturnType<typeof useTaskBoard>['columns'][TaskStatus]; dragging: boolean; eligible: boolean; isOrigin: boolean; projectId?: string; projectLocked?: boolean; pendingIds: ReadonlySet<string>; nameOf: CardProps['nameOf']; onMove: CardProps['onMove']; onCreate?: () => void; retry: () => void; loadMore: () => void; shouldSuppressClick: CardProps['shouldSuppressClick'] }) {
  const { t } = useTranslation('tasks');
  const { setNodeRef, isOver } = useDroppable({ id: status, disabled: !eligible });
  const { setNodeRef: setHeaderRef, isOver: isOverHeader } = useDroppable({ id: `${status}-header`, data: { status }, disabled: !eligible });
  const disallowed = dragging && !eligible && !isOrigin;
  return <section
    data-drop-state={dragging ? (eligible ? 'eligible' : isOrigin ? 'origin' : 'disallowed') : undefined}
    className={`kanban-column${eligible ? ' kanban-column--eligible' : ''}${disallowed ? ' kanban-column--disallowed' : ''}${isOver || isOverHeader ? ' kanban-column--over' : ''}`}
    aria-label={TASK_STATUS_LABEL[status]}
  >
    <header ref={setHeaderRef} className="kanban-column__header"><h2>{TASK_STATUS_LABEL[status]}</h2><span className="kanban-column__count">{column.items.length}{column.hasMore ? '+' : ''}</span>{status === 'todo' && projectId && onCreate && <Button variant="ghost" size="sm" onClick={onCreate}>{t('add')}</Button>}</header>
    <div className="kanban-column__body"><div ref={setNodeRef} className="kanban-column__items">
      {column.items.map(task => <Card key={task.id} task={task} projectId={projectId} projectLocked={projectLocked} pending={pendingIds.has(task.id)} nameOf={nameOf} onMove={onMove} shouldSuppressClick={shouldSuppressClick} />)}
      {column.loading && <p role="status">{t('kanbanLoading')}</p>}
      {column.error && <div role="alert"><p>{t('loadError')}</p><Button variant="secondary" size="sm" onClick={retry}>{t('retry')}</Button></div>}
      {!column.loading && !column.error && column.items.length === 0 && <p className="kanban-column__empty">{t('kanbanEmpty')}</p>}
      {column.hasMore && !column.loading && !column.error && <Button variant="secondary" size="sm" onClick={loadMore}>{t('kanbanLoadMore')}</Button>}
    </div></div>
  </section>;
}

export function TaskBoard({ resource, projectId, projectLocked, filters, onCreate }: Props) {
  const { t } = useTranslation('tasks');
  const { columns, loadMore, retry, refresh, move, pendingIds } = useTaskBoard({ resource, projectId, filters });
  useTaskMutationRefresh(() => { refresh?.(); });
  const nameOf = useUserNames(projectId ? TASK_STATUSES.flatMap(status => columns[status].items.filter(task => task.assigneeId && !task.assigneeName?.trim()).map(task => task.assigneeId)) : []);
  const [active, setActive] = useState<TaskListItem | null>(null);
  const [review, setReview] = useState<TaskListItem | null>(null);
  const [error, setError] = useState(false);
  const suppressClickRef = useRef(false);
  const shouldSuppressClick = () => suppressClickRef.current;
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 8 } }), useSensor(TouchSensor, { activationConstraint: { delay: 300, tolerance: 8 } }), useSensor(KeyboardSensor));
  const requestMove = (task: TaskListItem, status: TaskStatus) => {
    if (task.canChangeStatus !== true || (typeof task.version !== 'number' || !Number.isFinite(task.version)) || pendingIds.has(task.id) || !nextStatuses(task.status).includes(status)) return;
    if (status === 'in_review') { setReview(task); return; }
    setError(false);
    void move(task, status).catch(() => setError(true));
  };
  const clearSuppression = () => {
    setTimeout(() => { suppressClickRef.current = false; }, 0);
  };
  const onDragEnd = ({ active: dragged, over }: DragEndEvent) => {
    setActive(null);
    clearSuppression();
    const task = dragged.data.current?.task as TaskListItem | undefined;
    const status = over?.data.current?.status ?? over?.id;
    if (task && TASK_STATUSES.includes(status as TaskStatus)) requestMove(task, status as TaskStatus);
  };
  return <>
    {error && <p role="alert">{t('kanbanMoveError')}</p>}
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={({ active: dragged }) => {
        suppressClickRef.current = true;
        setActive(dragged.data.current?.task as TaskListItem);
      }}
      onDragCancel={() => {
        setActive(null);
        clearSuppression();
      }}
      onDragEnd={onDragEnd}
    >
      <div className="kanban-board">{TASK_STATUSES.map(status => <Column key={status} status={status} column={columns[status]} dragging={!!active} eligible={!!active && nextStatuses(active.status).includes(status)} isOrigin={active?.status === status} projectId={projectId} projectLocked={projectLocked} pendingIds={pendingIds} nameOf={nameOf} onMove={requestMove} onCreate={onCreate} retry={() => retry(status)} loadMore={() => loadMore(status)} shouldSuppressClick={shouldSuppressClick} />)}</div>
      {createPortal(<DragOverlay>{active && <article className="kanban-card kanban-card--overlay" aria-hidden="true">
        <div className="kanban-card__top"><span>{active.key}</span></div>
        <div className="kanban-card__title">{active.title}</div>
        <div className="kanban-card__meta"><TypeBadge type={active.type} /><StatusBadge tone={PRIORITY_TONE[active.priority]}>{PRIORITY_LABEL[active.priority]}</StatusBadge></div>
        <div className="kanban-card__foot"><span>{projectId ? (active.assigneeName?.trim() || (active.assigneeId ? nameOf(active.assigneeId) : t('unassigned'))) : (active.projectName ? `${active.projectKey} · ${active.projectName}` : active.projectKey)}</span>{active.dueDate && <span>{t('due')}: {formatDate(active.dueDate)}</span>}</div>
      </article>}</DragOverlay>, document.body)}
    </DndContext>
    <Dialog open={!!review} onOpenChange={open => { if (!open) setReview(null); }} title={t('requestReview')} description={t('reviewExplanation')} footer={<><Button variant="ghost" size="sm" onClick={() => setReview(null)}>{t('cancel')}</Button><Button size="sm" onClick={() => { if (review) { setError(false); void move(review, 'in_review').catch(() => setError(true)); setReview(null); } }}>{t('confirmReview')}</Button></>} />
  </>;
}
