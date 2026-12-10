import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Alert } from '../../components/kit/Alert';
import { Button } from '../../components/kit/Button';
import { SkeletonText } from '../../components/kit/Skeleton';
import { Tabs, type TabItem } from '../../components/kit/Tabs';
import { IconPlus } from '../../components/kit/icons';
import { LinkButton } from '../../components/resource/LinkButton';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { ForbiddenPage } from '../ForbiddenPage';
import './user-management.css';

export const USERS_PATH = '/user-management/users';
export const ROLES_PATH = '/user-management/roles';

/** Tab nào hiện phụ thuộc quyền: Users cần `users:read`, Roles cần `roles:read`. Chỉ để ẩn/hiện, gateway mới chặn thật. */
export function useVisibleTabs(): TabItem[] {
  const { can } = usePermissions();
  return [
    ...(can('users:read') ? [{ to: USERS_PATH, label: 'Người dùng' }] : []),
    ...(can('roles:read') ? [{ to: ROLES_PATH, label: 'Vai trò' }] : []),
  ];
}

/**
 * Khung của module "Quản lý người dùng": hai trang danh sách có tiêu đề + hành động chính + tabs,
 * trang tạo/chi tiết tự có tiêu đề riêng (breadcrumb dẫn về danh sách).
 */
export function UserManagementPage() {
  const { status, can, refresh } = usePermissions();
  const tabs = useVisibleTabs();
  const pathname = useLocation().pathname.replace(/\/$/, '');

  if (status === 'idle' || status === 'loading') return <SkeletonText lines={4} label="Đang tải quyền…" />;
  if (status === 'error')
    return (
      <Alert
        tone="err"
        title="Không tải được quyền"
        action={
          <Button variant="secondary" size="sm" onClick={refresh}>
            Thử lại
          </Button>
        }
      >
        Vui lòng thử lại.
      </Alert>
    );
  if (tabs.length === 0) return <ForbiddenPage />;
  if (pathname !== USERS_PATH && pathname !== ROLES_PATH) return <Outlet />;

  return (
    <div className="pm-page">
      <div className="pm-page-head">
        <div>
          <h1>Quản lý người dùng</h1>
          <p className="hint">Quản lý tài khoản, vai trò và quyền hạn.</p>
        </div>
        {pathname === USERS_PATH && can('users:write') && (
          <LinkButton to={`${USERS_PATH}/new`}>
            <IconPlus aria-hidden="true" />
            Tạo người dùng
          </LinkButton>
        )}
        {pathname === ROLES_PATH && can('roles:write') && (
          <LinkButton to={`${ROLES_PATH}?create=1`}>
            <IconPlus aria-hidden="true" />
            Tạo vai trò
          </LinkButton>
        )}
      </div>
      <div className="um-tabs">
        <Tabs items={tabs} label="Quản lý người dùng" activePath={pathname}>
          <Outlet />
        </Tabs>
      </div>
    </div>
  );
}

/** `/user-management` → tab đầu tiên mà người dùng được phép xem. */
export function UserManagementIndex() {
  const { status } = usePermissions();
  const tabs = useVisibleTabs();
  if (status === 'idle' || status === 'loading') return <SkeletonText lines={4} label="Đang tải quyền…" />;
  return tabs.length > 0 ? <Navigate to={tabs[0].to} replace /> : <ForbiddenPage />;
}
