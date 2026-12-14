import i18n from '../../i18n';
import type { NotificationRecord } from '../../api/notificationApi';
import type { Tone } from '../kit/Badge';

export const NOTIFICATION_TEMPLATE_LABEL: Record<string, string> = {
  'export.completed': 'exportCompleted',
  'export.failed': 'exportFailed',
  'project.submitted': 'projectSubmitted',
  'project.review_approved': 'projectApproved',
  'project.review_rejected': 'projectRejected',
  'approval.pending': 'approvalPending',
  'approval.approved': 'approvalApproved',
  'approval.rejected': 'approvalRejected',
  'task.assigned': 'taskAssigned',
  'task.due_soon': 'taskDueSoon',
  'project.member_added': 'memberAdded',
  'project.manager_assigned': 'managerAssigned',
};

export function notificationTemplateLabel(template: string): string | null {
  const key = NOTIFICATION_TEMPLATE_LABEL[template];
  return key ? i18n.t(`notifications:${key}`) : null;
}

export function notificationTemplateTone(template: string): Tone {
  switch (template) {
    case 'project.submitted':
    case 'approval.pending':
    case 'task.due_soon':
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

export function formatNotificationTitle(item: Pick<NotificationRecord, 'template' | 'title' | 'content'>): string {
  return item.content?.[i18n.language]?.title?.trim() || item.title?.trim() || notificationTemplateLabel(item.template) || i18n.t('notifications:title');
}

export function formatNotificationBody(item: Pick<NotificationRecord, 'template' | 'body' | 'params' | 'content'>): string {
  const body = item.content?.[i18n.language]?.body?.trim() || item.body?.trim();
  if (body) return body;
  const projectName = item.params?.projectName ? String(item.params.projectName) : i18n.t('notifications:projectFallback');
  switch (item.template) {
    case 'project.submitted':
      return i18n.t('notifications:submittedBody', { project: projectName });
    case 'project.review_approved':
      return i18n.t('notifications:approvedBody', { project: projectName });
    case 'project.review_rejected': {
      const reason = item.params?.reason ? String(item.params.reason) : '';
      return reason ? i18n.t('notifications:rejectedReason', { project: projectName, reason }) : i18n.t('notifications:rejectedBody', { project: projectName });
    }
    default:
      return '';
  }
}
