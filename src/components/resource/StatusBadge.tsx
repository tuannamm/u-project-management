import type { ProjectStatus } from '../../api/resourceApi';
import { Badge, type Tone } from '../kit/Badge';

const TONE_MAP: Record<'neutral' | 'info' | 'success' | 'warning' | 'danger', Tone> = {
  neutral: 'neutral',
  info: 'brand',
  success: 'ok',
  warning: 'warn',
  danger: 'err',
};

/** Nhãn trạng thái; màu chỉ là phụ, ý nghĩa luôn có trong chữ. */
export function StatusBadge({
  tone,
  dot,
  children,
}: {
  tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
  dot?: boolean;
  children: string;
}) {
  return (
    <Badge tone={TONE_MAP[tone]} dot={dot}>
      {children}
    </Badge>
  );
}

export const TIMESHEET_TONE = { draft: 'neutral', submitted: 'info', approved: 'success', rejected: 'danger' } as const;
export const TASK_TONE = { todo: 'neutral', in_progress: 'info', in_review: 'warning', done: 'success' } as const;
export const PROJECT_STATUS_TONE: Record<ProjectStatus, 'neutral' | 'info' | 'success' | 'warning' | 'danger'> = {
  active: 'success',
  submitted: 'warning',
  completed: 'info',
  archived: 'neutral',
};
