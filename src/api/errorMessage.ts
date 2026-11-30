import { ApiError } from './apiClient';

/** Thông báo riêng theo mã lỗi nghiệp vụ (ApiError.code, từ problem+json của gateway). */
const CODE_MESSAGES: Record<string, string> = {
  LAST_ADMIN_PROTECTED: 'Không thể gỡ hoặc đổi vai trò của quản trị viên cuối cùng.',
  ROLE_IN_USE: 'Vai trò đang được gán cho người dùng, hãy chuyển họ sang vai trò khác trước.',
  ROLE_CONFLICT: 'Mã vai trò đã tồn tại.',
  SYSTEM_ROLE_PROTECTED: 'Vai trò hệ thống không thể chỉnh sửa hoặc xoá.',
  DEFAULT_ROLE_PROTECTED: 'Vai trò mặc định không thể xoá.',
  USER_NOT_FOUND: 'Không tìm thấy người dùng.',
  ROLE_NOT_FOUND: 'Không tìm thấy vai trò.',
  PERMISSION_NOT_FOUND: 'Không tìm thấy quyền.',
  INVALID_ROLE: 'Vai trò không hợp lệ.',
  INVALID_PERMISSION: 'Quyền không hợp lệ.',
};

/** Thông báo tiếng Việt cho lỗi API; không lộ chi tiết nội bộ. */
export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Có lỗi xảy ra.';
  if (error.retryable) return 'Lỗi tạm thời, vui lòng thử lại.';
  if (error.code && CODE_MESSAGES[error.code]) return CODE_MESSAGES[error.code];
  switch (error.status) {
    case 400:
      return 'Dữ liệu không hợp lệ.';
    case 403:
      return 'Bạn không có quyền thực hiện thao tác này.';
    case 404:
      return 'Không tìm thấy dữ liệu.';
    case 409:
      return 'Dữ liệu đã tồn tại hoặc đang được sử dụng.';
    default:
      return 'Có lỗi xảy ra.';
  }
}
