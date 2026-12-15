import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Routes } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { navEntries } from '../../components/resource/MainNav';
import { fakeApi, renderWithAccess } from '../../testUtils';
import en from '../../i18n/dlq/en.json';
import vi from '../../i18n/dlq/vi.json';
import accountEn from '../../i18n/account/en.json';
import accountVi from '../../i18n/account/vi.json';
import i18n from '../../i18n';
import { dlqRoutes } from './routes';

const row = { id: '1', dlq: 'orders.dlq', sourceQueue: 'orders', type: 'event', messageId: 'msg', status: 'parked', deathReason: 'error', lastError: null, deathCount: 1, redriveCount: 0, autoRedriveCount: 1, nextAutoRedriveAt: '2026-01-01T01:00:00Z', parkedAt: '2026-01-01T00:00:00Z' };
function setup(permissions: string[], extra: Parameters<typeof fakeApi>[0] = {}) {
  const fake = fakeApi({ 'GET /admin/dlq/summary': () => [{ dlq: 'orders.dlq', sourceQueue: 'orders', parked: 1, exhausted: 2, redriving: 0, oldestParkedAt: row.parkedAt }], 'GET /admin/dlq/messages*': () => ({ items: [row], nextCursor: null }), ...extra });
  const view = render(renderWithAccess(<Routes>{dlqRoutes}</Routes>, { permissions, api: fake.api, path: '/dead-letters' }).element);
  return { ...fake, ...view };
}
test('translations have matching keys', () => expect(Object.keys(en).sort()).toEqual(Object.keys(vi).sort()));
test('dead-letter permission has both name and description in each language', () => {
  for (const catalog of [accountEn, accountVi]) {
    expect(catalog['access.perm.dlq_manage.name']).toBeTruthy();
    expect(catalog['access.perm.dlq_manage.desc']).toBeTruthy();
  }
});
test('menu and route require permission', () => {
  expect(navEntries(() => false).some(e => e.to === '/dead-letters')).toBe(false);
  expect(navEntries(p => p === 'dlq:manage').some(e => e.to === '/dead-letters')).toBe(true);
  const fake = setup([]);
  expect(fake.calls).toHaveLength(0);
});
test('filters and displays details', async () => {
  const fake = setup(['dlq:manage'], { 'GET /admin/dlq/messages/1': () => ({ ...row, payload: { a: 1 }, headers: { x: 2 }, history: [] }) });
  userEvent.click(await screen.findByText('msg'));
  expect(await screen.findByText(/"a": 1/)).toBeInTheDocument();
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Đóng' }));
  userEvent.type(screen.getByLabelText('Hàng đợi'), 'orders');
  userEvent.click(screen.getByRole('button', { name: 'Áp dụng bộ lọc' }));
  await waitFor(() => expect(fake.calls.some(c => c.route.includes('dlq=orders'))).toBe(true));
});
test('ignores a load-more response from a previous filter', async () => {
  type Page = { items: typeof row[]; nextCursor: string | null };
  let resolveOld!: (page: Page) => void;
  let resolveNew!: (page: Page) => void;
  const oldPage = new Promise<Page>(resolve => { resolveOld = resolve; });
  const newPage = new Promise<Page>(resolve => { resolveNew = resolve; });
  let requests = 0;
  const fake = setup(['dlq:manage'], {
    'GET /admin/dlq/messages*': () => {
      requests++;
      if (requests === 1) return { items: [row], nextCursor: 'old-cursor' };
      if (requests === 2) return oldPage;
      if (requests === 3) return newPage;
      return { items: [], nextCursor: null };
    },
  });
  userEvent.click(await screen.findByLabelText('Chọn thông điệp 1'));
  userEvent.click(screen.getByRole('button', { name: 'Tải thêm' }));
  userEvent.type(screen.getByLabelText('Hàng đợi'), 'new');
  userEvent.click(screen.getByRole('button', { name: 'Áp dụng bộ lọc' }));
  expect(screen.getByLabelText('Chọn thông điệp 1')).not.toBeChecked();
  await act(async () => { resolveNew({ items: [{ ...row, id: 'new', messageId: 'new-message' }], nextCursor: 'new-cursor' }); });
  expect(screen.getByText('new-message')).toBeInTheDocument();
  await act(async () => { resolveOld({ items: [{ ...row, id: 'old', messageId: 'old-message' }], nextCursor: 'stale-cursor' }); });
  expect(screen.queryByText('old-message')).not.toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Tải thêm' }));
  await waitFor(() => expect(fake.calls.some(call => call.route.includes('cursor=new-cursor'))).toBe(true));
  expect(fake.calls.some(call => call.route.includes('cursor=stale-cursor'))).toBe(false);
});
test('shows automatic retry details and allows actions only for parked and exhausted messages', async () => {
  const exhausted = { ...row, id: '2', messageId: 'exhausted-msg', status: 'exhausted', autoRedriveCount: 3, nextAutoRedriveAt: null };
  const resolved = { ...row, id: '3', messageId: 'resolved-msg', status: 'redriven', nextAutoRedriveAt: null };
  const fake = setup(['dlq:manage'], {
    'GET /admin/dlq/messages*': () => ({ items: [row, exhausted, resolved], nextCursor: null }),
    'GET /admin/dlq/messages/2': () => ({ ...exhausted, history: [{ action: 'redrive', actorId: 'system:auto-redrive', actorName: 'System', at: row.parkedAt }] }),
  });
  await screen.findByText('exhausted-msg');
  const [, parkedRow, exhaustedRow, resolvedRow] = screen.getAllByRole('row');
  expect(screen.getByText('Hết lượt: 2')).toBeInTheDocument();
  expect(within(exhaustedRow).getByText('Hết lượt')).toBeInTheDocument();
  expect(within(exhaustedRow).getByText(/Số lần tự động: 3/)).toHaveTextContent('Không có lịch đẩy lại tự động');
  expect(within(exhaustedRow).getByRole('button', { name: 'Đẩy lại' })).toBeEnabled();
  expect(within(exhaustedRow).getByRole('button', { name: 'Bỏ' })).toBeEnabled();
  expect(within(parkedRow).getByText(/Số lần tự động: 1/)).toHaveTextContent('Lần tiếp theo:');
  expect(within(resolvedRow).getByRole('button', { name: 'Đẩy lại' })).toBeDisabled();
  expect(within(resolvedRow).getByRole('checkbox')).toBeDisabled();
  userEvent.click(screen.getByLabelText('Chọn tất cả thông điệp đang hiển thị'));
  expect(within(parkedRow).getByRole('checkbox')).toBeChecked();
  expect(within(exhaustedRow).getByRole('checkbox')).toBeChecked();
  userEvent.click(screen.getByText('exhausted-msg'));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText(/Số lần tự động: 3/)).toBeInTheDocument();
  expect(within(dialog).getByText(/Tự động/)).toBeInTheDocument();
  await act(async () => { await i18n.changeLanguage('en'); });
  expect(within(dialog).getByRole('listitem')).toHaveTextContent('Automatic');
  await act(async () => { await i18n.changeLanguage('vi'); });
  userEvent.click(within(dialog).getByRole('button', { name: 'Đóng' }));
  userEvent.selectOptions(screen.getByLabelText('Trạng thái'), 'exhausted');
  userEvent.click(screen.getByRole('button', { name: 'Áp dụng bộ lọc' }));
  await waitFor(() => expect(fake.calls.some(c => c.route.includes('status=exhausted'))).toBe(true));
});
test('confirms selected action and reports invalid status', async () => {
  setup(['dlq:manage'], { 'POST /admin/dlq/messages/redrive': () => ({ results: [{ id: '1', status: 'error', error: 'INVALID_STATUS' }] }) });
  userEvent.click(await screen.findByLabelText('Chọn thông điệp 1'));
  userEvent.click(screen.getByRole('button', { name: 'Đẩy lại mục đã chọn' }));
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xác nhận' }));
  expect(await screen.findByText(/Trạng thái không hợp lệ/)).toBeInTheDocument();
});
test('shows forbidden API errors', async () => {
  setup(['dlq:manage'], { 'GET /admin/dlq/summary': () => { throw new ApiError({ status: 403 }); } });
  expect(await screen.findByRole('alert')).toHaveTextContent('Bạn không có quyền');
});

