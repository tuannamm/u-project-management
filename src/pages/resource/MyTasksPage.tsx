import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { resourceApi, type TaskStatus } from '../../api/resourceApi';
import { Button } from '../../components/kit/Button';
import { DataTable } from '../../components/kit/DataTable';
import { Pager } from '../../components/resource/Pager';
import { PRIORITY_LABEL, TASK_STATUSES, TASK_STATUS_LABEL } from '../../components/resource/labels';
import { StatusBadge, TASK_TONE } from '../../components/resource/StatusBadge';
import { useLoad } from '../../hooks/useLoad';
import { formatDate } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';

const LIMIT = 10;

/** Công việc được giao cho tôi, ở các dự án tôi còn tham gia. */
export function MyTasksPage() {
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [page, setPage] = useState(1);
  const load = useCallback(() => resource.listMyTasks({ status: status || undefined, page, limit: LIMIT }), [resource, status, page]);
  const { data, error, loading, reload } = useLoad(load);

  return (
    <section className="card">
      <div className="row">
        <h1>Công việc của tôi</h1>
        <select
          aria-label="Lọc theo trạng thái"
          value={status}
          onChange={(e) => {
            setPage(1);
            setStatus(e.target.value as TaskStatus | '');
          }}
        >
          <option value="">Mọi trạng thái</option>
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {TASK_STATUS_LABEL[s]}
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
            caption="Công việc của tôi"
            rows={data.items}
            rowKey={(task) => task.id}
            empty="Bạn chưa được giao công việc nào."
            columns={[
              { key: 'key', header: 'Mã', render: (task) => <strong>{task.key}</strong> },
              { key: 'title', header: 'Tiêu đề', render: (task) => <Link to={`/tasks/${task.id}`}>{task.title}</Link> },
              { key: 'status', header: 'Trạng thái', render: (task) => <StatusBadge tone={TASK_TONE[task.status]}>{TASK_STATUS_LABEL[task.status]}</StatusBadge> },
              { key: 'priority', header: 'Ưu tiên', render: (task) => PRIORITY_LABEL[task.priority] },
              { key: 'due', header: 'Hạn', render: (task) => formatDate(task.dueDate) },
            ]}
          />
          <Pager page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}
