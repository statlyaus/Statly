import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import DiscussionContextCard from './DiscussionContextCard';

it.each([
  ['trade', '/leagues/league-1?tab=trades&tradeId=42'],
  ['player', '/players/42'],
] as const)('links a sent %s card to its page, without its raw values', (type, href) => {
  render(
    <DiscussionContextCard
      leagueId="league-1"
      context={{
        type,
        id: '42',
        title: 'Cats and Dogs',
        subtitle: 'Declined',
        metadata: { offerId: 'cmy9offer', status: 'declined' },
      }}
    />
  );

  expect(screen.getByRole('link', { name: 'Cats and Dogs' })).toHaveAttribute('href', href);
  expect(screen.getByText('Declined')).toBeInTheDocument();
  expect(screen.queryByText(/cmy9offer/)).not.toBeInTheDocument();
});

it('leaves an activity card as text: it has no page of its own', () => {
  render(
    <DiscussionContextCard
      leagueId="league-1"
      context={{ type: 'activity', id: 'a1', title: 'Cats added a player' }}
    />
  );
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
});
