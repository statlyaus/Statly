import { ordinal } from '@/lib/formatters';
import type { StandingsTeam } from './standingsFormat';

export { ordinal };

/** Wins with draws as half a win, the currency of the ladder. */
export function winsOf(team: Pick<StandingsTeam, 'wins' | 'draws'>): number {
  return team.wins + team.draws / 2;
}

/** "64%", with ">99%" and "<1%" kept for chances that are close but not certain. */
export function formatChance(finals: StandingsTeam['finals']): string {
  if (!finals) return '–';
  if (finals.status === 'CLINCHED') return 'In';
  if (finals.status === 'OUT') return 'Out';
  if (finals.chance >= 0.995) return '>99%';
  if (finals.chance < 0.005) return '<1%';
  return `${Math.round(finals.chance * 100)}%`;
}
