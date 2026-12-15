import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ExportButton } from '../../components/resource/ExportButton';
import { ApiError } from '../../api/apiClient';
import { resourceApi, type ProjectMember } from '../../api/resourceApi';
import { Alert } from '../../components/kit/Alert';
import { Avatar } from '../../components/kit/Avatar';
import { Button } from '../../components/kit/Button';
import { DataTable } from '../../components/kit/DataTable';
import { Field } from '../../components/kit/Field';
import { Dialog } from '../../components/kit/Overlays';
import { Select } from '../../components/kit/Select';
import { IconPlus } from '../../components/kit/icons';
import { StatusBadge } from '../../components/resource/StatusBadge';
import { UserPicker } from '../../components/resource/UserPicker';
import { resourceErrorMessage } from '../../components/resource/resourceError';
import { useIdempotencyKey } from '../../hooks/useIdempotencyKey';
import { useMeId } from '../../hooks/useMe';
import { useUserNames } from '../../hooks/useUserNames';
import { formatDate } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { useProject } from './projectContext';

/** Tab Thành viên: thêm qua danh bạ, gỡ (bắt buộc chọn người nhận thay nếu còn việc chưa xong). */
export function ProjectMembersTab() {
  const { t } = useTranslation('projects');
  const { project, members, canManage, reload } = useProject();
  const { api, can } = usePermissions();
  const meId = useMeId();
  const resource = useMemo(() => resourceApi(api), [api]);
  const nameOf = useUserNames(members.flatMap((m) => [m.userId, m.addedBy]));
  const idem = useIdempotencyKey();
  const [adding, setAdding] = useState(false);
  const [newUserId, setNewUserId] = useState('');
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ProjectMember | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const editable = canManage && project.status === 'active';

  const excludedAddIds = useMemo(() => {
    const ids = members.map((m) => m.userId);
    if (can('approvals:decide') && meId) ids.push(meId);
    return ids;
  }, [members, can, meId]);

  function openAddDialog(next: boolean) {
    setAdding(next);
    if (next) {
      setNewUserId('');
      setAddError(null);
      idem.renew();
    }
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!newUserId) return;
    setAddBusy(true);
    setAddError(null);
    setNotice(null);
    try {
      await resource.addMember(project.id, newUserId, idem.key());
      idem.renew();
      setAdding(false);
      setNewUserId('');
      setNotice(t('memberNotice'));
      reload();
    } catch (failure) {
      idem.onError(failure);
      setAddError(resourceErrorMessage(failure));
    } finally {
      setAddBusy(false);
    }
  }

  return (
    <div>
      <div className="pm-tab-head">
        <h2>{t('members')}</h2>
        <div className="pm-tab-head__actions">
          {editable && (
            <Button size="sm" onClick={() => openAddDialog(true)}>
              <IconPlus aria-hidden="true" />
              {t('addMember')}
            </Button>
          )}
          <ExportButton size="sm" align="end" type="project-members" params={{ projectId: project.id }} />
        </div>
      </div>

      {notice && (
        <div style={{ marginBottom: 12 }}>
          <Alert tone="ok" onClose={() => setNotice(null)}>
            {notice}
          </Alert>
        </div>
      )}

      <DataTable
        caption={t('memberList')}
        rows={members}
        rowKey={(m) => m.userId}
        empty={t('noMembers')}
        columns={[
          {
            key: 'name',
            header: t('members'),
            render: (m) => {
              const display = nameOf(m.userId);
              return (
                <span className="pm-user-cell">
                  <Avatar size="sm" shape="circle" name={display} title="" />
                  <span className="pm-user-cell__name">{display}</span>
                </span>
              );
            },
          },
          {
            key: 'role',
            header: t('role'),
            render: (m) =>
              m.role === 'manager' ? <StatusBadge tone="info">{t('manager')}</StatusBadge> : t('member'),
          },
          { key: 'addedBy', header: t('addedBy'), render: (m) => nameOf(m.addedBy) },
          {
            key: 'addedAt',
            header: t('addedAt'),
            render: (m) => <span className="dtx-num">{formatDate(m.addedAt.slice(0, 10))}</span>,
          },
          {
            key: 'actions',
            header: <span className="dtx-sr">{t('actionsColumn')}</span>,
            mobileLabel: t('actionsColumn'),
            align: 'right',
            render: (m) =>
              editable && m.role !== 'manager' ? (
                <Button
                  variant="danger"
                  size="sm"
                  aria-label={t('removePerson', { name: nameOf(m.userId) })}
                  onClick={() => {
                    setRemoving(m);
                    setNotice(null);
                  }}
                >
                  {t('remove')}
                </Button>
              ) : null,
          },
        ]}
      />

      <Dialog
        open={adding}
        onOpenChange={openAddDialog}
        title={t('addMember')}
        description={t('addMemberRestriction')}
      >
        <form className="pm-dialog-form" aria-label={t('addMember')} onSubmit={add}>
          {addError && <Alert tone="err">{addError}</Alert>}
          <UserPicker
            label={t('user')}
            required
            exclude={excludedAddIds}
            onChange={(user) => {
              idem.renew();
              setNewUserId(user?.userId ?? '');
            }}
          />
          <div className="dtx-dialog__foot">
            <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" size="sm" disabled={!newUserId || addBusy}>
              {t(addBusy ? 'adding' : 'add')}
            </Button>
          </div>
        </form>
      </Dialog>

      {removing && (
        <RemoveMemberForm
          member={removing}
          onCancel={() => setRemoving(null)}
          onDone={(count) => {
            setRemoving(null);
            setNotice(count > 0 ? t('removedReassigned', { count }) : t('removed'));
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
export function RemoveMemberForm({
  member,
  onCancel,
  onDone,
}: {
  member: ProjectMember;
  onCancel: () => void;
  onDone: (reassigned: number) => void;
}) {
  const { t } = useTranslation('projects');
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

  const candidateOptions = useMemo(
    () => candidates.map((m) => ({ value: m.userId, label: nameOf(m.userId) })),
    [candidates, nameOf],
  );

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
        setError(resourceErrorMessage(failure));
      }
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
      title={t('removeMemberTitle')}
      description={t('removeMemberDescription', { name: nameOf(member.userId), key: project.key })}
    >
      <form className="pm-dialog-form" aria-label={t('removeMember')} onSubmit={submit}>
        {needsReassign && (
          <>
            <Alert tone="warn" title={t('unfinishedTasks')}>
              {t('unfinishedDescription', { count: openTasks ?? 0 })}
            </Alert>
            <Field label={t('reassignRequired')}>
              <Select
                aria-label={t('reassign')}
                items={candidateOptions}
                value={reassignTo || null}
                placeholder={t('selectAssignee')}
                onValueChange={(next) => setReassignTo(next ?? '')}
              />
            </Field>
          </>
        )}
        {error && <Alert tone="err">{error}</Alert>}
        <div className="dtx-dialog__foot">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            {t('cancel')}
          </Button>
          <Button type="submit" variant="danger" size="sm" disabled={busy || (needsReassign && !reassignTo)}>
            {t(needsReassign ? 'reassignAndRemove' : 'removeMember')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
