import { render, screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { MainNav, navEntries } from './MainNav';
import { assignRules, canEditTask, nextStatuses } from './taskRules';
import type { Task } from '../../api/resourceApi';

const task = (over: Partial<Task> = {}): Task => ({
  id: 't1', projectId: 'p1', projectKey: 'PM', number: 1, key: 'PM-1', title: 'T', status: 'todo', priority: 'medium',
  assigneeId: null, reporterId: 'r', labels: [], createdAt: '', updatedAt: '', version: 1, ...over,
});

describe('permission-gated navigation', () => {
  const labels = (permissions: string[]) => navEntries((p) => permissions.includes(p)).map((e) => e.label);

  it('gives everyone Dự án, Công việc của tôi, Chấm công', () => {
    expect(labels([])).toEqual(['Dự án', 'Công việc của tôi', 'Chấm công']);
  });

  it('shows "Duyệt chấm công" only with timesheets:read-all', () => {
    expect(labels(['timesheets:approve'])).not.toContain('Duyệt chấm công');
    expect(labels(['timesheets:read-all'])).toContain('Duyệt chấm công');
  });

  it('renders links from the permissions provider', () => {
    const { element } = renderWithAccess(<Routes><Route path="*" element={<MainNav />} /></Routes>, { permissions: ['timesheets:read-all', 'users:read'], api: fakeApi({}).api });
    render(element);
    expect(screen.getByRole('link', { name: 'Duyệt chấm công' })).toHaveAttribute('href', '/timesheet-review');
    expect(screen.getByRole('link', { name: 'Quản lý người dùng' })).toBeInTheDocument();
  });
});

describe('task rules (CONTRACT section 5)', () => {
  it('offers only legal next states', () => {
    expect(nextStatuses('todo', false)).toEqual(['in_progress']);
    expect(nextStatuses('in_progress', false)).toEqual(['todo', 'in_review']);
    expect(nextStatuses('in_review', false)).toEqual(['in_progress', 'done']);
  });

  it('reopens a done task only for PM / manage-all', () => {
    expect(nextStatuses('done', false)).toEqual([]);
    expect(nextStatuses('done', true)).toEqual(['in_progress']);
  });

  it('lets a plain member edit only his own tasks', () => {
    expect(canEditTask(task({ assigneeId: 'me' }), 'me', false)).toBe(true);
    expect(canEditTask(task({ reporterId: 'me' }), 'me', false)).toBe(true);
    expect(canEditTask(task({ assigneeId: 'other' }), 'me', false)).toBe(false);
    expect(canEditTask(task({ assigneeId: 'other' }), 'me', true)).toBe(true);
  });

  it('assign rules: member self-assigns only when unassigned, unassigns only himself', () => {
    expect(assignRules(task(), 'me', false)).toEqual({ pickAny: false, canSelfAssign: true, canUnassignSelf: false });
    expect(assignRules(task({ assigneeId: 'me' }), 'me', false)).toEqual({ pickAny: false, canSelfAssign: false, canUnassignSelf: true });
    expect(assignRules(task({ assigneeId: 'other' }), 'me', false)).toEqual({ pickAny: false, canSelfAssign: false, canUnassignSelf: false });
    expect(assignRules(task({ assigneeId: 'other' }), 'me', true).pickAny).toBe(true);
  });
});
