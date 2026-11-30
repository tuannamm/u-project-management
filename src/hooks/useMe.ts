import { useAuth } from '../auth/AuthProvider';

/** userId của người đang đăng nhập (claim `sub`), dùng để so sánh với assignee/owner. */
export const useMeId = (): string | undefined => useAuth().user?.id;
