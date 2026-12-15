import { fireEvent, render, screen } from '@testing-library/react';
import i18n, { LANGUAGE_STORAGE_KEY } from './index';
import { LanguageToggle } from './LanguageToggle';
import { formatNotificationBody, formatNotificationTitle } from '../components/notifications/notificationLabels';

afterEach(async () => {
  await i18n.changeLanguage('vi');
  localStorage.clear();
});

it('switches language, updates the document and persists the choice', async () => {
  await i18n.changeLanguage('vi');
  expect(document.title).toBe('Quản lý dự án');
  render(<LanguageToggle />);
  fireEvent.click(screen.getByRole('button', { name: 'Ngôn ngữ' }));
  expect(await screen.findByRole('button', { name: 'Language' })).toHaveTextContent('EN');
  expect(document.title).toBe('Project management');
  expect(document.documentElement.lang).toBe('en');
  expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
});

it('uses localized notification content and falls back to old fields', async () => {
  await i18n.changeLanguage('en');
  const item = { template: '', title: 'Cũ', body: 'Cũ', params: {}, content: { en: { title: 'Title', body: 'Body' } } };
  expect(formatNotificationTitle(item)).toBe('Title');
  expect(formatNotificationBody(item)).toBe('Body');
  await i18n.changeLanguage('vi');
  expect(formatNotificationTitle(item)).toBe('Cũ');
  expect(formatNotificationBody(item)).toBe('Cũ');
});
