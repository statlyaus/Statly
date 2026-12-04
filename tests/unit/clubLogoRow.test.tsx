import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ClubLogoRow } from '@/components/aflTradesHome/ClubLogoRow';

const CLUBS = [
  'Adelaide',
  'Brisbane Lions',
  'Carlton',
  'Collingwood',
  'Essendon',
  'Fremantle',
  'Geelong',
  'Gold Coast',
  'GWS',
  'Hawthorn',
  'Melbourne',
  'North Melbourne',
  'Port Adelaide',
  'Richmond',
  'St Kilda',
  'Sydney',
  'West Coast',
  'Western Bulldogs',
].map((name, index) => ({ clubId: `club:${index}`, name }));

describe('the home page club badges', () => {
  it('links every club to its public club page, named in full', () => {
    render(<ClubLogoRow clubs={CLUBS} />);
    const nav = screen.getByRole('navigation', { name: 'See your club’s trades' });
    const links = within(nav).getAllByRole('link');
    expect(links).toHaveLength(18);
    expect(within(nav).getByRole('link', { name: 'Brisbane Lions' })).toHaveAttribute(
      'href',
      '/afl/trades/clubs/brisbane-lions'
    );
    expect(within(nav).getByRole('link', { name: 'Western Bulldogs' })).toHaveAttribute(
      'href',
      '/afl/trades/clubs/western-bulldogs'
    );
  });

  it('keeps the abbreviation off the club colour and the drawing hidden from readers', () => {
    render(<ClubLogoRow clubs={CLUBS.slice(6, 7)} />);
    const link = screen.getByRole('link', { name: 'Geelong' });
    const [disc, abbreviation] = [...link.children] as HTMLElement[];
    expect(disc).toHaveAttribute('aria-hidden', 'true');
    expect(disc).toHaveTextContent('');
    expect(disc.style.background).not.toBe('');
    expect(abbreviation).toHaveAttribute('aria-hidden', 'true');
    expect(abbreviation.style.background).toBe('');
  });

  it('shows nothing when no clubs are served', () => {
    const { container } = render(<ClubLogoRow clubs={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
