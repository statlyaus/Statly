// cspell:words Ballers Bayside Bazza Lachie Tommo
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { metadata } from '@/app/ultimate-footy/page';
import { NEW_LEAGUE_TEAM_COUNTS } from '@/app/(app)/leagues/new/useNewLeagueForm';
import { MOST_TEAMS, UltimateFootyMovePage } from '@/components/fantasyHome/UltimateFootyMovePage';
import { decodeMigrationImportHash } from '@/lib/leagues/migrationImportHash';

const pasteLadder = (text: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: 'Your ladder' }), {
    target: { value: text },
  });
const createLinks = () =>
  within(screen.getByRole('main')).getAllByRole('link', {
    name: /^(Create your league|Bring \d+ teams across)$/,
  });

describe('the page for leagues moving from Ultimate Footy', () => {
  it('has its own address for search engines and share cards', () => {
    expect(metadata.alternates?.canonical).toBe('https://fantasy.statly.com.au/ultimate-footy');
  });

  it('opens on a sample league and links to sign-up with no teams to import', () => {
    render(<UltimateFootyMovePage homeHref="/" />);
    expect(screen.getByRole('region', { name: 'Sample league' })).toHaveTextContent('8 teams');
    for (const link of createLinks()) {
      expect(link).toHaveAttribute('href', '/register?next=%2Fleagues%2Fnew');
    }
    expect(screen.getByText(/not connected to Ultimate Footy/)).toBeVisible();
    expect(screen.getByText('Results and ladders from past seasons')).toBeVisible();
  });

  it('redraws the league in the pasted teams and takes them through sign-up and sign-in', () => {
    render(<UltimateFootyMovePage homeHref="/" />);
    pasteLadder(
      'Pos\tTeam\tCoach\tW\n1\tBallers\tLachie\t18\n2\tThird Man\tTommo\t9\n3\tSpooners\tBazza\t2'
    );

    const sheet = screen.getByRole('region', { name: 'Your league' });
    expect(
      within(sheet)
        .getAllByRole('listitem')
        .map((row) => row.textContent)
    ).toEqual(['1BallersPremierLachie', '2Third ManTommo', '3SpoonersSpoonBazza']);
    const board = screen.getByRole('table', { name: /Sample draft board/ });
    expect(
      within(board)
        .getAllByRole('columnheader')
        .map((header) => header.textContent)
    ).toEqual(['Ballers', 'Third Man', 'Spooners']);
    expect(screen.getByRole('table', { name: /between Ballers and Third Man/ })).toBeVisible();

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
    render(<UltimateFootyMovePage homeHref="/" />);
    pasteLadder('Bayside Ballers');
    expect(screen.getByRole('region', { name: 'Sample league' })).toBeVisible();
  });

  it('takes no more teams than the new league form does, and says so', () => {
    expect(MOST_TEAMS).toBe(Math.max(...NEW_LEAGUE_TEAM_COUNTS));
    render(<UltimateFootyMovePage homeHref="/" />);
    pasteLadder(
      Array.from({ length: 20 }, (_, index) => `${index + 1}. Team ${index + 1}`).join('\n')
    );

    const sheet = screen.getByRole('region', { name: 'Your league' });
    expect(sheet).toHaveTextContent('18 teams');
    expect(sheet).toHaveTextContent('and 9 more');
    expect(screen.getByText(/up to 18 teams/)).toBeVisible();
    for (const link of createLinks()) expect(link).toHaveTextContent('Bring 18 teams across');
  });

  it('lets the visitor make two draft picks, with the snake coming back to them', () => {
    render(<UltimateFootyMovePage homeHref="/" />);
    const board = screen.getByRole('table', { name: /Sample draft board/ });
    const cell = (round: number, column: number) =>
      within(within(board).getAllByRole('row')[round]!).getAllByRole('cell')[column]!;
    expect(cell(2, 1)).toHaveTextContent('2.7On the clock');

    fireEvent.click(screen.getByRole('button', { name: /^Draft T\. Xerri/ }));
    expect(cell(2, 1)).toHaveTextContent('T. Xerri');
    expect(cell(3, 1)).toHaveTextContent('3.2On the clock');

    const second = screen.getAllByRole('button', { name: /^Draft / })[0]!;
    const name = second.querySelector('.truncate')!.textContent!;
    fireEvent.click(second);
    expect(cell(3, 1)).toHaveTextContent(name);
    expect(cell(3, 7)).not.toHaveTextContent(/^3\.8$/);
    expect(
      screen.getByRole('heading', { name: `Third Man Up took T. Xerri and ${name}` })
    ).toHaveFocus();
    const drafted = within(board)
      .getAllByRole('cell')
      .map((td) => td.textContent!.replace(/^[\d.]+(Keeper)?/, ''));
    expect(new Set(drafted).size).toBe(24);

    fireEvent.click(screen.getByRole('button', { name: 'Start again' }));
    expect(cell(2, 1)).toHaveTextContent('On the clock');
  });
});
