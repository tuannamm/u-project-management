import type { Timesheet, TimeEntry } from '../../api/resourceApi';
import { useTranslation } from 'react-i18next';
import type { Entry } from '../../api/timesheetApi';
import { formatDate, formatMinutes, weekDays, weekdayLabel } from '../../lib/week';
import { DataTable, type Column } from '../kit/DataTable';
import { TIMESHEET_STATUS_LABEL } from './labels';
import { StatusBadge, TIMESHEET_TONE } from './StatusBadge';

export function TimesheetStatusBadge({ status }: { status: Timesheet['status'] }) {
  useTranslation();
  return <StatusBadge tone={TIMESHEET_TONE[status]}>{TIMESHEET_STATUS_LABEL[status]}</StatusBadge>;
}

/** Dải 7 ngày với tổng phút mỗi ngày và tổng tuần. */
export function WeekSummary({ weekStart, dailyMinutes, totalMinutes }: { weekStart: string; dailyMinutes: Record<string, number>; totalMinutes: number }) {
  const { t } = useTranslation('timesheets');
  return (
    <ol className="week-strip" aria-label={t('dailySummary')}>
      {weekDays(weekStart).map((day) => (
        <li key={day} className={dailyMinutes[day] ? 'has-time' : undefined}>
          <span className="week-strip__day">{weekdayLabel(day)}</span>
          <span className="hint">{formatDate(day).slice(0, 5)}</span>
          <strong>{formatMinutes(dailyMinutes[day] ?? 0)}</strong>
        </li>
      ))}
      <li className="week-strip__total">
        <span className="week-strip__day">{t('weekTotal')}</span>
        <strong>{formatMinutes(totalMinutes)}</strong>
      </li>
    </ol>
  );
}

/** Bảng bản ghi; `extra` thêm cột (vd. nút sửa/xóa). */
export function EntriesTable({
  entries,
  projectLabel,
  taskLabel,
  extra = [],
}: {
  entries: TimeEntry[];
  projectLabel: (id: string) => string;
  taskLabel: (id: string | null) => string;
  extra?: Column<TimeEntry>[];
}) {
  const { t } = useTranslation('timesheets');
  return (
    <DataTable
      caption={t('entries')}
      rows={entries}
      rowKey={(entry) => entry.id}
      empty={t('noWeekEntries')}
      columns={[
        { key: 'date', header: t('date'), render: (entry) => `${weekdayLabel(entry.workDate)} ${formatDate(entry.workDate)}` },
        { key: 'project', header: t('project'), render: (entry) => projectLabel(entry.projectId) },
        { key: 'task', header: t('task'), render: (entry) => taskLabel(entry.taskId) },
        { key: 'note', header: t('note'), render: (entry) => entry.note || '—' },
        { key: 'billable', header: t('billable'), render: (entry) => t(entry.billable ? 'yes' : 'no') },
        { key: 'duration', header: t('duration'), align: 'right', render: (entry) => formatMinutes(entry.durationMinutes) },
        { key: 'approval', header: t('approval'), render: (entry) => t((entry as Entry).approval ? 'approved' : 'notApproved') },
        ...extra,
      ]}
    />
  );
}
