import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FALLBACK_GUERNSEY, guernseyFor } from '@/lib/clubGuernseys';

import { SketchJumper } from './SketchJumper';

/** What is drawn on the body: the base colour, then each stroke or shape of the design. */
const drawing = (club: string | null) => {
  const { container } = render(<SketchJumper club={club} className="w-8" />);
  return [...container.querySelectorAll('g[mask] > *')].map((mark) =>
    ['fill', 'stroke', 'd'].map((name) => mark.getAttribute(name)).join(' ')
  );
};
const CLUBS = [
  ...['Adelaide', 'Brisbane', 'Carlton', 'Collingwood', 'Essendon', 'Fremantle', 'Geelong'],
  ...['Gold Coast', 'GWS', 'Hawthorn', 'Melbourne', 'North Melbourne', 'Port Adelaide'],
  ...['Richmond', 'St Kilda', 'Sydney', 'West Coast', 'Western Bulldogs'],
];

describe('the club jumper', () => {
  it('has its own design for all 18 clubs', () => {
    expect(new Set(CLUBS.map((club) => drawing(club).join('|'))).size).toBe(18);
    // Carlton's is plain navy: its colour is the design.
    for (const club of CLUBS.filter((name) => name !== 'Carlton')) {
      expect(drawing(club).length, club).toBeGreaterThan(1);
    }
  });

  it.each([
    ['Brisbane Lions', 'Brisbane'],
    ['GWS Giants', 'GWS'],
    ['Adelaide Crows', 'Adelaide'],
    ['GEE', 'Geelong'],
  ])('draws %s as %s', (alias, club) => {
    expect(drawing(alias)).toEqual(drawing(club));
  });

  it('is plain grey for a player with no club', () => {
    expect(guernseyFor(null)).toBe(FALLBACK_GUERNSEY);
    expect(drawing(null)).toEqual([`${FALLBACK_GUERNSEY.base}  `]);
  });
});
