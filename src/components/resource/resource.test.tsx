import { render, screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { ApiError } from '../../api/apiClient';
import { fakeApi, renderWithAccess } from '../../testUtils';
import { MainNav, navEntries } from './MainNav';
import { resourceErrorMessage } from './resourceError';
import { assignRules, canEditTask, nextStatuses } from './taskRules';
import type { Task } from '../../api/resourceApi';

const task = (over: Partial<Task> = {}): Task => ({
  id: 't1', projectId: 'p1', projectKey: 'PM', number: 1, key: 'PM-1', title: 'T', type: null, status: 'todo', priority: 'medium',
  assigneeId: null, reporterId: 'r', labels: [], createdAt: '', updatedAt: '', version: 1, ...over,
});

describe('permission-gated navigation', () => {
  const labels = (permissions: string[]) => navEntries((p) => permissions.includes(p)).map((e) => e.label);

  it('gives everyone Tổng quan first, then Dự án, Công việc của tôi, Chấm công, Phê duyệt', () => {
    expect(labels([])).toEqual(['Tổng quan', 'Dự án', 'Công việc của tôi', 'Chấm công', 'Phê duyệt', 'File xuất của tôi']);
  });

  it('shows "Duyệt chấm công" only with timesheets:read-all', () => {
    expect(labels(['timesheets:approve'])).not.toContain('Duyệt chấm công');
    expect(labels(['timesheets:read-all'])).toContain('Duyệt chấm công');
  });

  it('shows "Hoạt động" with activities:read or activities:read-all', () => {
    expect(labels([])).not.toContain('Hoạt động');
    expect(labels(['activities:read'])).toContain('Hoạt động');
    expect(labels(['activities:read-all'])).toContain('Hoạt động');
  });

  it('renders links from the permissions provider', () => {
    const { element } = renderWithAccess(
      <Routes>
        <Route path="*" element={<MainNav />} />
      </Routes>,
      { permissions: ['timesheets:read-all', 'activities:read-all', 'users:read'], api: fakeApi({}).api },
    );
    render(element);
    expect(screen.getAllByRole('link')[0]).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: 'Tổng quan' })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: 'Phê duyệt' })).toHaveAttribute('href', '/approvals');
    expect(screen.getByRole('link', { name: 'Duyệt chấm công' })).toHaveAttribute('href', '/timesheet-review');
    expect(screen.getByRole('link', { name: 'Hoạt động' })).toHaveAttribute('href', '/activities');
    expect(screen.getByRole('link', { name: 'Quản lý người dùng' })).toBeInTheDocument();
  });
});

describe('task rules (w-resource-management domain)', () => {
  it('offers only legal manual transitions and blocks in_review and done', () => {
    expect(nextStatuses('todo')).toEqual(['in_progress']);
    expect(nextStatuses('in_progress')).toEqual(['todo', 'in_review']);
    expect(nextStatuses('in_review')).toEqual([]);
    expect(nextStatuses('done')).toEqual([]);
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

describe('resourceErrorMessage', () => {
  it('maps SENIOR_MANAGER_NOT_ALLOWED and APPROVAL_PENDING to clear Vietnamese messages', () => {
    expect(resourceErrorMessage(new ApiError({ status: 409, code: 'SENIOR_MANAGER_NOT_ALLOWED' }))).toContain('Quản lý cấp cao');
    expect(resourceErrorMessage(new ApiError({ status: 409, code: 'APPROVAL_PENDING' }))).toContain('chờ phê duyệt');
  });

  it('falls back to shared errorMessage for standard codes', () => {
    expect(resourceErrorMessage(new ApiError({ status: 409, code: 'PROJECT_KEY_CONFLICT' }))).toContain('Mã dự án');
  });
});
