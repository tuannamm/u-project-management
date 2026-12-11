import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/apiClient';
import { errorMessage } from '../../api/errorMessage';
import { TYPE_COLORS, TYPE_ICONS, typesApi, type CatalogType, type TypeIcon, type TypeKind } from '../../api/typesApi';
import { Alert } from '../../components/kit/Alert';
import type { Tone } from '../../components/kit/Badge';
import { Button } from '../../components/kit/Button';
import { Card } from '../../components/kit/Card';
import { DataTable } from '../../components/kit/DataTable';
import { Field, Input, Textarea } from '../../components/kit/Field';
import { Dialog, useToast } from '../../components/kit/Overlays';
import { IconPlus } from '../../components/kit/icons';
import { StatusBadge } from '../../components/resource/StatusBadge';
import { TypeBadge, typeIcon } from '../../components/resource/TypeBadge';
import { useLoad } from '../../hooks/useLoad';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { ConfirmDialog } from '../user-management/ConfirmDialog';
import '../resource/project/resource-pages.css';
import './types.css';

const KIND_TEXT = {
  project: { title: 'Loại dự án', noun: 'loại dự án', hint: 'Phân loại dự án để lọc và thống kê.' },
  task: { title: 'Loại công việc', noun: 'loại công việc', hint: 'Phân loại công việc, dùng chung cho mọi dự án.' },
};

const COLOR_LABEL: Record<Tone, string> = {
  brand: 'Xanh dương', ok: 'Xanh lá', warn: 'Vàng', err: 'Đỏ', neutral: 'Xám', violet: 'Tím',
};

const ICON_LABEL: Record<TypeIcon, string> = {
  folder: 'Thư mục', 'check-square': 'Ô đã chọn', clock: 'Đồng hồ', clipboard: 'Bảng ghi', stamp: 'Con dấu',
  activity: 'Nhịp hoạt động', users: 'Nhóm người', calendar: 'Lịch', send: 'Gửi', pencil: 'Bút', info: 'Thông tin',
  alert: 'Cảnh báo',
};

const CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,19}$/;

