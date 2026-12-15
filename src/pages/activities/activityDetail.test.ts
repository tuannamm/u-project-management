import i18n from '../../i18n';
import { activityDetailLabel } from './activityDetail';

const target = { type: 'project', id: 'p', label: 'Nhãn cũ' };

it('formats custom field changes', async () => {
  await i18n.changeLanguage('en');
  expect(activityDetailLabel({ target, detail: { key: 'task.custom_fields_changed', params: { taskName: 'ABC-1', fields: 'Severity, Owner', count: 2 } } })).toBe('ABC-1 · Updated fields (2): Severity, Owner');
  await i18n.changeLanguage('vi');
});

it('formats structured time entries and keeps legacy labels as a fallback', async () => {
  const entry = { target, detail: { key: 'time_entry.updated', params: { workDate: '2026-12-10', minutesAfter: 90, taskKey: 'ABC-1', taskTitle: 'Review' } } };
  expect(activityDetailLabel(entry)).toBe('1,5 giờ ngày 10/12/2026 · ABC-1 Review');
  await i18n.changeLanguage('en');
  expect(activityDetailLabel(entry)).toBe('1.5 hours on 10/12/2026 · ABC-1 Review');
  expect(activityDetailLabel({ target })).toBe('Nhãn cũ');
  expect(activityDetailLabel({ target, detail: { key: 'unknown', params: {} } })).toBe('Nhãn cũ');
});

it('renders review changes and task type changes in English', async () => {
  await i18n.changeLanguage('en');
  expect(activityDetailLabel({ target, detail: { key: 'project.review_entry_changed', params: {
    operation: 'updated', projectName: 'Alpha', workDate: '2026-12-10', workDateAfter: '2026-12-11',
    minutesBefore: 60, minutesAfter: 90, taskChanged: true, noteChanged: false, billableChanged: true,
  } } })).toBe('Updated hours on 10/12/2026: 1 → 1.5 hours, moved to 11/12/2026, task changed, billable status changed · Alpha');
  expect(activityDetailLabel({ target, detail: { key: 'task.type_changed', params: { taskName: 'ABC-1', previousTypeName: null, typeName: 'Bug' } } })).toBe('ABC-1 · Uncategorized → Bug');
});
