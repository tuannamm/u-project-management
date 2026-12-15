import { useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { directoryApi, type DirectoryUser } from '../../api/directoryApi';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { Field, Input } from '../kit/Field';
import { Select, type SelectOption } from '../kit/Select';
import { IconSearch } from '../kit/icons';
import './user-picker.css';

/**
 * Chọn người dùng từ danh bạ: gõ để tìm, chọn trong danh sách. Chỉ hiện user đang hoạt động.
 * `exclude` loại sẵn những người không được chọn (vd. đã là thành viên).
 */
export function UserPicker({
  label,
  onChange,
  exclude = [],
  required,
  description,
  error,
  placeholder,
  compact = false,
}: {
  label: string;
  onChange: (user: DirectoryUser | null) => void;
  exclude?: string[];
  required?: boolean;
  description?: string;
  error?: string;
  placeholder?: string;
  compact?: boolean;
}) {
  const { t } = useTranslation('shared');
  const { api } = usePermissions();
  const directory = useMemo(() => directoryApi(api), [api]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DirectoryUser[]>([]);
  const [selected, setSelected] = useState<DirectoryUser | null>(null);
  const [failed, setFailed] = useState(false);
  const searchId = useId();
  const excludedKey = exclude.join(',');

  useEffect(() => {
    let active = true;
    const excludedSet = new Set(excludedKey ? excludedKey.split(',') : []);
    // Chờ người dùng ngừng gõ một chút để không gọi API ở mỗi phím.
    const timer = setTimeout(() => {
      directory
        .search(query.trim(), 1, 20)
        .then((page) => {
          if (!active) return;
          setFailed(false);
          setResults(page.items.filter((user) => !excludedSet.has(user.userId)));
        })
        .catch(() => active && setFailed(true));
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [directory, query, excludedKey]);

  const options = useMemo<SelectOption[]>(() => {
    const items: SelectOption[] = [];
    if (selected && !results.some((user) => user.userId === selected.userId)) {
      items.push({
        value: selected.userId,
        label: selected.displayName,
        description: `@${selected.username}`,
      });
    }
    for (const user of results) {
      items.push({
        value: user.userId,
        label: user.displayName,
        description: `@${user.username}`,
      });
    }
    return items;
  }, [results, selected]);

  function handleSelect(nextId: string | null) {
    if (!nextId) {
      setSelected(null);
      onChange(null);
      return;
    }
    const user =
      results.find((item) => item.userId === nextId) ??
      (selected?.userId === nextId ? selected : null);
    setSelected(user);
    onChange(user);
  }

  return (
    <Field
      label={required ? `${label} *` : label}
      description={description}
      error={error}
      className="pm-user-picker"
    >
      <div className="pm-user-picker__controls">
        {!compact && (
          <div className="pm-user-picker__search">
            <IconSearch aria-hidden="true" />
            <Input
              id={searchId}
              type="search"
              aria-label={t('searchLabel', { label })}
              placeholder={t('searchDirectory')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
            />
          </div>
        )}
        <Select
          searchable={compact}
          onSearchChange={compact ? setQuery : undefined}
          searchPlaceholder={t('searchDirectory')}
          aria-label={label}
          items={options}
          value={selected?.userId ?? null}
          placeholder={failed ? t('directoryError') : (placeholder ?? t('selectUser'))}
          emptyText={t(failed ? 'directoryError' : 'noMatchingUsers')}
          onValueChange={handleSelect}
        />
      </div>
    </Field>
  );
}
