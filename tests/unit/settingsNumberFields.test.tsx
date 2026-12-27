import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LeagueSettingsPanel } from '@/components/league/LeagueSettingsPanels';
import DraftManager from '@/components/league/DraftManager';
import { CompetitionRulesForm } from '@/components/league/settings/CompetitionRulesForm';
import type {
  CompetitionRules,
  CompetitionSnapshot,
} from '@/components/league/settings/competitionSettingsModel';
import type { CompetitionSettingsState } from '@/components/league/settings/useCompetitionSettings';
import { wholeNumberError } from '@/lib/wholeNumberEntry';
import type { League, LeagueMember } from '@/types/leagues';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());
const fetchApiMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: authenticatedFetchMock }));
vi.mock('@/lib/api', () => ({ fetchApi: fetchApiMock }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/league/settings/CompetitionSettingsPanel', () => ({
  CompetitionSettingsPanel: () => null,
}));
vi.mock('@/components/league/settings/RosterCorrectionPanel', () => ({
  RosterCorrectionPanel: () => null,
}));

describe('whole number entry', () => {
  it('says what is wrong with a typed number, or null when it can be used as typed', () => {
    const range = { min: 4, max: 18 };
    expect(wholeNumberError('10', range)).toBeNull();
    expect(wholeNumberError('4', range)).toBeNull();
    expect(wholeNumberError('18', range)).toBeNull();
    for (const typed of ['', ' ', '3', '19', '1.5', '-5', 'abc']) {
      expect(wholeNumberError(typed, range)).toBe('Enter a whole number from 4 to 18.');
    }
    expect(wholeNumberError('', { min: 1, optional: true })).toBeNull();
    expect(wholeNumberError('0', { min: 1, optional: true })).toBe(
      'Enter a whole number of at least 1.'
    );
  });
});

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
    format: { leagueFormat: 'STANDARD', bloodsuckerMemberId: null, candidates: [] },
    roster: {
      rosterSize: 16,
      benchSize: 4,
      positionLimits: { DEF: 5, MID: 5, RUC: 1, FWD: 5, BENCH: 4 },
    },
    draft: {
      draftDate: '2026-03-01T00:00:00.000Z',
      draftType: 'snake',
      timePerPick: 120,
      pickOrder: 'random',
      timeZone: 'Australia/Melbourne',
    },
    waiver: { waiverRule: 'rolling', faabBudget: 100 },
  },
};

async function renderLeagueSettings() {
  render(
    <LeagueSettingsPanel
      league={{ id: 'league-1', name: 'Premier', code: 'CODE', maxTeams: 8 } as League}
      memberCount={6}
      isAdmin
      canAccessCompetitionRules
      isActive
      currentUserId="owner"
    />
  );
  const maxTeams = (await screen.findByLabelText('Max teams')) as HTMLInputElement;
  await waitFor(() => expect(maxTeams).toBeEnabled());
  return maxTeams;
}

function saveButton() {
  return screen.getByRole('button', { name: 'Save league settings' });
}

async function savedBody() {
  fireEvent.click(saveButton());
  await waitFor(() =>
    expect(authenticatedFetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true)
  );
  const putCall = authenticatedFetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
  return JSON.parse(putCall?.[1].body as string);
}

