import { useState } from 'react';
import { createPortal } from 'react-dom';
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from '@dnd-kit/core';
import { Link } from 'react-router-dom';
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
import { TypeBadge } from '../TypeBadge';
import { nextStatuses } from '../taskRules';
import './kanban.css';

const collisionDetection: CollisionDetection = args => args.pointerCoordinates ? pointerWithin(args) : closestCenter(args);

type Props = { resource: ResourceApi; projectId?: string; filters: TaskFilters; onCreate?: () => void };
type CardProps = { task: TaskListItem; projectId?: string; pending: boolean; nameOf: (id: string | null | undefined) => string; onMove: (task: TaskListItem, status: TaskStatus) => void };

function Card({ task, projectId, pending, nameOf, onMove }: CardProps) {
  const { t } = useTranslation('tasks');
  const allowed = task.canChangeStatus === true && typeof task.version === 'number' && Number.isFinite(task.version) && !pending ? nextStatuses(task.status) : [];
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id, data: { task }, disabled: !allowed.length });
  return <article ref={setNodeRef} className="kanban-card" style={{ opacity: isDragging ? 0.3 : 1 }}>
    <div className="kanban-card__top"><Link to={`/tasks/${task.id}`}>{task.key}</Link>
      {allowed.length > 0 && <div className="kanban-card__actions">
        <button type="button" className="kanban-card__drag" aria-label={t('kanbanDrag', { key: task.key })} {...attributes} {...listeners}>⠿</button>
        <Menu trigger={<Button variant="ghost" size="sm" aria-label={t('kanbanMove', { key: task.key })}>⋯</Button>} items={allowed.map(status => ({ label: TASK_STATUS_LABEL[status], onSelect: () => onMove(task, status) }))} />
      </div>}
      {pending && <span role="status">{t('saving')}</span>}
    </div>
    <Link className="kanban-card__title" to={`/tasks/${task.id}`}>{task.title}</Link>
    <div className="kanban-card__meta"><TypeBadge type={task.type} /><StatusBadge tone={PRIORITY_TONE[task.priority]}>{PRIORITY_LABEL[task.priority]}</StatusBadge></div>
    <div className="kanban-card__foot"><span>{projectId ? (task.assigneeName?.trim() || (task.assigneeId ? nameOf(task.assigneeId) : t('unassigned'))) : (task.projectName ? `${task.projectKey} · ${task.projectName}` : task.projectKey)}</span>{task.dueDate && <span>{t('due')}: {formatDate(task.dueDate)}</span>}</div>
  </article>;
}

function Column({ status, column, eligible, projectId, pendingIds, nameOf, onMove, onCreate, retry, loadMore }: { status: TaskStatus; column: ReturnType<typeof useTaskBoard>['columns'][TaskStatus]; eligible: boolean; projectId?: string; pendingIds: ReadonlySet<string>; nameOf: CardProps['nameOf']; onMove: CardProps['onMove']; onCreate?: () => void; retry: () => void; loadMore: () => void }) {
  const { t } = useTranslation('tasks');
  const { setNodeRef, isOver } = useDroppable({ id: status, disabled: !eligible });
  return <section ref={setNodeRef} className={`kanban-column${eligible ? ' kanban-column--eligible' : ''}${isOver ? ' kanban-column--over' : ''}`} aria-label={TASK_STATUS_LABEL[status]}>
    <header className="kanban-column__header"><h2>{TASK_STATUS_LABEL[status]}</h2><span className="kanban-column__count">{column.items.length}{column.hasMore ? '+' : ''}</span>{status === 'todo' && projectId && onCreate && <Button variant="ghost" size="sm" onClick={onCreate}>{t('add')}</Button>}</header>
    <div className="kanban-column__body">
      {column.items.map(task => <Card key={task.id} task={task} projectId={projectId} pending={pendingIds.has(task.id)} nameOf={nameOf} onMove={onMove} />)}
      {column.loading && <p role="status">{t('kanbanLoading')}</p>}
      {column.error && <div role="alert"><p>{t('loadError')}</p><Button variant="secondary" size="sm" onClick={retry}>{t('retry')}</Button></div>}
      {!column.loading && !column.error && column.items.length === 0 && <p className="kanban-column__empty">{t('kanbanEmpty')}</p>}
      {column.hasMore && !column.loading && !column.error && <Button variant="secondary" size="sm" onClick={loadMore}>{t('kanbanLoadMore')}</Button>}
    </div>
  </section>;
}

export function TaskBoard({ resource, projectId, filters, onCreate }: Props) {
  const { t } = useTranslation('tasks');
  const { columns, loadMore, retry, move, pendingIds } = useTaskBoard({ resource, projectId, filters });
  const nameOf = useUserNames(projectId ? TASK_STATUSES.flatMap(status => columns[status].items.filter(task => task.assigneeId && !task.assigneeName?.trim()).map(task => task.assigneeId)) : []);
  const [active, setActive] = useState<TaskListItem | null>(null);
  const [review, setReview] = useState<TaskListItem | null>(null);
  const [error, setError] = useState(false);
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 8 } }), useSensor(TouchSensor, { activationConstraint: { delay: 300, tolerance: 8 } }), useSensor(KeyboardSensor));
  const requestMove = (task: TaskListItem, status: TaskStatus) => {
    if (task.canChangeStatus !== true || (typeof task.version !== 'number' || !Number.isFinite(task.version)) || pendingIds.has(task.id) || !nextStatuses(task.status).includes(status)) return;
    if (status === 'in_review') { setReview(task); return; }
    setError(false);
    void move(task, status).catch(() => setError(true));
  };
  const onDragEnd = ({ active: dragged, over }: DragEndEvent) => {
    setActive(null);
    const task = dragged.data.current?.task as TaskListItem | undefined;
    if (task && over && TASK_STATUSES.includes(over.id as TaskStatus)) requestMove(task, over.id as TaskStatus);
  };
  return <>
    {error && <p role="alert">{t('kanbanMoveError')}</p>}
    <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragStart={({ active: dragged }) => setActive(dragged.data.current?.task as TaskListItem)} onDragCancel={() => setActive(null)} onDragEnd={onDragEnd}>
      <div className="kanban-board">{TASK_STATUSES.map(status => <Column key={status} status={status} column={columns[status]} eligible={!!active && nextStatuses(active.status).includes(status)} projectId={projectId} pendingIds={pendingIds} nameOf={nameOf} onMove={requestMove} onCreate={onCreate} retry={() => retry(status)} loadMore={() => loadMore(status)} />)}</div>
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
