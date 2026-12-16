import i18n from 'i18next';
import dlqVi from './dlq/vi.json';
import dlqEn from './dlq/en.json';
import { initReactI18next } from 'react-i18next';
import vi from './vi.json';
import en from './en.json';
import layoutVi from './layout/vi.json';
import layoutEn from './layout/en.json';
import dashboardVi from './dashboard/vi.json';
import dashboardEn from './dashboard/en.json';
import sharedVi from './shared/vi.json';
import sharedEn from './shared/en.json';
import activityVi from './activity/vi.json';
import activityEn from './activity/en.json';
import projectsVi from './projects/vi.json';
import projectsEn from './projects/en.json';
import tasksVi from './tasks/vi.json';
import tasksEn from './tasks/en.json';
import timesheetsVi from './timesheets/vi.json';
import timesheetsEn from './timesheets/en.json';
import approvalsVi from './approvals/vi.json';
import approvalsEn from './approvals/en.json';
import notificationsVi from './notifications/vi.json';
import notificationsEn from './notifications/en.json';
import typesVi from './types/vi.json';
import typesEn from './types/en.json';
import usersVi from './users/vi.json';
import usersEn from './users/en.json';
import errorsVi from './errors/vi.json';
import errorsEn from './errors/en.json';
import authVi from './auth/vi.json';
import authEn from './auth/en.json';
import accountVi from './account/vi.json';
import accountEn from './account/en.json';
import workflowsVi from './workflows/vi.json';
import workflowsEn from './workflows/en.json';

export const LANGUAGE_STORAGE_KEY = 'pm-language';
export type Language = 'vi' | 'en';

function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'vi' || saved === 'en') return saved;
  } catch {
    // Storage can be unavailable in private browsing.
  }
  return typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('en') ? 'en' : 'vi';
}

void i18n.use(initReactI18next).init({
  resources: { vi: { dlq: dlqVi, translation: vi, layout: layoutVi, dashboard: dashboardVi, shared: sharedVi, activity: activityVi, projects: projectsVi, tasks: tasksVi, timesheets: timesheetsVi, approvals: approvalsVi, notifications: notificationsVi, types: typesVi, users: usersVi, errors: errorsVi, auth: authVi, account: accountVi, workflows: workflowsVi }, en: { dlq: dlqEn, translation: en, layout: layoutEn, dashboard: dashboardEn, shared: sharedEn, activity: activityEn, projects: projectsEn, tasks: tasksEn, timesheets: timesheetsEn, approvals: approvalsEn, notifications: notificationsEn, types: typesEn, users: usersEn, errors: errorsEn, auth: authEn, account: accountEn, workflows: workflowsEn } },
  lng: initialLanguage(),
  fallbackLng: 'vi',
  nsSeparator: ':',
  keySeparator: false,
  interpolation: { escapeValue: false },
});

function applyLanguage(language: string) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = language;
  document.title = i18n.t('layout:s30');
}

applyLanguage(i18n.language);
i18n.on('languageChanged', language => {
  applyLanguage(language);
  try { localStorage.setItem(LANGUAGE_STORAGE_KEY, language); } catch { /* Storage is optional. */ }
});

export default i18n;
