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
  ])('maps code %s', (code, status, text) => {
    expect(errorMessage(new ApiError({ status, code }))).toBe(text);
  });

  it.each([
    [409, 'Dữ liệu đã tồn tại hoặc đang được sử dụng.'],
    [403, 'Bạn không có quyền thực hiện thao tác này.'],
    [503, 'Lỗi tạm thời, vui lòng thử lại.'],
  ])('falls back to status %i when the code is unknown', (status, text) => {
    expect(errorMessage(new ApiError({ status, code: 'SOMETHING_ELSE' }))).toBe(text);
  });
});
