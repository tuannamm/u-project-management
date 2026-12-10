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
    ['ACCOUNT_DISABLED_SESSION_FAILED', 502, 'Đã khóa tài khoản nhưng chưa đăng xuất được các phiên đang mở.'],
    ['OPERATION_UNCERTAIN', 502, 'Chưa rõ thao tác đã hoàn tất hay chưa. Hãy tải lại và kiểm tra trước khi thử lại.'],
    ['DEPENDENCY_UNAVAILABLE', 503, 'Dịch vụ liên quan tạm thời không khả dụng, vui lòng thử lại.'],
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
