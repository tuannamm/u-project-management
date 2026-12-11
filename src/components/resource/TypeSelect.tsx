import { useCallback, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { typesApi, type TypeKind, type TypeRef } from '../../api/typesApi';
import { useLoad } from '../../hooks/useLoad';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { Button } from '../kit/Button';
import { Field } from '../kit/Field';
import { Select, type SelectOption } from '../kit/Select';
import { INACTIVE_SUFFIX, typeIcon } from './TypeBadge';

const TEXT = {
  project: { label: 'Loại dự án', filter: 'Lọc theo loại dự án', all: 'Mọi loại dự án' },
  task: { label: 'Loại công việc', filter: 'Lọc theo loại công việc', all: 'Mọi loại công việc' },
};

/** Mã lỗi khiến danh mục đang hiển thị đã cũ: bỏ lựa chọn và tải lại. */
export const STALE_TYPE_CODES = ['TYPE_INACTIVE', 'TYPE_NOT_FOUND'];

function useTypes(kind: TypeKind) {
  const { api } = usePermissions();
  const load = useCallback(() => typesApi(api, kind).list(), [api, kind]);
  return useLoad(load);
}

const option = (type: TypeRef): SelectOption => ({
  value: type.id,
  label: type.active ? type.name : `${type.name}${INACTIVE_SUFFIX}`,
  icon: typeIcon(type.icon),
  tone: type.color,
});

/** Chọn loại khi tạo/sửa: chỉ loại đang dùng, cộng loại hiện tại (`current`) dù đã ngừng dùng. */
export function TypeSelect({
  kind,
  value,
  onChange,
  current,
  error,
  required,
  onEmptyChange,
}: {
  kind: TypeKind;
  value: string;
  onChange: (id: string) => void;
  current?: TypeRef | null;
  error?: string;
  required?: boolean;
  /** Báo cho form tạo biết không có loại nào để chọn (khoá nút gửi). */
  onEmptyChange?: (empty: boolean) => void;
}) {
  const { can } = usePermissions();
  const types = useTypes(kind);
  const items = useMemo(() => {
    const all = types.data?.items ?? [];
    const options = all.filter((t) => t.active || t.id === current?.id).map(option);
    if (current && !all.some((t) => t.id === current.id)) options.unshift(option(current));
    return options;
  }, [types.data, current]);
  const empty = Boolean(types.data) && items.length === 0;
  useEffect(() => onEmptyChange?.(empty), [empty, onEmptyChange]);

  return (
    <div>
      <Field
        label={required ? `${TEXT[kind].label} *` : TEXT[kind].label}
        description={
          empty ? (
            <span role="status">
              Chưa có {TEXT[kind].label.toLowerCase()} nào đang dùng.{' '}
              {can('types:manage') ? (
                <Link to={`/${kind}-types`}>Mở trang {TEXT[kind].label}</Link>
              ) : (
                'Hãy liên hệ quản trị viên.'
              )}
            </span>
          ) : undefined
        }
        error={error}
      >
        <Select
          aria-label={TEXT[kind].label}
          placeholder={types.loading ? 'Đang tải…' : 'Chọn loại'}
          searchable={items.length > 6}
          items={items}
          value={value}
          onValueChange={(next) => onChange(next ?? '')}
        />
      </Field>
      {types.error && (
        <p role="alert" className="hint">
          Không tải được danh sách loại.{' '}
          <Button variant="ghost" size="sm" onClick={types.reload}>
            Tải lại loại
          </Button>
        </p>
      )}
    </div>
  );
}

/** Bộ lọc theo loại (gồm cả loại đã ngừng dùng vì dữ liệu cũ vẫn mang chúng). */
export function TypeFilter({ kind, value, onChange }: { kind: TypeKind; value: string; onChange: (id: string) => void }) {
  const types = useTypes(kind);
  const items = useMemo(
    () => [{ value: '', label: TEXT[kind].all }, ...(types.data?.items ?? []).map(option)],
    [kind, types.data],
  );
  return (
    <div className="pm-toolbar__select">
      <Select aria-label={TEXT[kind].filter} items={items} value={value} onValueChange={(next) => onChange(next ?? '')} />
    </div>
  );
}
