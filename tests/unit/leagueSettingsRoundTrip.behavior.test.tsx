/**
 * The settings form against the real settings service, over one stored settings row. The form sends
 * every field on each save, so a value it misreads on load is written back over the stored one.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LeagueSettingsPanel } from '@/components/league/LeagueSettingsPanels';
import { normalizeLeagueSettingsPayload } from '@/components/league/settings/leagueSettingsNormalize';
import { getLeagueSettings, updateLeagueSettings } from '@/server/leagues/leagueSettingsService';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';
import type { League, LeagueScoringMode } from '@/types/leagues';

const mocks = vi.hoisted(() => ({
  authenticatedFetch: vi.fn(),
  prisma: {} as Record<string, unknown>,
}));

vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: mocks.authenticatedFetch }));
vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: {} }));
vi.mock('@/server/draft/services/DraftSetupConvergenceService', () => ({
  ensureLeagueDraftSetupConverged: vi.fn(),
}));
vi.mock('@/server/draft/services/DraftStartScheduleSync', () => ({ syncDraftStartJobs: vi.fn() }));
vi.mock('@/components/league/settings/CompetitionSettingsPanel', () => ({
  CompetitionSettingsPanel: () => null,
}));

interface StoredSettings {
  startAt: Date | null;
  scoringMode: LeagueScoringMode;
  [column: string]: unknown;
}

let stored: { name: string; settings: StoredSettings };

function storeLeague(settings: Partial<StoredSettings>) {
  stored = {
    name: 'Premier',
    settings: {
      id: 'settings-1',
      maxTeams: 8,
      rosterSize: 22,
      benchSize: 4,
      pickSeconds: 120,
      positionLimitsJson: null,
      draftType: 'SNAKE',
      pickOrder: 'RANDOM',
      waiverRule: 'ROLLING',
      faabBudget: null,
      startAt: null,
      timeZone: 'Australia/Melbourne',
      locked: false,
      scoringMode: 'H2H_EACH_CATEGORY',
      fixtureGenerationMode: 'AUTOMATIC',
      lineupSlotsJson: null,
      categoryDirectionsJson: null,
      scoringSettingsLockedAt: null,
      tradeLimit: 10,
      tradeReviewMode: 'NONE',
      tradeDeadline: null,
      tradeOfferExpiryHours: 72,
      tradeReviewHours: 24,
      tradeVetoThreshold: 3,
      ...settings,
    },
  };
}

Object.assign(mocks.prisma, {
  league: {
    findUnique: async () => ({
      id: 'league-1',
      activeSeasonId: 'season-1',
      name: stored.name,
      inviteCode: 'CODE',
      categoriesJson: REAL_DATA_NINE_CATEGORY_PRESET,
      members: [],
      _count: { members: 1 },
      settings: { ...stored.settings },
    }),
    update: async ({ data }: { data: { name?: string } }) => {
      if (data.name) stored.name = data.name;
    },
  },
  leagueSettings: {
    update: async ({ data }: { data: Partial<StoredSettings> }) => {
      Object.assign(stored.settings, data);
    },
  },
  leagueMember: { count: async () => 1 },
  leagueMigrationSlot: { count: async () => 0 },
  draft: { findFirst: async () => null },
  $queryRaw: async () => [{ scoringSettingsLockedAt: null, competitionPublishedAt: null }],
  $transaction: async (run: (tx: unknown) => Promise<unknown>) => run(mocks.prisma),
});

/** Opens the settings screen; `league` is the page's copy, which a save does not refresh. */
async function openSettings(league: Partial<League> = {}) {
  const view = render(
    <LeagueSettingsPanel
      league={{ id: 'league-1', name: 'Premier', code: 'CODE', maxTeams: 8, ...league } as League}
      memberCount={1}
      isAdmin
      canAccessCompetitionRules
      isActive
      currentUserId="owner"
    />
  );
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Save league settings' })).toBeEnabled()
  );
  return view;
}

async function save() {
  fireEvent.click(screen.getByRole('button', { name: 'Save league settings' }));
  await screen.findByText('League settings saved.');
}

beforeEach(() => {
  mocks.authenticatedFetch.mockReset();
  mocks.authenticatedFetch.mockImplementation(async (_url: string, init?: RequestInit) => {
    const result =
      init?.method === 'PUT'
        ? await updateLeagueSettings({
            leagueId: 'league-1',
            actorMemberId: 'member-1',
            body: JSON.parse(init.body as string),
          })
        : await getLeagueSettings('league-1');
    const payload = result.ok ? { success: true, data: result.data } : result.body;
    return { ok: result.ok, json: async () => JSON.parse(JSON.stringify(payload)) };
  });
});

describe('a league with no draft date', () => {
  it('stays unscheduled when an unrelated setting is saved', async () => {
    storeLeague({ startAt: null });
    await openSettings();

    fireEvent.change(screen.getByLabelText('League name'), { target: { value: 'Renamed' } });
    await save();

    expect(stored.name).toBe('Renamed');
    expect(stored.settings.startAt).toBeNull();
    expect(screen.getByLabelText('Draft date')).toHaveValue('');
  });

  it('stays unscheduled after its date is cleared, while the page still holds the old date', async () => {
    const startAt = new Date('2027-03-06T08:30:00.000Z');
    storeLeague({ startAt });
    await openSettings({ draftDate: startAt.toISOString() });
    expect(screen.getByLabelText('Draft date')).toHaveValue('2027-03-06T19:30');

    fireEvent.change(screen.getByLabelText('Draft date'), { target: { value: '' } });
    await save();
    expect(screen.getByLabelText('Draft date')).toHaveValue('');

    fireEvent.change(screen.getByLabelText('League name'), { target: { value: 'Renamed' } });
    await save();
    expect(stored.settings.startAt).toBeNull();
  });
});

describe('the scoring mode', () => {
  it.each([
    ['H2H_MOST_CATEGORIES', 'H2H_EACH_CATEGORY'],
    ['H2H_EACH_CATEGORY', 'H2H_MOST_CATEGORIES'],
  ] as const)('survives a save and reload when switched from %s to %s', async (before, after) => {
    storeLeague({ scoringMode: before });
    const { unmount } = await openSettings({ scoringMode: before });

    fireEvent.change(screen.getByDisplayValue(/^H2H/), { target: { value: after } });
    await save();
    expect(stored.settings.scoringMode).toBe(after);
    expect(screen.getByDisplayValue(/^H2H/)).toHaveValue(after);

    unmount();
    await openSettings({ scoringMode: before });
    expect(screen.getByDisplayValue(/^H2H/)).toHaveValue(after);
    await save();
    expect(stored.settings.scoringMode).toBe(after);
  });

  it.each([undefined, null, 'ROTISSERIE'])(
    'falls back to the page’s mode when the server sends %s',
    (scoringMode) => {
      const league = { id: 'league-1', scoringMode: 'H2H_MOST_CATEGORIES' } as League;
      expect(
        normalizeLeagueSettingsPayload({ scoring: { scoringMode } }, league).scoring.scoringMode
      ).toBe('H2H_MOST_CATEGORIES');
    }
  );
});
