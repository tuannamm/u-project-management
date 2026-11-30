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
  // w-resource-management (CONTRACT mục 6)
  PROJECT_NOT_FOUND: 'Không tìm thấy dự án hoặc bạn không có quyền xem.',
  MEMBER_NOT_FOUND: 'Người này không phải thành viên của dự án.',
  TASK_NOT_FOUND: 'Không tìm thấy công việc.',
  TIME_ENTRY_NOT_FOUND: 'Không tìm thấy bản ghi chấm công.',
  TIMESHEET_NOT_FOUND: 'Không tìm thấy bảng chấm công.',
  PROJECT_KEY_CONFLICT: 'Mã dự án đã được sử dụng.',
  PROJECT_ARCHIVED: 'Dự án đã được lưu trữ nên không thể thay đổi. Hãy khôi phục dự án trước.',
  PROJECT_NOT_ARCHIVED: 'Chỉ thực hiện được với dự án đã lưu trữ.',
  MEMBER_EXISTS: 'Người này đã tham gia dự án.',
  MEMBER_HAS_TASKS: 'Thành viên còn công việc chưa hoàn thành, hãy chọn người nhận thay.',
  MANAGER_NOT_REMOVABLE: 'Không thể gỡ quản lý dự án. Hãy đổi quản lý trước.',
  INVALID_TRANSITION: 'Không thể chuyển sang trạng thái này.',
  DAILY_LIMIT_EXCEEDED: 'Tổng thời gian trong một ngày không được vượt quá 24 giờ.',
  TIMESHEET_LOCKED: 'Tuần này đã được gửi hoặc duyệt nên không thể sửa. Hãy nhờ người duyệt mở lại.',
  IDEMPOTENCY_KEY_USED: 'Yêu cầu trước đó đã được xử lý và bản tạo ra đã bị xóa. Hãy bấm tạo lại.',
  CONCURRENT_UPDATE: 'Dữ liệu vừa được người khác thay đổi. Hãy tải lại rồi thử lại.',
  VALIDATION_ERROR: 'Dữ liệu không hợp lệ, vui lòng kiểm tra lại các trường.',
  INVALID_ASSIGNEE: 'Người được giao phải là thành viên của dự án.',
  INVALID_REASSIGNEE: 'Người nhận thay phải là thành viên khác của dự án.',
  TASK_PROJECT_MISMATCH: 'Công việc không thuộc dự án đã chọn.',
  INVALID_WEEK: 'Tuần không hợp lệ (phải bắt đầu vào thứ Hai).',
  FUTURE_WORK_DATE: 'Không thể chấm công cho ngày trong tương lai.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  SELF_APPROVAL_FORBIDDEN: 'Bạn không thể duyệt bảng chấm công của chính mình.',
  UNAUTHENTICATED: 'Phiên đăng nhập không hợp lệ, vui lòng đăng nhập lại.',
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
