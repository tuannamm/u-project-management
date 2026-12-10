import type { Entry } from '../../../api/timesheetApi';
export const memberCanEdit = (entry: Entry) => !entry.approval && !entry.addedBySm && !entry.editedBySm && !entry.deletedAt;
export const validHours = (hours: number) => Number.isFinite(hours) && hours > 0 && hours <= 24 && Number.isInteger(hours * 4);
export function totalFor(entries: Entry[], taskId?: string, day?: string) {
  return entries.filter(e => !e.deletedAt && (!taskId || e.taskId === taskId) && (!day || e.workDate === day)).reduce((sum, e) => sum + e.durationMinutes, 0);
}
