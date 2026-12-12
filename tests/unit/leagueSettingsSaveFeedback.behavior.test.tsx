import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
      autoPickRules: { enabled: true },
    },
    waiver: { waiverRule: 'rolling', faabBudget: null },
  },
};

function mockSave(response: { ok: boolean; status?: number; body: unknown }) {
  authenticatedFetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      return { ok: response.ok, status: response.status ?? 200, json: async () => response.body };
    }
    return { ok: true, json: async () => settingsPayload };
  });
}

async function renderAndSave() {
  render(
    <LeagueSettingsPanel
      league={{ id: 'league-1', name: 'Premier', code: 'CODE', maxTeams: 8 } as League}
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
});
