import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { resourceApi, type ProjectStatus } from '../../api/resourceApi';
import { Pager } from '../../components/resource/Pager';
import { PROJECT_STATUS_LABEL } from '../../components/resource/labels';
import { StatusBadge } from '../../components/resource/StatusBadge';
import { Button } from '../../components/kit/Button';
import { LinkButton } from '../../components/resource/LinkButton';
import { DataTable } from '../../components/kit/DataTable';
import { useLoad } from '../../hooks/useLoad';
import { useUserNames } from '../../hooks/useUserNames';
import { Can, usePermissions } from '../../permissions/PermissionsProvider';
import { formatDate } from '../../lib/week';

const LIMIT = 10;

/** Danh sách dự án: ai cũng thấy dự án mình tham gia, projects:read-all thấy tất cả (gateway/service lọc). */
export function ProjectsPage() {
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [status, setStatus] = useState<ProjectStatus | ''>('');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [page, setPage] = useState(1);

  const load = useCallback(
    () => resource.listProjects({ status: status || undefined, search: search || undefined, page, limit: LIMIT }),
    [resource, status, search, page],
  );
  const { data, error, loading, reload } = useLoad(load);
  const nameOf = useUserNames(data?.items.map((project) => project.managerId) ?? []);

  function submit(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(draft.trim());
  }

  return (
    <section className="card">
      <div className="row">
        <h1>Dự án</h1>
        <Can permission="projects:create">
          <LinkButton to="/projects/new">Tạo dự án</LinkButton>
        </Can>
      </div>
      <form className="row toolbar" role="search" onSubmit={submit}>
        <input aria-label="Tìm dự án" placeholder="Mã hoặc tên dự án…" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <select
          aria-label="Lọc theo trạng thái"
          value={status}
          onChange={(e) => {
            setPage(1);
            setStatus(e.target.value as ProjectStatus | '');
          }}
        >
          <option value="">Mọi trạng thái</option>
          <option value="active">{PROJECT_STATUS_LABEL.active}</option>
          <option value="archived">{PROJECT_STATUS_LABEL.archived}</option>
        </select>
        <Button type="submit" variant="secondary">
          Tìm
        </Button>
      </form>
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
            caption="Danh sách dự án"
            rows={data.items}
            rowKey={(project) => project.id}
            empty="Chưa có dự án nào."
            columns={[
              { key: 'key', header: 'Mã', render: (project) => <strong>{project.key}</strong> },
              { key: 'name', header: 'Tên dự án', render: (project) => <Link to={`/projects/${project.id}`}>{project.name}</Link> },
              { key: 'manager', header: 'Quản lý', render: (project) => nameOf(project.managerId) },
              { key: 'members', header: 'Thành viên', align: 'right', render: (project) => project.memberCount },
              { key: 'dates', header: 'Thời gian', render: (project) => `${formatDate(project.startDate)} → ${formatDate(project.endDate)}` },
              {
                key: 'status',
                header: 'Trạng thái',
                render: (project) => (
                  <StatusBadge tone={project.status === 'active' ? 'success' : 'neutral'}>{PROJECT_STATUS_LABEL[project.status]}</StatusBadge>
                ),
              },
            ]}
          />
          <Pager page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}
