import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { ForbiddenPage } from '../pages/ForbiddenPage';
import { usePermissions } from './PermissionsProvider';

/** Route cần permission (hoặc một trong các permission); chờ tải quyền xong rồi mới quyết định; thiếu quyền thì hiện trang 403. */
export function RequirePermission({
  permission,
  children,
}: {
  permission: string | readonly string[];
  children: ReactNode;
}) {
  const { status, can } = usePermissions();
  const { t } = useTranslation('auth');
  if (status === 'idle' || status === 'loading') return <p role="status">{t('permLoading')}</p>;
  if (status === 'error') return <p role="alert">{t('permError')}</p>;
  const allowed = typeof permission === 'string' ? can(permission) : permission.some((p) => can(p));
  return allowed ? <>{children}</> : <ForbiddenPage />;
}
