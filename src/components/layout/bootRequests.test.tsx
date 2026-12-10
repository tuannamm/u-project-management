import { StrictMode } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { NotificationsProvider } from '../../realtime/NotificationsProvider';
import { ThemeProvider } from '../kit/ThemeProvider';
import { AppShell } from './AppShell';

let mockConnected: () => void = () => undefined;
jest.mock('centrifuge', () => ({
  Centrifuge: class {
    on(event: string, handler: () => void) { if (event === 'connected') mockConnected = handler; }
    newSubscription() { return { on() {}, subscribe() {} }; }
    connect() {}
    disconnect() {}
  },
}));
const mockAuth = {
  status: 'authenticated',
  user: { id: 'u1', username: 'alice' },
  logout: jest.fn(),
  getToken: () => Promise.resolve('token'),
};
jest.mock('../../auth/AuthProvider', () => ({ useAuth: () => mockAuth }));

// jsdom không có BroadcastChannel; giả đúng luật của trình duyệt: channel khác cùng tên nhận tin, chính nó thì không.
class FakeChannel {
  static open = new Set<FakeChannel>();
  onmessage: (() => void) | null = null;
  constructor() { FakeChannel.open.add(this); }
  postMessage() { FakeChannel.open.forEach((other) => { if (other !== this) setTimeout(() => other.onmessage?.()); }); }
  close() { FakeChannel.open.delete(this); }
}

it('boots with one /me and one unread-count, plus one resync when realtime connects (StrictMode)', async () => {
  Object.assign(window, { BroadcastChannel: FakeChannel });
  const fake = fakeApi({
    'GET /me': () => ({ userId: 'u1', username: 'alice', firstName: 'Lan', profile: null }),
    'GET /notifications/unread-count': () => ({ count: 0 }),
  });
  const count = (route: string) => fake.calls.filter((call) => call.route === route).length;
  const tree = (status: 'idle' | 'loading' | 'ready') => (
    <StrictMode>
      {renderWithAccess(
        <ThemeProvider>
          <NotificationsProvider>
            <Routes>
              <Route path="/" element={<AppShell />} />
            </Routes>
          </NotificationsProvider>
        </ThemeProvider>,
        { permissions: [], api: fake.api, status },
      ).element}
    </StrictMode>
  );
  const { rerender } = render(tree('idle'));
  rerender(tree('loading'));
  rerender(tree('ready'));
  await screen.findByRole('button', { name: 'Tài khoản: Lan' });
  expect(count('GET /me')).toBe(1);
  expect(count('GET /notifications/unread-count')).toBe(1);

  await waitFor(() => expect(mockConnected).toBeDefined());
  await act(async () => {
    mockConnected();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  expect(count('GET /me')).toBe(1);
  expect(count('GET /notifications/unread-count')).toBe(2);
});
