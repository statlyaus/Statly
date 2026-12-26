import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { LeagueMigrationImportSection } from '@/components/league/setup/LeagueMigrationImportSection';

describe('LeagueMigrationImportSection', () => {
  it('parses a pasted ladder, lets the commissioner pick their own team, and emits remaining migration slots', () => {
    const onChange = vi.fn();

    render(
      <LeagueMigrationImportSection
        teamCount={8}
        onTeamCountSuggest={vi.fn()}
        onChange={onChange}
      />
    );

    fireEvent.change(screen.getByLabelText(/Paste teams or last season's ladder/i), {
      target: {
        value: [
          '1. Daicos & Chill - Lachie',
          '2. Bontempelli FC - Bazza',
          '3. Spoon Collectors - Tommo',
        ].join('\n'),
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /Import teams/i }));

    expect(screen.getByDisplayValue('Daicos & Chill')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Bontempelli FC')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Spoon Collectors')).toBeInTheDocument();

    // Default: row 0 ("Daicos & Chill") is marked as the commissioner's own team
    expect(onChange).toHaveBeenLastCalledWith({
      ownerTeamName: 'Daicos & Chill',
      migrationSlots: [
        expect.objectContaining({ teamName: 'Bontempelli FC', placeholderCoach: 'Bazza' }),
        expect.objectContaining({
          teamName: 'Spoon Collectors',
          placeholderCoach: 'Tommo',
          legacyBadge: 'WOODEN_SPOON',
        }),
      ],
    });
  });
});
