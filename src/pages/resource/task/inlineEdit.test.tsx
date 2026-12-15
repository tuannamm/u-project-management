import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMemo, useState, type ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import { ApiError } from '../../../api/apiClient';
import type { Project, ProjectMember, Task, UpdateTaskInput } from '../../../api/resourceApi';
import type { FieldDefinition, FieldValue } from '../../../api/typesApi';
import { Breadcrumb } from '../../../components/kit/Breadcrumb';
import { Drawer } from '../../../components/kit/Overlays';
import { BreadcrumbContext, type CrumbDef } from '../../../components/layout/breadcrumbs';
import i18n from '../../../i18n';
import { fakeApi, renderWithAccess } from '../../../testUtils';
import { resourceRoutes } from '../routes';
import { TaskDetailDrawer } from './TaskDetailDrawer';
import { TaskDetailPanel } from './TaskDetailPanel';

let mockMe = 'dev1';
jest.mock('../../../auth/AuthProvider', () => ({
  useAuth: () => ({ status: 'authenticated', user: { id: mockMe }, logout: jest.fn() }),
}));

const makeProject = (over: Partial<Project> = {}): Project => ({
  id: 'p1',
  key: 'DXPM',
  name: 'Project Management Portal',
  type: null,
  status: 'active',
  managerId: 'boss',
  memberCount: 3,
  createdBy: 'boss',
  createdAt: '2026-04-01T00:00:00Z',
  updatedAt: '2026-04-01T00:00:00Z',
  version: 1,
  myRole: 'member',
  ...over,
});

const membersPayload: { items: ProjectMember[] } = {
  items: [
    { userId: 'boss', role: 'manager', addedBy: 'boss', addedAt: '2026-04-01T00:00:00Z' },
    { userId: 'dev1', role: 'member', addedBy: 'boss', addedAt: '2026-04-01T00:00:00Z' },
    { userId: 'bob', role: 'member', addedBy: 'boss', addedAt: '2026-04-01T00:00:00Z' },
  ],
};

const directoryPayload = () => ({
  items: [
    { userId: 'boss', username: 'boss', displayName: 'Minh Nguyen' },
    { userId: 'dev1', username: 'dev1', displayName: 'Anh Tran' },
    { userId: 'bob', username: 'bob', displayName: 'Bob Le' },
  ],
  total: 3,
  page: 1,
  limit: 20,
});

const makeTask = (over: Partial<Task> = {}): Task => ({
  id: 't1',
  projectId: 'p1',
  projectKey: 'DXPM',
  number: 12,
  key: 'DXPM-12',
  title: 'Original task title',
  description: 'Initial description.',
  type: { id: 'ty1', code: 'TASK', name: 'Task', color: 'brand', icon: 'check-square', active: true },
  status: 'in_progress',
  priority: 'high',
  assigneeId: 'dev1',
  reporterId: 'boss',
  dueDate: '2026-12-20',
  estimateMinutes: 120,
  labels: ['frontend'],
  createdAt: '2026-04-02T00:00:00Z',
  updatedAt: '2026-04-03T00:00:00Z',
  version: 3,
  ...over,
});

function BreadcrumbHost({ children }: { children: ReactNode }) {
  const [crumbs, setCrumbs] = useState<CrumbDef[] | null>(null);
  const ctx = useMemo(() => ({ setCrumbs }), []);
  return (
    <BreadcrumbContext.Provider value={ctx}>
      {crumbs && <Breadcrumb items={crumbs.map((c) => ({ label: c.label, href: c.to }))} />}
      {children}
    </BreadcrumbContext.Provider>
  );
}

