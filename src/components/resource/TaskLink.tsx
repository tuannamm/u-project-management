import type { ComponentProps, MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { useOpenTaskDrawer } from './taskDrawerState';

type Props = Omit<ComponentProps<typeof Link>, 'to'> & {
  taskId: string;
};

/** Link tới công việc: giữ href thật cho Ctrl/Cmd/chuột giữa, click thường mở drawer `?task=`. */
export function TaskLink({ taskId, onClick, target, ...rest }: Props) {
  const openTask = useOpenTaskDrawer();
  const href = `/tasks/${encodeURIComponent(taskId)}`;

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      (target && target !== '_self')
    ) {
      return;
    }
    event.preventDefault();
    event.currentTarget.focus();
    openTask(taskId);
  }

  return <Link to={href} target={target} onClick={handleClick} {...rest} />;
}
