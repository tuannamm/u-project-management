import { StrictMode } from 'react';
import { render, waitFor } from '@testing-library/react';
import { PermissionsContext, type PermissionsContextValue } from '../permissions/PermissionsProvider';
import { fakeApi } from '../testUtils';
import { NotificationsProvider } from './NotificationsProvider';

const mockGetToken = jest.fn();
let mockStatus = 'authenticated';
const mockSubscribe = jest.fn();
const mockUnsubscribe = jest.fn();
const mockDisconnect = jest.fn();
const mockNewSubscription = jest.fn();
const mockConstruct = jest.fn();
jest.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ status: mockStatus, user: { id: 'user-1' }, getToken: mockGetToken }) }));
jest.mock('centrifuge', () => ({
  Centrifuge: class {
    constructor(url: string, options: unknown) { mockConstruct(url, options); }
    on() {}
    newSubscription(channel: string) { mockNewSubscription(channel); return { on() {}, subscribe: mockSubscribe, unsubscribe: mockUnsubscribe }; }
    connect() {}
    disconnect() { mockDisconnect(); }
  },
}));

const api = fakeApi({ 'GET /notifications/unread-count': () => ({ count: 0 }) }).api;
const value: PermissionsContextValue = { status: 'ready', role: null, permissions: new Set(), api, refresh: () => undefined, can: () => false };
const tree = (child = 'content') => <StrictMode><PermissionsContext.Provider value={value}><NotificationsProvider>{child}</NotificationsProvider></PermissionsContext.Provider></StrictMode>;
beforeEach(() => { mockStatus = 'authenticated'; mockGetToken.mockResolvedValue('token'); });

it('creates one subscription in StrictMode, keeps it on rerender and disconnects on logout', async () => {
  const { rerender } = render(tree());
  await waitFor(() => expect(mockSubscribe).toHaveBeenCalledTimes(1));
  expect(mockNewSubscription).toHaveBeenCalledWith('#user-1');
  rerender(tree('updated'));
  expect(mockSubscribe).toHaveBeenCalledTimes(1);
  mockStatus = 'loading';
  rerender(tree());
  expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
  expect(mockDisconnect).toHaveBeenCalledTimes(1);
});

it('passes getToken as the refresh callback', async () => {
  render(tree());
  await waitFor(() => expect(mockConstruct).toHaveBeenCalledTimes(1));
  const options = mockConstruct.mock.calls[0][1] as { token: string; getToken: () => Promise<string> };
  expect(options.token).toBe('token');
  mockGetToken.mockResolvedValue('refreshed');
  await expect(options.getToken()).resolves.toBe('refreshed');
});
