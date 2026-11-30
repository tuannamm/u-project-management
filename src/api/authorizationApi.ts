import type { ApiClient } from './apiClient';

export type RoleKind = 'system' | 'default' | 'custom';

export interface Role {
  key: string;
  name: string;
  description?: string;
  kind: RoleKind;
  /** `admin` (kind system) trả mảng rỗng: quyền thực tế là toàn bộ catalog. */
  permissionKeys: string[];
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Permission {
  key: string;
  description?: string;
}

export interface RoleRef {
  key: string;
  name: string;
}

export interface UserRole {
  userId: string;
  role: RoleRef;
}

export interface Access extends UserRole {
  permissions: string[];
}

export interface RoleUser {
  userId: string;
  assignedAt: string;
  assignedBy: string;
}

export interface RoleUserPage {
  items: RoleUser[];
  total: number;
  page: number;
  limit: number;
}

export interface CreateRoleInput {
  key: string;
  name: string;
  description?: string;
}

export type UpdateRoleInput = Partial<Pick<CreateRoleInput, 'name' | 'description'>>;

const enc = encodeURIComponent;

/** Bọc các endpoint role/permission/gán role của gateway (xem apps/api-gateway/specs/identity/openapi.yml). */
export function authorizationApi(api: ApiClient) {
  return {
    listRoles: () => api.get<{ items: Role[] }>('/roles'),
    getRole: (key: string) => api.get<Role>(`/roles/${enc(key)}`),
    createRole: (input: CreateRoleInput) => api.post<Role>('/roles', input),
    updateRole: (key: string, patch: UpdateRoleInput) => api.patch<Role>(`/roles/${enc(key)}`, patch),
    deleteRole: (key: string) => api.delete<null>(`/roles/${enc(key)}`),
    listRoleUsers: (key: string, page: number, limit: number) =>
      api.get<RoleUserPage>(`/roles/${enc(key)}/users?page=${page}&limit=${limit}`),
    addPermissions: (key: string, permissionKeys: string[]) =>
      api.post<Role>(`/roles/${enc(key)}/permissions`, { permissionKeys }),
    removePermissions: (key: string, permissionKeys: string[]) =>
      api.post<Role>(`/roles/${enc(key)}/permissions/remove`, { permissionKeys }),
    listPermissions: () => api.get<{ items: Permission[] }>('/permissions'),
    getUserRole: (id: string) => api.get<UserRole>(`/users/${enc(id)}/role`),
    assignRole: (id: string, roleKey: string) => api.put<UserRole>(`/users/${enc(id)}/role`, { roleKey }),
    getUserAccess: (id: string) => api.get<Access>(`/users/${enc(id)}/access`),
    getMyAccess: () => api.get<Access>('/me/access'),
  };
}

/** Nhóm permission theo resource (phần trước dấu `:`), sắp xếp ổn định. */
export function groupPermissions(permissions: Permission[]): Array<{ resource: string; items: Permission[] }> {
  const groups = new Map<string, Permission[]>();
  for (const permission of permissions) {
    const resource = permission.key.split(':')[0];
    groups.set(resource, [...(groups.get(resource) ?? []), permission]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([resource, items]) => ({ resource, items: [...items].sort((a, b) => a.key.localeCompare(b.key)) }));
}

/** Phần thêm/bớt giữa permission đã lưu và đang chọn (UI2). */
export function diffPermissions(saved: string[], selected: ReadonlySet<string>) {
  const before = new Set(saved);
  return {
    toAdd: [...selected].filter((key) => !before.has(key)).sort(),
    toRemove: saved.filter((key) => !selected.has(key)).sort(),
  };
}
