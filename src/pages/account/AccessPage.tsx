import { Alert, Badge, Button, Card, CardBody, CardHeader, EmptyState, IconUser, SkeletonText } from '../../components/kit';
import { LinkButton } from '../../components/resource/LinkButton';
import { usePermissions } from '../../permissions/PermissionsProvider';
import './account.css';

const T = {
  title: 'Quyền của tôi',
  intro: 'Vai trò và những việc tài khoản của bạn được phép làm.',
  editProfile: 'Thông tin cá nhân',
  loading: 'Đang tải quyền…',
  loadError: 'Không tải được quyền',
  retry: 'Thử lại',
  role: 'Vai trò',
  noRole: 'Chưa được gán vai trò',
  count: (n: number) => `${n} quyền`,
  emptyTitle: 'Chưa có quyền bổ sung',
  emptyText: 'Bạn vẫn dùng được các chức năng chung. Hãy liên hệ quản trị viên nếu cần thêm quyền.',
  other: 'Khác',
};

/** [khu vực, [khoá quyền, tên, mô tả]] theo catalog của w-authorization. */
const AREAS: Array<[string, Array<[string, string, string]>]> = [
  ['Dự án', [
    ['projects:create', 'Tạo dự án', 'Tạo dự án mới.'],
    ['projects:read-all', 'Xem mọi dự án', 'Xem dự án, thành viên, công việc và giờ công của tất cả dự án.'],
    ['projects:manage-all', 'Quản lý mọi dự án', 'Sửa, lưu trữ, khôi phục, đổi quản lý, thành viên và công việc.'],
    ['projects:delete', 'Xoá dự án', 'Xoá dự án đã lưu trữ.'],
    ['types:manage', 'Quản lý loại', 'Tạo, sửa, ngừng dùng loại dự án và loại công việc.'],
  ]],
  ['Chấm công và phê duyệt', [
    ['timesheets:read-all', 'Xem mọi bảng công', 'Xem bảng chấm công của tất cả mọi người.'],
    ['approvals:decide', 'Quyết định phê duyệt', 'Duyệt hoặc từ chối các yêu cầu phê duyệt.'],
    ['approvals:read-all', 'Xem mọi yêu cầu duyệt', 'Xem toàn bộ yêu cầu phê duyệt trong hệ thống.'],
  ]],
  ['Người dùng và phân quyền', [
    ['users:read', 'Xem người dùng', 'Xem danh sách và chi tiết tài khoản.'],
    ['users:write', 'Quản lý người dùng', 'Tạo, sửa, vô hiệu hoá và kích hoạt tài khoản.'],
    ['roles:read', 'Xem vai trò', 'Xem vai trò và vai trò của từng người.'],
    ['roles:write', 'Quản lý vai trò', 'Tạo, sửa, xoá vai trò và quyền của vai trò.'],
    ['roles:assign', 'Gán vai trò', 'Đổi vai trò của người dùng.'],
    ['permissions:read', 'Xem danh mục quyền', 'Xem tất cả quyền hệ thống hỗ trợ.'],
  ]],
  ['Nhật ký hoạt động', [
    ['activities:read', 'Xem hoạt động', 'Xem các hoạt động đã được gắn nhãn.'],
    ['activities:read-all', 'Xem toàn bộ hoạt động', 'Xem mọi hoạt động, kể cả sự kiện chưa gắn nhãn.'],
  ]],
];

export function AccessPage() {
  const { status, role, permissions, refresh } = usePermissions();
  const known = new Set(AREAS.flatMap(([, rows]) => rows.map(([key]) => key)));
  // Quyền mới chưa có nhãn vẫn hiện (bằng khoá) thay vì biến mất.
  const unknown = [...permissions].filter((key) => !known.has(key)).sort();
  const areas = [...AREAS, [T.other, unknown.map((key): [string, string, string] => [key, key, ''])] as (typeof AREAS)[number]]
    .map(([area, rows]) => [area, rows.filter(([key]) => permissions.has(key))] as const)
    .filter(([, rows]) => rows.length > 0);

  return (
    <div className="pm-page acc-page">
      <div className="pm-page-head">
        <div>
          <h1>{T.title}</h1>
          <p className="hint">{T.intro}</p>
        </div>
        <LinkButton to="/me/profile" variant="secondary">{T.editProfile}</LinkButton>
      </div>

      {(status === 'idle' || status === 'loading') && <SkeletonText lines={5} label={T.loading} />}
      {status === 'error' && (
        <Alert tone="err" title={T.loadError} action={<Button variant="secondary" size="sm" onClick={refresh}>{T.retry}</Button>} />
      )}
      {status === 'ready' && (
        <>
          <Card>
            <CardBody className="acc-role">
              <span className="hint">{T.role}</span>
              <strong>{role?.name ?? T.noRole}</strong>
              <Badge tone="neutral">{T.count(permissions.size)}</Badge>
            </CardBody>
          </Card>
          {areas.length === 0 ? (
            <Card>
              <EmptyState icon={<IconUser />} title={T.emptyTitle}>{T.emptyText}</EmptyState>
            </Card>
          ) : (
            areas.map(([area, rows]) => (
              <Card key={area} aria-label={area}>
                <CardHeader title={area} />
                <ul className="acc-list">
                  {rows.map(([key, name, description]) => (
                    <li key={key}>
                      <strong>{name}</strong>
                      {description && <span className="hint">{description}</span>}
                    </li>
                  ))}
                </ul>
              </Card>
            ))
          )}
        </>
      )}
    </div>
  );
}
