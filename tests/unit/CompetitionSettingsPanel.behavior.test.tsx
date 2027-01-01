import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CompetitionSettingsPanel } from '@/components/league/settings/CompetitionSettingsPanel';
import type { LeagueFixtureGenerationMode } from '@/types/leagues';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: authenticatedFetchMock,
}));

function competitionRules(fixtureGenerationMode: LeagueFixtureGenerationMode) {
  return {
    seasonStartAflRound: 1,
    regularSeasonRounds: 18,
    finalsTeams: 4 as const,
    fixtureGenerationMode,
    lockPolicy: 'INDIVIDUAL_GAME_START' as const,
    interchangeSlots: 4,
    standingsTieBreakCategory: 'goals' as const,
    excludedAflRounds: [],
  };
}

function competitionPayload(fixtureGenerationMode: LeagueFixtureGenerationMode) {
  return {
    success: true,
    data: {
      canManage: true,
      teamCount: 8,
      maxTeams: 12,
      rosterSize: 22,
      categories: ['goals'],
      status: 'SETUP',
      fixtureVersion: 0,
      publishedAt: null,
      rules: competitionRules(fixtureGenerationMode),
      rounds: [],
      audit: [],
    },
  };
}

function response(payload: unknown, ok = true) {
  return { ok, status: ok ? 200 : 500, json: async () => payload };
}

function Harness({
  leagueId,
  onUnsavedChange,
}: {
  leagueId: string;
  onUnsavedChange?: (unsaved: boolean) => void;
}) {
  const [fixtureGenerationMode, setFixtureGenerationMode] =
    useState<LeagueFixtureGenerationMode>('AUTOMATIC');

  return (
    <CompetitionSettingsPanel
      leagueId={leagueId}
      currentUserId="user-1"
      fixtureGenerationMode={fixtureGenerationMode}
      onFixtureGenerationModeChange={setFixtureGenerationMode}
      onUnsavedChange={onUnsavedChange}
    />
  );
}

