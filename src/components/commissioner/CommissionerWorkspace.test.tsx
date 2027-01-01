import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';

import type { CommissionerLeague } from '@/server/leagues/commissionerReadModel';

import CommissionerWorkspace from './CommissionerWorkspace';

const mocks = vi.hoisted(() => ({ fetchApi: vi.fn(), push: vi.fn(), refresh: vi.fn() }));

vi.mock('@/lib/api', () => ({ fetchApi: mocks.fetchApi }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));

const joinedAt = '2026-02-01T00:00:00.000Z';

function league(overrides: Partial<CommissionerLeague> = {}): CommissionerLeague {
  return {
    id: 'league-1',
    name: 'Keepers League',
    inviteCode: 'KEEP01',
    maxTeams: 8,
    joinStatus: 'open',
    memberRemovalOpen: true,
    memberRemovalClosedReason: null,
    nextSeason: null,
    members: [
      {
        userId: 'owner',
        teamName: 'Owner FC',
        managerName: 'Olive',
        isOwner: true,
        isCoCommissioner: false,
        joinedAt,
      },
      {
        userId: 'alpha',
        teamName: 'Alpha FC',
        managerName: 'Alex',
        isOwner: false,
        isCoCommissioner: false,
        joinedAt,
      },
    ],
    ...overrides,
  };
}

function memberRow(teamName: string) {
  return screen.getByRole('row', { name: new RegExp(teamName) });
}

