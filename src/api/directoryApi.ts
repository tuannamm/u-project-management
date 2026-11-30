import type { ApiClient } from './apiClient';

export interface DirectoryUser {
  userId: string;
  username: string;
  /** "Họ tên" đã ghép sẵn; không có thì là username. */
  displayName: string;
}

export interface DirectoryPage {
  items: DirectoryUser[];
  total: number;
  page: number;
  limit: number;
}

/** Số id tối đa mỗi lần tra (giới hạn của GET /directory/users?ids=). */
export const DIRECTORY_IDS_LIMIT = 100;

/** Danh bạ người dùng cho mọi tài khoản đã đăng nhập (chỉ user đang bật). Xem CONTRACT mục 4. */
export function directoryApi(api: ApiClient) {
  return {
    search(search: string, page = 1, limit = 10) {
      const query = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (search) query.set('search', search);
      return api.get<DirectoryPage>(`/directory/users?${query}`);
    },
    /** Tra đúng các id này (không phân trang); id không tìm thấy bị bỏ qua. */
    async byIds(ids: string[]): Promise<DirectoryUser[]> {
      const unique = [...new Set(ids)];
      const found: DirectoryUser[] = [];
      for (let i = 0; i < unique.length; i += DIRECTORY_IDS_LIMIT) {
        const query = new URLSearchParams();
        unique.slice(i, i + DIRECTORY_IDS_LIMIT).forEach((id) => query.append('ids', id));
        found.push(...(await api.get<DirectoryPage>(`/directory/users?${query}`)).items);
      }
      return found;
    },
  };
}
