import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import type { League, LeagueMember } from '@/types/leagues';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: authenticatedFetchMock }));

import { TeamSettingsPanel } from './TeamSettingsPanel';

const league = {
  id: 'league-1',
  name: 'Snapshot League',
  ownerId: 'user-1',
  categories: [],
} as unknown as League;
const currentMember = {
  id: 'member-2',
  leagueId: 'league-1',
  userId: 'user-2',
  role: 'member',
  teamName: 'Second Team',
} as LeagueMember;

it.each([
  ['a nested error', { error: { message: 'Something broke.', code: 'INTERNAL_ERROR' } }],
  ['a string error', { error: 'Something broke.' }],
])('says why leaving failed when the answer carries %s', async (_label, body) => {
  authenticatedFetchMock.mockResolvedValue(Response.json(body, { status: 500 }));
  render(
    <TeamSettingsPanel
      league={league}
      currentUserId="user-2"
      currentMember={currentMember}
      onMemberChange={vi.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Leave league' }));
  const dialog = await screen.findByRole('alertdialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Leave league' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Something broke.');
});
