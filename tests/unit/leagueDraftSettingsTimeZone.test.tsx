import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { LeagueDraftSettingsSection } from '@/components/league/settings/LeagueDraftSettingsSection';
import type { LeagueSettingsForm } from '@/components/league/settings/useLeagueSettings';

function renderSection(timeZone: string) {
  const updateDraftSettings = vi.fn();
  const form = {
    settings: {
      draft: {
        draftDate: '2026-03-01T00:00:00.000Z',
        draftType: 'snake',
        timePerPick: 120,
        pickOrder: 'random',
        timeZone,
      },
    },
    updateDraftSettings,
    draftStructureLock: null,
  } as unknown as LeagueSettingsForm;
  render(<LeagueDraftSettingsSection form={form} />);
  return updateDraftSettings;
}

describe('league draft time zone', () => {
  it('is picked from a menu of zones, not typed', () => {
    const updateDraftSettings = renderSection('Australia/Melbourne');

    const zone = screen.getByRole('combobox', { name: 'Time zone' });
    expect(zone).toHaveValue('Australia/Melbourne');

    fireEvent.change(zone, { target: { value: 'Australia/Perth' } });
    expect(updateDraftSettings).toHaveBeenCalledWith({ timeZone: 'Australia/Perth' });
  });

  it('keeps a saved zone that is not in the common list', () => {
    renderSection('Asia/Singapore');

    expect(screen.getByRole('combobox', { name: 'Time zone' })).toHaveValue('Asia/Singapore');
  });
});
