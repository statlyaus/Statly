import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PracticeDraftSetupView } from '@/components/draft/practice/PracticeDraftSetupView';

function renderSetup(overrides: Partial<Parameters<typeof PracticeDraftSetupView>[0]> = {}) {
  const props: Parameters<typeof PracticeDraftSetupView>[0] = {
    playerCount: 420,
    statsSeason: 2026,
    isAuthenticated: true,
    leaguePresets: [],
    savedActiveDraft: null,
    savedHistory: [],
    finishedDraftId: null,
    onOpenFinishedDraft: vi.fn(),
    teamCount: 12,
    userSlotChoice: 'RANDOM',
    format: 'SNAKE',
    presetId: 'STANDARD_22',
    customLimits: null,
    selectedLeagueName: null,
    pickSeconds: 60,
    botSpeed: 'FAST',
    onSelectPreset: vi.fn(),
    onApplyLeaguePreset: vi.fn(),
    onSelectTeamCount: vi.fn(),
    onSelectUserSlotChoice: vi.fn(),
    onSelectFormat: vi.fn(),
    onSelectPickSeconds: vi.fn(),
    onSelectBotSpeed: vi.fn(),
    onResumeSavedDraft: vi.fn(),
    onDiscardSavedDraft: vi.fn(),
    onStartDraft: vi.fn(),
    ...overrides,
  };
  return { ...render(<PracticeDraftSetupView {...props} />), props };
}

describe('PracticeDraftSetupView Marker controls', () => {
  it('exposes aria-pressed on option chips and uses Marker fieldStyles on draft position select', () => {
    const { props } = renderSetup();

    expect(screen.getByRole('button', { name: '12 teams' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: '10 teams' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(screen.getByRole('button', { name: 'Snake' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Fast (0.3s)' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    const slotSelect = screen.getByLabelText('Your draft position');
    expect(slotSelect.className).toContain('rounded-cut');
    expect(slotSelect.className).toContain('focus-visible:outline-solid');

    fireEvent.click(screen.getByRole('button', { name: 'Linear' }));
    expect(props.onSelectFormat).toHaveBeenCalledWith('LINEAR');

    fireEvent.click(screen.getByRole('button', { name: 'Start practice draft' }));
    expect(props.onStartDraft).toHaveBeenCalledOnce();
  });
});