test.each(['redrive', 'discard'])('shows payload-not-ready for a %s result', async action => {
  setup(['dlq:manage'], { [`POST /admin/dlq/messages/${action}`]: () => ({ results: [{ id: '1', status: 'failed', error: { statusCode: 409, code: 'PAYLOAD_NOT_READY' } }] }) });
  userEvent.click(await screen.findByRole('button', { name: action === 'redrive' ? 'Đẩy lại' : 'Bỏ' }));
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xác nhận' }));
  expect(await screen.findByText(/Nội dung vẫn đang được lưu/)).toHaveTextContent('Vui lòng thử lại');
});

test.each([
  ['PAYLOAD_NOT_READY', 'Nội dung vẫn đang được lưu'],
  ['INVALID_STATUS', 'Trạng thái không hợp lệ'],
  ['OTHER_CONFLICT', 'Yêu cầu thất bại'],
])('shows the correct message for detail 409 %s', async (code, expected) => {
  setup(['dlq:manage'], { 'GET /admin/dlq/messages/1': () => { throw new ApiError({ status: 409, code }); } });
  userEvent.click(await screen.findByText('msg'));
  expect(await screen.findByRole('alert')).toHaveTextContent(expected);
});

test('shows a generic message for an unknown per-item 409', async () => {
  setup(['dlq:manage'], { 'POST /admin/dlq/messages/redrive': () => ({ results: [{ id: '1', status: 'failed', error: { statusCode: 409, code: 'OTHER_CONFLICT' } }] }) });
  userEvent.click(await screen.findByRole('button', { name: 'Đẩy lại' }));
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xác nhận' }));
  expect(await screen.findByText(/1: Yêu cầu thất bại/)).toBeInTheDocument();
});

