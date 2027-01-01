import { streakValue, type StandingsTeam } from './standingsFormat';

export type SortKey = 'rank' | 'winPct' | 'gamesBack' | 'finals' | 'categoryWinPct' | 'streak';

/** Each ladder sort: its label, the value it compares, and whether high values come first. */
export const SORTS: Record<
  SortKey,
  { label: string; value: (team: StandingsTeam) => number; highFirst: boolean }
> = {
  rank: { label: 'Ladder position', value: (team) => team.rank, highFirst: false },
  winPct: { label: 'Win percentage', value: (team) => team.winPct ?? -1, highFirst: true },
  gamesBack: {
    label: 'Games back',
    value: (team) => team.gamesBack,
    highFirst: false,
  },
  finals: {
    label: 'Finals chance',
    value: (team) => team.finals?.chance ?? -1,
    highFirst: true,
  },
  categoryWinPct: {
    label: 'Category win percentage',
    value: (team) => team.categoryWinPct ?? -1,
    highFirst: true,
  },
  streak: { label: 'Streak', value: (team) => streakValue(team.streak), highFirst: true },
};
