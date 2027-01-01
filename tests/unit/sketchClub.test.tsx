import { render } from '@testing-library/react';
import { expect, it } from 'vitest';

import { SketchClub } from '@/components/ui/SketchClub';

const drawing = (club: string) => {
  const { container } = render(<SketchClub club={club} />);
  const pencil = container.querySelector('svg[data-illustration] g[mask]');
  return [...pencil!.children].map((mark) => mark.getAttribute('d'));
};

it.each([
  ['GWS Giants', 'GWS'],
  ['Sydney Swans', 'Sydney'],
  ['Brisbane Lions', 'Brisbane'],
])('draws %s in the same strip as %s, never a plain jumper', (fullName, club) => {
  expect(drawing(fullName)).toEqual(drawing(club));
  expect(drawing(club).length).toBeGreaterThan(drawing('Carlton').length);
});
