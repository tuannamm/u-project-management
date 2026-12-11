/** Chữ cho thao tác kích hoạt/vô hiệu hoá, dùng chung ở danh sách và chi tiết người dùng. */
export const STATUS_TEXT = {
  filterLabel: 'Lọc theo trạng thái',
  filters: [
    { value: 'all', label: 'Tất cả trạng thái' },
    { value: 'enabled', label: 'Đang hoạt động' },
    { value: 'disabled', label: 'Đã vô hiệu hoá' },
  ],
  active: 'Đang hoạt động',
  inactive: 'Đã vô hiệu hoá',
  actions: 'Thao tác',
  rowMenu: (username: string) => `Thao tác cho ${username}`,
  disable: 'Vô hiệu hoá',
  enable: 'Kích hoạt',
  self: 'Không thể tự thao tác trên tài khoản của mình',
  disableTitle: (username: string) => `Vô hiệu hoá tài khoản ${username}?`,
  enableTitle: (username: string) => `Kích hoạt tài khoản ${username}?`,
  disableText: 'Người dùng sẽ không đăng nhập được và các phiên đang mở bị kết thúc.',
  enableText: 'Người dùng sẽ đăng nhập lại được.',
  disabledDone: 'Đã vô hiệu hoá tài khoản.',
  enabledDone: 'Đã kích hoạt tài khoản.',
};
