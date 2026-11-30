import { useMemo, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/apiClient';
import { errorMessage } from '../../api/errorMessage';
import { resourceApi, type ProjectMember } from '../../api/resourceApi';
import { Button } from '../../components/kit/Button';
import { DataTable } from '../../components/kit/DataTable';
import { StatusBadge } from '../../components/resource/StatusBadge';
import { UserPicker } from '../../components/resource/UserPicker';
import { useIdempotencyKey } from '../../hooks/useIdempotencyKey';
import { useUserNames } from '../../hooks/useUserNames';
import { formatDate } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { useProject } from './projectContext';

/** Tab Thành viên: thêm qua danh bạ, gỡ (bắt buộc chọn người nhận thay nếu còn việc chưa xong). */
export function ProjectMembersTab() {
  const { project, members, canManage, reload } = useProject();
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const nameOf = useUserNames(members.flatMap((m) => [m.userId, m.addedBy]));
  const idem = useIdempotencyKey();
  const [adding, setAdding] = useState(false);
  const [newUserId, setNewUserId] = useState('');
  const [removing, setRemoving] = useState<ProjectMember | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const editable = canManage && project.status === 'active';

  async function add(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await resource.addMember(project.id, newUserId, idem.key());
      idem.renew();
      setAdding(false);
      setNewUserId('');
      reload();
    } catch (failure) {
      idem.onError(failure);
      setError(errorMessage(failure));
    }
  }

  return (
    <div>
      <div className="row">
        <h2>Thành viên</h2>
        {editable && (
          <Button size="sm" aria-expanded={adding} onClick={() => setAdding((open) => !open)}>
            Thêm thành viên
          </Button>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {adding && (
        <form className="form panel" aria-label="Thêm thành viên" onSubmit={add}>
          <UserPicker label="Người dùng" required exclude={members.map((m) => m.userId)} onChange={(user) => { idem.renew(); setNewUserId(user?.userId ?? ''); }} />
          <div className="actions">
            <Button type="submit" size="sm" disabled={!newUserId}>
              Thêm
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>
              Hủy
            </Button>
          </div>
        </form>
      )}
      <DataTable
        caption="Thành viên dự án"
        rows={members}
        rowKey={(m) => m.userId}
        columns={[
          { key: 'name', header: 'Thành viên', render: (m) => nameOf(m.userId) },
          { key: 'role', header: 'Vai trò', render: (m) => (m.role === 'manager' ? <StatusBadge tone="info">Quản lý</StatusBadge> : 'Thành viên') },
          { key: 'addedBy', header: 'Thêm bởi', render: (m) => nameOf(m.addedBy) },
          { key: 'addedAt', header: 'Ngày thêm', render: (m) => formatDate(m.addedAt.slice(0, 10)) },
          {
            key: 'actions',
            header: <span className="dtx-sr">Thao tác</span>,
            align: 'right',
            render: (m) =>
              editable && m.role !== 'manager' ? (
                <Button variant="danger" size="sm" aria-label={`Gỡ ${nameOf(m.userId)}`} onClick={() => { setRemoving(m); setNotice(null); setError(null); }}>
                  Gỡ
                </Button>
              ) : null,
          },
        ]}
      />
      {removing && (
        <RemoveMemberForm
          member={removing}
          onCancel={() => setRemoving(null)}
          onDone={(count) => {
            setRemoving(null);
            setNotice(count > 0 ? `Đã gỡ thành viên và chuyển ${count} công việc.` : 'Đã gỡ thành viên.');
            reload();
          }}
        />
      )}
    </div>
  );
}

/**
 * Gỡ thành viên. Lần đầu gọi không kèm reassignTo; nếu service trả MEMBER_HAS_TASKS thì hiện ô chọn người
 * nhận thay (bắt buộc) rồi gọi lại. Cách này đúng cả khi số việc thay đổi giữa lúc mở form và lúc bấm.
 */
export function RemoveMemberForm({ member, onCancel, onDone }: { member: ProjectMember; onCancel: () => void; onDone: (reassigned: number) => void }) {
  const { project, members } = useProject();
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const nameOf = useUserNames(members.map((m) => m.userId));
  const [openTasks, setOpenTasks] = useState<number | null>(null);
  const [reassignTo, setReassignTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const candidates = members.filter((m) => m.userId !== member.userId);
  const needsReassign = openTasks !== null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await resource.removeMember(project.id, member.userId, reassignTo || undefined);
      onDone(result.reassignedTaskCount);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'MEMBER_HAS_TASKS') {
        const details = failure.details as { openTaskCount?: number } | undefined;
        setOpenTasks(details?.openTaskCount ?? 0);
      } else {
        setError(errorMessage(failure));
      }
      setBusy(false);
    }
  }

  return (
    <form className="form panel" aria-label="Gỡ thành viên" onSubmit={submit}>
      <p>
        Gỡ <strong>{nameOf(member.userId)}</strong> khỏi dự án?
      </p>
      {needsReassign && (
        <>
          <p role="alert">
            Thành viên này còn {openTasks} công việc chưa hoàn thành. Hãy chọn người nhận thay; các việc đã hoàn thành giữ nguyên người thực hiện.
          </p>
          <label>
            Chuyển việc cho
            <select required value={reassignTo} onChange={(e) => setReassignTo(e.target.value)}>
              <option value="">— Chọn người nhận —</option>
              {candidates.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {nameOf(m.userId)}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <Button type="submit" variant="danger" size="sm" disabled={busy || (needsReassign && !reassignTo)}>
          {needsReassign ? 'Chuyển việc và gỡ' : 'Gỡ thành viên'}
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Hủy
        </Button>
      </div>
    </form>
  );
}
