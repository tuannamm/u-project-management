import { Navigate, Route, useParams } from 'react-router-dom';
import { RequirePermission } from '../../permissions/RequirePermission';
import { CreateUserPage } from './CreateUserPage';
import { RoleDetailPage } from './RoleDetailPage';
import { RolesPage } from './RolesPage';
import { UserDetailPage } from './UserDetailPage';
import { UserManagementIndex, UserManagementPage } from './UserManagementPage';
import { UsersPage } from './UsersPage';

function LegacyUserRedirect() {
  const { id = '' } = useParams();
  return <Navigate to={`/user-management/users/${encodeURIComponent(id)}`} replace />;
}

/**
 * Route của module (UI1). Là phần tử Route để App nhúng thẳng vào <Routes>
 * (đã bọc ProtectedRoute ở App); test cũng dùng lại đúng cây route này.
 */
export const userManagementRoutes = (
  <>
    <Route path="/user-management" element={<UserManagementPage />}>
      <Route index element={<UserManagementIndex />} />
      <Route path="users" element={<RequirePermission permission="users:read"><UsersPage /></RequirePermission>} />
      <Route path="users/new" element={<RequirePermission permission="users:write"><CreateUserPage /></RequirePermission>} />
      <Route path="users/:id" element={<RequirePermission permission="users:read"><UserDetailPage /></RequirePermission>} />
      <Route path="roles" element={<RequirePermission permission="roles:read"><RolesPage /></RequirePermission>} />
      <Route path="roles/:key" element={<RequirePermission permission="roles:read"><RoleDetailPage /></RequirePermission>} />
    </Route>
    {/* Route cũ → route mới. Trang Quyền hạn đã bỏ (UI3): catalog nằm trong chi tiết role. */}
    <Route path="/users" element={<Navigate to="/user-management/users" replace />} />
    <Route path="/users/new" element={<Navigate to="/user-management/users/new" replace />} />
    <Route path="/users/:id" element={<LegacyUserRedirect />} />
    <Route path="/roles" element={<Navigate to="/user-management/roles" replace />} />
    <Route path="/permissions" element={<Navigate to="/user-management/roles" replace />} />
  </>
);
