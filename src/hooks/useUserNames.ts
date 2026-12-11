import { useEffect, useMemo, useState } from 'react';
import { directoryApi } from '../api/directoryApi';
import { isSystemId, systemActorLabel } from '../lib/systemActor';
import { useTranslation } from 'react-i18next';
import { usePermissions } from '../permissions/PermissionsProvider';

/**
 * Tên hiển thị theo userId qua danh bạ. Cache theo vòng đời của trang (state của hook):
 * chỉ hỏi những id chưa có, gom thành một lần gọi. Chưa có tên (hoặc user đã bị khóa) thì rút gọn id.
 */
export function useUserNames(ids: Array<string | null | undefined>): (id: string | null | undefined) => string {
  useTranslation();
  const { api } = usePermissions();
  const directory = useMemo(() => directoryApi(api), [api]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set());

  const wanted = [...new Set(ids.filter((id): id is string => !!id && !isSystemId(id)))].filter((id) => !(id in names) && !missing.has(id));
  const key = wanted.sort().join(',');

  useEffect(() => {
    if (!key) return undefined;
    const requested = key.split(',');
    let active = true;
    directory
      .byIds(requested)
      .then((users) => {
        if (!active) return;
        setNames((current) => ({ ...current, ...Object.fromEntries(users.map((u) => [u.userId, u.displayName])) }));
        const found = new Set(users.map((u) => u.userId));
        // Không tìm thấy trong danh bạ: đánh dấu để không hỏi lại mãi.
        setMissing((current) => new Set([...current, ...requested.filter((id) => !found.has(id))]));
      })
      .catch(() => {
        if (active) setMissing((current) => new Set([...current, ...requested]));
      });
    return () => {
      active = false;
    };
  }, [key, directory]);

  return (id) => {
    if (!id) return '—';
    if (isSystemId(id)) return systemActorLabel();
    return names[id] ?? `${id.slice(0, 8)}…`;
  };
}
