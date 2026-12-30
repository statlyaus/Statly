import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LeagueSettingsPanel } from '@/components/league/LeagueSettingsPanels';
import type { League } from '@/types/leagues';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: authenticatedFetchMock,
}));
vi.mock('@/components/league/settings/CompetitionSettingsPanel', () => ({
  CompetitionSettingsPanel: () => null,
}));
vi.mock('@/components/league/settings/RosterCorrectionPanel', () => ({
  RosterCorrectionPanel: () => null,
}));

const settingsPayload = {
  success: true,
  data: {
    league: { id: 'league-1', name: 'Premier', code: 'CODE', maxTeams: 8, locked: false },
    scoring: {
      scoringFormat: 'nine-category',
      categories: ['goals', 'tackles', 'intercepts'],
      scoringMode: 'H2H_EACH_CATEGORY',
      fixtureGenerationMode: 'AUTOMATIC',
      lineupSlots: { FWD: 5, DEF: 5, MID: 5, RUC: 1, UTIL: 3 },
      categoryDirections: {},
      scoringSettingsLockedAt: null,
    },
    locks: { scoring: null, draftStructure: null },
    roster: {
      rosterSize: 18,
      benchSize: 4,
      positionLimits: { DEF: 5, MID: 5, RUC: 1, FWD: 5, BENCH: 4 },
    },
    draft: {
      draftDate: '2026-03-01T00:00:00.000Z',
      draftType: 'snake',
      timePerPick: 120,
      pickOrder: 'random',
      timeZone: 'Australia/Perth',
    },
    waiver: { waiverRule: 'rolling', faabBudget: null },
  },
};

function mockSave(response: { ok: boolean; status?: number; body: unknown }) {
  authenticatedFetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      return {
        ok: response.ok,
        status: response.status ?? 200,
        json: async () => {
          if (response.body instanceof Error) throw response.body;
          return response.body;
        },
      };
    }
    return { ok: true, json: async () => settingsPayload };
  });
}

const league = { id: 'league-1', name: 'Premier', code: 'CODE', maxTeams: 8 } as League;

async function renderAndSave() {
  render(
    <LeagueSettingsPanel
      league={league}
      memberCount={8}
      isAdmin
      canAccessCompetitionRules
      isActive
      currentUserId="owner"
    />
  );
  const save = await screen.findByRole('button', { name: 'Save league settings' });
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  return save;
}

