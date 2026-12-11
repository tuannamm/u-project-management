import type { ActivityLog } from '../../api/activityApi';
import i18n from '../../i18n';
import { formatDate } from '../../lib/week';
import { intlLocale } from '../../i18n/format';

export function activityDetailLabel(entry: Pick<ActivityLog, 'detail' | 'target'>): string | undefined {
  const { detail, target } = entry;
  if (!detail) return target?.label;
  const p = detail.params;
  const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value)
    ? new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 2 }).format(value / 60) : '';
  const date = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDate(value) : '';
  const text = (value: unknown) => typeof value === 'string' ? value : '';
  const tr = (key: string, values: Record<string, string> = {}) => i18n.t(`activity:${key}`, values);
  if (detail.key.startsWith('time_entry.') && date(p.workDate)) {
    const hours = number(p.minutesAfter ?? p.minutesBefore);
    if (hours) return tr('timeEntry', { hours, date: date(p.workDate), task: [text(p.taskKey), text(p.taskTitle)].filter(Boolean).join(' ') });
  }
  if (detail.key === 'project.review_entry_changed' && date(p.workDate)) {
    const operation = text(p.operation);
    const project = text(p.projectName);
    if (operation === 'added' || operation === 'deleted') {
      const hours = number(operation === 'added' ? p.minutesAfter : p.minutesBefore);
      if (hours) return tr(operation === 'added' ? 'reviewAdded' : 'reviewDeleted', { hours, date: date(p.workDate), project });
    }
    if (operation === 'updated') {
      const changes: string[] = [];
      if (p.minutesBefore !== p.minutesAfter) changes.push(tr('hoursChange', { before: number(p.minutesBefore), after: number(p.minutesAfter) }));
      if (p.workDateAfter && p.workDateAfter !== p.workDate) changes.push(tr('dateChange', { date: date(p.workDateAfter) }));
      if (p.taskChanged) changes.push(tr('taskChanged'));
      if (p.noteChanged) changes.push(tr('noteChanged'));
      if (p.billableChanged) changes.push(tr('billableChanged'));
      return tr('reviewUpdated', { date: date(p.workDate), project, changes: changes.join(', ') || tr('unchanged') });
    }
  }
  if (detail.key === 'task.custom_fields_changed' && text(p.taskName)) {
    return tr('customFieldsChanged', { task: text(p.taskName), fields: text(p.fields), count: String(p.count ?? '') });
  }
  if (detail.key === 'task.type_changed' && text(p.taskName)) {
    return tr('typeChanged', { task: text(p.taskName), before: text(p.previousTypeName) || tr('noType'), after: text(p.typeName) || tr('noType') });
  }
  if ((detail.key.startsWith('project_type.') || detail.key.startsWith('task_type.')) && text(p.typeName)) return text(p.typeName);
  return target?.label;
}
