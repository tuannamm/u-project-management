import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError } from '../../api/apiClient';
import { ToastProvider } from '../../components/kit/Overlays';
import { ExportButton } from '../../components/resource/ExportButton';
import i18n from '../../i18n';
import { exportNotification, ExportDownloads, rememberExport } from '../../realtime/ExportDownloads';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { ExportsPage } from './ExportsPage';

beforeEach(() => { void i18n.changeLanguage('en'); });

test('export sends type, filters, params, format and locale; permission hides it', async () => {
  const fake = fakeApi({ 'POST /exports': () => ({ exportId: 'dx-button' }) });
  const view = render(renderWithAccess(<ExportButton type="project-tasks" params={{ projectId: 'dx-p' }} filters={{ status: 'done' }} permission="tasks:read" />, { api: fake.api, permissions: [] }).element);
  expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument();
  view.rerender(renderWithAccess(<ExportButton type="project-tasks" params={{ projectId: 'dx-p' }} filters={{ status: 'done' }} permission="tasks:read" />, { api: fake.api, permissions: ['tasks:read'] }).element);
  const trigger = screen.getByRole('button', { name: 'Export' });
  expect(trigger).toHaveAttribute('title', 'Export');
  expect(trigger.textContent).toBe('');
  expect(within(trigger).getByText('', { selector: 'svg' })).toBeInTheDocument();
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('menuitem', { name: 'XLSX' }));
  await waitFor(() => expect(fake.calls).toContainEqual({ route: 'POST /exports', body: { type: 'project-tasks', params: { projectId: 'dx-p' }, filters: { status: 'done' }, format: 'xlsx', locale: 'en' } }));
});