test('discards a single message with a note', async () => {
  const fake = setup(['dlq:manage'], { 'POST /admin/dlq/messages/discard': () => ({ results: [{ id: '1', status: 'discarded' }] }) });
  userEvent.click((await screen.findAllByRole('button', { name: 'Bỏ' }))[0]);
  userEvent.type(screen.getByLabelText('Ghi chú (không bắt buộc)'), 'reason');
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xác nhận' }));
  await waitFor(() => expect(fake.calls).toContainEqual({ route: 'POST /admin/dlq/messages/discard', body: { ids: ['1'], note: 'reason' } }));
});
test('confirms the active filters without scanning and shows the matched job count', async () => {
  const fake = setup(['dlq:manage'], { 'POST /admin/dlq/jobs/redrive': () => ({ jobId: 'job1', matched: 17 }) });
  await screen.findByText('msg');
  userEvent.type(screen.getByLabelText('Hàng đợi'), 'orders.dlq');
  userEvent.type(screen.getByLabelText('Hàng đợi nguồn'), 'orders');
  userEvent.type(screen.getByLabelText('Loại'), 'event');
  userEvent.click(screen.getByRole('button', { name: 'Áp dụng bộ lọc' }));
  await waitFor(() => expect(fake.calls.filter(c => c.route.startsWith('GET /admin/dlq/messages?'))).toHaveLength(2));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Đẩy lại theo bộ lọc' })).toBeEnabled());
  const before = fake.calls.length;
  userEvent.click(screen.getByRole('button', { name: 'Đẩy lại theo bộ lọc' }));
  const dialog = await screen.findByRole('dialog');
  expect(fake.calls).toHaveLength(before);
  expect(within(dialog).getByText(/đang chờ và hết lượt/)).toBeInTheDocument();
  expect(within(dialog).getByText('orders.dlq')).toBeInTheDocument();
  expect(within(dialog).getByText('orders')).toBeInTheDocument();
  expect(within(dialog).getByText('event')).toBeInTheDocument();
  expect(within(dialog).getByText(/1 đang chờ và 2 hết lượt/)).toBeInTheDocument();
  userEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận' }));
  await waitFor(() => expect(fake.calls).toContainEqual({ route: 'POST /admin/dlq/jobs/redrive', body: { filter: { dlq: 'orders.dlq', sourceQueue: 'orders', type: 'event' } } }));
  expect(await screen.findByText('Phù hợp: 17')).toBeInTheDocument();
});

