import { memberCanEdit, totalFor, validHours } from './logic';
import type { Entry } from '../../../api/timesheetApi';
const entry = { id: '1', taskId: 'task', workDate: '2026-01-01', durationMinutes: 30, approval: null, addedBySm: false, editedBySm: false } as Entry;
test('quarter hours and limits are enforced', () => {
  expect([0, 0.1, 0.25, 24, 24.25].map(validHours)).toEqual([false, false, true, true, false]);
});
test('approved and senior-manager entries are protected', () => {
  expect(memberCanEdit(entry)).toBe(true);
  expect(memberCanEdit({ ...entry, editedBySm: true })).toBe(false);
  expect(memberCanEdit({ ...entry, approval: { approvedAt: '', approvedBy: '', approvedMinutes: 30 } })).toBe(false);
});
test('totals exclude deleted entries and filter task and day', () => {
  expect(totalFor([entry, { ...entry, id: '2', deletedAt: 'now' }], 'task', '2026-01-01')).toBe(30);
  expect(totalFor([entry], 'other')).toBe(0);
});
