import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { LeagueDraftSettingsSection } from '@/components/league/settings/LeagueDraftSettingsSection';
import type { LeagueSettingsForm } from '@/components/league/settings/useLeagueSettings';

function renderSection(
  timeZone: string,
  draft: object = {},
  draftStructureLock: string | null = null
) {
  const updateDraftSettings = vi.fn();
  const form = {
    settings: {
      draft: {
        draftDate: '2026-03-01T00:00:00.000Z',
        draftType: 'snake',
        timePerPick: 120,
        pickOrder: 'random',
        timeZone,
        ...draft,
      },
    },
    updateDraftSettings,
    draftStructureLock,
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
    expect(updateDraftSettings).toHaveBeenCalledWith(
      expect.objectContaining({ timeZone: 'Australia/Perth' })
    );
  });

  it('keeps the draft at the same time on the clock in the new zone', () => {
    const updateDraftSettings = renderSection('Australia/Melbourne');
    expect(screen.getByLabelText('Draft date')).toHaveValue('2026-03-01T11:00');

    fireEvent.change(screen.getByRole('combobox', { name: 'Time zone' }), {
      target: { value: 'Australia/Perth' },
    });

    // 11:00 in Perth, which is three hours behind Melbourne in summer.
    expect(updateDraftSettings).toHaveBeenCalledWith({
      timeZone: 'Australia/Perth',
      draftDate: '2026-03-01T03:00:00.000Z',
    });
  });

  it('keeps the keeper deadline at the same time on the clock too', () => {
    const updateDraftSettings = renderSection('Australia/Melbourne', {
      keeperLockAt: '2026-02-28T23:00:00.000Z',
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Time zone' }), {
      target: { value: 'Australia/Perth' },
    });
    expect(updateDraftSettings).toHaveBeenCalledWith(
      expect.objectContaining({ keeperLockAt: '2026-03-01T02:00:00.000Z' })
    );
  });

  it('leaves the time of a draft that has started alone', () => {
    const updateDraftSettings = renderSection('Australia/Melbourne', {}, 'The draft has started.');
    fireEvent.change(screen.getByRole('combobox', { name: 'Time zone' }), {
      target: { value: 'Australia/Perth' },
    });
    expect(updateDraftSettings).toHaveBeenCalledWith({ timeZone: 'Australia/Perth' });
  });

  it('keeps a saved zone that is not in the common list', () => {
    renderSection('Asia/Singapore');

    expect(screen.getByRole('combobox', { name: 'Time zone' })).toHaveValue('Asia/Singapore');
  });
});