test('retries progress with backoff, recovers, and stops after completion', async () => {
  let attempts = 0;
  const fake = setup(['dlq:manage'], {
    'POST /admin/dlq/jobs/redrive': () => ({ jobId: 'job1', matched: 2 }),
    'GET /admin/dlq/jobs/job1': () => { attempts++; if (attempts <= 2) throw new Error('offline'); return { jobId: 'job1', status: 'completed', matched: 2, done: 2, failed: 0, startedAt: row.parkedAt, finishedAt: row.parkedAt }; },
  });
  await screen.findByText('msg');
  jest.useFakeTimers();
  try {
    userEvent.click(screen.getByRole('button', { name: 'Đẩy lại theo bộ lọc' }));
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xác nhận' }));
    await act(async () => { await Promise.resolve(); });
    await act(async () => { jest.advanceTimersByTime(2000); await Promise.resolve(); });
    expect(attempts).toBe(1);
    expect(screen.getByText('Lỗi kết nối, đang thử lại…')).toBeInTheDocument();
    await act(async () => { jest.advanceTimersByTime(3999); await Promise.resolve(); });
    expect(attempts).toBe(1);
    await act(async () => { jest.advanceTimersByTime(1); await Promise.resolve(); });
    expect(attempts).toBe(2);
    await act(async () => { jest.advanceTimersByTime(8000); await Promise.resolve(); });
    expect(attempts).toBe(3);
    expect(screen.queryByText('Lỗi kết nối, đang thử lại…')).not.toBeInTheDocument();
    expect(screen.getByText(/Đã xử lý 2/)).toBeInTheDocument();
    await act(async () => { jest.advanceTimersByTime(20000); await Promise.resolve(); });
    expect(fake.calls.filter(c => c.route === 'GET /admin/dlq/jobs/job1')).toHaveLength(3);
  } finally { jest.useRealTimers(); }
});

test.each(['close', 'unmount'])('stops polling when progress view is %s', async (how) => {
  const fake = setup(['dlq:manage'], { 'POST /admin/dlq/jobs/redrive': () => ({ jobId: 'job1', matched: 2 }) });
  await screen.findByText('msg');
  jest.useFakeTimers();
  try {
    userEvent.click(screen.getByRole('button', { name: 'Đẩy lại theo bộ lọc' }));
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xác nhận' }));
    await act(async () => { await Promise.resolve(); });
    if (how === 'close') userEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    else fake.unmount();
    await act(async () => { jest.advanceTimersByTime(20000); await Promise.resolve(); });
    expect(fake.calls.some(c => c.route === 'GET /admin/dlq/jobs/job1')).toBe(false);
  } finally { jest.useRealTimers(); }
});

