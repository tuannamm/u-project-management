import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Project, Task } from '../../../api/resourceApi';
import { Badge } from '../../../components/kit/Badge';
import { Drawer } from '../../../components/kit/Overlays';
import { IconExternalLink } from '../../../components/kit/icons';
import { useTaskDrawerRoute } from '../../../components/resource/taskDrawerState';
import { TaskDetailPanel } from './TaskDetailPanel';
import './task-drawer.css';

/** Drawer chi tiết công việc bên phải màn hình, điều khiển bằng query `?task=`. */
export function TaskDetailDrawer() {
  const { t } = useTranslation('tasks');
  const { taskId, close } = useTaskDrawerRoute();
  const [loaded, setLoaded] = useState<{ id: string; key: string; title: string } | null>(null);

  useEffect(() => {
    setLoaded(null);
  }, [taskId]);

  const handleLoaded = useCallback((info: { project: Project; task: Task } | null) => {
    setLoaded(info ? { id: info.task.id, key: info.task.key, title: info.task.title } : null);
  }, []);

  const title =
    loaded && loaded.id === taskId ? (
      <span className="pm-task-drawer__key-title">
        <Badge tone="brand" size="sm">
          {loaded.key}
        </Badge>
        <span className="dtx-sr"> · {loaded.title}</span>
      </span>
    ) : (
      t('taskDetailTitle')
    );

  return (
    <Drawer
      open={Boolean(taskId)}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      side="right"
      size="lg"
      className="pm-task-drawer"
      title={title}
      description={
        taskId ? (
          <Link className="pm-task-drawer__full-link" to={`/tasks/${encodeURIComponent(taskId)}`}>
            <IconExternalLink size={14} aria-hidden="true" />
            <span>{t('openFullPage')}</span>
          </Link>
        ) : undefined
      }
    >
      {taskId && (
        <TaskDetailPanel
          key={taskId}
          taskId={taskId}
          mode="drawer"
          onLoaded={handleLoaded}
          onDeleted={close}
        />
      )}
    </Drawer>
  );
}
