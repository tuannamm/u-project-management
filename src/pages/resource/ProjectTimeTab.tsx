import { useCallback, useMemo, useState } from 'react';
import { resourceApi } from '../../api/resourceApi';
import { Button } from '../../components/kit/Button';
import { DataTable } from '../../components/kit/DataTable';
import { useLoad } from '../../hooks/useLoad';
import { useUserNames } from '../../hooks/useUserNames';
import { addDays, formatDate, formatMinutes, today, weekStartOf } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { useProject } from './projectContext';

/** Thời gian đã ghi vào dự án, theo tuần (khoảng tối đa 31 ngày nên xem từng tuần). Chỉ PM / read-all / timesheets:read-all vào được. */
export function ProjectTimeTab() {
  const { project, members } = useProject();
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [from, setFrom] = useState(() => weekStartOf(today()));
  const [userId, setUserId] = useState('');
  const to = addDays(from, 6);

  const load = useCallback(
    () => resource.listProjectEntries(project.id, { from, to, userId: userId || undefined }),
    [resource, project.id, from, to, userId],
  );
  const { data, error, loading, reload } = useLoad(load);
  const nameOf = useUserNames([...members.map((m) => m.userId), ...(data?.items.map((e) => e.userId) ?? [])]);
  const total = data?.items.reduce((sum, entry) => sum + entry.durationMinutes, 0) ?? 0;

  return (
    <div>
      <h2>Thời gian</h2>
      <div className="row toolbar">
        <Button variant="secondary" size="sm" onClick={() => setFrom(addDays(from, -7))}>
          ← Tuần trước
        </Button>
        <strong aria-live="polite">
          {formatDate(from)} – {formatDate(to)}
        </strong>
        <Button variant="secondary" size="sm" onClick={() => setFrom(addDays(from, 7))}>
          Tuần sau →
        </Button>
        <select aria-label="Lọc theo thành viên" value={userId} onChange={(e) => setUserId(e.target.value)}>
          <option value="">Mọi thành viên</option>
          {members.map((m) => (
            <option key={m.userId} value={m.userId}>
              {nameOf(m.userId)}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p role="alert">
          {error}{' '}
          <Button variant="secondary" size="sm" onClick={reload}>
            Thử lại
          </Button>
        </p>
      )}
      {loading && !data && <p role="status">Đang tải…</p>}
      {data && (
        <>
          <DataTable
            caption="Thời gian đã ghi vào dự án"
            rows={data.items}
            rowKey={(entry) => entry.id}
            empty="Chưa có thời gian nào được ghi trong tuần này."
            columns={[
              { key: 'date', header: 'Ngày', render: (entry) => formatDate(entry.workDate) },
              { key: 'user', header: 'Thành viên', render: (entry) => nameOf(entry.userId) },
              { key: 'note', header: 'Ghi chú', render: (entry) => entry.note || '—' },
              { key: 'billable', header: 'Tính phí', render: (entry) => (entry.billable ? 'Có' : 'Không') },
              { key: 'duration', header: 'Thời lượng', align: 'right', render: (entry) => formatMinutes(entry.durationMinutes) },
            ]}
          />
          <p className="hint">Tổng: {formatMinutes(total)}</p>
        </>
      )}
    </div>
  );
}
