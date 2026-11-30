import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Tabs, type TabItem } from '../../components/kit/Tabs';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { ForbiddenPage } from '../ForbiddenPage';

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

/** Khung của module "Quản lý người dùng": tiêu đề + tabs + nội dung của route con. */
export function UserManagementPage() {
  const { status } = usePermissions();
  const tabs = useVisibleTabs();
  const { pathname } = useLocation();

  if (status === 'idle' || status === 'loading') return <p role="status">Đang tải quyền…</p>;
  if (status === 'error') return <p role="alert">Không tải được quyền. Vui lòng thử lại.</p>;
  if (tabs.length === 0) return <ForbiddenPage />;

  return (
    <section className="card">
      <p className="eyebrow">QUẢN TRỊ TRUY CẬP</p>
      <h1>Quản lý người dùng</h1>
      <p className="hint">Quản lý tài khoản, vai trò và quyền hạn.</p>
      <Tabs items={tabs} label="Quản lý người dùng" activePath={pathname}>
        <Outlet />
      </Tabs>
    </section>
  );
}

/** `/user-management` → tab đầu tiên mà người dùng được phép xem. */
export function UserManagementIndex() {
  const { status } = usePermissions();
  const tabs = useVisibleTabs();
  if (status === 'idle' || status === 'loading') return <p role="status">Đang tải quyền…</p>;
  return tabs.length > 0 ? <Navigate to={tabs[0].to} replace /> : <ForbiddenPage />;
}
