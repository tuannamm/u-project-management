import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
import { errorMessage } from '../../api/errorMessage';
import { identityApi, type UserDetail, type UserProfile } from '../../api/identityApi';
import { Alert, Button, Card, CardBody, CardHeader, Field, Input, Select, SkeletonText, useToast } from '../../components/kit';
import { useLoad } from '../../hooks/useLoad';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { checkProfile, type ProfileForm, type ProfileIssue } from './profileForm';
import '../resource/project/resource-pages.css';
import './account.css';

const T = {
  title: 'Thông tin cá nhân',
  intro: 'Cập nhật hồ sơ của bạn.',
  loading: 'Đang tải hồ sơ…',
  loadError: 'Không tải được hồ sơ',
  retry: 'Thử lại',
  accountTitle: 'Tài khoản',
  accountNote: 'Tên đăng nhập, họ tên và email do quản trị viên quản lý.',
  username: 'Tên đăng nhập',
  name: 'Họ và tên',
  email: 'Email',
  profileTitle: 'Hồ sơ',
  phoneNumber: 'Số điện thoại',
  avatarUrl: 'Ảnh đại diện (đường dẫn)',
  avatarHint: 'Địa chỉ ảnh bắt đầu bằng http:// hoặc https://',
  timezone: 'Múi giờ',
  locale: 'Ngôn ngữ và định dạng',
  choose: 'Chưa chọn',
  searchTimezone: 'Tìm múi giờ…',
  save: 'Lưu thay đổi',
  saving: 'Đang lưu…',
  cancel: 'Huỷ',
  saved: 'Đã lưu hồ sơ.',
  saveError: 'Không lưu được hồ sơ',
  issues: {
    cannotClear: 'Chưa hỗ trợ xoá giá trị đã lưu. Hãy nhập giá trị mới hoặc bấm Huỷ.',
    badUrl: 'Đường dẫn ảnh không hợp lệ (cần http hoặc https, không kèm tài khoản).',
  } as Record<ProfileIssue, string>,
};

const LOCALES = [
  { value: 'vi-VN', label: 'Tiếng Việt (vi-VN)' },
  { value: 'en-US', label: 'English (en-US)' },
];

const timezones = (): string[] =>
  (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') ?? ['Asia/Ho_Chi_Minh', 'UTC'];

const toForm = (profile: UserProfile | null): ProfileForm => ({
  phoneNumber: profile?.phoneNumber ?? '',
  avatarUrl: profile?.avatarUrl ?? '',
  timezone: profile?.timezone ?? '',
  locale: profile?.locale ?? '',
});

/** Giữ giá trị đã lưu trong danh sách dù trình duyệt không liệt kê nó. */
const withCurrent = (items: { value: string; label: string }[], current: string) =>
  !current || items.some((item) => item.value === current) ? items : [{ value: current, label: current }, ...items];

export function ProfilePage() {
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
  const { api } = usePermissions();
  const identity = useMemo(() => identityApi(api), [api]);
  const toast = useToast();
  // AppShell truyền setter qua Outlet để avatar trên thanh trên đổi ngay sau khi lưu.
  const updateShell = useOutletContext<((me: UserDetail) => void) | undefined>();
  const [saved, setSaved] = useState(() => toForm(me.profile));
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const { patch, issues } = checkProfile(saved, form);
  const dirty = Object.keys(patch).length > 0 || Object.keys(issues).length > 0;
  const set = (key: keyof ProfileForm, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const issue = (key: keyof ProfileForm) => issues[key] && T.issues[issues[key]!];
  const zones = useMemo(() => timezones().map((zone) => ({ value: zone, label: zone })), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || Object.keys(issues).length || !Object.keys(patch).length) return;
    setBusy(true);
    setError('');
    try {
      const profile = await identity.updateMyProfile(patch);
      const next = toForm(profile);
      setSaved(next);
      setForm(next);
      updateShell?.({ ...me, profile });
      toast({ title: T.saved, tone: 'ok' });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  const fullName = [me.lastName, me.firstName].filter(Boolean).join(' ');

  return (
    <>
      <Card aria-labelledby="acc-account">
        <CardHeader id="acc-account" title={T.accountTitle} />
        <CardBody>
          <dl className="acc-readonly">
            <dt>{T.username}</dt>
            <dd>{me.username}</dd>
            <dt>{T.name}</dt>
            <dd>{fullName || '—'}</dd>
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
                <Select placeholder={T.choose} items={withCurrent(LOCALES, saved.locale)} value={form.locale || null} onValueChange={(v) => set('locale', v ?? '')} />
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
