import type { NotificationRecord } from '../../api/notificationApi';
import type { Tone } from '../kit/Badge';

export const NOTIFICATION_TEMPLATE_LABEL: Record<string, string> = {
  'project.submitted': 'Dự án cần duyệt',
  'project.review_approved': 'Dự án đã được duyệt',
  'project.review_rejected': 'Dự án bị từ chối',
  'approval.pending': 'Yêu cầu cần duyệt',
  'approval.approved': 'Đã được duyệt',
  'approval.rejected': 'Bị từ chối',
  'task.assigned': 'Được giao công việc',
  'project.member_added': 'Được thêm vào dự án',
  'project.manager_assigned': 'Chỉ định quản lý dự án',
};

export function notificationTemplateLabel(template: string): string | null {
  return NOTIFICATION_TEMPLATE_LABEL[template] ?? null;
}

export function notificationTemplateTone(template: string): Tone {
  switch (template) {
    case 'project.submitted':
    case 'approval.pending':
      return 'warn';
    case 'project.review_approved':
    case 'approval.approved':
      return 'ok';
    case 'project.review_rejected':
    case 'approval.rejected':
      return 'err';
    case 'task.assigned':
    case 'project.member_added':
    case 'project.manager_assigned':
      return 'brand';
    default:
      return 'neutral';
  }
}

export function formatNotificationTitle(item: Pick<NotificationRecord, 'template' | 'title'>): string {
  return item.title?.trim() || NOTIFICATION_TEMPLATE_LABEL[item.template] || 'Thông báo';
}

export function formatNotificationBody(item: Pick<NotificationRecord, 'template' | 'body' | 'params'>): string {
  const body = item.body?.trim();
  if (body) return body;
  const projectName = item.params?.projectName ? String(item.params.projectName) : 'dự án';
  switch (item.template) {
    case 'project.submitted':
      return `Dự án ${projectName} đã được nộp để duyệt.`;
    case 'project.review_approved':
      return `Dự án ${projectName} đã được duyệt.`;
    case 'project.review_rejected': {
      const reason = item.params?.reason ? String(item.params.reason) : '';
      return reason ? `Dự án ${projectName} bị từ chối: ${reason}` : `Dự án ${projectName} bị từ chối.`;
    }
    default:
      return '';
  }
}
