import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: authenticatedFetchMock }));

import type { CompetitionSettingsPanelProps } from './competitionSettingsModel';
import { useCompetitionSettings } from './useCompetitionSettings';

const props = {
  leagueId: 'league-1',
  currentUserId: 'user-1',
  fixtureGenerationMode: 'AUTOMATIC',
  onFixtureGenerationModeChange: vi.fn(),
} as CompetitionSettingsPanelProps;

describe('useCompetitionSettings when a reply has no body', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
    authenticatedFetchMock.mockImplementation(async () => new Response(null, { status: 500 }));
  });

  it('says in plain words that the settings did not load', async () => {
    const { result } = renderHook(() => useCompetitionSettings(props));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.message).toBe(
      'Competition settings did not load. Try again in a few minutes.'
    );
  });

  it('says in plain words that a change failed', async () => {
    const { result } = renderHook(() => useCompetitionSettings(props));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(() => result.current.deleteFixture(3, 'matchup-1'));

    expect(result.current.result).toEqual({
      at: 'matchup-1',
      text: 'We cannot confirm your change was saved. Reload the page to check, then try again.',
      isError: true,
    });
  });
});
