/** Nhãn trạng thái; màu chỉ là phụ, ý nghĩa luôn có trong chữ. */
export function StatusBadge({ tone, children }: { tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger'; children: string }) {
  return <span className={`badge badge--${tone}`}>{children}</span>;
}

export const TIMESHEET_TONE = { draft: 'neutral', submitted: 'info', approved: 'success', rejected: 'danger' } as const;
export const TASK_TONE = { todo: 'neutral', in_progress: 'info', in_review: 'warning', done: 'success' } as const;
