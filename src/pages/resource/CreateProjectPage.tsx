import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { resourceApi } from '../../api/resourceApi';
import { Alert } from '../../components/kit/Alert';
import { Button } from '../../components/kit/Button';
import { Card, CardBody } from '../../components/kit/Card';
import { DatePicker } from '../../components/kit/DatePicker';
import { Field, Input, Textarea } from '../../components/kit/Field';
import { LinkButton } from '../../components/resource/LinkButton';
import { STALE_TYPE_CODES, TypeSelect } from '../../components/resource/TypeSelect';
import { UserPicker } from '../../components/resource/UserPicker';
import { resourceErrorMessage } from '../../components/resource/resourceError';
import { useIdempotencyKey } from '../../hooks/useIdempotencyKey';
import { useMeId } from '../../hooks/useMe';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { validateCreateProject, type CreateProjectFormState } from './project/projectValidation';
import './project/resource-pages.css';

const INITIAL_FORM: CreateProjectFormState = {
  key: '',
  name: '',
  description: '',
  managerId: '',
  startDate: '',
  endDate: '',
  budgetHours: '',
  typeId: '',
};

/** Tạo dự án (projects:create). Mã dự án viết hoa, không đổi được sau khi tạo. */
export function CreateProjectPage() {
  const { api, can } = usePermissions();
  const meId = useMeId();
  const resource = useMemo(() => resourceApi(api), [api]);
  const navigate = useNavigate();
  const idem = useIdempotencyKey();
  const [form, setForm] = useState<CreateProjectFormState>(INITIAL_FORM);
  const [touched, setTouched] = useState<Partial<Record<keyof CreateProjectFormState, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typesVersion, setTypesVersion] = useState(0);
  const [noTypes, setNoTypes] = useState(false);

  const errors = useMemo(() => validateCreateProject(form), [form]);
  const isSeniorManager = can('approvals:decide');
  const excludedManagers = useMemo(() => (isSeniorManager && meId ? [meId] : []), [isSeniorManager, meId]);

  function fieldError(field: keyof CreateProjectFormState): string | undefined {
    return submitted || touched[field] ? errors[field] : undefined;
  }

  function update<K extends keyof CreateProjectFormState>(field: K, value: CreateProjectFormState[K]) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function touch(field: keyof CreateProjectFormState) {
    setTouched((current) => ({ ...current, [field]: true }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (Object.keys(errors).length > 0) return;

    setBusy(true);
    try {
      const budgetHours = form.budgetHours.trim() ? Number(form.budgetHours) : undefined;
      const project = await resource.createProject(
        {
          key: form.key.trim().toUpperCase(),
          typeId: form.typeId,
          name: form.name.trim(),
          managerId: form.managerId,
          ...(form.description.trim() && { description: form.description.trim() }),
          ...(form.startDate && { startDate: form.startDate }),
          ...(form.endDate && { endDate: form.endDate }),
          ...(budgetHours !== undefined && { budgetHours }),
        },
        idem.key(),
      );
      idem.renew();
      navigate(`/projects/${project.id}`, { replace: true });
    } catch (failure) {
      idem.onError(failure);
      setError(resourceErrorMessage(failure));
      if (failure instanceof ApiError && STALE_TYPE_CODES.includes(failure.code ?? '')) {
        update('typeId', '');
        setTypesVersion((v) => v + 1);
      }
      setBusy(false);
    }
  }

  return (
    <div className="pm-page">
      <div className="pm-page-head">
        <div>
          <h1>Tạo dự án</h1>
          <p className="hint">Thiết lập thông tin chung, người quản lý và ngân sách giờ ban đầu cho dự án mới.</p>
        </div>
        <LinkButton to="/projects" variant="secondary">
          Quay lại danh sách
        </LinkButton>
      </div>

      <Card>
        <CardBody>
          <form noValidate className="pm-form" onSubmit={submit}>
            {error && (
              <Alert tone="err" title="Không tạo được dự án">
                {error}
              </Alert>
            )}

            <div className="pm-form-grid">
              <Field
                label="Mã dự án *"
                description="2–10 ký tự chữ/số, bắt đầu bằng chữ cái (ví dụ DXPM). Tự động viết hoa và không đổi được sau khi tạo."
                error={fieldError('key')}
              >
                <Input
                  required
                  maxLength={10}
                  placeholder="Ví dụ: DXPM"
                  value={form.key}
                  onChange={(e) => update('key', e.target.value)}
                  onBlur={() => touch('key')}
                />
              </Field>

              <Field label="Tên dự án *" error={fieldError('name')}>
                <Input
                  required
                  maxLength={100}
                  placeholder="Nhập tên dự án"
                  value={form.name}
                  onChange={(e) => update('name', e.target.value)}
                  onBlur={() => touch('name')}
                />
              </Field>
            </div>

            <TypeSelect
              key={typesVersion}
              kind="project"
              required
              onEmptyChange={setNoTypes}
              value={form.typeId}
              error={fieldError('typeId')}
              onChange={(id) => {
                touch('typeId');
                update('typeId', id);
              }}
            />

            <Field label="Mô tả" error={fieldError('description')}>
              <Textarea
                rows={3}
                maxLength={2000}
                placeholder="Mục tiêu và phạm vi của dự án…"
                value={form.description}
                onChange={(e) => update('description', e.target.value)}
                onBlur={() => touch('description')}
              />
            </Field>

            <UserPicker
              label="Quản lý dự án"
              required
              exclude={excludedManagers}
              description={
                isSeniorManager
                  ? 'Quản lý cấp cao không thể đảm nhận vai trò quản lý dự án.'
                  : 'Chọn người chịu trách nhiệm điều phối dự án.'
              }
              error={fieldError('managerId')}
              onChange={(user) => {
                touch('managerId');
                update('managerId', user?.userId ?? '');
              }}
            />

            <div className="pm-form-grid">
              <Field label="Ngày bắt đầu" error={fieldError('startDate')}>
                <DatePicker
                  aria-label="Ngày bắt đầu"
                  value={form.startDate || null}
                  onValueChange={(next) => {
                    touch('startDate');
                    update('startDate', next ?? '');
                  }}
                />
              </Field>

              <Field label="Ngày kết thúc" error={fieldError('endDate')}>
                <DatePicker
                  aria-label="Ngày kết thúc"
                  value={form.endDate || null}
                  min={form.startDate || undefined}
                  onValueChange={(next) => {
                    touch('endDate');
                    update('endDate', next ?? '');
                  }}
                />
              </Field>
            </div>

            <Field
              label="Ngân sách giờ (tùy chọn)"
              description="Số giờ tối đa cho dự án, bội số của 0,25 (ví dụ 120 hoặc 40.5). Không thể chỉnh sửa sau khi tạo."
              error={fieldError('budgetHours')}
            >
              <Input
                type="number"
                step="0.25"
                min="0.25"
                max="1000000"
                placeholder="Để trống nếu không giới hạn"
                value={form.budgetHours}
                onChange={(e) => update('budgetHours', e.target.value)}
                onBlur={() => touch('budgetHours')}
              />
            </Field>

            <div className="pm-form-actions">
              <Button type="submit" disabled={busy || noTypes}>
                {busy ? 'Đang tạo…' : 'Tạo dự án'}
              </Button>
              <LinkButton to="/projects" variant="secondary">
                Hủy
              </LinkButton>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
