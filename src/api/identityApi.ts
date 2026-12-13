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

export type ProfilePatch = Partial<
  Pick<UserProfile, 'avatarUrl' | 'phoneNumber' | 'timezone' | 'locale'> & Pick<UserAccount, 'firstName' | 'lastName'>
>;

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
  enabled?: boolean;
}

const enc = encodeURIComponent;

/** Bọc các endpoint quản lý user của gateway (xem specs/identity/openapi.yml). Role/permission: authorizationApi. */
export function identityApi(api: ApiClient) {
  return {
    getMe: () => api.get<UserDetail>('/me'),
    updateMyProfile: (patch: ProfilePatch) => api.patch<UserProfile>('/me', patch),
    listUsers({ offset, limit, search, enabled }: ListUsersParams) {
      const query = new URLSearchParams({ offset: String(offset), limit: String(limit) });
      if (search) query.set('search', search);
      if (enabled !== undefined) query.set('enabled', String(enabled));
      return api.get<UserPage>(`/users?${query}`);
    },
    getUser: (id: string) => api.get<UserAccount>(`/users/${enc(id)}`),
    createUser: (input: CreateUserInput) => api.post<UserAccount & { temporaryPassword: string }>('/users', input),
    updateUser: (id: string, patch: UpdateUserInput) => api.patch<UserAccount>(`/users/${enc(id)}`, patch),
    setEnabled: (id: string, enabled: boolean) => api.patch<null>(`/users/${enc(id)}/status`, { enabled }),
    resetPassword: (id: string) => api.post<{ userId: string; temporaryPassword: string; sessionsRevoked: boolean }>(`/users/${enc(id)}/password-reset`),
  };
}