describe('CompetitionSettingsPanel fixture generation', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  it('saves the fixture mode selected through the shared competition rules state', async () => {
    authenticatedFetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as {
          rules: ReturnType<typeof competitionRules>;
        };
        return Promise.resolve(response({ success: true, data: { rules: body.rules } }));
      }
      return Promise.resolve(response(competitionPayload('AUTOMATIC')));
    });

    render(<Harness leagueId="league-1" />);

    const fixtureSelect = await screen.findByLabelText('Fixture generation');
    fireEvent.change(fixtureSelect, { target: { value: 'MANUAL' } });
    expect(fixtureSelect).toHaveValue('MANUAL');
    fireEvent.click(screen.getByRole('button', { name: 'Save rules' }));

    await waitFor(() => {
      const putCall = authenticatedFetchMock.mock.calls.find(
        ([, init]) => (init as RequestInit | undefined)?.method === 'PUT'
      );
      expect(putCall).toBeDefined();
      const body = JSON.parse(String((putCall?.[1] as RequestInit).body)) as {
        rules: { fixtureGenerationMode: string };
      };
      expect(body.rules.fixtureGenerationMode).toBe('MANUAL');
    });
    expect(await screen.findByText(/Competition rules saved/)).toBeInTheDocument();
  });

  it('ignores a stale competition response after the league changes', async () => {
    let resolveFirst: ((value: ReturnType<typeof response>) => void) | undefined;
    const firstResponse = new Promise<ReturnType<typeof response>>((resolve) => {
      resolveFirst = resolve;
    });

    authenticatedFetchMock.mockImplementation((url: string) => {
      if (url.includes('/league-1/')) return firstResponse;
      return Promise.resolve(response(competitionPayload('MANUAL')));
    });

    const { rerender } = render(<Harness leagueId="league-1" />);
    rerender(<Harness leagueId="league-2" />);

    expect(await screen.findByLabelText('Fixture generation')).toHaveValue('MANUAL');
    resolveFirst?.(response(competitionPayload('AUTOMATIC')));
    await firstResponse;

    expect(screen.getByLabelText('Fixture generation')).toHaveValue('MANUAL');
  });

  it('preserves publication feedback while refreshing the published snapshot', async () => {
    let published = false;
    authenticatedFetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        published = true;
        return Promise.resolve(response({ success: true, data: { fixtureVersion: 1 } }));
      }

      const payload = competitionPayload('AUTOMATIC');
      if (published) {
        payload.data.status = 'PUBLISHED';
        payload.data.fixtureVersion = 1;
      }
      return Promise.resolve(response(payload));
    });

    render(<Harness leagueId="league-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Publish competition' }));
    const publishDialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(publishDialog).getByRole('button', { name: 'Publish competition' }));

    expect(
      await screen.findByText('Competition published as fixture version 1.')
    ).toBeInTheDocument();
    expect(await screen.findByText(/Fixture version 1 was published/)).toBeInTheDocument();
  });

  it('reports changed rules as unsaved until they are saved', async () => {
    authenticatedFetchMock.mockImplementation((_url: string, init?: RequestInit) =>
      Promise.resolve(
        response(
          init?.method === 'PUT'
            ? { success: true, data: { rules: JSON.parse(String(init.body)).rules } }
            : competitionPayload('AUTOMATIC')
        )
      )
    );
    const onUnsavedChange = vi.fn();
    render(<Harness leagueId="league-1" onUnsavedChange={onUnsavedChange} />);

    const byes = await screen.findByLabelText(/AFL rounds to skip|Excluded/i);
    expect(onUnsavedChange).toHaveBeenLastCalledWith(false);
    fireEvent.change(byes, { target: { value: '12,13' } });
    expect(onUnsavedChange).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(onUnsavedChange).toHaveBeenLastCalledWith(false));
  });

  it('warns before publishing shuts out imported teams nobody has claimed', async () => {
    authenticatedFetchMock.mockImplementation((url: string) =>
      Promise.resolve(
        response(
          url.endsWith('/migration-slots')
            ? { success: true, data: { slots: [{ status: 'UNCLAIMED' }, { status: 'CLAIMED' }] } }
            : competitionPayload('AUTOMATIC')
        )
      )
    );

    render(<Harness leagueId="league-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Publish competition' }));
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(
      'No one can join after this, so your 4 open spots stay empty. 1 imported team has not been claimed.'
    );
  });

  it('shows every publish refusal detail and re-enables the buttons', async () => {
    authenticatedFetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return Promise.resolve(
          response(
            {
              success: false,
              error: 'Not ready',
              details: ['Need an even team count.', 'Set the finals size.'],
            },
            false
          )
        );
      }
      return Promise.resolve(response(competitionPayload('AUTOMATIC')));
    });

    render(<Harness leagueId="league-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Publish competition' }));
    const publishDialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(publishDialog).getByRole('button', { name: 'Publish competition' }));

    expect(
      await screen.findByText('Need an even team count. Set the finals size.')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish competition' })).toBeEnabled();
  });

  it('falls back to the action message when a rules save fails without an error', async () => {
    authenticatedFetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return Promise.resolve(response({ success: false }, false));
      return Promise.resolve(response(competitionPayload('AUTOMATIC')));
    });

    render(<Harness leagueId="league-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Save rules' }));

    expect(
      await screen.findByText(
        'We cannot confirm your change was saved. Reload the page to check, then try again.'
      )
    ).toBeInTheDocument();
  });
});

