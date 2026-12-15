import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export const TASK_DRAWER_PARAM = 'task';

type MutationListener = (taskId: string) => void;
const listeners = new Set<MutationListener>();

export function notifyTaskMutated(taskId: string): void {
  listeners.forEach((listener) => listener(taskId));
}

export function useTaskMutationRefresh(onMutated: MutationListener): void {
  const ref = useRef(onMutated);
  ref.current = onMutated;
  useEffect(() => {
    const listener: MutationListener = (taskId) => ref.current(taskId);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
}

export function useOpenTaskDrawer() {
  const location = useLocation();
  const navigate = useNavigate();

  return useCallback(
    (taskId: string) => {
      const params = new URLSearchParams(location.search);
      const alreadyOpen = params.has(TASK_DRAWER_PARAM);
      params.set(TASK_DRAWER_PARAM, taskId);
      const prevState =
        location.state && typeof location.state === 'object'
          ? (location.state as Record<string, unknown>)
          : {};
      const taskDrawerOrigin = alreadyOpen ? Boolean(prevState.taskDrawerOrigin) : true;
      navigate(
        { pathname: location.pathname, search: `?${params.toString()}`, hash: location.hash },
        { replace: alreadyOpen, state: { ...prevState, taskDrawerOrigin } },
      );
    },
    [location.hash, location.pathname, location.search, location.state, navigate],
  );
}

export function useTaskDrawerRoute() {
  const location = useLocation();
  const navigate = useNavigate();
  const taskId = new URLSearchParams(location.search).get(TASK_DRAWER_PARAM)?.trim() || null;

  const close = useCallback(() => {
    const state = location.state as { taskDrawerOrigin?: boolean } | null;
    if (state?.taskDrawerOrigin) {
      navigate(-1);
      return;
    }
    const params = new URLSearchParams(location.search);
    params.delete(TASK_DRAWER_PARAM);
    const search = params.toString();
    navigate(
      { pathname: location.pathname, search: search ? `?${search}` : '', hash: location.hash },
      { replace: true },
    );
  }, [location.hash, location.pathname, location.search, location.state, navigate]);

  return { taskId, close };
}
