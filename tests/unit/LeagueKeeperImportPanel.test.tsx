// cspell:words Petracca
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { LeagueKeeperImportPanel } from '@/components/league/LeagueKeeperImportPanel';

it('asks about a lone surname match at another club before it can be saved', () => {
  render(
    <LeagueKeeperImportPanel
      leagueId="league-1"
      currentUserId="user-1"
      keeperCount={4}
      teams={[
        {
          memberId: 'm1',
          teamName: 'Bayside',
          isViewer: true,
          eligibleCount: 0,
          keptPlayers: [],
          eligiblePlayers: [],
        },
      ]}
      playerPool={[
        {
          id: 'petracca',
          name: 'Christian Petracca',
          club: 'Gold Coast',
          position: 'MID',
          active: true,
        },
      ]}
      onImported={vi.fn()}
      onCancel={vi.fn()}
    />
  );

  fireEvent.change(screen.getByLabelText('Paste rosters or keepers'), {
    target: { value: 'Bayside: Petracca (MEL)' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Match players' }));

  expect(screen.getByText('“Petracca (MEL)” may be this player:')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save imported rosters' })).toBeDisabled();

  fireEvent.change(screen.getByLabelText('Choose player for Petracca (MEL)'), {
    target: { value: 'petracca' },
  });
  expect(screen.getByText('Christian Petracca')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save imported rosters' })).toBeEnabled();
});
