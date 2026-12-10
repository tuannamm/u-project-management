import { render, screen, waitFor } from '@testing-library/react';
import { resolveActivityActor } from '../pages/resource/project/activityFormat';
import { fakeApi, renderWithAccess } from '../testUtils';
import { useUserNames } from './useUserNames';

function Names({ ids }: { ids: string[] }) {
  const nameOf = useUserNames(ids);
  return (
    <ul>
      {ids.map((id) => (
        <li key={id}>{nameOf(id)}</li>
      ))}
    </ul>
  );
}

const mount = (ids: string[]) => {
  const fake = fakeApi({ 'GET /directory/users*': () => ({ items: [{ userId: 'u1', username: 'a', displayName: 'Trần Anh' }] }) });
  render(renderWithAccess(<Names ids={ids} />, { permissions: [], api: fake.api }).element);
  return fake;
};

it("shows 'Hệ thống' for system ids and never sends them to the directory", async () => {
  const fake = mount(['system:reservation-cleanup', 'u1']);
  expect(screen.getByText('Hệ thống')).toBeInTheDocument();
  expect(await screen.findByText('Trần Anh')).toBeInTheDocument();
  await waitFor(() => expect(fake.calls).toHaveLength(1));
  expect(decodeURIComponent(fake.calls[0].route)).not.toContain('system:');
});

it('makes no directory call when only system ids are given', () => {
  const fake = mount(['system:reservation-cleanup']);
  expect(fake.calls).toHaveLength(0);
});

it('labels an activity actor with a system id as Hệ thống', () => {
  const actor = { type: 'user' as const, id: 'system:reservation-cleanup', label: 'system:reservation-cleanup' };
  expect(resolveActivityActor(actor, () => 'x')).toBe('Hệ thống');
});