describe('league settings number boxes', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
    authenticatedFetchMock.mockResolvedValue({ ok: true, json: async () => settingsPayload });
  });

  it('keeps a cleared or out-of-range max teams box as typed, says why and holds Save', async () => {
    const maxTeams = await renderLeagueSettings();

    fireEvent.change(maxTeams, { target: { value: '' } });
    expect(maxTeams).toHaveValue(null);
    expect(maxTeams).toHaveAttribute('aria-invalid', 'true');
    expect(maxTeams).toHaveAccessibleDescription('Enter a whole number from 4 to 18.');
    expect(saveButton()).toBeDisabled();

    fireEvent.change(maxTeams, { target: { value: '20' } });
    expect(maxTeams).toHaveValue(20);
    expect(maxTeams).toHaveAccessibleDescription('Enter a whole number from 4 to 18.');
    expect(saveButton()).toBeDisabled();

    fireEvent.change(maxTeams, { target: { value: '10' } });
    expect(maxTeams).not.toHaveAttribute('aria-invalid');
    expect(saveButton()).toBeEnabled();
    expect((await savedBody()).league.maxTeams).toBe(10);
  });

  it('flags a position limit over its cap instead of saving it', async () => {
    await renderLeagueSettings();
    const roster = screen.getByRole('heading', { name: 'Roster settings' }).closest('section')!;
    const defenders = within(roster).getByLabelText('Defenders');
    const bench = within(roster).getByLabelText('Bench');

    fireEvent.change(defenders, { target: { value: '31' } });
    expect(defenders).toHaveValue(31);
    expect(defenders).toHaveAccessibleDescription('Enter a whole number from 0 to 30.');
    fireEvent.change(bench, { target: { value: '21' } });
    expect(bench).toHaveAccessibleDescription('Enter a whole number from 0 to 20.');
    expect(saveButton()).toBeDisabled();

    fireEvent.change(defenders, { target: { value: '' } });
    expect(defenders).toHaveValue(null);
    expect(defenders).toHaveAttribute('aria-invalid', 'true');

    fireEvent.change(defenders, { target: { value: '0' } });
    fireEvent.change(bench, { target: { value: '20' } });
    expect(saveButton()).toBeEnabled();
    expect((await savedBody()).roster.positionLimits).toMatchObject({ DEF: 0, BENCH: 20 });
  });

  it('flags a cleared or zero lineup slot instead of snapping it to 1', async () => {
    await renderLeagueSettings();
    const scoring = screen.getByRole('heading', { name: 'Scoring settings' }).closest('section')!;
    const forwards = within(scoring).getByLabelText('Forwards');

    fireEvent.change(forwards, { target: { value: '' } });
    expect(forwards).toHaveValue(null);
    expect(forwards).toHaveAccessibleDescription('Enter a whole number from 1 to 20.');
    expect(saveButton()).toBeDisabled();

    fireEvent.change(forwards, { target: { value: '0' } });
    expect(forwards).toHaveValue(0);
    expect(forwards).toHaveAttribute('aria-invalid', 'true');

    fireEvent.change(forwards, { target: { value: '7' } });
    expect(saveButton()).toBeEnabled();
    expect((await savedBody()).scoring.lineupSlots.FWD).toBe(7);
  });

  it('says a fractional or zero FAAB budget is wrong, and still lets an empty box switch FAAB off', async () => {
    await renderLeagueSettings();
    const faab = screen.getByLabelText('FAAB budget');

    fireEvent.change(faab, { target: { value: '1.5' } });
    expect(faab).toHaveValue(1.5);
    expect(faab).toHaveAccessibleDescription(/Enter a whole number of at least 1\./);
    expect(saveButton()).toBeDisabled();

    fireEvent.change(faab, { target: { value: '0' } });
    expect(faab).toHaveAttribute('aria-invalid', 'true');
    expect(saveButton()).toBeDisabled();

    fireEvent.change(faab, { target: { value: '' } });
    expect(faab).not.toHaveAttribute('aria-invalid');
    expect(saveButton()).toBeEnabled();
    expect((await savedBody()).waiver.faabBudget).toBeNull();
  });
});

describe('a locked number box', () => {
  it('does not hold Save for a stored value outside the form range', async () => {
    authenticatedFetchMock.mockReset();
    authenticatedFetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        ...settingsPayload,
        data: {
          ...settingsPayload.data,
          scoring: {
            ...settingsPayload.data.scoring,
            lineupSlots: { ...settingsPayload.data.scoring.lineupSlots, FWD: 25 },
            scoringSettingsLockedAt: '2026-08-01T00:00:00.000Z',
          },
          locks: { scoring: 'Scoring settings are locked.', draftStructure: null },
        },
      }),
    });
    await renderLeagueSettings();
    const scoring = screen.getByRole('heading', { name: 'Scoring settings' }).closest('section')!;
    const forwards = within(scoring).getByLabelText('Forwards');

    expect(forwards).toBeDisabled();
    expect(forwards).toHaveValue(25);
    expect(forwards).not.toHaveAttribute('aria-invalid');
    expect(saveButton()).toBeEnabled();
  });
});

const competitionRules: CompetitionRules = {
  seasonStartAflRound: 1,
  regularSeasonRounds: 14,
  finalsTeams: 4,
  fixtureGenerationMode: 'AUTOMATIC',
  lockPolicy: 'INDIVIDUAL_GAME_START',
  interchangeSlots: 3,
  standingsTieBreakCategory: 'goals',
  excludedAflRounds: [],
};