describe('CommissionerWorkspace', () => {
  beforeEach(() => {
    mocks.fetchApi.mockReset();
    mocks.refresh.mockReset();
    mocks.push.mockReset();
  });

  it('shows the real members of the selected league and links to its settings', () => {
    render(<CommissionerWorkspace leagues={[league()]} selectedLeagueId="league-1" />);

    expect(screen.getByRole('heading', { level: 1, name: 'Keepers League' })).toBeInTheDocument();
    expect(screen.getByText(/2 of 8 teams/)).toHaveTextContent('Invite code KEEP01');
    expect(
      screen.getByText(
        'Anyone with the link or code can join until the league is full, its fixtures are set or the draft starts.'
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share invite' })).toBeInTheDocument();
    expect(memberRow('Owner FC')).toHaveTextContent('Olive · Owner');
    expect(
      within(memberRow('Owner FC')).queryByRole('button', { name: /Remove/ })
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'League settings' })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=league-settings'
    );
  });

  it.each([
    ['competition_published', 'The fixtures are set, so no one else can join.'],
    ['draft_started', 'The draft has started, so no one else can join.'],
    ['full', 'Every spot is taken, so no one else can join.'],
  ] as const)('swaps the invite for the reason once joining closes (%s)', (joinStatus, reason) => {
    render(
      <CommissionerWorkspace leagues={[league({ joinStatus })]} selectedLeagueId="league-1" />
    );

    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.queryByText('KEEP01')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Share invite' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New invite code' })).not.toBeInTheDocument();
  });

  it('makes a manager a co-commissioner and takes it back, each after a confirmation', async () => {
    mocks.fetchApi.mockResolvedValue({ success: true, data: { role: 'admin' } });
    const { rerender } = render(
      <CommissionerWorkspace leagues={[league()]} selectedLeagueId="league-1" />
    );
    const row = () => within(memberRow('Alpha FC'));

    fireEvent.click(row().getByRole('button', { name: 'Make co-commissioner: Alpha FC' }));
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('fix rosters including yours');
    expect(mocks.fetchApi).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Make co-commissioner' }));

    await waitFor(() =>
      expect(screen.getByText('Alpha FC is now a co-commissioner.')).toHaveFocus()
    );
    expect(mocks.fetchApi).toHaveBeenLastCalledWith('leagues/league-1/members', {
      method: 'POST',
      body: JSON.stringify({
        action: 'updateMember',
        updates: { role: 'admin' },
        targetUserId: 'alpha',
      }),
    });
    expect(mocks.refresh).toHaveBeenCalled();

    const base = league();
    rerender(
      <CommissionerWorkspace
        leagues={[
          league({ members: [base.members[0], { ...base.members[1], isCoCommissioner: true }] }),
        ]}
        selectedLeagueId="league-1"
      />
    );
    expect(memberRow('Alpha FC')).toHaveTextContent('Alex · Co-commissioner');
    fireEvent.click(row().getByRole('button', { name: 'Remove co-commissioner: Alpha FC' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove co-commissioner' }));

    expect(await screen.findByText('Alpha FC is no longer a co-commissioner.')).toBeInTheDocument();
    expect(mocks.fetchApi).toHaveBeenLastCalledWith('leagues/league-1/members', {
      method: 'POST',
      body: JSON.stringify({
        action: 'updateMember',
        updates: { role: 'member' },
        targetUserId: 'alpha',
      }),
    });
  });

  it('removes a manager after confirmation and refreshes the persisted list', async () => {
    mocks.fetchApi.mockResolvedValue({
      success: true,
      data: { memberCount: 1, inviteCode: 'NEWCODE2' },
    });
    const { rerender } = render(
      <CommissionerWorkspace leagues={[league()]} selectedLeagueId="league-1" />
    );

    fireEvent.click(within(memberRow('Alpha FC')).getByRole('button', { name: 'Remove Alpha FC' }));
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('The invite code changes');
    fireEvent.click(screen.getByRole('button', { name: 'Remove manager' }));

    await waitFor(() =>
      expect(mocks.fetchApi).toHaveBeenCalledWith('leagues/league-1/members', {
        method: 'POST',
        body: JSON.stringify({ action: 'removeMember', targetUserId: 'alpha' }),
      })
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Alpha FC was removed. The new invite code is NEWCODE2. The old code and link no longer work.'
    );
    expect(mocks.refresh).toHaveBeenCalled();

    rerender(
      <CommissionerWorkspace
        leagues={[league({ inviteCode: 'NEWCODE2' })]}
        selectedLeagueId="league-1"
      />
    );
    expect(screen.getByText(/of 8 teams/)).toHaveTextContent('Invite code NEWCODE2');
  });

  it('gets a new invite code only after confirmation', async () => {
    mocks.fetchApi.mockResolvedValue({ success: true, data: { inviteCode: 'NEWCODE2' } });
    render(<CommissionerWorkspace leagues={[league()]} selectedLeagueId="league-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'New invite code' }));
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(
      'The old code and invite link stop working.'
    );
    expect(mocks.fetchApi).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Get new code' }));

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(mocks.fetchApi).toHaveBeenCalledExactlyOnceWith('leagues/league-1/invite/rotate', {
      method: 'POST',
    });
    expect(screen.getByRole('status')).toHaveTextContent('The new invite code is NEWCODE2.');
  });

  it('says the invite code did not change when the request fails', async () => {
    mocks.fetchApi.mockRejectedValue(new Error('Failed to rotate invite code.'));
    render(<CommissionerWorkspace leagues={[league()]} selectedLeagueId="league-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'New invite code' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Get new code' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Invite code not changed. Try again.')
    );
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it.each([
    'Managers can only be removed before the draft starts.',
    'The season is published, so managers can no longer be removed or leave.',
  ])('shows why removal is closed: %s', (reason) => {
    render(
      <CommissionerWorkspace
        leagues={[league({ memberRemovalOpen: false, memberRemovalClosedReason: reason })]}
        selectedLeagueId="league-1"
      />
    );

    expect(
      within(memberRow('Alpha FC')).queryByRole('button', { name: /Remove/ })
    ).not.toBeInTheDocument();
    expect(screen.getByText(reason)).toBeInTheDocument();
  });

  it('announces a refused command without refreshing', async () => {
    mocks.fetchApi.mockRejectedValue(new Error('Only the league owner can transfer ownership.'));
    render(<CommissionerWorkspace leagues={[league()]} selectedLeagueId="league-1" />);

    fireEvent.click(
      within(memberRow('Alpha FC')).getByRole('button', { name: 'Make owner: Alpha FC' })
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Transfer ownership' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only the league owner can transfer ownership.'
    );
    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it('keeps its live regions mounted before any outcome so announcements are not missed', () => {
    render(<CommissionerWorkspace leagues={[league()]} selectedLeagueId="league-1" />);

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
  });

  it('switches league through the URL when the owner has several leagues', () => {
    render(
      <CommissionerWorkspace
        leagues={[league(), league({ id: 'league-2', name: 'Second League' })]}
        selectedLeagueId="league-1"
      />
    );

    fireEvent.change(screen.getByLabelText('League'), { target: { value: 'league-2' } });

    expect(mocks.push).toHaveBeenCalledWith('/commissioner?league=league-2');
  });

  describe('next season', () => {
    const nextSeason = { fromSeasonId: 'season-2026', year: 2027, availableFrom: null };
    const startButton = () => screen.queryByRole('button', { name: 'Start next season' });

    it('starts it after confirmation and goes to draft setup', async () => {
      mocks.fetchApi.mockResolvedValue({ success: true, data: { seasonId: 's', year: 2027 } });
      render(
        <CommissionerWorkspace leagues={[league({ nextSeason })]} selectedLeagueId="league-1" />
      );

      fireEvent.click(startButton()!);
      const dialog = await screen.findByRole('alertdialog');
      expect(dialog).toHaveTextContent('Every roster is cleared');
      expect(dialog).toHaveTextContent('Chat and boards start empty');
      expect(dialog).toHaveTextContent('anyone who is muted stays muted');
      expect(mocks.fetchApi).not.toHaveBeenCalled();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Start 2027 season' }));

      await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/leagues/league-1?tab=draft'));
      expect(mocks.fetchApi).toHaveBeenCalledWith('leagues/league-1/seasons', {
        method: 'POST',
        body: JSON.stringify({ fromSeasonId: 'season-2026' }),
      });
    });

    it('shows why it was refused and stays on the page', async () => {
      mocks.fetchApi.mockRejectedValue(new Error('The next season has already started.'));
      render(
        <CommissionerWorkspace leagues={[league({ nextSeason })]} selectedLeagueId="league-1" />
      );

      fireEvent.click(startButton()!);
      fireEvent.click(await screen.findByRole('button', { name: 'Start 2027 season' }));

      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent('The next season has already started.')
      );
      expect(mocks.push).not.toHaveBeenCalled();
    });

    it('gives the date instead of a button while stats can still be corrected', () => {
      const waiting = { ...nextSeason, availableFrom: '2026-09-03T09:00:00.000Z' };
      render(
        <CommissionerWorkspace
          leagues={[league({ nextSeason: waiting })]}
          selectedLeagueId="league-1"
        />
      );

      expect(screen.getByText(/You can start it from .*2026/)).toBeInTheDocument();
      expect(startButton()).not.toBeInTheDocument();
    });

    it('is hidden while a season is being played', () => {
      render(<CommissionerWorkspace leagues={[league()]} selectedLeagueId="league-1" />);

      expect(startButton()).not.toBeInTheDocument();
    });
  });
});
