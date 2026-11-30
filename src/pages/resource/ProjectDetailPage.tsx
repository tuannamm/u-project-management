import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { errorMessage } from '../../api/errorMessage';
import { resourceApi, type Project } from '../../api/resourceApi';
import { Button } from '../../components/kit/Button';
import { Tabs, type TabItem } from '../../components/kit/Tabs';
import { ConfirmButton } from '../../components/resource/ConfirmButton';
import { PROJECT_STATUS_LABEL } from '../../components/resource/labels';
import { StatusBadge } from '../../components/resource/StatusBadge';
import { UserPicker } from '../../components/resource/UserPicker';
import { useLoad } from '../../hooks/useLoad';
import { useUserNames } from '../../hooks/useUserNames';
import { formatDate } from '../../lib/week';
import { canManageProject, canSeeProjectTime } from '../../lib/projectPolicy';
import { usePermissions } from '../../permissions/PermissionsProvider';
import type { ProjectContext } from './projectContext';

/** Khung chi tiết dự án: thông tin, các hành động quản trị và tabs Tasks | Thành viên | Thời gian. */
export function ProjectDetailPage() {
  const { projectId = '' } = useParams();
  const { api, can } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const { pathname } = useLocation();
  const base = `/projects/${encodeURIComponent(projectId)}`;

  const loadProject = useCallback(() => resource.getProject(projectId), [resource, projectId]);
  const loadMembers = useCallback(() => resource.listMembers(projectId), [resource, projectId]);
  const project = useLoad(loadProject);
  const members = useLoad(loadMembers);
  const nameOf = useUserNames([project.data?.managerId]);

  const reload = useCallback(() => {
    project.reload();
    members.reload();
  }, [project, members]);

  if (project.error) return <p role="alert">{project.error}</p>;
  if (!project.data || !members.data) return <p role="status">Đang tải dự án…</p>;

  const current = project.data;
  const canManageAll = can('projects:manage-all');
  const canManage = canManageProject(can, current);
  const showTime = canSeeProjectTime(can, current);
  const tabs: TabItem[] = [
    { to: `${base}/tasks`, label: 'Công việc' },
    { to: `${base}/members`, label: 'Thành viên' },
    ...(showTime ? [{ to: `${base}/time`, label: 'Thời gian' }] : []),
  ];
  const context: ProjectContext = { project: current, members: members.data.items, canManage, reload };

  return (
    <section className="card">
      <p className="eyebrow">{current.key}</p>
      <div className="row">
        <h1>{current.name}</h1>
        <StatusBadge tone={current.status === 'active' ? 'success' : 'neutral'}>{PROJECT_STATUS_LABEL[current.status]}</StatusBadge>
      </div>
      {current.description && <p>{current.description}</p>}
      <p className="hint">
        Quản lý: {nameOf(current.managerId)} · {formatDate(current.startDate)} → {formatDate(current.endDate)}
      </p>
      <ProjectActions project={current} canManage={canManage} canManageAll={canManageAll} canDelete={can('projects:delete')} onChanged={reload} />
      <Tabs items={tabs} label="Dự án" activePath={pathname}>
        <Outlet context={context} />
      </Tabs>
    </section>
  );
}

type Panel = 'edit' | 'manager' | null;

function ProjectActions({
  project,
  canManage,
  canManageAll,
  canDelete,
  onChanged,
}: {
  project: Project;
  canManage: boolean;
  canManageAll: boolean;
  canDelete: boolean;
  onChanged: () => void;
}) {
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const navigate = useNavigate();
  const [panel, setPanel] = useState<Panel>(null);
  const [error, setError] = useState<string | null>(null);
  const archived = project.status === 'archived';

  async function run(action: () => Promise<unknown>, after?: () => void) {
    setError(null);
    try {
      await action();
      if (after) after();
      else onChanged();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  if (!canManage && !canManageAll && !canDelete) return null;
  return (
    <div className="project-actions">
      <div className="actions" role="group" aria-label="Thao tác dự án">
        {canManage && !archived && (
          <Button variant="secondary" size="sm" onClick={() => setPanel(panel === 'edit' ? null : 'edit')}>
            Sửa dự án
          </Button>
        )}
        {canManageAll && !archived && (
          <Button variant="secondary" size="sm" onClick={() => setPanel(panel === 'manager' ? null : 'manager')}>
            Đổi quản lý
          </Button>
        )}
        {canManageAll && !archived && (
          <ConfirmButton variant="secondary" confirmLabel="Lưu trữ dự án" onConfirm={() => void run(() => resource.archiveProject(project.id))}>
            Lưu trữ
          </ConfirmButton>
        )}
        {canManageAll && archived && (
          <Button variant="secondary" size="sm" onClick={() => void run(() => resource.restoreProject(project.id))}>
            Khôi phục
          </Button>
        )}
        {canDelete && archived && (
          <ConfirmButton
            confirmLabel="Xóa vĩnh viễn"
            onConfirm={() => void run(() => resource.deleteProject(project.id), () => navigate('/projects', { replace: true }))}
          >
            Xóa dự án
          </ConfirmButton>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {panel === 'edit' && <EditProjectForm project={project} onDone={() => { setPanel(null); onChanged(); }} />}
      {panel === 'manager' && (
        <SetManagerForm
          project={project}
          onDone={() => {
            setPanel(null);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function EditProjectForm({ project, onDone }: { project: Project; onDone: () => void }) {
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [form, setForm] = useState({
    name: project.name,
    description: project.description ?? '',
    startDate: project.startDate ?? '',
    endDate: project.endDate ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const set = (field: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [field]: event.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      // version: báo lỗi CONCURRENT_UPDATE nếu người khác vừa sửa, thay vì ghi đè âm thầm.
      // PATCH không nhận null/rỗng và không có cách xóa giá trị đã nhập: chỉ gửi field đang có giá trị.
      await resource.updateProject(project.id, {
        name: form.name.trim(),
        ...(form.description.trim() && { description: form.description.trim() }),
        ...(form.startDate && { startDate: form.startDate }),
        ...(form.endDate && { endDate: form.endDate }),
        version: project.version,
      });
      onDone();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return (
    <form className="form panel" aria-label="Sửa dự án" onSubmit={submit}>
      <label>
        Tên dự án
        <input required maxLength={100} value={form.name} onChange={set('name')} />
      </label>
      <label>
        Mô tả
        <textarea maxLength={2000} rows={3} value={form.description} onChange={set('description')} />
      </label>
      <div className="row">
        <label>
          Bắt đầu
          <input type="date" value={form.startDate} onChange={set('startDate')} />
        </label>
        <label>
          Kết thúc
          <input type="date" min={form.startDate || undefined} value={form.endDate} onChange={set('endDate')} />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <Button type="submit" size="sm">
          Lưu
        </Button>
        <Button variant="ghost" size="sm" onClick={onDone}>
          Hủy
        </Button>
      </div>
    </form>
  );
}

function SetManagerForm({ project, onDone }: { project: Project; onDone: () => void }) {
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [userId, setUserId] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await resource.setManager(project.id, userId);
      onDone();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return (
    <form className="form panel" aria-label="Đổi quản lý" onSubmit={submit}>
      <UserPicker label="Quản lý mới" required exclude={[project.managerId]} onChange={(user) => setUserId(user?.userId ?? '')} />
      <p className="hint">Quản lý hiện tại sẽ trở thành thành viên thường.</p>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <Button type="submit" size="sm" disabled={!userId}>
          Đổi quản lý
        </Button>
        <Button variant="ghost" size="sm" onClick={onDone}>
          Hủy
        </Button>
      </div>
    </form>
  );
}
