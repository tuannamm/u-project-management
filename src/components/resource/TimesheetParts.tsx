import type { Timesheet, TimeEntry } from '../../api/resourceApi';
import type { Entry } from '../../api/timesheetApi';
import { formatDate, formatMinutes, weekDays, weekdayLabel } from '../../lib/week';
import { DataTable, type Column } from '../kit/DataTable';
import { TIMESHEET_STATUS_LABEL } from './labels';
import { StatusBadge, TIMESHEET_TONE } from './StatusBadge';

export function TimesheetStatusBadge({ status }: { status: Timesheet['status'] }) {
  return <StatusBadge tone={TIMESHEET_TONE[status]}>{TIMESHEET_STATUS_LABEL[status]}</StatusBadge>;
}

/** Dải 7 ngày với tổng phút mỗi ngày và tổng tuần. */
export function WeekSummary({ weekStart, dailyMinutes, totalMinutes }: { weekStart: string; dailyMinutes: Record<string, number>; totalMinutes: number }) {
  return (
    <ol className="week-strip" aria-label="Tổng thời gian theo ngày">
      {weekDays(weekStart).map((day) => (
        <li key={day} className={dailyMinutes[day] ? 'has-time' : undefined}>
          <span className="week-strip__day">{weekdayLabel(day)}</span>
          <span className="hint">{day.slice(8)}/{day.slice(5, 7)}</span>
          <strong>{formatMinutes(dailyMinutes[day] ?? 0)}</strong>
        </li>
      ))}
      <li className="week-strip__total">
        <span className="week-strip__day">Tổng tuần</span>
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
  return (
    <DataTable
      caption="Bản ghi chấm công"
      rows={entries}
      rowKey={(entry) => entry.id}
      empty="Chưa có bản ghi nào trong tuần này."
      columns={[
        { key: 'date', header: 'Ngày', render: (entry) => `${weekdayLabel(entry.workDate)} ${formatDate(entry.workDate)}` },
        { key: 'project', header: 'Dự án', render: (entry) => projectLabel(entry.projectId) },
        { key: 'task', header: 'Công việc', render: (entry) => taskLabel(entry.taskId) },
        { key: 'note', header: 'Ghi chú', render: (entry) => entry.note || '—' },
        { key: 'billable', header: 'Tính phí', render: (entry) => (entry.billable ? 'Có' : 'Không') },
        { key: 'duration', header: 'Thời lượng', align: 'right', render: (entry) => formatMinutes(entry.durationMinutes) },
        { key: 'approval', header: 'Duyệt', render: (entry) => (entry as Entry).approval ? 'Đã duyệt' : 'Chưa duyệt' },
        ...extra,
      ]}
    />
  );
}
