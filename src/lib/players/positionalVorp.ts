import { DEFAULT_DRAFT_POSITION_LIMITS } from '@/lib/draftSettings';
import { parseAflPositions, type AflLineupPosition } from '@/lib/players/positionChange';
import type { DraftPlayer } from '@/types/draft';

export type ByeRoundFilter = 'ALL' | `ONLY_R${number}` | `AVOID_R${number}`;

export interface PositionalVorpConfig {
  teamCount?: number;
  positionLimits?: Partial<Record<AflLineupPosition, number>>;
  /** Number of players already drafted in a live draft so `poolRank` stays on overall pick scale. */
  alreadyDraftedCount?: number;
  /** Starters already drafted per line in a live draft, so replacement stays at the real last starter. */
  draftedCountByLine?: Partial<Record<AflLineupPosition, number>>;
}

export interface PlayerVorpEvaluation {
  vorpScore: number;
  vorpPosition: AflLineupPosition;
  poolRank: number;
  adpValueDelta: number | null;
}

export interface RosterByeStackWarning {
  round: number;
  count: number;
  playerNames: string[];
}

const STARTING_LINES: readonly AflLineupPosition[] = ['DEF', 'MID', 'RUC', 'FWD'];

function roundOneDecimal(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function roundTwoDecimals(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Computes positional VORP (Value Over Replacement Starter) and Rank-vs-ADP value delta across a
 * league's player pool. Each AFL line's replacement baseline is the highest-scoring available
 * non-starter (`startersCount + 1`); dual-position players receive credit for their scarcest
 * eligible line.
 */
export function computePositionalVorpMap(
  players: readonly DraftPlayer[],
  config: PositionalVorpConfig = {}
): Map<string, PlayerVorpEvaluation> {
  const teamCount = Math.max(1, Math.floor(config.teamCount ?? 8));
  const scoredPlayers = players.filter(
    (player): player is DraftPlayer & { statlyZScore: number } =>
      (player.gamesPlayed ?? 0) > 0 &&
      typeof player.statlyZScore === 'number' &&
      Number.isFinite(player.statlyZScore)
  );

  if (scoredPlayers.length === 0) return new Map();

  const replacementByLine = new Map<AflLineupPosition, number>();
  for (const line of STARTING_LINES) {
    const slotsPerTeam = config.positionLimits?.[line] ?? DEFAULT_DRAFT_POSITION_LIMITS[line];
    if (slotsPerTeam <= 0) continue;
    const startersCount = Math.max(
      0,
      slotsPerTeam * teamCount - Math.max(0, config.draftedCountByLine?.[line] ?? 0)
    );
    const eligibleAtLine = scoredPlayers
      .filter((player) => parseAflPositions(player.position).includes(line))
      .sort((a, b) => b.statlyZScore - a.statlyZScore || a.name.localeCompare(b.name));

    if (eligibleAtLine.length === 0) continue;
    const replacementZ =
      eligibleAtLine.length > startersCount
        ? eligibleAtLine[startersCount]!.statlyZScore
        : Math.min(0, eligibleAtLine[eligibleAtLine.length - 1]!.statlyZScore);
    replacementByLine.set(line, replacementZ);
  }

  const prelim = scoredPlayers.map((player) => {
    const lines = parseAflPositions(player.position);
    let bestVorp: number | null = null;
    let bestLine: AflLineupPosition = lines[0] ?? 'MID';

    for (const line of lines) {
      const replacementZ = replacementByLine.get(line);
      if (replacementZ === undefined) continue;
      const candidate = roundTwoDecimals(player.statlyZScore - replacementZ);
      if (bestVorp === null || candidate > bestVorp) {
        bestVorp = candidate;
        bestLine = line;
      }
    }

    return {
      player,
      vorpScore: bestVorp ?? roundTwoDecimals(player.statlyZScore),
      vorpPosition: bestLine,
    };
  });

  // Rank scored players by VORP first (then raw Statly Z, then name) so Rank-vs-ADP reflects scarcity-adjusted value.
  const ranked = [...prelim].sort(
    (a, b) =>
      b.vorpScore - a.vorpScore ||
      b.player.statlyZScore - a.player.statlyZScore ||
      a.player.name.localeCompare(b.player.name)
  );

  const draftedOffset = Math.max(0, Math.floor(config.alreadyDraftedCount ?? 0));
  const result = new Map<string, PlayerVorpEvaluation>();
  ranked.forEach((entry, index) => {
    const poolRank = draftedOffset + index + 1;
    const adp =
      typeof entry.player.adp === 'number' && Number.isFinite(entry.player.adp)
        ? entry.player.adp
        : null;
    const isAboveReplacement = entry.vorpScore > 0 || entry.player.statlyZScore > 0;
    const adpValueDelta =
      adp !== null && isAboveReplacement ? roundOneDecimal(adp - poolRank) : null;

    result.set(entry.player.id, {
      vorpScore: entry.vorpScore,
      vorpPosition: entry.vorpPosition,
      poolRank,
      adpValueDelta,
    });
  });

  return result;
}

/** Formats Footywire injury status + diagnosis + return ETA concisely without repeating "Test (Test)". */
/**
 * Counts drafted players per AFL line for `draftedCountByLine`.
 * ponytail: a dual-position pick counts at its first listed line; assign DPP picks to the scarcer
 * line if live VORP drifts for DPP-heavy drafts.
 */
export function countDraftedByLine(
  positions: ReadonlyArray<string | null | undefined>
): Partial<Record<AflLineupPosition, number>> {
  const counts: Partial<Record<AflLineupPosition, number>> = {};
  for (const position of positions) {
    const line = parseAflPositions(position)[0];
    if (line) counts[line] = (counts[line] ?? 0) + 1;
  }
  return counts;
}

export function formatInjurySummary(
  player: Pick<DraftPlayer, 'injuryStatus' | 'injuryDetail' | 'injuryReturn'>,
  options: { compact?: boolean } = {}
): string | null {
  const status = player.injuryStatus;
  if (!status || status === 'healthy') return null;

  const detail = player.injuryDetail?.trim() || null;
  const returnEta = player.injuryReturn?.trim() || null;

  const statusPrefix =
    status === 'out'
      ? 'Out'
      : status === 'injured'
        ? 'Injured'
        : returnEta && /^test$/i.test(returnEta)
          ? 'Test'
          : 'Questionable';

  if (!detail && !returnEta) return statusPrefix;

  const redundantReturn =
    !returnEta ||
    returnEta.toLowerCase() === statusPrefix.toLowerCase() ||
    (detail !== null && returnEta.toLowerCase() === detail.toLowerCase());

  if (options.compact) {
    if (detail && !redundantReturn) return `${detail} (${returnEta})`;
    if (detail) return `${statusPrefix}: ${detail}`;
    return `${statusPrefix} (${returnEta})`;
  }

  if (detail && !redundantReturn) return `${statusPrefix}: ${detail} (${returnEta})`;
  if (detail) return `${statusPrefix}: ${detail}`;
  return `${statusPrefix}: ${returnEta}`;
}

export function getMidSeasonByeRounds(byeRounds?: readonly number[] | null): number[] {
  if (!byeRounds || byeRounds.length === 0) return [];
  const midSeason = byeRounds.filter((round) => round >= 11 && round <= 16);
  return midSeason.length > 0 ? midSeason : [...byeRounds];
}

export function formatByeRoundsBadge(byeRounds?: readonly number[] | null): string | null {
  const shown = getMidSeasonByeRounds(byeRounds);
  if (shown.length === 0) return null;
  return `Bye ${shown.map((round) => `R${round}`).join('/')}`;
}

export function matchesByeRoundFilter(
  byeRounds: readonly number[] | undefined,
  filter: ByeRoundFilter | undefined
): boolean {
  if (!filter || filter === 'ALL') return true;
  const shown = byeRounds ?? [];
  if (filter.startsWith('ONLY_R')) {
    const round = Number(filter.slice('ONLY_R'.length));
    return Number.isInteger(round) ? shown.includes(round) : true;
  }
  if (filter.startsWith('AVOID_R')) {
    const round = Number(filter.slice('AVOID_R'.length));
    return Number.isInteger(round) ? !shown.includes(round) : true;
  }
  return true;
}

/**
 * Flags mid-season bye rounds (`R11–R16`) where a shortlist, pre-draft queue, or roster has
 * `minCount` (default 3) or more players unavailable simultaneously.
 */
export function computeByeStackWarningsForPlayers(
  players: ReadonlyArray<Pick<DraftPlayer, 'name' | 'byeRounds'>>,
  minCount = 3
): RosterByeStackWarning[] {
  if (players.length < minCount) return [];
  const namesByRound = new Map<number, string[]>();

  for (const player of players) {
    for (const round of player.byeRounds ?? []) {
      if (round < 11 || round > 16) continue;
      const list = namesByRound.get(round) ?? [];
      list.push(player.name);
      namesByRound.set(round, list);
    }
  }

  return Array.from(namesByRound.entries())
    .filter(([, names]) => names.length >= minCount)
    .map(([round, playerNames]) => ({ round, count: playerNames.length, playerNames }))
    .sort((a, b) => b.count - a.count || a.round - b.round);
}
