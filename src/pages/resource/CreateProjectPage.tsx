import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation('projects');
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

  const errors = validateCreateProject(form);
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
          <h1>{t('create')}</h1>
          <p className="hint">{t('createDescription')}</p>
        </div>
        <LinkButton to="/projects" variant="secondary">
          {t('backToList')}
        </LinkButton>
      </div>

      <Card>
        <CardBody>
          <form noValidate className="pm-form" onSubmit={submit}>
            {error && (
              <Alert tone="err" title={t('createError')}>
                {error}
              </Alert>
            )}

            <div className="pm-form-grid">
              <Field
                label={t('keyRequired')}
                description={t('keyHelp')}
                error={fieldError('key')}
              >
                <Input
                  required
                  maxLength={10}
                  placeholder={t('keyExample')}
                  value={form.key}
                  onChange={(e) => update('key', e.target.value)}
                  onBlur={() => touch('key')}
                />
              </Field>

              <Field label={t('nameRequired')} error={fieldError('name')}>
                <Input
                  required
                  maxLength={100}
                  placeholder={t('enterName')}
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

            <Field label={t('descriptionLabel')} error={fieldError('description')}>
              <Textarea
                rows={3}
                maxLength={2000}
                placeholder={t('descriptionPlaceholder')}
                value={form.description}
                onChange={(e) => update('description', e.target.value)}
                onBlur={() => touch('description')}
              />
            </Field>

            <UserPicker
              label={t('projectManager')}
              required
              exclude={excludedManagers}
              description={
                t(isSeniorManager ? 'seniorManagerHint' : 'managerHint')
              }
              error={fieldError('managerId')}
              onChange={(user) => {
                touch('managerId');
                update('managerId', user?.userId ?? '');
              }}
            />

            <div className="pm-form-grid">
              <Field label={t('startDate')} error={fieldError('startDate')}>
                <DatePicker
                  aria-label={t('startDate')}
                  value={form.startDate || null}
                  onValueChange={(next) => {
                    touch('startDate');
                    update('startDate', next ?? '');
                  }}
                />
              </Field>

              <Field label={t('endDate')} error={fieldError('endDate')}>
                <DatePicker
                  aria-label={t('endDate')}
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
              label={t('optionalBudget')}
              description={t('budgetHelp')}
              error={fieldError('budgetHours')}
            >
              <Input
                type="number"
                step="0.25"
                min="0.25"
                max="1000000"
                placeholder={t('unlimitedPlaceholder')}
                value={form.budgetHours}
                onChange={(e) => update('budgetHours', e.target.value)}
                onBlur={() => touch('budgetHours')}
              />
            </Field>

            <div className="pm-form-actions">
              <Button type="submit" disabled={busy || noTypes}>
                {t(busy ? 'creating' : 'create')}
              </Button>
              <LinkButton to="/projects" variant="secondary">
                {t('cancel')}
              </LinkButton>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
