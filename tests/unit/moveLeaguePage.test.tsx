// cspell:words Ballers Bayside Bazza Lachie Tommo
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { metadata } from '@/app/move-your-league/page';
import { NEW_LEAGUE_TEAM_COUNTS } from '@/app/(app)/leagues/new/useNewLeagueForm';
import { SketchTeamJumper } from '@/components/fantasyHome/SketchJumper';
import { MOST_TEAMS, MoveLeaguePage } from '@/components/fantasyHome/MoveLeaguePage';
import { decodeMigrationImportHash } from '@/lib/leagues/migrationImportHash';

const pasteLadder = (text: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: 'Last season’s ladder' }), {
    target: { value: text },
  });
const createLinks = () =>
  within(screen.getByRole('main')).getAllByRole('link', {
    name: 'Create your league',
  });

describe('the page for leagues moving to Statly', () => {
  it('has its own address for search engines and share cards', () => {
    expect(metadata.alternates?.canonical).toBe('https://fantasy.statly.com.au/move-your-league');
  });

  it('opens on example teams and links to sign-up with no teams to import', () => {
    render(<MoveLeaguePage homeHref="/" />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName(
      'Bring your league to statly'
    );
    expect(screen.getByRole('region', { name: 'Example teams' })).toHaveTextContent('8 teams');
    for (const link of createLinks()) {
      expect(link).toHaveAttribute('href', '/register?next=%2Fleagues%2Fnew');
    }
    expect(screen.getByText(/Older results stay behind/)).toBeVisible();
    expect(screen.getByText('Free for every team')).toBeVisible();
    expect(screen.queryByText(/sample league/i)).toBeNull();
  });

  it('redraws the league in the pasted teams and takes them through sign-up and sign-in', () => {
    render(<MoveLeaguePage homeHref="/" />);
    pasteLadder(
      'Pos\tTeam\tCoach\tW\n1\tBallers\tLachie\t18\n2\tThird Man\tTommo\t9\n3\tSpooners\tBazza\t2'
    );

    const teams = within(screen.getByRole('region', { name: 'Your teams' }))
      .getAllByRole('listitem')
      .map((team) => team.textContent);
    expect(teams).toEqual([
      'Premier: BallersLachie',
      'Third ManTommo',
      'Wooden spoon: SpoonersBazza',
    ]);
    const board = screen.getByRole('table', { name: /Practice draft board/ });
    expect(
      within(board)
        .getAllByRole('columnheader')
        .map((header) => header.textContent)
    ).toEqual(['Ballers', 'Third Man', 'Spooners']);

    for (const link of [...createLinks(), screen.getByRole('link', { name: 'Sign in' })]) {
      const { hash } = new URL(link.getAttribute('href')!, 'https://fantasy.statly.com.au');
      expect(decodeMigrationImportHash(hash)?.slots).toMatchObject([
        { teamName: 'Ballers', placeholderCoach: 'Lachie', legacyBadge: 'REIGNING_PREMIER' },
        { teamName: 'Third Man', placeholderCoach: 'Tommo', legacyBadge: null },
        { teamName: 'Spooners', placeholderCoach: 'Bazza', legacyBadge: 'WOODEN_SPOON' },
      ]);
    }
  });

  it('keeps the sample while there is only one team to show', () => {
    render(<MoveLeaguePage homeHref="/" />);
    pasteLadder('Bayside Ballers');
    expect(screen.getByRole('region', { name: 'Example teams' })).toBeVisible();
  });

  it('takes no more teams than the new league form does, and says so', () => {
    expect(MOST_TEAMS).toBe(Math.max(...NEW_LEAGUE_TEAM_COUNTS));
    render(<MoveLeaguePage homeHref="/" />);
    pasteLadder(
      Array.from({ length: 20 }, (_, index) => `${index + 1}. Team ${index + 1}`).join('\n')
    );

    const clubroom = screen.getByRole('region', { name: 'Your teams' });
    expect(clubroom).toHaveTextContent('18 teams');
    expect(within(clubroom).getAllByRole('listitem')).toHaveLength(18);
    expect(screen.getByText(/up to 18 teams/)).toBeVisible();
    expect(screen.getByText(/These are your first 8 teams/)).toBeVisible();
  });

  it('lets the visitor make two draft picks, with the snake coming back to them', () => {
    render(<MoveLeaguePage homeHref="/" />);
    const board = screen.getByRole('table', { name: /Practice draft board/ });
    const cell = (round: number, column: number) =>
      within(within(board).getAllByRole('row')[round]!).getAllByRole('cell')[column]!;
    expect(cell(2, 1)).toHaveTextContent('On the clock');

    fireEvent.click(screen.getByRole('button', { name: /^Draft T\. Xerri/ }));
    expect(cell(2, 1)).toHaveTextContent('T. Xerri');
    expect(cell(3, 1)).toHaveTextContent('On the clock');

    const second = screen.getAllByRole('button', { name: /^Draft / })[0]!;
    const name = second.querySelector('.truncate')!.textContent!;
    fireEvent.click(second);
    expect(cell(3, 1)).toHaveTextContent(name);
    expect(cell(3, 7)).not.toBeEmptyDOMElement();
    expect(
      screen.getByRole('heading', { name: `Third Man Up took T. Xerri and ${name}` })
    ).toHaveFocus();
    const drafted = within(board)
      .getAllByRole('cell')
      .map((td) => td.textContent!)
      .filter(Boolean);
    expect(drafted).toHaveLength(24);
    expect(new Set(drafted).size).toBe(24);

    fireEvent.click(screen.getByRole('button', { name: 'Start again' }));
    expect(cell(2, 1)).toHaveTextContent('On the clock');
    expect(screen.getByRole('heading', { name: 'Third Man Up to pick' })).toHaveFocus();
  });

  it('counts down a ladder without places, and shows and sends those places', () => {
    render(<MoveLeaguePage homeHref="/" />);
    const places = () => {
      const { hash } = new URL(createLinks()[0]!.getAttribute('href')!, 'https://statly.test');
      return decodeMigrationImportHash(hash)?.slots.map((slot) => slot.prevFinishRank);
    };
    const shown = () =>
      within(screen.getByRole('region', { name: 'Your teams' }))
        .getAllByRole('listitem')
        .map((team) => team.textContent);
    const inOrder = ['Premier: BallersLachie', 'Third ManTommo', 'Wooden spoon: SpoonersBazza'];
    pasteLadder('Ballers - Lachie\nThird Man - Tommo\nSpooners - Bazza');
    expect(places()).toEqual([1, 2, 3]);
    expect(shown()).toEqual(inOrder);

    pasteLadder('Ballers - Lachie\n1. Third Man - Tommo\nSpooners - Bazza');
    expect(places()).toEqual([1, 2, 3]);
    expect(shown()).toEqual(inOrder);

    pasteLadder('3. Spooners - Bazza\n1. Ballers - Lachie\n2. Third Man - Tommo');
    expect(shown()).toEqual(inOrder);

    // Too many teams, from the bottom up: the top 18 stay.
    pasteLadder(
      Array.from({ length: 20 }, (_, index) => `${20 - index}. Team ${20 - index}`).join('\n')
    );
    expect(shown()).toHaveLength(18);
    expect(shown()[0]).toBe('Premier: Team 1');
  });

  it('drafts for a league of two', () => {
    render(<MoveLeaguePage homeHref="/" />);
    pasteLadder('1. Ballers - Lachie\n2. Spooners - Bazza');
    fireEvent.click(screen.getAllByRole('button', { name: /^Draft / })[0]!);
    fireEvent.click(screen.getAllByRole('button', { name: /^Draft / })[0]!);
    expect(screen.getByRole('heading', { name: /^Spooners took / })).toBeVisible();
  });

  it('gives every team in the biggest league its own jumper', () => {
    const jumpers = Array.from({ length: MOST_TEAMS }, (_, place) =>
      renderToStaticMarkup(<SketchTeamJumper place={place} className="w-7" />)
    );
    expect(new Set(jumpers).size).toBe(MOST_TEAMS);
  });

  it('names no other fantasy site', () => {
    const { container } = render(<MoveLeaguePage homeHref="/" />);
    expect(`${container.textContent} ${JSON.stringify(metadata)}`).not.toMatch(
      /ultimate.?footy|supercoach|keeper fantasy|afl fantasy draft/i
    );
  });
});
