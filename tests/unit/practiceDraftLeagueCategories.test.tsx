import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { usePracticeDraftState } from '@/components/draft/practice/usePracticeDraftState';
import PracticeDraftWorkspace from '@/components/draft/PracticeDraftWorkspace';
import {
  toPracticeCategories,
  type PracticeDraftPlayer,
  type PracticeLeaguePreset,
} from '@/lib/draft/practiceDraftEngine';

const POSITIONS = ['DEF', 'MID', 'RUC', 'FWD'];
const filler = Array.from({ length: 120 }, (_, index) => ({
  id: `p${index}`,
  name: `Player ${index}`,
  club: 'Carlton',
  position: POSITIONS[index % POSITIONS.length],
  rank: index + 10,
  overall: 0,
  games: 20,
  perGame: { goals: 0, kicks: 5, clangers: 3 },
  categoryZ: { goals: -1, kicks: 0, clangers: 0 },
}));
const player = (name: string, categoryZ: PracticeDraftPlayer['categoryZ'], clangers: number) => ({
  id: name,
  name,
  club: 'Carlton',
  position: 'MID',
  rank: 1,
  overall: 99,
  games: 20,
  perGame: { goals: 1, kicks: 10, clangers },
  categoryZ,
});
const pool: PracticeDraftPlayer[] = [
  player('Goal Sneak', { goals: 4, kicks: 0, clangers: 0 }, 3),
  player('Clean Kicker', { goals: 0, kicks: 3, clangers: -2 }, 1),
  player('Wild Kicker', { goals: 0, kicks: 3, clangers: 2 }, 6),
  ...filler,
];
const league: PracticeLeaguePreset = {
  leagueId: 'league-1',
  leagueName: 'Boot Camp',
  teamCount: 4,
  positionLimits: { DEF: 1, MID: 2, RUC: 1, FWD: 1, BENCH: 1 },
  format: 'SNAKE',
  userDraftSlot: 1,
  categories: toPracticeCategories(['kicks', 'clangers'], { clangers: 'LOW_WINS' }),
};

describe('a practice draft for a league', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("values players by the league's own categories, lowest clangers first", () => {
    render(
      <PracticeDraftWorkspace
        players={pool}
        statsSeason={2026}
        leaguePresets={[league]}
        initialLeagueId="league-1"
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start practice draft' }));

    const table = screen.getByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    expect(headers).toEqual([
      ...['#', 'Player', 'Pos', 'Bye', '2-Cat Z▼', 'G', 'DISP', 'K', 'CG', 'HO', 'Action'],
    ]);
    const firstRow = () => within(table).getAllByRole('row')[1];
    expect(firstRow()).toHaveTextContent('Clean Kicker');
    expect(firstRow()).toHaveTextContent('+5.0');
    expect(screen.queryByRole('button', { name: 'GLS' })).toBeNull();

    fireEvent.click(within(table).getByRole('button', { name: 'CG' }));
    expect(firstRow()).toHaveTextContent('Clean Kicker');
    expect(within(table).getByRole('columnheader', { name: /^CG/ })).toHaveAttribute(
      'aria-sort',
      'ascending'
    );
  });

  it('keeps the usual nine with no league, and a resumed draft its own', () => {
    const presets = { leaguePresets: [league] };
    const { result } = renderHook(() => usePracticeDraftState(pool, presets));
    expect(result.current.categories).toHaveLength(9);
    act(() => result.current.applyLeaguePreset(league));
    act(() => result.current.startDraft());

    const later = renderHook(() => usePracticeDraftState(pool, presets));
    expect(later.result.current.categories).toHaveLength(9);
    act(() => later.result.current.resumeSavedDraft());
    expect(later.result.current.categories.map((category) => category.key)).toEqual([
      'kicks',
      'clangers',
    ]);
  });
});