describe('league settings save result', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  it('shows a failed save as an alert beside the Save button, with the reason', async () => {
    mockSave({
      ok: false,
      status: 400,
      body: { success: false, error: 'Time per pick must be between 15 and 600 seconds' },
    });

    const save = await renderAndSave();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Your changes weren't saved.");
    expect(alert).toHaveTextContent('Time per pick must be between 15 and 600 seconds');
    expect(save.parentElement).toContainElement(alert);
    expect(screen.getByRole('status')).not.toHaveTextContent(/Time per pick/u);
  });

  it('shows a successful save as a polite status beside the Save button', async () => {
    mockSave({ ok: true, body: settingsPayload });

    const save = await renderAndSave();

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('League settings saved.')
    );
    expect(save.parentElement).toContainElement(screen.getByRole('status'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says the problem is on our side when the server gives no reason', async () => {
    mockSave({ ok: false, status: 500, body: { success: false } });

    await renderAndSave();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong on our side. Try again in a moment.');
    expect(alert).not.toHaveTextContent(/status 500/u);
  });

  it('says the problem is on our side when the server reply is not readable', async () => {
    mockSave({ ok: false, status: 502, body: new SyntaxError('Unexpected token < in JSON') });

    await renderAndSave();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong on our side. Try again in a moment.');
    expect(alert).not.toHaveTextContent(/Unexpected token/u);
  });

  it('asks the reader to check their connection when the request never reaches us', async () => {
    authenticatedFetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') throw new TypeError('Failed to fetch');
      return { ok: true, json: async () => settingsPayload };
    });

    await renderAndSave();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Check your connection and try again.');
    expect(alert).not.toHaveTextContent(/Failed to fetch/u);
  });

  it('stops saying the settings are saved once they are changed again', async () => {
    mockSave({ ok: true, body: settingsPayload });

    await renderAndSave();
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('League settings saved.')
    );

    fireEvent.change(screen.getByLabelText('Max teams'), { target: { value: '10' } });

    expect(screen.getByRole('status')).not.toHaveTextContent('League settings saved.');
  });

  it('sends only what was changed here, so an old form cannot put other settings back', async () => {
    mockSave({ ok: true, body: settingsPayload });
    const lastSavedDraft = () => {
      const saves = authenticatedFetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT');
      return JSON.parse(saves.at(-1)?.[1].body).draft;
    };

    const save = await renderAndSave();
    await waitFor(() => expect(save).toBeEnabled());
    expect(lastSavedDraft()).toEqual({});

    fireEvent.change(screen.getByLabelText('Pick order'), { target: { value: 'manual' } });
    fireEvent.click(save);
    expect(lastSavedDraft()).toEqual({ pickOrder: 'manual' });
  });

  describe('with keepers', () => {
    const keepers = {
      ...settingsPayload,
      data: {
        ...settingsPayload.data,
        roster: {
          rosterSize: 18,
          benchSize: 4,
          positionLimits: { DEF: 6, MID: 7, RUC: 1, FWD: 4, BENCH: 4 },
        },
        draft: { ...settingsPayload.data.draft, keeperCount: 22 },
      },
    };
    const rosterLimit = (label: string) =>
      within(
        screen.getByRole('heading', { name: 'Roster settings' }).closest('section')!
      ).getByLabelText(label);
    const saves = () =>
      authenticatedFetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT');

    async function openWithKeepers() {
      authenticatedFetchMock.mockResolvedValue({ ok: true, json: async () => keepers });
      render(
        <LeagueSettingsPanel
          league={league}
          memberCount={8}
          isAdmin
          canAccessCompetitionRules
          isActive
          currentUserId="owner"
        />
      );
      const save = await screen.findByRole('button', { name: 'Save league settings' });
      await waitFor(() => expect(save).toBeEnabled());
      return save;
    }

    it('keeps the keeper number when a limit only passes through a smaller squad', async () => {
      const save = await openWithKeepers();
      fireEvent.change(rosterLimit('Midfielders'), { target: { value: '6' } });
      fireEvent.change(rosterLimit('Bench'), { target: { value: '5' } });
      fireEvent.click(save);

      await waitFor(() => expect(saves()).toHaveLength(1));
      const body = JSON.parse(saves()[0][1].body);
      expect(body.draft).toEqual({});
      expect(body.roster.positionLimits).toMatchObject({ MID: 6, BENCH: 5 });
    });

    it('asks before a smaller squad removes keepers, and saves nothing on cancel', async () => {
      const save = await openWithKeepers();
      fireEvent.change(rosterLimit('Midfielders'), { target: { value: '6' } });
      fireEvent.click(save);

      expect(await screen.findByText('Lower keepers to 21 for each team?')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(saves()).toHaveLength(0);

      fireEvent.click(save);
      fireEvent.click(await screen.findByRole('button', { name: 'Lower keepers' }));
      await waitFor(() => expect(saves()).toHaveLength(1));
      expect(JSON.parse(saves()[0][1].body).draft).toEqual({ keeperCount: 21 });
    });
  });

  it('reports a change as unsaved until it is saved or typed back', async () => {
    const saved = structuredClone(settingsPayload);
    saved.data.league.name = 'Premier Two';
    mockSave({ ok: true, body: saved });
    const onUnsavedChange = vi.fn();
    render(
      <LeagueSettingsPanel
        league={league}
        memberCount={8}
        isAdmin
        canAccessCompetitionRules
        isActive
        currentUserId="owner"
        onUnsavedChange={onUnsavedChange}
      />
    );
    const save = await screen.findByRole('button', { name: 'Save league settings' });
    await waitFor(() => expect(save).toBeEnabled());
    expect(onUnsavedChange).toHaveBeenLastCalledWith(false);

    const name = screen.getByLabelText('League name');
    fireEvent.change(name, { target: { value: 'Premier Two' } });
    expect(onUnsavedChange).toHaveBeenLastCalledWith(true);
    fireEvent.change(name, { target: { value: 'Premier' } });
    expect(onUnsavedChange).toHaveBeenLastCalledWith(false);

    fireEvent.change(name, { target: { value: 'Premier Two' } });
    fireEvent.click(save);
    await waitFor(() => expect(onUnsavedChange).toHaveBeenLastCalledWith(false));
  });
});
