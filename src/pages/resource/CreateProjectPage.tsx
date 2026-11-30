import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage } from '../../api/errorMessage';
import { resourceApi } from '../../api/resourceApi';
import { Button } from '../../components/kit/Button';
import { LinkButton } from '../../components/resource/LinkButton';
import { UserPicker } from '../../components/resource/UserPicker';
import { useIdempotencyKey } from '../../hooks/useIdempotencyKey';
import { usePermissions } from '../../permissions/PermissionsProvider';

/** Tạo dự án (projects:create). Mã dự án viết hoa, không đổi được sau khi tạo. */
export function CreateProjectPage() {
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const navigate = useNavigate();
  const idem = useIdempotencyKey();
  const [form, setForm] = useState({ key: '', name: '', description: '', startDate: '', endDate: '' });
  const [managerId, setManagerId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (field: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [field]: event.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!managerId) return setError('Hãy chọn quản lý dự án.');
    setBusy(true);
    setError(null);
    try {
      const project = await resource.createProject({
        key: form.key.trim().toUpperCase(),
        name: form.name.trim(),
        managerId,
        ...(form.description.trim() && { description: form.description.trim() }),
        ...(form.startDate && { startDate: form.startDate }),
        ...(form.endDate && { endDate: form.endDate }),
      }, idem.key());
      idem.renew();
      navigate(`/projects/${project.id}`, { replace: true });
    } catch (failure) {
      idem.onError(failure);
      setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h1>Tạo dự án</h1>
      <form className="form" onSubmit={submit}>
        <label>
          Mã dự án
          <input required pattern="[A-Za-z][A-Za-z0-9]{1,9}" maxLength={10} value={form.key} onChange={set('key')} aria-describedby="key-hint" />
          <span id="key-hint" className="hint">
            2–10 ký tự, bắt đầu bằng chữ cái (ví dụ PM). Không đổi được sau khi tạo.
          </span>
        </label>
        <label>
          Tên dự án
          <input required maxLength={100} value={form.name} onChange={set('name')} />
        </label>
        <label>
          Mô tả
          <textarea maxLength={2000} rows={3} value={form.description} onChange={set('description')} />
        </label>
        <UserPicker label="Quản lý dự án" required onChange={(user) => setManagerId(user?.userId ?? '')} />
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
        <div className="row">
          <Button type="submit" disabled={busy}>
            {busy ? 'Đang tạo…' : 'Tạo dự án'}
          </Button>
          <LinkButton to="/projects" variant="secondary">
            Hủy
          </LinkButton>
        </div>
      </form>
    </section>
  );
}
