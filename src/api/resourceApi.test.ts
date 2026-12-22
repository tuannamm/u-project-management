import { ApiError, createApiClient } from './apiClient';
import { directoryApi } from './directoryApi';
import { errorMessage } from './errorMessage';
import { resourceApi, toQuery } from './resourceApi';

function problem(status: number, body: object) {
  return jest.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/problem+json' } }));
}

function clientWith(fetchImpl: typeof fetch) {
  return createApiClient({ baseUrl: 'http://gw', getToken: async () => 't', forceRefresh: async () => false, fetchImpl });
}

describe('problem+json -> ApiError', () => {
  it('keeps code and details (MEMBER_HAS_TASKS carries openTaskCount)', async () => {
    const fetchImpl = problem(409, { code: 'MEMBER_HAS_TASKS', detail: 'x', details: { openTaskCount: 3 } });
    const error = await resourceApi(clientWith(fetchImpl as unknown as typeof fetch)).removeMember('p1', 'u1').catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(409);
    expect(error.code).toBe('MEMBER_HAS_TASKS');
    expect(error.details).toEqual({ openTaskCount: 3 });
  });
});

describe('Vietnamese message for every CONTRACT section 6 code', () => {
  const codes: Array<[string, number]> = [
    ['PROJECT_NOT_FOUND', 404], ['MEMBER_NOT_FOUND', 404], ['TASK_NOT_FOUND', 404], ['TIME_ENTRY_NOT_FOUND', 404], ['TIMESHEET_NOT_FOUND', 404],
    ['PROJECT_KEY_CONFLICT', 409], ['PROJECT_ARCHIVED', 409], ['PROJECT_NOT_ARCHIVED', 409], ['MEMBER_EXISTS', 409], ['MEMBER_HAS_TASKS', 409],
    ['MANAGER_NOT_REMOVABLE', 409], ['INVALID_TRANSITION', 409], ['DAILY_LIMIT_EXCEEDED', 409], ['TIMESHEET_LOCKED', 409],
    ['CONCURRENT_UPDATE', 409], ['IDEMPOTENCY_KEY_USED', 409], ['VALIDATION_ERROR', 400], ['INVALID_ASSIGNEE', 400], ['INVALID_REASSIGNEE', 400], ['TASK_PROJECT_MISMATCH', 400],
    ['INVALID_WEEK', 400], ['FUTURE_WORK_DATE', 400], ['FORBIDDEN', 403], ['SELF_APPROVAL_FORBIDDEN', 403], ['UNAUTHENTICATED', 401],
  ];
  const fallbacks = ['Dữ liệu không hợp lệ.', 'Bạn không có quyền thực hiện thao tác này.', 'Không tìm thấy dữ liệu.', 'Dữ liệu đã tồn tại hoặc đang được sử dụng.', 'Có lỗi xảy ra.'];

  it.each(codes)('%s has its own message (not a generic status fallback)', (code, status) => {
    const message = errorMessage(new ApiError({ status, code }));
    expect(message).toMatch(/[ăâđêôơưáàảãạ]/i); // tiếng Việt
    expect(code === 'FORBIDDEN' || !fallbacks.includes(message)).toBe(true);
  });

  it('distinguishes archived-project and locked-week conflicts', () => {
    expect(errorMessage(new ApiError({ status: 409, code: 'PROJECT_ARCHIVED' }))).toContain('lưu trữ');
    expect(errorMessage(new ApiError({ status: 409, code: 'TIMESHEET_LOCKED' }))).toContain('đã được gửi hoặc duyệt');
  });
});

describe('request building', () => {
  const recorded = () => {
    const calls: Array<{ url: string; method?: string; body?: string; headers?: Record<string, string> }> = [];
    const fetchImpl = jest.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method, body: init?.body as string | undefined, headers: init?.headers as Record<string, string> });
      return new Response(JSON.stringify({ items: [], total: 0, page: 1, limit: 10 }), { status: 200 });
    });
    return { calls, api: clientWith(fetchImpl as unknown as typeof fetch) };
  };

  it('drops empty filters from the query string', () => {
    expect(toQuery({ status: '', search: undefined, page: 2 })).toBe('?page=2');
    expect(toQuery({})).toBe('');
  });

  it('encodes ids and sends reassignTo only when given', async () => {
    const { calls, api } = recorded();
    await resourceApi(api).removeMember('p 1', 'u1');
    await resourceApi(api).removeMember('p 1', 'u1', 'u2');
    expect(calls[0].url).toBe('http://gw/projects/p%201/members/u1/remove');
    expect(JSON.parse(calls[0].body as string)).toEqual({});
    expect(JSON.parse(calls[1].body as string)).toEqual({ reassignTo: 'u2' });
  });

  it('looks up directory users by repeated ids', async () => {
    const { calls, api } = recorded();
    await directoryApi(api).byIds(['a', 'b', 'a']);
    expect(calls[0].url).toBe('http://gw/directory/users?ids=a&ids=b');
  });

  it('sends Idempotency-Key on every create operation, and only when given', async () => {
    const { calls, api } = recorded();
    const r = resourceApi(api);
    const entry = { projectId: 'p', workDate: '2026-03-09', durationMinutes: 5 };
    await r.createProject({ typeId: 'ty', key: 'PM', name: 'n', managerId: 'u' }, 'k1');
    await r.createTask('p', { typeId: 'ty', title: 't' }, 'k2');
    await r.addMember('p', 'u', 'k3');
    await r.createEntry(entry, 'k4');
    await r.createEntry(entry);
    expect(calls.slice(0, 4).map((c) => c.headers?.['idempotency-key'])).toEqual(['k1', 'k2', 'k3', 'k4']);
    expect(calls[4].headers).not.toHaveProperty('idempotency-key');
  });
});