describe('date-time range filter', () => {
  const day = (n: number) => `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
  const pick = async (a: number, b: number) => {
    userEvent.click(screen.getByRole('button', { name: /Thời điểm chờ trong khoảng/ }));
    // Kit day cells expose their ISO date only via data-date (aria-labels are locale-long).
    // eslint-disable-next-line testing-library/no-node-access
    for (const n of [a, b]) userEvent.click(document.querySelector(`[data-date="${day(n)}"]`) as HTMLElement);
  };
  const [y, m] = [new Date().getFullYear(), new Date().getMonth()];
  const lastRoute = (fake: ReturnType<typeof setup>) => decodeURIComponent(fake.calls.filter(c => c.route.startsWith('GET /admin/dlq/messages?')).slice(-1)[0].route);

  test('sends local-day boundaries as instants: start of first day, end of last second of last day', async () => {
    const fake = setup(['dlq:manage']);
    await screen.findByText('msg');
    await pick(5, 10);
    userEvent.click(screen.getByRole('button', { name: 'Áp dụng bộ lọc' }));
    await waitFor(() => expect(fake.calls.filter(c => c.route.startsWith('GET /admin/dlq/messages?'))).toHaveLength(2));
    expect(lastRoute(fake)).toContain(`from=${new Date(y, m, 5, 0, 0, 0, 0).toISOString()}`);
    expect(lastRoute(fake)).toContain(`to=${new Date(y, m, 10, 23, 59, 59, 999).toISOString()}`);
  });

  test('keeps the time of day the user typed, and carries both bounds into the bulk confirmation', async () => {
    const fake = setup(['dlq:manage'], { 'POST /admin/dlq/jobs/redrive': () => ({ jobId: 'j', matched: 1 }) });
    await screen.findByText('msg');
    await pick(5, 10);
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '08:30:15' } });
    fireEvent.change(screen.getByLabelText('Giờ kết thúc'), { target: { value: '17:45:00' } });
    userEvent.click(screen.getByRole('button', { name: 'Áp dụng bộ lọc' }));
    const from = new Date(y, m, 5, 8, 30, 15, 0).toISOString();
    const to = new Date(y, m, 10, 17, 45, 0, 999).toISOString();
    await waitFor(() => expect(lastRoute(fake)).toContain(`from=${from}`));
    expect(lastRoute(fake)).toContain(`to=${to}`);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Đẩy lại theo bộ lọc' })).toBeEnabled());
    userEvent.click(screen.getByRole('button', { name: 'Đẩy lại theo bộ lọc' }));
    userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() => expect(fake.calls).toContainEqual({ route: 'POST /admin/dlq/jobs/redrive', body: { filter: { from, to } } }));
  });

  test('rejects a same-day range whose start time is after its end time, without calling the API', async () => {
    const fake = setup(['dlq:manage']);
    await screen.findByText('msg');
    await pick(5, 5);
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '12:00:00' } });
    fireEvent.change(screen.getByLabelText('Giờ kết thúc'), { target: { value: '11:00:00' } });
    userEvent.click(screen.getByRole('button', { name: 'Áp dụng bộ lọc' }));
    expect(await screen.findByText(/không được sau/)).toBeInTheDocument();
    expect(fake.calls.filter(c => c.route.startsWith('GET /admin/dlq/messages?'))).toHaveLength(1);
  });

  test('sends no from/to when no range is chosen, even if times are set', async () => {
    const fake = setup(['dlq:manage']);
    await screen.findByText('msg');
    userEvent.type(screen.getByLabelText('Loại'), 'event');
    userEvent.click(screen.getByRole('button', { name: 'Áp dụng bộ lọc' }));
    await waitFor(() => expect(lastRoute(fake)).toContain('type=event'));
    expect(lastRoute(fake)).not.toMatch(/from=|to=/);
  });
});

describe('one-sided range and mobile filters', () => {
  const ym = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const [y, m] = [new Date().getFullYear(), new Date().getMonth()];
  const pickOne = async (n: number, side: 'Chỉ từ ngày này' | 'Chỉ đến ngày này') => {
    userEvent.click(screen.getByRole('button', { name: /Thời điểm chờ trong khoảng/ }));
    // eslint-disable-next-line testing-library/no-node-access
    userEvent.click(document.querySelector(`[data-date="${ym}-${String(n).padStart(2, '0')}"]`) as HTMLElement);
    userEvent.click(screen.getByRole('button', { name: side }));
  };
  const lastRoute = (fake: ReturnType<typeof setup>) => decodeURIComponent(fake.calls.filter(c => c.route.startsWith('GET /admin/dlq/messages?')).slice(-1)[0].route);
  test.each([
    ['Chỉ từ ngày này', `from=${new Date(y, m, 5, 0, 0, 0, 0).toISOString()}`, 'to='],
    ['Chỉ đến ngày này', `to=${new Date(y, m, 5, 23, 59, 59, 999).toISOString()}`, 'from='],
  ] as const)('%s sends exactly one bound', async (side, expected, absent) => {
    const fake = setup(['dlq:manage']);
    await screen.findByText('msg');
    await pickOne(5, side);
    userEvent.click(screen.getByRole('button', { name: 'Áp dụng bộ lọc' }));
    await waitFor(() => expect(lastRoute(fake)).toContain(expected));
    expect(lastRoute(fake)).not.toContain(absent);
  });
  test('filter toggle reports expanded state and the number of active filters', async () => {
    setup(['dlq:manage']);
    await screen.findByText('msg');
    const toggle = screen.getByRole('button', { name: /^Bộ lọc/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    userEvent.type(screen.getByLabelText('Loại'), 'event');
    userEvent.click(screen.getByRole('button', { name: 'Áp dụng bộ lọc' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Bộ lọc/ })).toHaveTextContent('1 đang dùng'));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });
});
