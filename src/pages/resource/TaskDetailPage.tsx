import { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { Project, Task } from '../../api/resourceApi';
import { taskBreadcrumbs, useBreadcrumbs } from '../../components/layout/breadcrumbs';
import { TaskDetailPanel } from './task/TaskDetailPanel';

/** Trang chi tiết công việc đầy đủ cho deep link `/tasks/:taskId`. */
export function TaskDetailPage() {
  const { taskId = '' } = useParams();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState<{ project: Project; task: Task } | null>(null);

  const handleLoaded = useCallback((info: { project: Project; task: Task } | null) => {
    setLoaded(info);
  }, []);

  useBreadcrumbs(loaded ? taskBreadcrumbs(loaded.project, loaded.task) : null);

  return (
    <TaskDetailPanel
      key={taskId}
      taskId={taskId}
      mode="page"
      onLoaded={handleLoaded}
      onDeleted={(projectId) => navigate(`/projects/${projectId}/tasks`, { replace: true })}
    />
  );
}
