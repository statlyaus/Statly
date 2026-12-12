import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CompetitionRulesForm } from '@/components/league/settings/CompetitionRulesForm';
import {
  invalidExcludedRounds,
  type CompetitionRules,
  type CompetitionSnapshot,
} from '@/components/league/settings/competitionSettingsModel';
import type { CompetitionSettingsState } from '@/components/league/settings/useCompetitionSettings';

describe('excluded AFL rounds', () => {
  it('names every entry that is not a round number', () => {
    expect(invalidExcludedRounds('3, 13')).toEqual([]);
    expect(invalidExcludedRounds('3,, 13 ,')).toEqual([]);
    expect(invalidExcludedRounds('3, abc, 13a, 0, 24, 25')).toEqual(['abc', '13a', '0', '25']);
  });

  it('says what is wrong as soon as it is typed and holds Save and Publish', () => {
    render(
      <CompetitionRulesForm
        settings={
          {
            fixtureGenerationMode: 'AUTOMATIC',
            onFixtureGenerationModeChange: vi.fn(),
            setRules: vi.fn(),
            excludedRounds: '3, abc',
            setExcludedRounds: vi.fn(),
            isSaving: false,
            isPublished: false,
            canManage: true,
            editable: true,
            saveRules: vi.fn(),
            publish: vi.fn(),
          } as unknown as CompetitionSettingsState
        }
        snapshot={{ categories: [] } as unknown as CompetitionSnapshot}
        rules={
          {
            seasonStartAflRound: 1,
            regularSeasonRounds: 20,
            finalsTeams: 4,
            interchangeSlots: 0,
            lockPolicy: 'ROUND_START',
            standingsTieBreakCategory: '',
          } as unknown as CompetitionRules
        }
      />
    );

    const field = screen.getByLabelText('Excluded AFL rounds');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(/"abc" is not an AFL round. Use rounds 1 to 24/);
    expect(screen.getByRole('button', { name: 'Save rules' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Publish competition' })).toBeDisabled();
  });
});
