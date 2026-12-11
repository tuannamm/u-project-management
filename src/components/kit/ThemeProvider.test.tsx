import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { THEME_STORAGE_KEY, ThemeProvider, ThemeToggle } from './ThemeProvider';
import i18n from '../../i18n';

function renderToggle() {
  return render(
    <ThemeProvider>
      <ThemeToggle />
    </ThemeProvider>,
  );
}

describe('ThemeProvider & ThemeToggle', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    void i18n.changeLanguage('vi');
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: jest.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
      })),
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: originalMatchMedia,
    });
  });

  it('follows OS by default when nothing is stored in localStorage', () => {
    renderToggle();
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(screen.getByRole('button', { name: 'Chuyển sang giao diện tối' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('restores stored theme from localStorage and toggles between light and dark', async () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    renderToggle();
    expect(document.documentElement.dataset.theme).toBe('dark');
    const toLight = screen.getByRole('button', { name: 'Chuyển sang giao diện sáng' });
    expect(toLight).toHaveAttribute('aria-pressed', 'true');

    userEvent.click(toLight);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');

    const toDark = screen.getByRole('button', { name: 'Chuyển sang giao diện tối' });
    userEvent.click(toDark);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('does not crash when localStorage throws', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    renderToggle();
    const btn = screen.getByRole('button', { name: 'Chuyển sang giao diện tối' });
    userEvent.click(btn);
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
