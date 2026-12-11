import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import type { ApiClient } from './api/apiClient';
import { PermissionsContext, type PermissionsContextValue } from './permissions/PermissionsProvider';

type Handler = (body?: unknown) => unknown;

/** ApiClient giả: khai báo handler theo "METHOD /path"; gọi route chưa khai báo sẽ ném lỗi để test biết ngay. */
/** Danh mục loại được nhiều trang tự tải; test cần dữ liệu thì khai báo đè. */
const DEFAULTS: Record<string, Handler> = {
  'GET /project-types': () => ({ items: [] }),
  'GET /task-types': () => ({ items: [] }),
};

export function fakeApi(overrides: Record<string, Handler>) {
  const handlers = { ...DEFAULTS, ...overrides };
  const calls: Array<{ route: string; body?: unknown }> = [];
  const run = (method: string) => async (path: string, body?: unknown) => {
    const route = `${method} ${path}`;
    calls.push({ route, body });
    // Khóa kết thúc bằng `*` khớp theo tiền tố (vd. 'GET /directory/users*').
    const handler = handlers[route] ?? Object.entries(handlers).find(([key]) => key.endsWith('*') && route.startsWith(key.slice(0, -1)))?.[1];
    if (!handler) throw new Error(`Unexpected API call: ${route}`);
    return handler(body);
  };
  const api: ApiClient = {
    get: run('GET') as ApiClient['get'],
    post: run('POST') as ApiClient['post'],
    patch: run('PATCH') as ApiClient['patch'],
    put: run('PUT') as ApiClient['put'],
    delete: run('DELETE') as ApiClient['delete'],
  };
  return { api, calls };
}

export function renderWithAccess(
  ui: ReactNode,
  { permissions, api, path = '/', status = 'ready' }: { permissions: string[]; api: ApiClient; path?: string; status?: PermissionsContextValue['status'] },
) {
  const set = new Set(permissions);
  const value: PermissionsContextValue = {
    status,
    role: { key: 'tester', name: 'Tester' },
    permissions: set,
    api,
    refresh: () => undefined,
    can: (permission) => set.has(permission),
  };
  return { value, element: (
    <PermissionsContext.Provider value={value}>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{ui}</MemoryRouter>
    </PermissionsContext.Provider>
  ) };
}
