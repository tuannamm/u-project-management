import type { ReactNode } from 'react';
import type { ProjectStatus } from '../../api/resourceApi';
import { Alert } from '../kit/Alert';

export type LockBannerContext = 'project' | 'task' | 'timesheet' | 'review';

const BANNER_COPY: Record<Exclude<ProjectStatus, 'active'>, { tone: 'warn' | 'ok'; title: string; body: Record<LockBannerContext, string> }> = {
  submitted: {
    tone: 'warn',
    title: 'Dự án đang chờ duyệt',
    body: {
      project: 'Dự án đã được nộp và đang chờ Quản lý cấp cao xem xét. Mọi thao tác chỉnh sửa dự án, công việc, thành viên và chấm công đều bị khóa.',
      task: 'Dự án đang chờ duyệt nên công việc chỉ xem được.',
      timesheet: 'Dự án đang chờ duyệt nên không thể ghi, chỉnh sửa hoặc nộp bảng chấm công.',
      review: 'Dự án đang chờ duyệt.',
    },
  },
  completed: {
    tone: 'ok',
    title: 'Dự án đã hoàn tất',
    body: {
      project: 'Dự án đã hoàn tất và ở chế độ chỉ đọc vĩnh viễn.',
      task: 'Dự án đã hoàn tất nên công việc chỉ xem được.',
      timesheet: 'Dự án đã hoàn tất nên bảng chấm công ở chế độ chỉ đọc vĩnh viễn.',
      review: 'Dự án đã hoàn tất và ở chế độ chỉ đọc vĩnh viễn.',
    },
  },
  archived: {
    tone: 'warn',
    title: 'Dự án đã lưu trữ',
    body: {
      project: 'Dự án đang ở chế độ chỉ xem. Khôi phục dự án để tiếp tục cập nhật công việc hoặc thành viên.',
      task: 'Dự án đã lưu trữ nên công việc chỉ xem được.',
      timesheet: 'Dự án đã lưu trữ nên bảng chấm công chỉ xem được.',
      review: 'Dự án đã lưu trữ và ở chế độ chỉ xem.',
    },
  },
};

export function ProjectLockBanner({
  status,
  context = 'project',
  reviewRound,
  statusBeforeArchive,
  action,
  children,
}: {
  status: ProjectStatus;
  context?: LockBannerContext;
  reviewRound?: number;
  statusBeforeArchive?: 'active' | 'completed' | null;
  action?: ReactNode;
  children?: ReactNode;
}) {
  if (status === 'active') return null;
  const spec = BANNER_COPY[status];
  let message = spec.body[context];
  if (status === 'archived' && context === 'project' && statusBeforeArchive === 'completed') {
    message = 'Dự án đã lưu trữ từ trạng thái Hoàn tất. Khôi phục sẽ đưa dự án về chế độ chỉ đọc.';
  }
  const title = status === 'submitted' && reviewRound && reviewRound > 0 ? `${spec.title} (Vòng ${reviewRound})` : spec.title;

  return (
    <Alert tone={spec.tone} title={title} action={action}>
      <p style={{ margin: 0 }}>{message}</p>
      {children}
    </Alert>
  );
}
