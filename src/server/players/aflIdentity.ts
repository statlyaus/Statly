import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';

/**
 * AFL identity provider: links the player ids of the AFL's own API (`CD_I298437`), which live stats
 * carry (`etl/liveStats.ts`), to Statly `Player` rows through `PlayerExternalIdentity` rows with
 * provider `afl`.
 *
 * The proof is a finished match, not a name: the AFL and Footywire publish the same numbers for the
 * same player, so an AFL player is the one Footywire row in that match and club with the same whole stat
 * line and surname. He then takes that row's `playerId`, which comes from a reviewed Footywire link
 * (footywireIdentity.ts). Names alone will not do: about one in twelve differ between the two sites.
 * docs/runbooks/player-identity.md says how to run it.
 */
export const AFL_STATS_PROVIDER = 'afl';

/** Stats that agreed for every player when 414 were compared on the two sites (2026-12-30). */
const PROOF_STATS = [
  'goals',
  'kicks',
  'marks',
  'tackles',
  'disposals',
  'effective_disposals',
  'contested_possessions',
  'contested_marks',
  'inside_50s',
  'rebound_50s',
  'intercepts',
] as const;

export interface AflStatLine {
  aflPlayerId: string;
  name: string;
  teamAbbr: string;
  stats: Partial<Record<string, number | null>>;
}

export interface FootywireStatLine {
  playerId: string | null;
  playerName: string;
  teamAbbr: string;
  statsJson: unknown;
}

export interface AflPlayerLink {
  externalId: string;
  playerId: string;
  /** Both sites' spellings, for whoever checks the links. */
  aflName: string;
  footywireName: string;
}

/**
 * The last part of a surname: Footywire shortens "Byrne-Jones" to "B-Jones", and puts an arrow after a
 * substitute's name.
 */
const surnameEnd = (name: string) =>
  name
    .toLowerCase()
    .split(/[\s-]+/)
    .map((part) => part.replace(/[^a-z]/g, ''))
    .filter(Boolean)
    .at(-1) ?? '';

/** What a player did, as one string, or null when a proof stat was not reported. */
function fingerprint(name: string, teamAbbr: string, stats: unknown): string | null {
  const reported = (stats ?? {}) as Record<string, unknown>;
  const values = PROOF_STATS.map((stat) => reported[stat]);
  if (values.some((value) => typeof value !== 'number')) return null;
  return [teamAbbr, surnameEnd(name), ...values].join('|');
}

/** The players of one finished match that exactly one row on each site describes. */
export function pairMatchPlayers(
  aflLines: readonly AflStatLine[],
  footywireLines: readonly FootywireStatLine[]
): { links: AflPlayerLink[]; unpaired: string[] } {
  const byPrint = <T>(lines: readonly T[], print: (line: T) => string | null) => {
    const groups = new Map<string, T[]>();
    for (const line of lines) {
      const key = print(line);
      if (key) groups.set(key, [...(groups.get(key) ?? []), line]);
    }
    return groups;
  };
  const aflPrint = (line: AflStatLine) => fingerprint(line.name, line.teamAbbr, line.stats);
  const afl = byPrint(aflLines, aflPrint);
  const footywire = byPrint(footywireLines, (line) =>
    fingerprint(line.playerName, line.teamAbbr, line.statsJson)
  );

  const links: AflPlayerLink[] = [];
  const unpaired: string[] = [];
  for (const line of aflLines) {
    const print = aflPrint(line);
    const rows = (print && footywire.get(print)) || [];
    if (!print || rows.length !== 1 || afl.get(print)?.length !== 1) {
      unpaired.push(`${line.name} (${line.teamAbbr})`);
    } else if (rows[0].playerId) {
      links.push({
        externalId: line.aflPlayerId,
        playerId: rows[0].playerId,
        aflName: line.name,
        footywireName: rows[0].playerName,
      });
    }
  }
  return { links, unpaired };
}

export interface AflIdentityPlan {
  matchesRead: number;
  /** Links to write. */
  create: AflPlayerLink[];
  /** Players two readings disagree about. None of them is linked. */
  conflicts: string[];
  /** Footywire ids seen at two clubs this season: two namesakes, so neither can be linked from it. */
  sharedFootywireIds: string[];
  /** AFL players no single Footywire row described in any match read. */
  unpaired: string[];
  /** Matches that could not be read, with why. */
  unread: string[];
}

interface SeasonMatch {
  matchUid: string;
  homeTeam: string;
  awayTeam: string;
  startMs: number;
}

/**
 * The links one season's finished matches prove and the database lacks. Reads the newest match first
 * and asks the AFL only about matches with a player still to link, so running it again is cheap.
 * Writes nothing.
 */