describe('CompetitionSettingsPanel fixture editing', () => {
  const teams = ['a', 'b', 'c', 'd'].map((id) => ({
    id,
    teamName: `Team ${id.toUpperCase()}`,
    draftSlot: null,
  }));
  type Pairing = { id: string; homeMemberId: string; awayMemberId: string };
  function publishedPayload(rounds: Array<{ status: string; matchups: Pairing[] }>) {
    const payload = competitionPayload('AUTOMATIC');
    return {
      ...payload,
      data: {
        ...payload.data,
        status: 'PUBLISHED',
        fixtureVersion: 1,
        teams,
        rounds: rounds.map(({ status, matchups }, index) => ({
          id: `round-${index + 1}`,
          round: index + 1,
          aflRound: null,
          phase: 'REGULAR',
          status,
          startsAt: null,
          fallbackLockAt: null,
          matchups: matchups.map((matchup) => ({
            ...matchup,
            bracketKey: null,
            byeMemberId: null,
          })),
        })),
      },
    };
  }
  const pairing = (id: string, homeMemberId = 'a', awayMemberId = 'b'): Pairing => ({
    id,
    homeMemberId,
    awayMemberId,
  });
  const twoRounds = () =>
    publishedPayload([
      { status: 'OPEN', matchups: [pairing('m1')] },
      { status: 'OPEN', matchups: [pairing('m2')] },
    ]);
  const fixture = (name: string) => within(screen.getByRole('group', { name }));
  const isWrite = (init?: RequestInit) => Boolean(init?.method);

  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  it('shows a refusal in its own row, and swaps the two teams from there', async () => {
    const round = (first: Pairing, second: Pairing) =>
      publishedPayload([{ status: 'SCHEDULED', matchups: [first, second] }]);
    let server = round(pairing('m1'), pairing('m2', 'c', 'd'));
    const sent: unknown[] = [];
    authenticatedFetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      if (!isWrite(init)) return Promise.resolve(response(server));
      const body = JSON.parse(String(init?.body));
      sent.push(body);
      if (body.action === 'SAVE_FIXTURE') {
        return Promise.resolve(
          response({ error: 'Team C v Team D is already set for Round 1.' }, false)
        );
      }
      server = round(pairing('m1', 'c', 'b'), pairing('m2', 'a', 'd'));
      return Promise.resolve(response({ success: true }));
    });
    render(<Harness leagueId="league-1" />);
    await screen.findByLabelText('Round');
    const row = () => within(screen.getAllByRole('group', { name: 'Round 1, fixture' })[0]);

    fireEvent.change(row().getByLabelText('Home team'), { target: { value: 'c' } });
    expect(row().queryByRole('button', { name: /Swap/ })).not.toBeInTheDocument();
    fireEvent.click(row().getByRole('button', { name: 'Save fixture' }));

    const refusal = await row().findByRole('alert');
    expect(refusal).toHaveTextContent('Team C v Team D is already set for Round 1.');
    await waitFor(() => expect(refusal).toHaveFocus());

    fireEvent.click(row().getByRole('button', { name: 'Swap Team A and Team C' }));
    expect(await row().findByRole('status')).toHaveTextContent('Teams swapped.');
    expect(sent.at(-1)).toEqual({
      action: 'SWAP_TEAMS',
      round: 1,
      matchupId: 'm1',
      outgoingMemberId: 'a',
      incomingMemberId: 'c',
    });
    const other = within(screen.getAllByRole('group', { name: 'Round 1, fixture' })[1]);
    await waitFor(() => expect(other.getByLabelText('Home team')).toHaveValue('a'));
  });

  it('keeps the picked round and unsaved changes to other rounds while one fixture saves', async () => {
    let server = twoRounds();
    let finishReload: () => void = () => {};
    authenticatedFetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      if (isWrite(init)) {
        server = publishedPayload([
          { status: 'OPEN', matchups: [pairing('m1', 'c', 'b')] },
          { status: 'OPEN', matchups: [pairing('m2')] },
        ]);
        return Promise.resolve(response({ success: true, data: {} }));
      }
      if (server.data.rounds[0].matchups[0].homeMemberId === 'a') {
        return Promise.resolve(response(server));
      }
      return new Promise((resolve) => {
        finishReload = () => resolve(response(server));
      });
    });
    render(<Harness leagueId="league-1" />);

    fireEvent.change(await screen.findByLabelText('Round'), { target: { value: 'round-2' } });
    fireEvent.change(fixture('Round 2, fixture').getByLabelText('Away team'), {
      target: { value: 'd' },
    });
    fireEvent.change(fixture('Round 1, fixture').getByLabelText('Home team'), {
      target: { value: 'c' },
    });
    fireEvent.click(fixture('Round 1, fixture').getByRole('button', { name: 'Save fixture' }));

    expect(await screen.findByText(/Round 1 fixture saved/)).toBeInTheDocument();
    expect(screen.queryByText('Loading competition settings.')).not.toBeInTheDocument();
    expect(
      fixture('Round 2, fixture').getByRole('button', { name: 'Save fixture' })
    ).toBeDisabled();
    finishReload();

    await waitFor(() =>
      expect(
        fixture('Round 2, fixture').getByRole('button', { name: 'Save fixture' })
      ).toBeEnabled()
    );
    expect(screen.getByLabelText('Round')).toHaveValue('round-2');
    expect(fixture('Round 2, fixture').getByLabelText('Away team')).toHaveValue('d');
    expect(fixture('Round 1, fixture').getByLabelText('Home team')).toHaveValue('c');
  });

  it('empties the new-fixture row once the added fixture is listed', async () => {
    let added = false;
    authenticatedFetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      if (isWrite(init)) added = true;
      return Promise.resolve(
        response(
          isWrite(init)
            ? { success: true, data: {} }
            : publishedPayload([{ status: 'OPEN', matchups: added ? [pairing('m1')] : [] }])
        )
      );
    });
    render(<Harness leagueId="league-1" />);

    await screen.findByLabelText('Round');
    const newRow = fixture('Round 1, new fixture');
    fireEvent.change(newRow.getByLabelText('Home team'), { target: { value: 'a' } });
    fireEvent.change(newRow.getByLabelText('Away team'), { target: { value: 'b' } });
    fireEvent.click(newRow.getByRole('button', { name: 'Add fixture' }));

    await screen.findByRole('group', { name: 'Round 1, fixture' });
    await waitFor(() =>
      expect(fixture('Round 1, new fixture').getByLabelText('Home team')).toHaveValue('')
    );
    expect(fixture('Round 1, new fixture').getByLabelText('Away team')).toHaveValue('');
  });

  it('keeps showing what was saved when the reload after it fails', async () => {
    let saved = false;
    authenticatedFetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      if (isWrite(init)) {
        saved = true;
        return Promise.resolve(response({ success: true, data: {} }));
      }
      return Promise.resolve(saved ? response(null, false) : response(twoRounds()));
    });
    render(<Harness leagueId="league-1" />);

    await screen.findByLabelText('Round');
    fireEvent.change(fixture('Round 1, fixture').getByLabelText('Home team'), {
      target: { value: 'c' },
    });
    fireEvent.click(fixture('Round 1, fixture').getByRole('button', { name: 'Save fixture' }));

    expect(await screen.findByText(/Competition settings did not load/)).toBeInTheDocument();
    expect(fixture('Round 1, fixture').getByLabelText('Home team')).toHaveValue('c');
  });

  it("shows a finalised round's own teams, not an unsaved change made before it finalised", async () => {
    let saved = false;
    authenticatedFetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      if (isWrite(init)) {
        saved = true;
        return Promise.resolve(response({ success: true, data: {} }));
      }
      return Promise.resolve(
        response(
          publishedPayload([
            { status: saved ? 'FINAL' : 'OPEN', matchups: [pairing('m1')] },
            { status: 'OPEN', matchups: [pairing('m2')] },
          ])
        )
      );
    });
    render(<Harness leagueId="league-1" />);

    await screen.findByLabelText('Round');
    fireEvent.change(fixture('Round 1, fixture').getByLabelText('Home team'), {
      target: { value: 'c' },
    });
    fireEvent.click(fixture('Round 2, fixture').getByRole('button', { name: 'Save fixture' }));

    expect(await screen.findByText('Team A v Team B')).toBeInTheDocument();
  });

  it('drops the old league and its unsaved changes when the league changes', async () => {
    let finishSecond: () => void = () => {};
    authenticatedFetchMock.mockImplementation((url: string) =>
      url.includes('/league-1/')
        ? Promise.resolve(response(twoRounds()))
        : new Promise((resolve) => {
            finishSecond = () => resolve(response(twoRounds()));
          })
    );
    const { rerender } = render(<Harness leagueId="league-1" />);
    await screen.findByLabelText('Round');
    fireEvent.change(fixture('Round 1, new fixture').getByLabelText('Home team'), {
      target: { value: 'c' },
    });

    rerender(<Harness leagueId="league-2" />);
    expect(screen.getByText('Loading competition settings.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Round')).not.toBeInTheDocument();
    finishSecond();

    await screen.findByLabelText('Round');
    expect(fixture('Round 1, new fixture').getByLabelText('Home team')).toHaveValue('');
  });

  it('offers another try when the first load fails', async () => {
    authenticatedFetchMock
      .mockResolvedValueOnce(response(null, false))
      .mockResolvedValue(response(twoRounds()));
    render(<Harness leagueId="league-1" />);

    expect(await screen.findByText(/Competition settings did not load/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByLabelText('Round')).toBeInTheDocument();
    expect(screen.queryByText(/Competition settings did not load/)).not.toBeInTheDocument();
  });
});