function CompetitionHarness({ onRules }: { onRules: (rules: CompetitionRules) => void }) {
  const [rules, setRules] = useState(competitionRules);
  return (
    <CompetitionRulesForm
      settings={
        {
          fixtureGenerationMode: 'AUTOMATIC',
          onFixtureGenerationModeChange: vi.fn(),
          setRules: (next: CompetitionRules) => {
            onRules(next);
            setRules(next);
          },
          excludedRounds: '',
          setExcludedRounds: vi.fn(),
          isSaving: false,
          isPublished: false,
          canManage: true,
          editable: true,
          saveRules: vi.fn(),
          publish: vi.fn(),
        } as unknown as CompetitionSettingsState
      }
      snapshot={{ categories: ['goals'] } as unknown as CompetitionSnapshot}
      rules={rules}
    />
  );
}

describe('competition rules number boxes', () => {
  it('keeps what was typed in the round and interchange boxes, says why and holds Save and Publish', () => {
    const onRules = vi.fn();
    render(<CompetitionHarness onRules={onRules} />);
    const start = screen.getByLabelText('Start AFL round');
    const rounds = screen.getByLabelText('Regular-season rounds');
    const interchange = screen.getByLabelText('Interchange slots');
    const save = screen.getByRole('button', { name: 'Save rules' });
    const publish = screen.getByRole('button', { name: 'Publish competition' });

    fireEvent.change(start, { target: { value: '' } });
    expect(start).toHaveValue(null);
    expect(start).toHaveAccessibleDescription('Enter a whole number from 1 to 24.');
    fireEvent.change(rounds, { target: { value: '25' } });
    expect(rounds).toHaveValue(25);
    expect(rounds).toHaveAccessibleDescription('Enter a whole number from 1 to 24.');
    fireEvent.change(interchange, { target: { value: '-1' } });
    expect(interchange).toHaveAccessibleDescription('Enter a whole number of at least 0.');
    expect(onRules).not.toHaveBeenCalled();
    expect(save).toBeDisabled();
    expect(publish).toBeDisabled();

    fireEvent.change(start, { target: { value: '3' } });
    fireEvent.change(rounds, { target: { value: '12' } });
    fireEvent.change(interchange, { target: { value: '0' } });
    expect(onRules).toHaveBeenLastCalledWith(
      expect.objectContaining({
        seasonStartAflRound: 3,
        regularSeasonRounds: 12,
        interchangeSlots: 0,
      })
    );
    expect(save).toBeEnabled();
    expect(publish).toBeEnabled();
  });
});

const draftLeague = {
  id: 'league-1',
  name: 'Friendly Draft League',
  code: 'DRAFT123',
  ownerId: 'owner-user',
  maxTeams: 12,
} as League;

const draftMembers = Array.from({ length: 4 }, (_, index) => ({
  id: `member-${index + 1}`,
  leagueId: 'league-1',
  userId: index === 0 ? 'owner-user' : `user-${index + 1}`,
  role: index === 0 ? 'owner' : 'member',
  teamName: `Team ${index + 1}`,
  joinedAt: '2026-06-01T00:00:00.000Z',
  isActive: true,
})) as LeagueMember[];

describe('draft manager position limits', () => {
  beforeEach(() => {
    fetchApiMock.mockReset();
    fetchApiMock.mockResolvedValue({ success: true, data: {} });
  });

  it('keeps a cleared or over-cap limit as typed instead of resetting or clamping it, and holds Create Draft', async () => {
    render(<DraftManager league={draftLeague} members={draftMembers} currentUserId="owner-user" />);
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Prepare draft settings' }));
    const def = screen.getByLabelText('Defenders');
    const create = screen.getByRole('button', { name: 'Create Draft' });
    expect(create).toBeEnabled();

    fireEvent.change(def, { target: { value: '' } });
    expect(def).toHaveValue(null);
    expect(def).toHaveAccessibleDescription('Enter a whole number from 0 to 30.');
    expect(create).toBeDisabled();

    fireEvent.change(def, { target: { value: '45' } });
    expect(def).toHaveValue(45);
    expect(def).toHaveAttribute('aria-invalid', 'true');
    expect(create).toBeDisabled();

    fireEvent.change(def, { target: { value: '8' } });
    expect(def).not.toHaveAttribute('aria-invalid');
    expect(create).toBeEnabled();
    expect(screen.getByText('21 spots, 4 bench')).toBeInTheDocument();
  });
});