export async function planAflIdentityLinks(
  client: Pick<PrismaClient, 'aflMatch' | 'playerExternalIdentity'>,
  season: number,
  readMatch: (match: SeasonMatch) => Promise<readonly AflStatLine[]>
): Promise<AflIdentityPlan> {
  const [existing, matches] = await Promise.all([
    client.playerExternalIdentity.findMany({
      where: { provider: AFL_STATS_PROVIDER },
      select: { externalId: true, playerId: true },
    }),
    client.aflMatch.findMany({
      where: { season, status: 'final', playerStats: { some: {} } },
      orderBy: [{ startTimeUtc: 'desc' }, { matchUid: 'asc' }],
      select: {
        matchUid: true,
        homeTeam: true,
        awayTeam: true,
        startTimeUtc: true,
        playerStats: {
          select: {
            footywirePlayerUid: true,
            playerId: true,
            playerName: true,
            teamAbbr: true,
            statsJson: true,
          },
        },
      },
    }),
  ]);

  // Footywire's id is only a slugged name, so every row under it carries the one linked player.
  const clubsById = new Map<string, Set<string>>();
  for (const { footywirePlayerUid, teamAbbr } of matches.flatMap((match) => match.playerStats)) {
    clubsById.set(
      footywirePlayerUid,
      (clubsById.get(footywirePlayerUid) ?? new Set()).add(teamAbbr)
    );
  }
  const isShared = (id: string) => (clubsById.get(id)?.size ?? 0) > 1;

  const playerByAflId = new Map(existing.map((link) => [link.externalId, link.playerId]));
  const aflIdByPlayer = new Map(existing.map((link) => [link.playerId, link.externalId]));
  const found = new Map<string, AflPlayerLink>();
  const conflicts = new Set<string>();
  const unpaired = new Set<string>();
  const paired = new Set<string>();
  const unread: string[] = [];
  let matchesRead = 0;

  for (const { startTimeUtc, playerStats: rows, ...match } of matches) {
    const playerStats = rows.map((row) =>
      isShared(row.footywirePlayerUid) ? { ...row, playerId: null } : row
    );
    if (!playerStats.some(({ playerId }) => playerId && !aflIdByPlayer.has(playerId))) continue;
    let lines: readonly AflStatLine[];
    try {
      lines = await readMatch({ ...match, startMs: startTimeUtc.getTime() });
      matchesRead += 1;
    } catch (error) {
      unread.push(`${match.matchUid}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    const result = pairMatchPlayers(lines, playerStats);
    result.unpaired.forEach((name) => unpaired.add(name));
    for (const link of result.links) {
      paired.add(
        `${link.aflName} (${lines.find((l) => l.aflPlayerId === link.externalId)?.teamAbbr})`
      );
      const player = playerByAflId.get(link.externalId);
      const aflId = aflIdByPlayer.get(link.playerId);
      if (player === link.playerId && aflId === link.externalId) continue;
      if (player || aflId) {
        conflicts.add(
          `${link.aflName} ${link.externalId} is player ${link.playerId} in ${match.matchUid}, ` +
            `but ${player ? `that AFL id is linked to ${player}` : `that player is linked to ${aflId}`}`
        );
        // Neither reading can be trusted, so an unsaved link the conflict touches goes too.
        found.delete(link.externalId);
        if (aflId) found.delete(aflId);
        continue;
      }
      playerByAflId.set(link.externalId, link.playerId);
      aflIdByPlayer.set(link.playerId, link.externalId);
      found.set(link.externalId, link);
    }
  }
  return {
    matchesRead,
    create: [...found.values()],
    conflicts: [...conflicts],
    sharedFootywireIds: [...clubsById.keys()].filter(isShared).sort(),
    unpaired: [...unpaired].filter((name) => !paired.has(name)).sort(),
    unread,
  };
}

const linkFileSchema = z.object({
  create: z
    .array(z.object({ externalId: z.string().min(1), playerId: z.string().min(1) }))
    .min(1, 'The file has no links to write'),
});

/**
 * Writes the links of a plan someone has read, all of them or none. Refuses when an AFL id or a player
 * in it has been linked since: plan again.
 */
export async function applyAflIdentityLinks(
  client: PrismaClient,
  plan: unknown,
  verifiedAt: Date
): Promise<number> {
  const { create } = linkFileSchema.parse(plan);
  const externalIds = create.map((link) => link.externalId);
  const playerIds = create.map((link) => link.playerId);
  if (new Set(externalIds).size < create.length || new Set(playerIds).size < create.length) {
    throw new Error('An AFL id or a player is in the file twice');
  }
  return client.$transaction(
    async (tx) => {
      const taken = await tx.playerExternalIdentity.findMany({
        where: {
          provider: AFL_STATS_PROVIDER,
          OR: [{ externalId: { in: externalIds } }, { playerId: { in: playerIds } }],
        },
        select: { externalId: true, playerId: true },
      });
      if (taken.length > 0) {
        throw new Error(
          `Already linked: ${taken.map((link) => `${link.externalId} to ${link.playerId}`).join(', ')}`
        );
      }
      const { count } = await tx.playerExternalIdentity.createMany({
        data: create.map(({ externalId, playerId }) => ({
          provider: AFL_STATS_PROVIDER,
          externalId,
          playerId,
          verifiedAt,
        })),
      });
      return count;
    },
    { isolationLevel: 'Serializable' }
  );
}
