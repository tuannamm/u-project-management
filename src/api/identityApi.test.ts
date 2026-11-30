import type { ApiClient } from './apiClient';
import { identityApi } from './identityApi';

const fakeApi = () =>
  ({
    get: jest.fn().mockResolvedValue({}),
    post: jest.fn().mockResolvedValue({}),
    patch: jest.fn().mockResolvedValue({}),
    put: jest.fn().mockResolvedValue(null),
    delete: jest.fn(),
  }) as unknown as jest.Mocked<ApiClient>;

describe('identityApi', () => {
  it('lists users with pagination and search', async () => {
    const api = fakeApi();
    await identityApi(api).listUsers({ offset: 10, limit: 10, search: 'an' });
    expect(api.get).toHaveBeenCalledWith('/users?offset=10&limit=10&search=an');
  });

  it('toggles the enabled status', async () => {
    const api = fakeApi();
    await identityApi(api).setEnabled('u1', false);
    expect(api.patch).toHaveBeenCalledWith('/users/u1/status', { enabled: false });
  });
});
