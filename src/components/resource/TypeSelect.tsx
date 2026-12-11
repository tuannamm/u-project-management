import { useCallback, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { typesApi, type CatalogType, type TypeKind, type TypeRef } from '../../api/typesApi';
import { useLoad } from '../../hooks/useLoad';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { Button } from '../kit/Button';
import { Field } from '../kit/Field';
import { Select, type SelectOption } from '../kit/Select';
import { typeIcon } from './TypeBadge';

const TEXT = {
  project: { label: 'projectType', filter: 'filterProjectType', all: 'allProjectTypes' },
  task: { label: 'taskType', filter: 'filterTaskType', all: 'allTaskTypes' },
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
  label: type.active ? type.name : `${type.name}${i18n.t('shared:inactiveSuffix')}`,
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
  onChange: (id: string, type?: CatalogType) => void;
  current?: TypeRef | null;
  error?: string;
  required?: boolean;
  /** Báo cho form tạo biết không có loại nào để chọn (khoá nút gửi). */
  onEmptyChange?: (empty: boolean) => void;
}) {
  const { t } = useTranslation('shared');
  const { can } = usePermissions();
  const types = useTypes(kind);
  const items = (() => {
    const all = types.data?.items ?? [];
    const options = all.filter((t) => t.active || t.id === current?.id).map(option);
    if (current && !all.some((t) => t.id === current.id)) options.unshift(option(current));
    return options;
  })();
  const empty = Boolean(types.data) && items.length === 0;
  useEffect(() => onEmptyChange?.(empty), [empty, onEmptyChange]);

  return (
    <div>
      <Field
        label={required ? `${t(TEXT[kind].label)} *` : t(TEXT[kind].label)}
        description={
          empty ? (
            <span role="status">
              {t('noActiveTypes', { type: t(TEXT[kind].label).toLowerCase() })}{' '}
              {can('types:manage') ? (
                <Link to={`/${kind}-types`}>{t('openTypes', { type: t(TEXT[kind].label) })}</Link>
              ) : (
                t('contactAdmin')
              )}
            </span>
          ) : undefined
        }
        error={error}
      >
        <Select
          aria-label={t(TEXT[kind].label)}
          placeholder={t(types.loading ? 'loading' : 'selectType')}
          searchable={items.length > 6}
          items={items}
          value={value}
          onValueChange={(next) => onChange(next ?? '', types.data?.items.find((item) => item.id === next))}
        />
      </Field>
      {types.error && (
        <p role="alert" className="hint">
          {t('typeLoadError')}{' '}
          <Button variant="ghost" size="sm" onClick={types.reload}>
            {t('reloadTypes')}
          </Button>
        </p>
      )}
    </div>
  );
}

/** Bộ lọc theo loại (gồm cả loại đã ngừng dùng vì dữ liệu cũ vẫn mang chúng). */
export function TypeFilter({ kind, value, onChange }: { kind: TypeKind; value: string; onChange: (id: string) => void }) {
  const { t } = useTranslation('shared');
  const types = useTypes(kind);
  const items = useMemo(
    () => [{ value: '', label: t(TEXT[kind].all) }, ...(types.data?.items ?? []).map(option)],
    [kind, types.data, t],
  );
  return (
    <div className="pm-toolbar__select">
      <Select aria-label={t(TEXT[kind].filter)} items={items} value={value} onValueChange={(next) => onChange(next ?? '')} />
    </div>
  );
}
