import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { resourceRoutes } from './routes';

let mockUser = 'me';
jest.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ user: { id: mockUser } }) }));
jest.mock('../../components/resource/kanban/TaskBoard', () => ({
  TaskBoard: ({ filters, projectId }: { filters: unknown; projectId?: string }) => <div data-testid="board">{JSON.stringify({ filters, projectId })}</div>,
}));
jest.mock('../../components/resource/ExportButton', () => ({
  ExportButton: ({ filters }: { filters: unknown }) => <div data-testid="export">{JSON.stringify(filters)}</div>,
}));

const project = { id: 'p1', key: 'P', name: 'Project', status: 'active', managerId: 'me', myRole: 'manager', memberCount: 1, type: null, createdBy: 'me', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', version: 1 };
const page = { items: [], pageInfo: { limit: 10, hasNext: false, hasPrev: false } };
function show(path: string) {
  const fake = fakeApi({
    'GET /projects/p1': () => project,
    'GET /projects/p1/members': () => ({ items: [{ userId: 'me', role: 'manager' }] }),
    'GET /directory/users*': () => ({ items: [] }),
    'GET /task-types': () => ({ items: [] }),
    'GET /projects/p1/tasks*': () => page,
    'GET /me/tasks*': () => page,
  });
  const { element } = renderWithAccess(<Routes>{resourceRoutes}<Route path="*" element={null} /></Routes>, { permissions: [], api: fake.api, path });
  return { ...fake, ...render(element) };
}

beforeEach(() => { localStorage.clear(); mockUser = 'me'; });

it('defaults both screens to board and keeps per-user, per-screen preferences', async () => {
  const first = show('/my-tasks');
  expect(await screen.findByTestId('board')).toHaveTextContent('"sort":"number"');
  const myActions = screen.getByRole('group', { name: 'Công việc của tôi' });
  expect(myActions).toContainElement(screen.getByTestId('export'));
  expect(myActions).toContainElement(screen.getByRole('button', { name: 'Danh sách' }));
  expect(first.calls.filter((call) => call.route.startsWith('GET /me/tasks'))).toHaveLength(0);
  userEvent.click(screen.getByRole('button', { name: /kanbanList|Danh sách|List/i }));
  await waitFor(() => expect(first.calls.some((call) => call.route.startsWith('GET /me/tasks'))).toBe(true));
  expect(screen.queryByText(/Mã mới nhất|Newest key/)).not.toBeInTheDocument();
  first.unmount();
  const projectView = show('/projects/p1/tasks');
  expect(await screen.findByTestId('board')).toHaveTextContent('"projectId":"p1"');
  const actions = screen.getByRole('group', { name: 'Công việc' });
  expect(actions).toContainElement(screen.getByTestId('export'));
  expect(actions).toContainElement(screen.getByRole('button', { name: 'Danh sách' }));
  expect(actions).toContainElement(screen.getByRole('button', { name: 'Thêm công việc' }));
  expect(projectView.calls.filter((call) => call.route.startsWith('GET /projects/p1/tasks'))).toHaveLength(0);
  projectView.unmount();
  const restored = show('/my-tasks');
  await waitFor(() => expect(restored.calls.some((call) => call.route.startsWith('GET /me/tasks'))).toBe(true));
  restored.unmount();
  mockUser = 'other';
  show('/my-tasks');
  expect(await screen.findByTestId('board')).toBeInTheDocument();
});

it('applies only mine to project board and export and removes it when toggled', async () => {
  show('/projects/p1/tasks');
  await screen.findByTestId('board');
  const onlyMine = screen.getByRole('button', { name: /kanbanOnlyMine|chỉ của tôi|only mine/i });
  userEvent.click(onlyMine);
  expect(screen.getByTestId('board')).toHaveTextContent('"assigneeId":"me"');
  expect(screen.getByTestId('export')).toHaveTextContent('"assigneeId":"me"');
  userEvent.click(onlyMine);
  expect(screen.getByTestId('board')).not.toHaveTextContent('assigneeId');
  await waitFor(() => expect(onlyMine).toHaveAttribute('aria-pressed', 'false'));
});

it('restores the list status after board mode and excludes it from board export', async () => {
  show('/my-tasks');
  await screen.findByTestId('board');
  userEvent.click(screen.getByRole('button', { name: 'Danh sách' }));
  userEvent.click(screen.getByRole('combobox', { name: 'Lọc theo trạng thái' }));
  userEvent.click(await screen.findByRole('option', { name: 'Cần làm' }));
  await waitFor(() => expect(screen.getByTestId('export')).toHaveTextContent('"status":"todo"'));
  userEvent.click(screen.getByRole('button', { name: 'Bảng' }));
  expect(screen.getByTestId('board')).not.toHaveTextContent('status');
  expect(screen.getByTestId('export')).not.toHaveTextContent('status');
  userEvent.click(screen.getByRole('button', { name: 'Danh sách' }));
  expect(screen.getByTestId('export')).toHaveTextContent('"status":"todo"');
  expect(await screen.findByText('Không có công việc khớp bộ lọc')).toBeInTheDocument();
});

it('keeps active project filters when collapsed and clears them from the toolbar', async () => {
  show('/projects/p1/tasks');
  const toggle = await screen.findByRole('button', { name: 'Bộ lọc' });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  userEvent.click(toggle);
  expect(screen.getByRole('combobox', { name: 'Lọc theo độ ưu tiên' })).toBeVisible();
  userEvent.click(screen.getByRole('button', { name: 'Chỉ của tôi' }));
  userEvent.click(toggle);
  expect(toggle).toHaveTextContent('1');
  expect(screen.getByTestId('board')).toHaveTextContent('"assigneeId":"me"');
  userEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
  expect(screen.getByTestId('board')).not.toHaveTextContent('assigneeId');
});
