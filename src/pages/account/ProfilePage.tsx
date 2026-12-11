import { nsLabels } from '../../i18n/format';
import i18n from '../../i18n';
import { useTranslation } from 'react-i18next';
import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
import { errorMessage } from '../../api/errorMessage';
import { identityApi, type UserDetail, type UserProfile } from '../../api/identityApi';
import { Alert, Button, Card, CardBody, CardHeader, Field, Input, Select, SkeletonText, useToast } from '../../components/kit';
import { useLoad } from '../../hooks/useLoad';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { checkProfile, type ProfileForm } from './profileForm';
import '../resource/project/resource-pages.css';
import './account.css';

const T = nsLabels('account', 'profile');

const locales = () => [
  { value: 'vi-VN', label: i18n.t('account:profile.localeVi') },
  { value: 'en-US', label: i18n.t('account:profile.localeEn') },
];

const timezones = (): string[] =>
  (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') ?? ['Asia/Ho_Chi_Minh', 'UTC'];

type Names = Pick<UserDetail, 'firstName' | 'lastName'>;

const toForm = (names: Names, profile: UserProfile | null): ProfileForm => ({
  lastName: names.lastName ?? '',
  firstName: names.firstName ?? '',
  phoneNumber: profile?.phoneNumber ?? '',
  avatarUrl: profile?.avatarUrl ?? '',
  timezone: profile?.timezone ?? '',
  locale: profile?.locale ?? '',
});

/** Giữ giá trị đã lưu trong danh sách dù trình duyệt không liệt kê nó. */
const withCurrent = (items: { value: string; label: string }[], current: string) =>
  !current || items.some((item) => item.value === current) ? items : [{ value: current, label: current }, ...items];

export function ProfilePage() {
  useTranslation('account');
  const { api } = usePermissions();
  const identity = useMemo(() => identityApi(api), [api]);
  const load = useCallback(() => identity.getMe(), [identity]);
  const { data, error, reload } = useLoad(load);

  return (
    <div className="pm-page acc-page">
      <div className="pm-page-head">
        <div>
          <h1>{T.title}</h1>
          <p className="hint">{T.intro}</p>
        </div>
      </div>
      {error && <Alert tone="err" title={T.loadError} action={<Button variant="secondary" size="sm" onClick={reload}>{T.retry}</Button>}>{error}</Alert>}
      {!error && !data && <SkeletonText lines={5} label={T.loading} />}
      {data && <ProfileEditor me={data} />}
    </div>
  );
}

function ProfileEditor({ me }: { me: UserDetail }) {
  useTranslation('account');
  const { api } = usePermissions();
  const identity = useMemo(() => identityApi(api), [api]);
  const toast = useToast();
  // AppShell truyền setter qua Outlet để avatar trên thanh trên đổi ngay sau khi lưu.
  const updateShell = useOutletContext<((me: UserDetail) => void) | undefined>();
  const [saved, setSaved] = useState(() => toForm(me, me.profile));
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const { patch, issues } = checkProfile(saved, form);
  const dirty = Object.keys(patch).length > 0 || Object.keys(issues).length > 0;
  const set = (key: keyof ProfileForm, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const issue = (key: keyof ProfileForm) => issues[key] && i18n.t(`account:profile.issue.${issues[key]}`);
  const zones = useMemo(() => timezones().map((zone) => ({ value: zone, label: zone })), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || Object.keys(issues).length || !Object.keys(patch).length) return;
    setBusy(true);
    setError('');
    try {
      const profile = await identity.updateMyProfile(patch);
      // PATCH /me trả hồ sơ, không trả tên: dùng đúng giá trị (đã trim) vừa gửi.
      const names = { firstName: patch.firstName ?? saved.firstName, lastName: patch.lastName ?? saved.lastName };
      const next = toForm(names, profile);
      setSaved(next);
      setForm(next);
      updateShell?.({ ...me, ...names, profile });
      toast({ title: T.saved, tone: 'ok' });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card aria-labelledby="acc-account">
        <CardHeader id="acc-account" title={T.accountTitle} />
        <CardBody>
          <dl className="acc-readonly">
            <dt>{T.username}</dt>
            <dd>{me.username}</dd>
            <dt>{T.email}</dt>
            <dd>{me.email || '—'}</dd>
          </dl>
          <p className="hint">{T.accountNote}</p>
        </CardBody>
      </Card>
      <Card aria-labelledby="acc-profile">
        <CardHeader id="acc-profile" title={T.profileTitle} />
        <CardBody>
          <form className="pm-form" noValidate onSubmit={(event) => void submit(event)}>
            {error && <Alert tone="err" title={T.saveError}>{error}</Alert>}
            <div className="pm-form-grid">
              {i18n.language === 'en' ? <>
              <Field label={T.firstName} error={issue('firstName')}>
                <Input autoComplete="given-name" maxLength={100} value={form.firstName} onChange={(e) => set('firstName', e.target.value)} />
              </Field>
              <Field label={T.lastName} error={issue('lastName')}>
                <Input autoComplete="family-name" maxLength={100} value={form.lastName} onChange={(e) => set('lastName', e.target.value)} />
              </Field>
              </> : <>
              <Field label={T.lastName} error={issue('lastName')}>
                <Input autoComplete="family-name" maxLength={100} value={form.lastName} onChange={(e) => set('lastName', e.target.value)} />
              </Field>
              <Field label={T.firstName} error={issue('firstName')}>
                <Input autoComplete="given-name" maxLength={100} value={form.firstName} onChange={(e) => set('firstName', e.target.value)} />
              </Field>
              </>}
            </div>
            <Field label={T.phoneNumber} error={issue('phoneNumber')}>
              <Input type="tel" autoComplete="tel" maxLength={100} value={form.phoneNumber} onChange={(e) => set('phoneNumber', e.target.value)} />
            </Field>
            <Field label={T.avatarUrl} description={T.avatarHint} error={issue('avatarUrl')}>
              <Input type="url" maxLength={2048} value={form.avatarUrl} onChange={(e) => set('avatarUrl', e.target.value)} />
            </Field>
            <div className="pm-form-grid">
              <Field label={T.timezone}>
                <Select searchable searchPlaceholder={T.searchTimezone} placeholder={T.choose} items={withCurrent(zones, saved.timezone)} value={form.timezone || null} onValueChange={(v) => set('timezone', v ?? '')} />
              </Field>
              <Field label={T.locale}>
                <Select placeholder={T.choose} items={withCurrent(locales(), saved.locale)} value={form.locale || null} onValueChange={(v) => set('locale', v ?? '')} />
              </Field>
            </div>
            <div className="pm-form-actions">
              <Button type="submit" disabled={busy || !dirty}>{busy ? T.saving : T.save}</Button>
              <Button variant="secondary" disabled={busy || !dirty} onClick={() => { setForm(saved); setError(''); }}>{T.cancel}</Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </>
  );
}