test('shows export errors', async () => {
  const fake = fakeApi({ 'POST /exports': () => { throw new ApiError({ status: 429, code: 'EXPORT_LIMIT_REACHED' }); } });
  render(renderWithAccess(<ExportButton type="projects" />, { api: fake.api, permissions: [] }).element);
  fireEvent.click(screen.getByRole('button', { name: 'Export' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'CSV' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('three exports');
});

test('supports sm size, defaults align to end, and flips to start near narrow left edge', () => {
  const fake = fakeApi({});
  const view = render(renderWithAccess(<ExportButton size="sm" type="projects" />, { api: fake.api, permissions: [] }).element);
  const trigger = screen.getByRole('button', { name: 'Export' });
  expect(trigger).toHaveClass('dtx-btn--sm', 'pm-export-btn');

  fireEvent.click(trigger);
  const menu = screen.getByRole('menu');
  expect(menu).toHaveClass('pm-export-menu');
  expect(screen.getByText('', { selector: '.dtx-select-positioner--end:has([role=menu])' })).toContainElement(menu);
  fireEvent.click(trigger);

  const originalClientWidth = Object.getOwnPropertyDescriptor(document.documentElement, 'clientWidth');
  Object.defineProperty(document.documentElement, 'clientWidth', { value: 320, configurable: true });
  jest.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
    left: 12, right: 52, width: 40, top: 0, bottom: 32, height: 32, x: 12, y: 0, toJSON: () => ({}),
  });
  try {
    fireEvent.click(trigger);
    expect(screen.queryByText('', { selector: '.dtx-select-positioner--end:has([role=menu])' })).not.toBeInTheDocument();
  } finally {
    view.unmount();
    if (originalClientWidth) Object.defineProperty(document.documentElement, 'clientWidth', originalClientWidth);
    else delete (document.documentElement as { clientWidth?: number }).clientWidth;
  }
});

test('shows every status and requests a fresh download URL on click', async () => {
  const items = ['queued', 'running', 'ready', 'failed', 'expired'].map((status, index) => ({ exportId: `dx-${index}`, type: 'projects', format: 'csv', status, rowCount: 1, sizeBytes: 2, errorCode: null, createdAt: '2026-01-01T00:00:00Z', expiresAt: '2026-01-08T00:00:00Z' }));
  const fake = fakeApi({ 'GET /exports?limit=20': () => ({ items, pageInfo: { hasNext: false, nextCursor: null } }), 'GET /exports/dx-2/download': () => { throw new ApiError({ status: 409, code: 'EXPORT_NOT_READY' }); } });
  render(renderWithAccess(<ExportsPage />, { api: fake.api, permissions: [] }).element);
  for (const status of ['Queued', 'Running', 'Ready', 'Failed', 'Expired']) expect(await screen.findByText(status)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Download' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('not available');
  expect(fake.calls.filter(call => call.route === 'GET /exports/dx-2/download')).toHaveLength(1);
});

test('follows the pageInfo cursor and returns to the first page', async () => {
  const row = (id: string) => ({ exportId: id, type: id, format: 'csv', status: 'expired', rowCount: null, sizeBytes: null, errorCode: null, createdAt: '2026-01-01T00:00:00Z', expiresAt: '2026-01-08T00:00:00Z' });
  const fake = fakeApi({
    'GET /exports?limit=20': () => ({ items: [row('dx-first')], pageInfo: { hasNext: true, nextCursor: 'next cursor' } }),
    'GET /exports?limit=20&cursor=next+cursor': () => ({ items: [row('dx-second')], pageInfo: { hasNext: false, nextCursor: null } }),
  });
  render(renderWithAccess(<ExportsPage />, { api: fake.api, permissions: [] }).element);
  expect(await screen.findByText('dx-first (CSV)')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
  expect(await screen.findByText('dx-second (CSV)')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
  expect(await screen.findByText('dx-first (CSV)')).toBeInTheDocument();
});

test('realtime downloads only remembered exports and reports failures', async () => {
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  const fake = fakeApi({ 'GET /exports/dx-ready/download': () => ({ url: 'https://example.test/file' }) });
  render(renderWithAccess(<ToastProvider><ExportDownloads /></ToastProvider>, { api: fake.api, permissions: [] }).element);
  rememberExport('dx-ready'); rememberExport('dx-failed');
  act(() => { exportNotification({ kind: 'created', notification: { template: 'export.completed', params: { exportId: 'dx-other' } } }); exportNotification({ kind: 'created', notification: { template: 'export.completed', params: { exportId: 'dx-ready', fileName: 'dx.csv' } } }); exportNotification({ kind: 'created', notification: { template: 'export.failed', params: { exportId: 'dx-failed', errorCode: 'EXPORT_TOO_LARGE' } } }); });
  expect(await screen.findByText('Downloaded dx.csv')).toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent('exceeds');
  expect(click).toHaveBeenCalledTimes(1);
  expect(fake.calls).toEqual([{ route: 'GET /exports/dx-ready/download', body: undefined }]);
  click.mockRestore();
});

test('polling downloads a remembered export when realtime is unavailable', async () => {
  jest.useFakeTimers();
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  const fake = fakeApi({ 'GET /exports/dx-poll': () => ({ status: 'ready', fileName: 'dx.csv' }), 'GET /exports/dx-poll/download': () => ({ url: 'https://example.test/file' }) });
  render(renderWithAccess(<ToastProvider><ExportDownloads /></ToastProvider>, { api: fake.api, permissions: [] }).element);
  rememberExport('dx-poll');
  await act(async () => { jest.advanceTimersByTime(3000); await Promise.resolve(); await Promise.resolve(); });
  expect(click).toHaveBeenCalledTimes(1);
  click.mockRestore(); jest.useRealTimers();
});

test('retries transient download errors with backoff and succeeds', async () => {
  jest.useFakeTimers();
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  let attempts = 0;
  const fake = fakeApi({ 'GET /exports/dx-retry/download': () => { attempts++; if (attempts < 3) throw new ApiError({ status: attempts === 1 ? 0 : 503 }); return { url: 'https://example.test/file' }; } });
  render(renderWithAccess(<ToastProvider><ExportDownloads /></ToastProvider>, { api: fake.api, permissions: [] }).element);
  rememberExport('dx-retry');
  await act(async () => { exportNotification({ template: 'export.completed', params: { exportId: 'dx-retry', fileName: 'dx.csv' } }); await Promise.resolve(); });
  expect(attempts).toBe(1);
  await act(async () => { jest.advanceTimersByTime(1000); await Promise.resolve(); });
  expect(attempts).toBe(2);
  await act(async () => { jest.advanceTimersByTime(2000); await Promise.resolve(); });
  expect(attempts).toBe(3);
  expect(click).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Downloaded dx.csv')).toBeInTheDocument();
  click.mockRestore(); jest.useRealTimers();
});

test('gives up after three retries and shows an error', async () => {
  jest.useFakeTimers();
  const fake = fakeApi({ 'GET /exports/dx-exhaust/download': () => { throw new ApiError({ status: 500 }); } });
  render(renderWithAccess(<ToastProvider><ExportDownloads /></ToastProvider>, { api: fake.api, permissions: [] }).element);
  rememberExport('dx-exhaust');
  await act(async () => { exportNotification({ template: 'export.completed', params: { exportId: 'dx-exhaust' } }); await Promise.resolve(); });
  for (const delay of [1000, 2000, 4000]) await act(async () => { jest.advanceTimersByTime(delay); await Promise.resolve(); });
  expect(fake.calls.filter(call => call.route.endsWith('/download'))).toHaveLength(4);
  expect(screen.getByRole('alert')).toBeInTheDocument();
  act(() => { exportNotification({ template: 'export.completed', params: { exportId: 'dx-exhaust' } }); });
  expect(fake.calls.filter(call => call.route.endsWith('/download'))).toHaveLength(4);
  jest.useRealTimers();
});

test.each([404, 409])('forgets a download immediately on HTTP %s', async status => {
  jest.useFakeTimers();
  const fake = fakeApi({ 'GET /exports/dx-terminal/download': () => { throw new ApiError({ status }); } });
  render(renderWithAccess(<ToastProvider><ExportDownloads /></ToastProvider>, { api: fake.api, permissions: [] }).element);
  rememberExport('dx-terminal');
  await act(async () => { exportNotification({ template: 'export.completed', params: { exportId: 'dx-terminal' } }); await Promise.resolve(); });
  expect(screen.getByRole('alert')).toBeInTheDocument();
  await act(async () => { jest.advanceTimersByTime(10000); exportNotification({ template: 'export.completed', params: { exportId: 'dx-terminal' } }); await Promise.resolve(); });
  expect(fake.calls.filter(call => call.route === 'GET /exports/dx-terminal/download')).toHaveLength(1);
  jest.useRealTimers();
});
