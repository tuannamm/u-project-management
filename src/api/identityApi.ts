import type { ApiClient } from './apiClient';

export interface UserAccount {
  userId: string;
  username: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  enabled: boolean;
  emailVerified: boolean;
}

export interface UserProfile {
  userId: string;
  avatarUrl?: string;
  phoneNumber?: string;
  timezone?: string;
  locale?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserDetail extends UserAccount {
  profile: UserProfile | null;
}

export interface UserPage {
  items: UserAccount[];
  offset: number;
  limit: number;
}

export interface CreateUserInput {
  username: string;
  email: string;
  firstName?: string;
  lastName?: string;
}

export type UpdateUserInput = Partial<Pick<CreateUserInput, 'email' | 'firstName' | 'lastName'>>;

export interface ListUsersParams {
  offset: number;
  limit: number;
  search?: string;
}

const enc = encodeURIComponent;

/** Bọc các endpoint quản lý user của gateway (xem specs/identity/openapi.yml). Role/permission: authorizationApi. */
export function identityApi(api: ApiClient) {
  return {
    getMe: () => api.get<UserDetail>('/me'),
    listUsers({ offset, limit, search }: ListUsersParams) {
      const query = new URLSearchParams({ offset: String(offset), limit: String(limit) });
      if (search) query.set('search', search);
      return api.get<UserPage>(`/users?${query}`);
    },
    getUser: (id: string) => api.get<UserAccount>(`/users/${enc(id)}`),
    createUser: (input: CreateUserInput) => api.post<UserAccount>('/users', input),
    updateUser: (id: string, patch: UpdateUserInput) => api.patch<UserAccount>(`/users/${enc(id)}`, patch),
    setEnabled: (id: string, enabled: boolean) => api.patch<UserAccount>(`/users/${enc(id)}/status`, { enabled }),
    sendPasswordReset: (id: string) => api.post<null>(`/users/${enc(id)}/password-reset-email`),
  };
}