/** Quản trị danh mục loại (types:manage). Không có xoá: chỉ ngừng dùng / dùng lại. */
export function TypesPage({ kind }: { kind: TypeKind }) {
  const { api } = usePermissions();
  const toast = useToast();
  const catalog = useMemo(() => typesApi(api, kind), [api, kind]);
  const load = useCallback(() => catalog.list(), [catalog]);
  const { data, error, loading, reload } = useLoad(load);
  const [editing, setEditing] = useState<CatalogType | 'new' | null>(null);
  const [toggling, setToggling] = useState<CatalogType | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const text = KIND_TEXT[kind];

  const rows = useMemo(
    () =>
      [...(data?.items ?? [])].sort(
        (a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'vi'),
      ),
    [data],
  );

  async function toggle(type: CatalogType) {
    setToggling(null);
    setActionError(null);
    try {
      await catalog.setActive(type.id, !type.active, type.version);
      toast({ title: type.active ? 'Đã ngừng dùng loại.' : 'Đã dùng lại loại.', tone: 'ok' });
    } catch (failure) {
      setActionError(errorMessage(failure));
    }
    // Tải lại cả khi lỗi: xung đột phiên bản cần bản mới.
    reload();
  }

  return (
    <div className="pm-page">
      <div className="pm-page-head">
        <div>
          <h1>{text.title}</h1>
          <p className="hint">{text.hint}</p>
        </div>
        <Button onClick={() => setEditing('new')}>
          <IconPlus aria-hidden="true" />
          Thêm loại
        </Button>
      </div>

      {actionError && (
        <Alert tone="err" onClose={() => setActionError(null)}>
          {actionError}
        </Alert>
      )}

      <Card>
        {error ? (
          <div className="pm-alert-wrap">
            <Alert
              tone="err"
              title={`Không tải được danh sách ${text.noun}`}
              action={
                <Button variant="secondary" size="sm" onClick={reload}>
                  Thử lại
                </Button>
              }
            >
              {error}
            </Alert>
          </div>
        ) : (
          <DataTable
            caption={`Danh sách ${text.noun}`}
            loading={loading && !data}
            rows={rows}
            rowKey={(type) => type.id}
            empty={`Chưa có ${text.noun} nào`}
            columns={[
              {
                key: 'name',
                header: 'Tên',
                render: (type) => <TypeBadge type={type.active ? type : { ...type, color: 'neutral' }} />,
              },
              {
                key: 'code',
                header: 'Mã',
                render: (type) => <span className={type.active ? 'dtx-id' : 'dtx-id pm-type-off'}>{type.code}</span>,
              },
              {
                key: 'description',
                header: 'Mô tả',
                render: (type) => <span className={type.active ? undefined : 'pm-type-off'}>{type.description || '—'}</span>,
              },
              {
                key: 'status',
                header: 'Trạng thái',
                render: (type) => (
                  <StatusBadge tone={type.active ? 'success' : 'neutral'}>
                    {type.active ? 'Đang dùng' : 'Ngừng dùng'}
                  </StatusBadge>
                ),
              },
              {
                key: 'actions',
                header: 'Thao tác',
                render: (type) => (
                  <div className="actions">
                    <Button variant="secondary" size="sm" aria-label={`Sửa ${type.name}`} onClick={() => setEditing(type)}>
                      Sửa
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`${type.active ? 'Ngừng dùng' : 'Dùng lại'} ${type.name}`}
                      onClick={() => setToggling(type)}
                    >
                      {type.active ? 'Ngừng dùng' : 'Dùng lại'}
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        )}
      </Card>

      {editing && (
        <TypeDialog
          kind={kind}
          type={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onConflict={reload}
          onSaved={() => {
            setEditing(null);
            toast({ title: 'Đã lưu loại.', tone: 'ok' });
            reload();
          }}
        />
      )}

      {toggling && (
        <ConfirmDialog
          title={`${toggling.active ? 'Ngừng dùng' : 'Dùng lại'} “${toggling.name}”?`}
          description={
            toggling.active
              ? 'Dữ liệu đang gắn loại này vẫn hiển thị, nhưng không chọn được cho mục mới.'
              : 'Loại này sẽ chọn được trở lại.'
          }
          confirmLabel={toggling.active ? 'Ngừng dùng' : 'Dùng lại'}
          onConfirm={() => void toggle(toggling)}
          onCancel={() => setToggling(null)}
        />
      )}
    </div>
  );
}

function TypeDialog({
  kind,
  type,
  onClose,
  onSaved,
  onConflict,
}: {
  kind: TypeKind;
  type: CatalogType | null;
  onClose: () => void;
  onSaved: () => void;
  onConflict: () => void;
}) {
  const { api } = usePermissions();
  const [form, setForm] = useState({
    code: type?.code ?? '',
    name: type?.name ?? '',
    description: type?.description ?? '',
    color: type?.color ?? ('brand' as Tone),
    icon: type?.icon ?? ((kind === 'project' ? 'folder' : 'check-square') as TypeIcon),
  });
  const [submitted, setSubmitted] = useState(false);
  const [takenCode, setTakenCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const code = form.code.trim().toUpperCase();
  const name = form.name.trim();
  const codeError = type
    ? undefined
    : takenCode === code
      ? 'Mã loại đã tồn tại.'
      : submitted && !CODE_PATTERN.test(code)
        ? 'Mã gồm 2–20 ký tự A–Z, số hoặc _, bắt đầu bằng chữ cái.'
        : undefined;
  const nameError = submitted && !name ? 'Vui lòng nhập tên loại.' : undefined;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (!name || (!type && !CODE_PATTERN.test(code))) return;
    setBusy(true);
    const description = form.description.trim();
    const fields = { name, color: form.color, icon: form.icon };
    try {
      const catalog = typesApi(api, kind);
      if (type) await catalog.update(type.id, { ...fields, description, version: type.version });
      else await catalog.create({ code, ...fields, ...(description && { description }) });
      onSaved();
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'TYPE_CODE_TAKEN') setTakenCode(code);
      else setError(errorMessage(failure));
      if (failure instanceof ApiError && failure.code === 'CONCURRENT_UPDATE') onConflict();
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={type ? `Sửa ${KIND_TEXT[kind].noun}` : `Thêm ${KIND_TEXT[kind].noun}`}
    >
      <form noValidate className="pm-dialog-form" aria-label={KIND_TEXT[kind].title} onSubmit={(e) => void submit(e)}>
        {error && <Alert tone="err">{error}</Alert>}
        <Field label="Mã *" description="Viết hoa; không đổi được sau khi tạo." error={codeError}>
          <Input
            required
            maxLength={20}
            autoComplete="off"
            disabled={Boolean(type)}
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
          />
        </Field>
        <Field label="Tên *" error={nameError}>
          <Input required maxLength={50} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Mô tả">
          <Textarea
            rows={2}
            maxLength={500}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </Field>

        <fieldset className="pm-type-picker">
          <legend>Màu</legend>
          {TYPE_COLORS.map((color) => (
            <label key={color}>
              <input type="radio" name="color" checked={form.color === color} onChange={() => setForm({ ...form, color })} />
              <span className={`pm-type-swatch dtx-tone-${color}`} aria-hidden="true" />
              {COLOR_LABEL[color]}
            </label>
          ))}
        </fieldset>

        <fieldset className="pm-type-picker">
          <legend>Biểu tượng</legend>
          {TYPE_ICONS.map((icon) => (
            <label key={icon}>
              <input type="radio" name="icon" checked={form.icon === icon} onChange={() => setForm({ ...form, icon })} />
              {typeIcon(icon)}
              {ICON_LABEL[icon]}
            </label>
          ))}
        </fieldset>

        <p className="pm-type-preview">
          Xem trước: <TypeBadge type={{ name: name || 'Tên loại', color: form.color, icon: form.icon }} />
        </p>

        <div className="dtx-dialog__foot">
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Đang lưu…' : 'Lưu'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
