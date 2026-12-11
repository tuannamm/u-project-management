import { ApiError } from './apiClient';
import { errorMessage } from './errorMessage';

describe('errorMessage', () => {
  it.each([
    ['LAST_ADMIN_PROTECTED', 409, 'Không thể gỡ hoặc đổi vai trò của quản trị viên cuối cùng.'],
    ['ROLE_IN_USE', 409, 'Vai trò đang được gán cho người dùng, hãy chuyển họ sang vai trò khác trước.'],
    ['ROLE_CONFLICT', 409, 'Mã vai trò đã tồn tại.'],
    ['SYSTEM_ROLE_PROTECTED', 409, 'Vai trò hệ thống không thể chỉnh sửa hoặc xoá.'],
    ['DEFAULT_ROLE_PROTECTED', 409, 'Vai trò mặc định không thể xoá.'],
    ['USER_NOT_FOUND', 404, 'Không tìm thấy người dùng.'],
    ['ACCOUNT_CONFLICT', 409, 'Tên đăng nhập hoặc email đã được sử dụng.'],
    ['ACCOUNT_CREATED_PASSWORD_FAILED', 502, 'Đã tạo người dùng nhưng chưa đặt được mật khẩu ban đầu. Đừng tạo lại, hãy gửi email đặt lại mật khẩu.'],
    ['ACCOUNT_DISABLED_SESSION_FAILED', 502, 'Đã vô hiệu hoá tài khoản nhưng chưa đăng xuất được các phiên đang mở.'],
    ['OPERATION_UNCERTAIN', 502, 'Chưa rõ thao tác đã hoàn tất hay chưa. Hãy tải lại và kiểm tra trước khi thử lại.'],
    ['DEPENDENCY_UNAVAILABLE', 503, 'Dịch vụ liên quan tạm thời không khả dụng, vui lòng thử lại.'],
    ['PROJECT_NOT_READY', 409, 'Dự án chưa đủ điều kiện để nộp duyệt.'],
    ['PROJECT_LOCKED', 409, 'Dự án đang chờ duyệt hoặc đã hoàn tất nên không thể chỉnh sửa.'],
    ['PROJECT_NOT_SUBMITTED', 409, 'Dự án hiện không ở trạng thái chờ duyệt.'],
    ['PROJECT_COMPLETED', 409, 'Dự án đã hoàn tất và chỉ đọc vĩnh viễn nên không thể thay đổi hoặc xóa.'],
    ['PROJECT_ARCHIVED', 409, 'Dự án đã được lưu trữ nên không thể thay đổi. Hãy khôi phục dự án trước.'],
    ['SENIOR_MANAGER_NOT_ALLOWED', 409, 'Quản lý cấp cao không thể trở thành quản lý hoặc thành viên dự án, cũng không thể nộp dự án.'],
    ['BUDGET_RESERVED', 409, 'Ngân sách dự án đang được giữ chỗ để phê duyệt nên tạm thời không thể chỉnh sửa bản ghi.'],
    ['NOT_PROJECT_MANAGER', 403, 'Chỉ quản lý dự án mới có thể nộp dự án.'],
    ['REVIEWER_IS_PARTICIPANT', 403, 'Thành viên hoặc quản lý dự án không thể tự xem xét dự án của mình.'],
  ])('maps code %s', (code, status, text) => {
    expect(errorMessage(new ApiError({ status, code }))).toBe(text);
  });

  it.each([
    [409, 'Dữ liệu đã tồn tại hoặc đang được sử dụng.'],
    [403, 'Bạn không có quyền thực hiện thao tác này.'],
    [503, 'Lỗi tạm thời, vui lòng thử lại.'],
    [502, 'Lỗi tạm thời, vui lòng thử lại.'],
  ])('falls back to status %i when the code is unknown', (status, text) => {
    expect(errorMessage(new ApiError({ status, code: 'SOMETHING_ELSE' }))).toBe(text);
  });
});
