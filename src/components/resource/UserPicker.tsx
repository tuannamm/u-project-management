import { useEffect, useId, useMemo, useState } from 'react';
import { directoryApi, type DirectoryUser } from '../../api/directoryApi';
import { usePermissions } from '../../permissions/PermissionsProvider';

/**
 * Chọn người dùng từ danh bạ: gõ để tìm, chọn trong danh sách. Chỉ hiện user đang hoạt động.
 * `exclude` loại sẵn những người không được chọn (vd. đã là thành viên).
 */
export function UserPicker({
  label,
  onChange,
  exclude = [],
  required,
}: {
  label: string;
  onChange: (user: DirectoryUser | null) => void;
  exclude?: string[];
  required?: boolean;
}) {
  const { api } = usePermissions();
  const directory = useMemo(() => directoryApi(api), [api]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DirectoryUser[]>([]);
  const [selected, setSelected] = useState<DirectoryUser | null>(null);
  const [failed, setFailed] = useState(false);
  const id = useId();
  const excluded = exclude.join(',');

  useEffect(() => {
    let active = true;
    // Chờ người dùng ngừng gõ một chút để không gọi API ở mỗi phím.
    const timer = setTimeout(() => {
      directory
        .search(query.trim(), 1, 10)
        .then((page) => {
          if (!active) return;
          setFailed(false);
          setResults(page.items.filter((user) => !excluded.split(',').includes(user.userId)));
        })
        .catch(() => active && setFailed(true));
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [directory, query, excluded]);

  function choose(userId: string) {
    const user = results.find((item) => item.userId === userId) ?? null;
    setSelected(user);
    onChange(user);
  }

  return (
    <div className="picker">
      <label htmlFor={`${id}-q`}>{label}</label>
      <input
        id={`${id}-q`}
        type="search"
        placeholder="Tìm theo tên, tên đăng nhập, email…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        autoComplete="off"
      />
      <select
        aria-label={`${label} — kết quả`}
        value={selected?.userId ?? ''}
        required={required}
        onChange={(event) => choose(event.target.value)}
      >
        <option value="">{failed ? 'Không tải được danh bạ' : results.length ? '— Chọn người dùng —' : 'Không có kết quả'}</option>
        {selected && !results.some((user) => user.userId === selected.userId) && (
          <option value={selected.userId}>{selected.displayName}</option>
        )}
        {results.map((user) => (
          <option key={user.userId} value={user.userId}>
            {user.displayName} ({user.username})
          </option>
        ))}
      </select>
    </div>
  );
}
