import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import PickFeed from '@/components/draft/PickFeed';

describe('PickFeed traded pick attribution', () => {
  it('attributes a traded pick to the picking member and notes the original slot holder', () => {
    render(
      <PickFeed
        picks={[
          {
            id: 'pick-1',
            overall: 1,
            round: 1,
            slot: 1,
            player: { id: 'p1', name: 'Sam Taylor', position: 'DEF', club: 'GWS' },
            member: { id: 'm3', displayName: 'Charlie' },
            auto: false,
            madeAt: '2026-03-01T10:00:00.000Z',
          },
        ]}
        participants={[
          {
            slot: 1,
            member: { id: 'm1', userId: 'u1', displayName: 'Alpha', email: 'a@test.com' },
          },
          {
            slot: 2,
            member: { id: 'm2', userId: 'u2', displayName: 'Bravo', email: 'b@test.com' },
          },
          {
            slot: 3,
            member: { id: 'm3', userId: 'u3', displayName: 'Charlie', email: 'c@test.com' },
          },
        ]}
        userMemberId="m3"
      />
    );

    const pickItem = screen.getByRole('listitem');
    expect(within(pickItem).getByText('Charlie')).toBeTruthy();
    expect(within(pickItem).getByText('(via Alpha)')).toBeTruthy();
    expect(within(pickItem).getByText('Mine')).toBeTruthy();
  });
});
