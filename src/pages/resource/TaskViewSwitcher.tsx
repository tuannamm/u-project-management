import { IconColumns, IconList } from '../../components/kit/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthProvider';
import { Button } from '../../components/kit/Button';
import './task-view-switcher.css';

type TaskView = 'board' | 'list';

function readView(key: string): TaskView {
  try {
    return localStorage.getItem(key) === 'list' ? 'list' : 'board';
  } catch {
    return 'board';
  }
}

export function useTaskView(screen: 'project' | 'my-tasks') {
  const { user } = useAuth();
  const key = `task-view:${screen}:${user?.id ?? ''}`;
  const [selection, setSelection] = useState(() => ({ key, view: readView(key) }));
  const view = selection.key === key ? selection.view : readView(key);
  function setView(next: TaskView) {
    setSelection({ key, view: next });
    try {
      localStorage.setItem(key, next);
    } catch {
      // Storage can be unavailable in private browsing.
    }
  }
  return [view, setView] as const;
}

export function TaskViewSwitcher({ view, onChange, icons }: { icons?: boolean; view: TaskView; onChange: (view: TaskView) => void }) {
  const { t } = useTranslation('tasks');
  return (
    <div className="pm-task-view-switcher">
      <Button type="button" variant="secondary" aria-pressed={view === 'board'} onClick={() => onChange('board')}>{icons && <IconColumns />}{t('kanbanBoard')}</Button>
      <Button type="button" variant="secondary" aria-pressed={view === 'list'} onClick={() => onChange('list')}>{icons && <IconList />}{t('kanbanList')}</Button>
    </div>
  );
}
