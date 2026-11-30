import { useEffect, useMemo, useState } from 'react';
import { resourceApi, type Project, type Task, type TimeEntry } from '../api/resourceApi';
import { usePermissions } from '../permissions/PermissionsProvider';

/**
 * Tên dự án / công việc cho các bản ghi chấm công. Tra từng id một lần (cache theo vòng đời trang);
 * không tra được (không còn quyền xem, đã xóa) thì để trống và UI rút gọn id.
 */
export function useEntryLabels(entries: TimeEntry[]) {
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [projects, setProjects] = useState<Record<string, Project | null>>({});
  const [tasks, setTasks] = useState<Record<string, Task | null>>({});

  const projectIds = [...new Set(entries.map((e) => e.projectId))].filter((id) => !(id in projects));
  const taskIds = [...new Set(entries.map((e) => e.taskId).filter((id): id is string => !!id))].filter((id) => !(id in tasks));
  const projectKey = projectIds.sort().join(',');
  const taskKey = taskIds.sort().join(',');

  useEffect(() => {
    if (!projectKey) return undefined;
    let active = true;
    const ids = projectKey.split(',');
    void Promise.allSettled(ids.map((id) => resource.getProject(id))).then((results) => {
      if (active) setProjects((c) => ({ ...c, ...Object.fromEntries(ids.map((id, i) => [id, results[i].status === 'fulfilled' ? (results[i] as PromiseFulfilledResult<Project>).value : null])) }));
    });
    return () => {
      active = false;
    };
  }, [projectKey, resource]);

  useEffect(() => {
    if (!taskKey) return undefined;
    let active = true;
    const ids = taskKey.split(',');
    void Promise.allSettled(ids.map((id) => resource.getTask(id))).then((results) => {
      if (active) setTasks((c) => ({ ...c, ...Object.fromEntries(ids.map((id, i) => [id, results[i].status === 'fulfilled' ? (results[i] as PromiseFulfilledResult<Task>).value : null])) }));
    });
    return () => {
      active = false;
    };
  }, [taskKey, resource]);

  return {
    project: (id: string) => (projects[id] ? `${projects[id]!.key} · ${projects[id]!.name}` : `${id.slice(0, 8)}…`),
    task: (id: string | null) => (id ? (tasks[id] ? `${tasks[id]!.key} ${tasks[id]!.title}` : `${id.slice(0, 8)}…`) : '—'),
  };
}
