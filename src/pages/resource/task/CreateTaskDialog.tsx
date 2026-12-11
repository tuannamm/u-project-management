import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ApiError } from '../../../api/apiClient';
import { resourceApi, type TaskPriority } from '../../../api/resourceApi';
import { Alert } from '../../../components/kit/Alert';
import { Button } from '../../../components/kit/Button';
import { DatePicker } from '../../../components/kit/DatePicker';
import { Field, Input, Textarea } from '../../../components/kit/Field';
import { Dialog } from '../../../components/kit/Overlays';
import { Select, type SelectOption } from '../../../components/kit/Select';
import { PRIORITIES, PRIORITY_LABEL } from '../../../components/resource/labels';
import { resourceErrorMessage } from '../../../components/resource/resourceError';
import { STALE_TYPE_CODES, TypeSelect } from '../../../components/resource/TypeSelect';
import { useIdempotencyKey } from '../../../hooks/useIdempotencyKey';
import { useMeId } from '../../../hooks/useMe';
import { useUserNames } from '../../../hooks/useUserNames';
import { usePermissions } from '../../../permissions/PermissionsProvider';
import { useProject } from '../projectContext';
import { parseTaskLabels, validateTaskForm } from './taskValidation';

const INITIAL_STATE = {
  title: '',
  description: '',
  priority: 'medium' as TaskPriority,
  assigneeId: '',
  dueDate: '',
  estimate: '',
  labels: '',
  typeId: '',
};

/** Hộp thoại tạo công việc mới trong dự án (dùng Idempotency-Key khi thử lại lỗi mạng). */
export function CreateTaskDialog({
  open,
  onOpenChange,
  onDone,
  canAssignAny,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
  canAssignAny: boolean;
}) {
  const { project, members } = useProject();
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const meId = useMeId();
  const idem = useIdempotencyKey();
  const nameOf = useUserNames(members.map((m) => m.userId));

  const [form, setForm] = useState(INITIAL_STATE);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typesVersion, setTypesVersion] = useState(0);
  const [noTypes, setNoTypes] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(INITIAL_STATE);
      setSubmitted(false);
      setBusy(false);
      setError(null);
    }
  }, [open]);

  const errors = useMemo(
    () =>
      validateTaskForm({
        title: form.title,
        description: form.description,
        estimate: form.estimate,
        labels: form.labels,
      }),
    [form.title, form.description, form.estimate, form.labels],
  );

  // Thành viên thường chỉ được để trống hoặc giao cho chính mình.
  const assignable = useMemo(
    () => (canAssignAny ? members : members.filter((m) => m.userId === meId)),
    [canAssignAny, members, meId],
  );

  const priorityOptions = useMemo<SelectOption[]>(
    () => PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] })),
    [],
  );

  const assigneeOptions = useMemo<SelectOption[]>(
    () => [
      { value: '', label: 'Chưa giao' },
      ...assignable.map((m) => ({ value: m.userId, label: nameOf(m.userId) })),
    ],
    [assignable, nameOf],
  );

  function closeDialog() {
    idem.renew();
    onOpenChange(false);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (Object.keys(errors).length > 0 || !form.typeId) return;

    setBusy(true);
    const labels = parseTaskLabels(form.labels);
    try {
      await resource.createTask(
        project.id,
        {
          title: form.title.trim(),
          typeId: form.typeId,
          priority: form.priority,
          ...(form.description.trim() && { description: form.description.trim() }),
          ...(form.assigneeId && { assigneeId: form.assigneeId }),
          ...(form.dueDate && { dueDate: form.dueDate }),
          ...(form.estimate.trim() && { estimateMinutes: Number(form.estimate) }),
          ...(labels.length > 0 && { labels }),
        },
        idem.key(),
      );
      idem.renew();
      onDone();
    } catch (failure) {
      idem.onError(failure);
      setError(resourceErrorMessage(failure));
      if (failure instanceof ApiError && STALE_TYPE_CODES.includes(failure.code ?? '')) {
        setForm((c) => ({ ...c, typeId: '' }));
        setTypesVersion((v) => v + 1);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) idem.renew();
        onOpenChange(next);
      }}
      title="Thêm công việc"
      description={`Tạo công việc mới cho dự án ${project.key}.`}
    >
      <form noValidate className="pm-dialog-form" aria-label="Thêm công việc" onSubmit={submit}>
        {error && <Alert tone="err">{error}</Alert>}

        <Field label="Tiêu đề *" error={submitted ? errors.title : undefined}>
          <Input
            required
            maxLength={200}
            placeholder="Nhập tiêu đề công việc"
            value={form.title}
            onChange={(e) => setForm((c) => ({ ...c, title: e.target.value }))}
          />
        </Field>

        <TypeSelect
          key={typesVersion}
          kind="task"
          required
          onEmptyChange={setNoTypes}
          value={form.typeId}
          error={submitted && !form.typeId ? 'Vui lòng chọn loại công việc.' : undefined}
          onChange={(typeId) => setForm((c) => ({ ...c, typeId }))}
        />

        <Field label="Mô tả" error={submitted ? errors.description : undefined}>
          <Textarea
            rows={3}
            maxLength={2000}
            placeholder="Chi tiết yêu cầu hoặc tiêu chí nghiệm thu…"
            value={form.description}
            onChange={(e) => setForm((c) => ({ ...c, description: e.target.value }))}
          />
        </Field>

        <div className="pm-form-grid">
          <Field label="Ưu tiên">
            <Select
              aria-label="Ưu tiên"
              items={priorityOptions}
              value={form.priority}
              onValueChange={(next) => setForm((c) => ({ ...c, priority: (next ?? 'medium') as TaskPriority }))}
            />
          </Field>

          <Field label="Người thực hiện">
            <Select
              aria-label="Người thực hiện"
              searchable={assignable.length > 6}
              items={assigneeOptions}
              value={form.assigneeId}
              onValueChange={(next) => setForm((c) => ({ ...c, assigneeId: next ?? '' }))}
            />
          </Field>

          <Field label="Hạn hoàn thành">
            <DatePicker
              aria-label="Hạn hoàn thành"
              value={form.dueDate || null}
              onValueChange={(next) => setForm((c) => ({ ...c, dueDate: next ?? '' }))}
            />
          </Field>

          <Field label="Ước lượng (phút)" error={submitted ? errors.estimate : undefined}>
            <Input
              type="number"
              min={1}
              max={100000}
              placeholder="Ví dụ: 120"
              value={form.estimate}
              onChange={(e) => setForm((c) => ({ ...c, estimate: e.target.value }))}
            />
          </Field>
        </div>

        <Field
          label="Nhãn"
          description="Cách nhau bằng dấu phẩy, tối đa 10 nhãn."
          error={submitted ? errors.labels : undefined}
        >
          <Input
            placeholder="Ví dụ: frontend, urgent"
            value={form.labels}
            onChange={(e) => setForm((c) => ({ ...c, labels: e.target.value }))}
          />
        </Field>

        <div className="dtx-dialog__foot">
          <Button variant="ghost" size="sm" onClick={closeDialog}>
            Hủy
          </Button>
          <Button type="submit" size="sm" disabled={busy || noTypes}>
            {busy ? 'Đang tạo…' : 'Tạo công việc'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
