import type { ApiClient } from './apiClient';
import { authorizationApi, diffPermissions, groupPermissions } from './authorizationApi';

const api = () =>
  ({ get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn(), delete: jest.fn() }) as unknown as jest.Mocked<ApiClient>;

describe('authorizationApi', () => {
  it('assigns a role with roleKey and encodes the id', async () => {
    const client = api();
    await authorizationApi(client).assignRole('a/b', 'editor');
    expect(client.put).toHaveBeenCalledWith('/users/a%2Fb/role', { roleKey: 'editor' });
  });

  it('adds and removes permissions with arrays', async () => {
    const client = api();
    await authorizationApi(client).addPermissions('editor', ['users:read']);
    await authorizationApi(client).removePermissions('editor', ['roles:read']);
    expect(client.post).toHaveBeenNthCalledWith(1, '/roles/editor/permissions', { permissionKeys: ['users:read'] });
    expect(client.post).toHaveBeenNthCalledWith(2, '/roles/editor/permissions/remove', { permissionKeys: ['roles:read'] });
  });

  it('pages the users of a role', async () => {
    const client = api();
    await authorizationApi(client).listRoleUsers('editor', 2, 10);
    expect(client.get).toHaveBeenCalledWith('/roles/editor/users?page=2&limit=10');
  });
});

describe('diffPermissions', () => {
  it('computes additions and removals', () => {
    expect(diffPermissions(['a:r', 'b:r'], new Set(['b:r', 'c:r']))).toEqual({ toAdd: ['c:r'], toRemove: ['a:r'] });
  });
  it('is empty when nothing changed', () => {
    expect(diffPermissions(['a:r'], new Set(['a:r']))).toEqual({ toAdd: [], toRemove: [] });
  });
});

describe('groupPermissions', () => {
  it('groups by resource and sorts', () => {
    const groups = groupPermissions([{ key: 'users:write' }, { key: 'roles:read' }, { key: 'users:read' }]);
    expect(groups.map((g) => [g.resource, g.items.map((i) => i.key)])).toEqual([
      ['roles', ['roles:read']],
      ['users', ['users:read', 'users:write']],
    ]);
  });
});
