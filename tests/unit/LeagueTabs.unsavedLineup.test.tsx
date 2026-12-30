import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => vi.fn());
const openTab = vi.hoisted(() => ({ current: 'lineup' }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/leagues/league-1',
  useRouter: () => ({ push }),
  useSearchParams: () => ({ get: (key: string) => (key === 'tab' ? openTab.current : null) }),
}));
vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }),
}));
const { SettingsStub } = vi.hoisted(() => ({
  SettingsStub({ onUnsavedChange }: { onUnsavedChange: (unsaved: boolean) => void }) {
    return <button onClick={() => onUnsavedChange(true)}>Change a setting</button>;
  },
}));
vi.mock('@/components/league/leagueTabPanels', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  LeagueSettingsPanel: SettingsStub,
  TeamSettingsPanel: SettingsStub,
  LeagueMyTeamPanel: ({ onUnsavedChange }: { onUnsavedChange: (changes: number) => void }) => (
    <>
      <button onClick={() => onUnsavedChange(2)}>Move two players</button>
      <button onClick={() => onUnsavedChange(0)}>Confirm them</button>
    </>
  ),
}));

import LeagueTabs from '@/components/league/LeagueTabs';
import { leavePage } from '@/components/ui/useLeaveGuard';
import type { League, LeagueMember } from '@/types/leagues';

const league = {
  id: 'league-1',
  name: 'Test League',
  type: 'private',
  ownerId: 'user-1',
  maxTeams: 12,
  categories: ['goals'],
  createdAt: '2026-06-01T00:00:00.000Z',
  status: 'completed',
} as unknown as League;
const members = [
  { id: 'member-1', leagueId: 'league-1', userId: 'user-1', role: 'owner', teamName: 'Mine' },
] as unknown as LeagueMember[];

const openMatchups = () =>
  fireEvent.click(
    within(screen.getByRole('navigation', { name: 'League sections' })).getByRole('button', {
      name: 'Matchups',
    })
  );

describe('leaving My Team with unconfirmed changes', () => {
  beforeEach(() => {
    push.mockClear();
    render(<LeagueTabs league={league} members={members} currentUserId="user-1" />);
  });

  it('asks first, and stays when the coach keeps editing', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Move two players' }));
    openMatchups();
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('2 lineup changes are not confirmed yet and will be lost.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(push).not.toHaveBeenCalled();

    openMatchups();
    fireEvent.click(await screen.findByRole('button', { name: 'Leave without saving' }));
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/leagues/league-1?tab=matchups', { scroll: false })
    );
  });

  it('asks before the My Team tab drops the round being edited, and only then', async () => {
    const openMyTeam = () =>
      fireEvent.click(
        within(screen.getByRole('navigation', { name: 'League sections' })).getByRole('button', {
          name: 'My Team',
        })
      );
    fireEvent.click(screen.getByRole('button', { name: 'Move two players' }));
    openMyTeam();
    expect(push).toHaveBeenCalledTimes(1);

    window.history.replaceState(null, '', '/leagues/league-1?tab=lineup&round=5');
    openMyTeam();
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(push).toHaveBeenCalledTimes(1);
    window.history.replaceState(null, '', '/');
  });

  it('does not ask once the changes are confirmed', () => {
    fireEvent.click(screen.getByRole('button', { name: 'Move two players' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm them' }));
    openMatchups();
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('asks when a control outside the page, such as the league switcher, leaves it', async () => {
    const switchLeague = vi.fn();
    fireEvent.click(screen.getByRole('button', { name: 'Move two players' }));
    act(() => leavePage(switchLeague));
    const dialog = await screen.findByRole('alertdialog');
    expect(switchLeague).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Leave without saving' }));
    await waitFor(() => expect(switchLeague).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Confirm them' }));
    leavePage(switchLeague);
    expect(switchLeague).toHaveBeenCalledTimes(2);
  });
});

describe.each(['league-settings', 'team-settings'])('leaving %s with unsaved changes', (tab) => {
  afterEach(() => {
    openTab.current = 'lineup';
  });

  it('asks with the same dialog as My Team', async () => {
    push.mockClear();
    openTab.current = tab;
    render(<LeagueTabs league={league} members={members} currentUserId="user-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Change a setting' }));
    openMatchups();

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      'Your changes to these settings are not saved yet and will be lost.'
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(push).not.toHaveBeenCalled();
  });
});