function setupTaskApp(
  path: string,
  handlers: Parameters<typeof fakeApi>[0],
  withDrawer = false,
) {
  const emptyComments = () => ({ items: [], pageInfo: { limit: 50, hasNext: false, nextCursor: null } });
  const emptyAttachments = () => ({
    items: [],
    limits: { maxSizeBytes: 1024, maxFilesPerOwner: 5, allowedMimeTypes: ['text/plain'], inlineMimeTypes: [] },
  });
  const apiDouble = fakeApi({
    'GET /directory/users*': directoryPayload,
    'GET /tasks/t1/comments*': emptyComments,
    'GET /tasks/t1/attachments': emptyAttachments,
    'GET /approvals*': () => ({
      items: [],
      pageInfo: { limit: 50, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
    }),
    ...handlers,
  });
  const { element } = renderWithAccess(
    <BreadcrumbHost>
      <Routes>
        {resourceRoutes}
        <Route path="*" element={null} />
      </Routes>
      {withDrawer && <TaskDetailDrawer />}
    </BreadcrumbHost>,
    { permissions: [], api: apiDouble.api, path },
  );
  const view = render(element);
  return { calls: apiDouble.calls, unmount: view.unmount };
}

function patchCalls(calls: ReturnType<typeof fakeApi>['calls']) {
  return calls.filter((c) => c.route === 'PATCH /tasks/t1');
}

function applyServerPatch(task: Task, body: UpdateTaskInput): Task {
  const nextCustomFields =
    body.customFields !== undefined
      ? {
          ...(task.customFields ?? {}),
          ...Object.fromEntries(
            Object.entries(body.customFields).filter(
              (entry): entry is [string, FieldValue] => entry[1] !== null,
            ),
          ),
        }
      : task.customFields;

  return {
    ...task,
    ...(body.title !== undefined && { title: body.title }),
    ...(body.description !== undefined && { description: body.description }),
    ...(body.priority !== undefined && { priority: body.priority }),
    ...(body.dueDate !== undefined && { dueDate: body.dueDate }),
    ...(body.estimateMinutes !== undefined && { estimateMinutes: body.estimateMinutes }),
    ...(body.labels !== undefined && { labels: body.labels }),
    ...(nextCustomFields !== undefined && { customFields: nextCustomFields }),
    version: task.version + 1,
  };
}

beforeEach(async () => {
  mockMe = 'dev1';
  localStorage.clear();
  localStorage.setItem('task-view:project:boss', 'list');
  await i18n.changeLanguage('en');
});

afterEach(async () => {
  await i18n.changeLanguage('vi');
});

describe('TaskDetail inline editing', () => {
  it('removes Edit task button and keeps Delete in overflow menu on page and drawer', async () => {
    mockMe = 'boss';
    const current = makeTask();
    const pageView = setupTaskApp('/tasks/t1', {
      'GET /tasks/t1': () => current,
      'GET /projects/p1': () => makeProject({ myRole: 'manager' }),
      'GET /projects/p1/members': () => membersPayload,
    });

    await screen.findByRole('heading', { name: 'Original task title' });
    expect(screen.queryByRole('button', { name: /Edit task/i })).not.toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('menuitem', { name: 'Delete task' })).toBeInTheDocument();
    pageView.unmount();

    setupTaskApp(
      '/projects/p1/tasks?task=t1',
      {
        'GET /projects/p1': () => makeProject({ myRole: 'manager' }),
        'GET /projects/p1/members': () => membersPayload,
        'GET /projects/p1/tasks*': () => ({
          items: [
            {
              id: current.id,
              projectId: current.projectId,
              projectKey: current.projectKey,
              number: current.number,
              key: current.key,
              title: current.title,
              type: current.type,
              status: current.status,
              priority: current.priority,
              dueDate: current.dueDate ?? null,
              assigneeId: current.assigneeId,
              version: current.version,
              createdAt: current.createdAt,
              updatedAt: current.updatedAt,
            },
          ],
          pageInfo: { limit: 10, hasNext: false, hasPrev: false, nextCursor: null, prevCursor: null },
        }),
        'GET /tasks/t1': () => current,
      },
      true,
    );

    const drawer = await screen.findByRole('dialog', { name: /DXPM-12 · Original task title/ });
    expect(within(drawer).queryByRole('button', { name: /Edit task/i })).not.toBeInTheDocument();
    userEvent.click(within(drawer).getByRole('button', { name: 'More actions' }));
    expect(within(drawer).getByRole('menuitem', { name: 'Delete task' })).toBeInTheDocument();
  });

  it('edits title (Enter & blur), priority, due date, estimate, labels, and description with partial payloads and version', async () => {
    let current = makeTask();
    const view = setupTaskApp('/tasks/t1', {
      'GET /tasks/t1': () => current,
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'PATCH /tasks/t1': (body) => {
        current = applyServerPatch(current, body as UpdateTaskInput);
        return current;
      },
    });

    await screen.findByRole('heading', { name: 'Original task title' });

    // Title via Enter
    userEvent.click(screen.getByRole('button', { name: 'Original task title' }));
    const titleInput = screen.getByLabelText('Title');
    userEvent.clear(titleInput);
    userEvent.type(titleInput, 'Edited via Enter{enter}');
    expect(await screen.findByRole('heading', { name: 'Edited via Enter' })).toBeInTheDocument();
    expect(patchCalls(view.calls)[0].body).toEqual({ title: 'Edited via Enter', version: 3 });

    // Title via blur
    userEvent.click(screen.getByRole('button', { name: 'Edited via Enter' }));
    const titleInput2 = screen.getByLabelText('Title');
    userEvent.clear(titleInput2);
    userEvent.type(titleInput2, 'Edited via blur');
    fireEvent.blur(titleInput2);
    expect(await screen.findByRole('heading', { name: 'Edited via blur' })).toBeInTheDocument();
    expect(patchCalls(view.calls)[1].body).toEqual({ title: 'Edited via blur', version: 4 });

    // Priority select saves immediately on change
    userEvent.click(screen.getByRole('button', { name: 'Edit Priority' }));
    userEvent.click(await screen.findByRole('option', { name: 'Urgent' }));
    expect(await screen.findByText('Urgent')).toBeInTheDocument();
    expect(patchCalls(view.calls)[2].body).toEqual({ priority: 'urgent', version: 5 });

    // Due date via kit DatePicker
    userEvent.click(screen.getByRole('button', { name: 'Edit Due date' }));
    const dateInput = screen.getByLabelText('Due date');
    expect(dateInput).toHaveValue('20/12/2026');
    fireEvent.change(dateInput, { target: { value: '28/12/2026' } });
    expect(await screen.findByText('28/12/2026')).toBeInTheDocument();
    expect(patchCalls(view.calls)[3].body).toEqual({ dueDate: '2026-12-28', version: 6 });

    // Clearing an already-set due date shows inline error without sending PATCH
    userEvent.click(screen.getByRole('button', { name: 'Edit Due date' }));
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '' } });
    fireEvent.keyDown(screen.getByLabelText('Due date'), { key: 'Enter' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Due date cannot be cleared.');
    expect(patchCalls(view.calls)).toHaveLength(4);
    userEvent.keyboard('{Escape}');

    // Estimate via Enter
    userEvent.click(screen.getByRole('button', { name: 'Edit Estimate (minutes)' }));
    const estInput = screen.getByLabelText('Estimate (minutes)');
    userEvent.clear(estInput);
    userEvent.type(estInput, '90{enter}');
    expect(await screen.findByText('1h 30m')).toBeInTheDocument();
    expect(patchCalls(view.calls)[4].body).toEqual({ estimateMinutes: 90, version: 7 });

    // Labels: add chip and remove chips
    userEvent.click(screen.getByRole('button', { name: 'Add label' }));
    userEvent.type(screen.getByLabelText('Add label'), 'backend{enter}');
    expect(await screen.findByText('backend')).toBeInTheDocument();
    expect(patchCalls(view.calls)[5].body).toEqual({ labels: ['frontend', 'backend'], version: 8 });

    userEvent.click(screen.getByRole('button', { name: 'Remove label frontend' }));
    await waitFor(() => expect(screen.queryByText('frontend')).not.toBeInTheDocument());
    expect(patchCalls(view.calls)[6].body).toEqual({ labels: ['backend'], version: 9 });

    userEvent.click(screen.getByRole('button', { name: 'Remove label backend' }));
    await waitFor(() => expect(screen.queryByText('backend')).not.toBeInTheDocument());
    expect(patchCalls(view.calls)[7].body).toEqual({ labels: [], version: 10 });

    // Description via Save button, Ctrl+Enter, and clearing
    userEvent.click(screen.getByRole('button', { name: 'Edit Description' }));
    const descArea = screen.getByLabelText('Description');
    userEvent.clear(descArea);
    userEvent.type(descArea, 'Saved with button');
    userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByLabelText('Description')).not.toBeInTheDocument());
    expect(screen.getByText('Saved with button')).toBeInTheDocument();
    expect(patchCalls(view.calls)[8].body).toEqual({ description: 'Saved with button', version: 11 });

    userEvent.click(screen.getByRole('button', { name: 'Edit Description' }));
    const descArea2 = screen.getByLabelText('Description');
    userEvent.clear(descArea2);
    userEvent.type(descArea2, 'Saved with shortcut');
    fireEvent.keyDown(descArea2, { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(screen.queryByLabelText('Description')).not.toBeInTheDocument());
    expect(screen.getByText('Saved with shortcut')).toBeInTheDocument();
    expect(patchCalls(view.calls)[9].body).toEqual({ description: 'Saved with shortcut', version: 12 });

    userEvent.click(screen.getByRole('button', { name: 'Edit Description' }));
    const descArea3 = screen.getByLabelText('Description');
    userEvent.clear(descArea3);
    userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('This task has no description.')).toBeInTheDocument();
    expect(patchCalls(view.calls)[10].body).toEqual({ description: '', version: 13 });
  });

  it('edits text, number, select, date, textarea, checkbox, and multiselect custom fields', async () => {
    const fields: FieldDefinition[] = [
      { key: 'txt', label: 'Context', type: 'text', required: false, defaultValue: null, helpText: null, order: 0, active: true, config: {}, options: [] },
      { key: 'num', label: 'Score', type: 'number', required: false, defaultValue: null, helpText: null, order: 1, active: true, config: { min: 1, max: 100 }, options: [] },
      { key: 'sel', label: 'Category', type: 'select', required: false, defaultValue: null, helpText: null, order: 2, active: true, config: {}, options: [{ value: 'a', label: 'Internal', active: true }, { value: 'b', label: 'Client', active: true }] },
      { key: 'dt', label: 'Target date', type: 'date', required: false, defaultValue: null, helpText: null, order: 3, active: true, config: {}, options: [] },
      { key: 'area', label: 'Notes', type: 'textarea', required: false, defaultValue: null, helpText: null, order: 4, active: true, config: {}, options: [] },
      { key: 'flag', label: 'Billable', type: 'checkbox', required: false, defaultValue: null, helpText: null, order: 5, active: true, config: {}, options: [] },
      { key: 'multi', label: 'Tags', type: 'multiselect', required: false, defaultValue: null, helpText: null, order: 6, active: true, config: {}, options: [{ value: 'x', label: 'Opt X', active: true }, { value: 'y', label: 'Opt Y', active: true }] },
    ];
    let current = makeTask({
      schemaVersion: 4,
      fields,
      customFields: { txt: 'Old', num: 5, sel: 'a', dt: '2026-12-10', area: 'Old note', flag: false, multi: ['x'] },
    });
    const view = setupTaskApp('/tasks/t1', {
      'GET /tasks/t1': () => current,
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'PATCH /tasks/t1': (body) => {
        current = applyServerPatch(current, body as UpdateTaskInput);
        return current;
      },
    });

    await screen.findByRole('heading', { name: 'Additional information' });

    userEvent.click(screen.getByRole('button', { name: 'Edit Context' }));
    userEvent.clear(screen.getByLabelText('Context'));
    userEvent.type(screen.getByLabelText('Context'), 'New context{enter}');
    expect(await screen.findByText('New context')).toBeInTheDocument();
    expect(patchCalls(view.calls)[0].body).toEqual({ schemaVersion: 4, customFields: { txt: 'New context' }, version: 3 });

    userEvent.click(screen.getByRole('button', { name: 'Edit Score' }));
    userEvent.clear(screen.getByLabelText('Score'));
    userEvent.type(screen.getByLabelText('Score'), '42{enter}');
    expect(await screen.findByText('42')).toBeInTheDocument();
    expect(patchCalls(view.calls)[1].body).toEqual({ schemaVersion: 4, customFields: { num: 42 }, version: 4 });

    userEvent.click(screen.getByRole('button', { name: 'Edit Category' }));
    userEvent.click(await screen.findByRole('option', { name: 'Client' }));
    expect(await screen.findByText('Client')).toBeInTheDocument();
    expect(patchCalls(view.calls)[2].body).toEqual({ schemaVersion: 4, customFields: { sel: 'b' }, version: 5 });

    userEvent.click(screen.getByRole('button', { name: 'Edit Target date' }));
    fireEvent.change(screen.getByLabelText('Target date'), { target: { value: '31/12/2026' } });
    expect(await screen.findByText('31/12/2026')).toBeInTheDocument();
    expect(patchCalls(view.calls)[3].body).toEqual({ schemaVersion: 4, customFields: { dt: '2026-12-31' }, version: 6 });

    userEvent.click(screen.getByRole('button', { name: 'Edit Notes' }));
    const areaInput = screen.getByLabelText('Notes');
    userEvent.clear(areaInput);
    userEvent.type(areaInput, 'Line 1');
    fireEvent.keyDown(areaInput, { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(screen.queryByLabelText('Notes')).not.toBeInTheDocument());
    expect(screen.getByText('Line 1')).toBeInTheDocument();
    expect(patchCalls(view.calls)[4].body).toEqual({ schemaVersion: 4, customFields: { area: 'Line 1' }, version: 7 });

    userEvent.click(screen.getByRole('button', { name: 'Edit Billable' }));
    userEvent.click(screen.getByLabelText('Billable'));
    expect(await screen.findByText('Yes')).toBeInTheDocument();
    expect(patchCalls(view.calls)[5].body).toEqual({ schemaVersion: 4, customFields: { flag: true }, version: 8 });

    userEvent.click(screen.getByRole('button', { name: 'Edit Tags' }));
    userEvent.click(screen.getByLabelText('Opt Y'));
    userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Opt X, Opt Y')).toBeInTheDocument();
    expect(patchCalls(view.calls)[6].body).toEqual({ schemaVersion: 4, customFields: { multi: ['x', 'y'] }, version: 9 });
  });

  it('keeps focus on the new editor after dismissing a date or select with a pointer', async () => {
    const view = setupTaskApp('/tasks/t1', {
      'GET /tasks/t1': () => makeTask(),
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
    });

    await screen.findByRole('heading', { name: 'Original task title' });
    userEvent.click(screen.getByRole('button', { name: 'Edit Due date' }));
    expect(screen.getByLabelText('Due date')).toHaveFocus();
    userEvent.click(screen.getByRole('button', { name: 'Edit Estimate (minutes)' }));
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByLabelText('Estimate (minutes)')).toHaveFocus();
    expect(patchCalls(view.calls)).toHaveLength(0);

    userEvent.keyboard('{Escape}');
    await act(async () => { await Promise.resolve(); });
    userEvent.click(screen.getByRole('button', { name: 'Edit Priority' }));
    await screen.findByRole('listbox');
    userEvent.click(screen.getByRole('button', { name: 'Original task title' }));
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByLabelText('Title')).toHaveFocus();
    expect(patchCalls(view.calls)).toHaveLength(0);
  });

  it('cancels on Esc across field types without patching or closing an enclosing Drawer', async () => {
    const onDrawerChange = jest.fn();
    const apiDouble = fakeApi({
      'GET /directory/users*': directoryPayload,
      'GET /tasks/t1': () => makeTask(),
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'GET /tasks/t1/attachments': () => ({
        items: [],
        limits: { maxSizeBytes: 1024, maxFilesPerOwner: 5, allowedMimeTypes: ['text/plain'], inlineMimeTypes: [] },
      }),
      'GET /tasks/t1/comments*': () => ({ items: [], pageInfo: { limit: 50, hasNext: false, nextCursor: null } }),
    });
    const { element } = renderWithAccess(
      <Drawer open title="Task" onOpenChange={onDrawerChange}>
        <TaskDetailPanel taskId="t1" mode="drawer" />
      </Drawer>,
      { permissions: [], api: apiDouble.api, path: '/projects/p1/tasks?task=t1' },
    );
    render(element);

    const titleBtn = await screen.findByRole('button', { name: 'Original task title' });
    userEvent.click(titleBtn);
    const titleInput = screen.getByLabelText('Title');
    userEvent.type(titleInput, ' unsaved');
    fireEvent.keyDown(titleInput, { key: 'Escape' });
    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Original task title' })).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Edit Description' }));
    const descBox = screen.getByLabelText('Description');
    userEvent.type(descBox, ' extra');
    fireEvent.keyDown(descBox, { key: 'Escape' });
    expect(screen.queryByLabelText('Description')).not.toBeInTheDocument();
    expect(screen.getByText('Initial description.')).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Edit Priority' }));
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    userEvent.keyboard('{Escape}');
    userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('combobox', { name: 'Priority' })).not.toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Edit Due date' }));
    expect(screen.getByLabelText('Due date')).toBeInTheDocument();
    userEvent.keyboard('{Escape}');
    expect(screen.queryByLabelText('Due date')).not.toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Add label' }));
    const labelInput = screen.getByLabelText('Add label');
    userEvent.type(labelInput, 'temp');
    fireEvent.keyDown(labelInput, { key: 'Escape' });
    expect(screen.queryByPlaceholderText('Label name…')).not.toBeInTheDocument();

    expect(patchCalls(apiDouble.calls)).toHaveLength(0);
    expect(onDrawerChange).not.toHaveBeenCalled();
  });

  it('keeps the editor open with user value when validation fails', async () => {
    const view = setupTaskApp('/tasks/t1', {
      'GET /tasks/t1': () => makeTask(),
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
    });

    await screen.findByRole('heading', { name: 'Original task title' });

    // Blank title
    userEvent.click(screen.getByRole('button', { name: 'Original task title' }));
    const titleInput = screen.getByLabelText('Title');
    userEvent.clear(titleInput);
    userEvent.type(titleInput, '   {enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a task title.');
    expect(screen.getByLabelText('Title')).toHaveValue('   ');
    userEvent.keyboard('{Escape}');

    // Non-integer estimate
    userEvent.click(screen.getByRole('button', { name: 'Edit Estimate (minutes)' }));
    const estInput = screen.getByLabelText('Estimate (minutes)');
    userEvent.clear(estInput);
    userEvent.type(estInput, '12.5{enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The estimate must be an integer between 1 and 100,000 minutes.',
    );
    expect(screen.getByLabelText('Estimate (minutes)')).toHaveValue(12.5);
    userEvent.keyboard('{Escape}');

    // Overlong label
    userEvent.click(screen.getByRole('button', { name: 'Add label' }));
    const labelInput = screen.getByLabelText('Add label');
    const longLabel = 'x'.repeat(31);
    fireEvent.change(labelInput, { target: { value: longLabel } });
    fireEvent.keyDown(labelInput, { key: 'Enter' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Each label must not exceed 30 characters.');
    expect(screen.getByLabelText('Add label')).toHaveValue(longLabel);
    userEvent.keyboard('{Escape}');

    // Overlong description
    userEvent.click(screen.getByRole('button', { name: 'Edit Description' }));
    const descBox = screen.getByLabelText('Description');
    const longDesc = 'a'.repeat(2001);
    fireEvent.change(descBox, { target: { value: longDesc } });
    userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The description must not exceed 2,000 characters.',
    );
    expect(screen.getByLabelText('Description')).toHaveValue(longDesc);

    expect(patchCalls(view.calls)).toHaveLength(0);
  });

  it('shows conflict error, reloads task, preserves user draft, and retries with new version', async () => {
    let serverTask = makeTask({ version: 3 });
    let conflictOnce = true;
    const view = setupTaskApp('/tasks/t1', {
      'GET /tasks/t1': () => serverTask,
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'PATCH /tasks/t1': (body) => {
        const patch = body as UpdateTaskInput;
        if (conflictOnce) {
          conflictOnce = false;
          serverTask = makeTask({ title: 'Server updated title', version: 4 });
          throw new ApiError({ status: 409, code: 'CONCURRENT_UPDATE' });
        }
        serverTask = applyServerPatch(serverTask, patch);
        return serverTask;
      },
    });

    await screen.findByRole('heading', { name: 'Original task title' });
    userEvent.click(screen.getByRole('button', { name: 'Original task title' }));
    const titleInput = screen.getByLabelText('Title');
    userEvent.clear(titleInput);
    userEvent.type(titleInput, 'My attempted title{enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('This task was changed by someone else');
    await waitFor(() => expect(view.calls.filter((c) => c.route === 'GET /tasks/t1')).toHaveLength(2));
    expect(screen.getByLabelText('Title')).toHaveValue('My attempted title');

    userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'My attempted title' })).toBeInTheDocument();
    expect(patchCalls(view.calls)[1].body).toEqual({ title: 'My attempted title', version: 4 });
  });

  it('shows a saving indicator while patching and translates conflict messages in Vietnamese', async () => {
    await i18n.changeLanguage('vi');
    let resolvePatch!: (value: Task) => void;
    let current = makeTask();
    const view = setupTaskApp('/tasks/t1', {
      'GET /tasks/t1': () => current,
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'PATCH /tasks/t1': (body) =>
        new Promise<Task>((resolve) => {
          resolvePatch = (next) => {
            current = next;
            resolve(next);
          };
          void body;
        }),
    });

    await screen.findByRole('heading', { name: 'Original task title' });
    userEvent.click(screen.getByRole('button', { name: 'Original task title' }));
    const titleInput = screen.getByLabelText('Tiêu đề');
    userEvent.clear(titleInput);
    userEvent.type(titleInput, 'Đang lưu{enter}');

    expect(await screen.findByRole('status')).toHaveTextContent('Đang lưu…');
    resolvePatch(makeTask({ title: 'Đang lưu', version: 4 }));
    expect(await screen.findByRole('heading', { name: 'Đang lưu' })).toBeInTheDocument();
    view.unmount();

    setupTaskApp('/tasks/t1', {
      'GET /tasks/t1': () => makeTask({ version: 4 }),
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'PATCH /tasks/t1': () => {
        throw new ApiError({ status: 409, code: 'CONCURRENT_UPDATE' });
      },
    });
    await screen.findByRole('heading', { name: 'Original task title' });
    userEvent.click(screen.getByRole('button', { name: 'Original task title' }));
    const viInput = screen.getByLabelText('Tiêu đề');
    userEvent.clear(viInput);
    userEvent.type(viInput, 'Bản xung đột{enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Công việc này đã được người khác thay đổi');
  });

  it('keeps editor open and allows retrying after a network error', async () => {
    let failOnce = true;
    let current = makeTask();
    const view = setupTaskApp('/tasks/t1', {
      'GET /tasks/t1': () => current,
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
      'PATCH /tasks/t1': (body) => {
        if (failOnce) {
          failOnce = false;
          throw new ApiError({ status: 0 });
        }
        current = applyServerPatch(current, body as UpdateTaskInput);
        return current;
      },
    });

    await screen.findByRole('heading', { name: 'Original task title' });
    userEvent.click(screen.getByRole('button', { name: 'Original task title' }));
    const titleInput = screen.getByLabelText('Title');
    userEvent.clear(titleInput);
    userEvent.type(titleInput, 'Offline draft{enter}');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toHaveValue('Offline draft');

    userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Offline draft' })).toBeInTheDocument();
    expect(patchCalls(view.calls)).toHaveLength(2);
  });

  it('renders plain read-only values without inline editors when lacking permission or project is locked', async () => {
    mockMe = 'outsider';
    const view1 = setupTaskApp('/tasks/t1', {
      'GET /tasks/t1': () =>
        makeTask({
          schemaVersion: 1,
          fields: [
            {
              key: 'ctx',
              label: 'Context',
              type: 'text',
              required: false,
              defaultValue: null,
              helpText: null,
              order: 0,
              active: true,
              config: {},
              options: [],
            },
          ],
          customFields: { ctx: 'Read only text' },
        }),
      'GET /projects/p1': () => makeProject(),
      'GET /projects/p1/members': () => membersPayload,
    });

    const heading = await screen.findByRole('heading', { name: 'Original task title' });
    expect(within(heading).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove label/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add label' })).not.toBeInTheDocument();
    expect(screen.getByText('Read only text')).toBeInTheDocument();
    view1.unmount();

    // Even manager sees no inline editors on an archived project
    mockMe = 'boss';
    setupTaskApp('/tasks/t1', {
      'GET /tasks/t1': () => makeTask(),
      'GET /projects/p1': () => makeProject({ status: 'archived', myRole: 'manager' }),
      'GET /projects/p1/members': () => membersPayload,
    });
    const archivedHeading = await screen.findByRole('heading', { name: 'Original task title' });
    expect(within(archivedHeading).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove label/ })).not.toBeInTheDocument();
  });
});
