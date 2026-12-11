import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../../api/apiClient';
import { resourceApi, type TaskPriority } from '../../../api/resourceApi';
import type { CatalogType } from '../../../api/typesApi';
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
import { CustomFieldInput } from './CustomFieldInput';
import { serverFieldErrors, validateFields, type FieldValues } from './customFields';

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
  const { t } = useTranslation('tasks');
  const { project, members } = useProject();
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const meId = useMeId();
  const idem = useIdempotencyKey();
  const nameOf = useUserNames([...members.map((m) => m.userId), project.managerId]);

  const [form, setForm] = useState(INITIAL_STATE);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typesVersion, setTypesVersion] = useState(0);
  const [noTypes, setNoTypes] = useState(false);
  const [selectedType, setSelectedType] = useState<CatalogType | undefined>();
  const [customValues, setCustomValues] = useState<FieldValues>({});
  const [customErrors, setCustomErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      setForm(INITIAL_STATE);
      setSubmitted(false);
      setBusy(false);
      setError(null);
      setSelectedType(undefined);
      setCustomValues({});
      setCustomErrors({});
    }
  }, [open]);

  const errors = validateTaskForm({
        title: form.title,
        description: form.description,
        estimate: form.estimate,
        labels: form.labels,
      });

  // Thành viên thường chỉ được để trống hoặc giao cho chính mình.
  const assignable = useMemo(
    () => (canAssignAny ? members : members.filter((m) => m.userId === meId)),
    [canAssignAny, members, meId],
  );

  const priorityOptions = (PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] })) as SelectOption[]);

  const assigneeOptions = useMemo<SelectOption[]>(
    () => [
      { value: '', label: t('unassigned') },
      ...assignable.map((m) => ({ value: m.userId, label: nameOf(m.userId) })),
    ],
    [assignable, nameOf, t],
  );
  const participantIds = Array.from(new Set([project.managerId, ...members.map((m) => m.userId)]));
  const participantOptions = participantIds.map((id) => ({ value: id, label: nameOf(id) }));
  const customFields = (selectedType?.fields ?? []).filter((field) => field.active).sort((a, b) => a.order - b.order);

  function closeDialog() {
    idem.renew();
    onOpenChange(false);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    const fieldErrors = validateFields(customFields, customValues, participantIds);
    setCustomErrors(fieldErrors);
    if (fieldErrors.$size) setError(t('customTooLarge'));
    if (Object.keys(errors).length > 0 || !form.typeId || Object.keys(fieldErrors).length) return;

    setBusy(true);
    const labels = parseTaskLabels(form.labels);
    try {
      await resource.createTask(
        project.id,
        {
          title: form.title.trim(),
          typeId: form.typeId,
          ...(selectedType?.schemaVersion !== undefined && { schemaVersion: selectedType.schemaVersion, customFields: customValues }),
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
      setCustomErrors(serverFieldErrors(failure));
      if (failure instanceof ApiError && [...STALE_TYPE_CODES, 'SCHEMA_VERSION_CONFLICT'].includes(failure.code ?? '')) {
        setForm((c) => ({ ...c, typeId: '' }));
        setSelectedType(undefined);
        setCustomValues({});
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
      title={t('add')}
      description={t('createDescription', { key: project.key })}
    >
      <form noValidate className="pm-dialog-form" aria-label={t('add')} onSubmit={submit}>
        {error && <Alert tone="err">{error}</Alert>}

        <Field label={t('titleRequired')} error={submitted ? errors.title : undefined}>
          <Input
            required
            maxLength={200}
            placeholder={t('enterTitle')}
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
          error={submitted && !form.typeId ? t('typeMissing') : undefined}
          onChange={(typeId, type) => {
            setForm((c) => ({ ...c, typeId }));
            setSelectedType(type);
            setCustomValues(Object.fromEntries((type?.fields ?? []).filter((field) => field.active && field.defaultValue !== null).map((field) => [field.key, field.defaultValue])));
            setCustomErrors({});
          }}
        />

        {customFields.map((field) => <CustomFieldInput key={field.key} field={field} value={customValues[field.key]} participants={participantOptions} error={customErrors[field.key] ? t(customErrors[field.key] === 'required' ? 'customRequired' : 'customInvalid') : undefined} onChange={(value) => { setCustomValues((current) => ({ ...current, [field.key]: value })); setCustomErrors((current) => { const next = { ...current }; delete next[field.key]; return next; }); }} />)}

        <Field label={t('description')} error={submitted ? errors.description : undefined}>
          <Textarea
            rows={3}
            maxLength={2000}
            placeholder={t('descriptionPlaceholder')}
            value={form.description}
            onChange={(e) => setForm((c) => ({ ...c, description: e.target.value }))}
          />
        </Field>

        <div className="pm-form-grid">
          <Field label={t('priority')}>
            <Select
              aria-label={t('priority')}
              items={priorityOptions}
              value={form.priority}
              onValueChange={(next) => setForm((c) => ({ ...c, priority: (next ?? 'medium') as TaskPriority }))}
            />
          </Field>

          <Field label={t('assigneeLabel')}>
            <Select
              aria-label={t('assigneeLabel')}
              searchable={assignable.length > 6}
              items={assigneeOptions}
              value={form.assigneeId}
              onValueChange={(next) => setForm((c) => ({ ...c, assigneeId: next ?? '' }))}
            />
          </Field>

          <Field label={t('dueDate')}>
            <DatePicker
              aria-label={t('dueDate')}
              value={form.dueDate || null}
              onValueChange={(next) => setForm((c) => ({ ...c, dueDate: next ?? '' }))}
            />
          </Field>

          <Field label={t('estimate')} error={submitted ? errors.estimate : undefined}>
            <Input
              type="number"
              min={1}
              max={100000}
              placeholder={t('exampleMinutes')}
              value={form.estimate}
              onChange={(e) => setForm((c) => ({ ...c, estimate: e.target.value }))}
            />
          </Field>
        </div>

        <Field
          label={t('labels')}
          description={t('labelsHelp')}
          error={submitted ? errors.labels : undefined}
        >
          <Input
            placeholder={t('labelsExample')}
            value={form.labels}
            onChange={(e) => setForm((c) => ({ ...c, labels: e.target.value }))}
          />
        </Field>

        <div className="dtx-dialog__foot">
          <Button variant="ghost" size="sm" onClick={closeDialog}>
            {t('cancel')}
          </Button>
          <Button type="submit" size="sm" disabled={busy || noTypes}>
            {t(busy ? 'creating' : 'create')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
