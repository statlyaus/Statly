import type { Prisma, PrismaClient } from '@prisma/client';

import { normalizeClub, normalizePlayerName } from './footywirePositions';

/**
 * Footywire identity provider: links the ETL's Footywire player ids (`footywirePlayerUid` in
 * PostgreSQL `PlayerMatchStat`, e.g. `ply_marcus_bontempelli`) to Statly `Player` rows through
 * `PlayerExternalIdentity` rows with provider `footywire`.
 *
 * Links are made only by a reviewed manifest (docs/runbooks/player-identity.md). A proposal offers
 * exact normalized name AND club matches as candidates and reports every other ETL player for
 * review. Applying never merges or edits `Player` rows and never moves an existing link: any
 * conflict blocks the whole manifest. It also sets `playerId` on the stat rows stored before the
 * link existed. Read paths only follow links whose review time is recorded.
 */

export const FOOTYWIRE_STATS_PROVIDER = 'footywire';

export type FootywireEtlPlayer = { externalId: string; name: string; club: string };
export type FootywireIdentityMapping = { externalId: string; playerId: string };

export type FootywireIdentityProposal = {
  schemaVersion: 1;
  provider: typeof FOOTYWIRE_STATS_PROVIDER;
  reviewed: false;
  reviewedBy: '';
  reviewedAt: '';
  warning: string;
  alreadyMapped: number;
  mappings: (FootywireIdentityMapping & { name: string; club: string })[];
  unmatched: (FootywireEtlPlayer & {
    reason: 'NO_CANDIDATE' | 'AMBIGUOUS';
    candidatePlayerIds: string[];
  })[];
};

export type ReviewedFootywireIdentityManifest = {
  schemaVersion: 1;
  provider: typeof FOOTYWIRE_STATS_PROVIDER;
  reviewed: true;
  reviewedBy: string;
  reviewedAt: string;
  mappings: FootywireIdentityMapping[];
};

export class FootywireIdentityBlockedError extends Error {
  constructor(readonly blockers: string[]) {
    super(`Footywire identity manifest is blocked:\n- ${blockers.join('\n- ')}`);
    this.name = 'FootywireIdentityBlockedError';
  }
}

const identityKey = (name: string, club: string) =>
  `${normalizePlayerName(name)}|${normalizeClub(club)}`;

export function proposeFootywireIdentityManifest(input: {
  etlPlayers: readonly FootywireEtlPlayer[];
  players: readonly { id: string; name: string; club: string }[];
  existingIdentities: readonly FootywireIdentityMapping[];
}): FootywireIdentityProposal {
  const candidatesByKey = new Map<string, string[]>();
  for (const player of input.players) {
    const key = identityKey(player.name, player.club);
    candidatesByKey.set(key, [...(candidatesByKey.get(key) ?? []), player.id]);
  }
  const mapped = new Set(input.existingIdentities.map((identity) => identity.externalId));
  const linkedPlayers = new Set(input.existingIdentities.map((identity) => identity.playerId));

  // Every club each ETL id was seen at. The ETL id is the slugged name, so an id seen at two clubs
  // in one season is two namesakes (AFL has no mid-season trades).
  const clubsByExternalId = new Map<string, Set<string>>();
  for (const player of input.etlPlayers) {
    const clubs = clubsByExternalId.get(player.externalId) ?? new Set<string>();
    clubs.add(normalizeClub(player.club));
    clubsByExternalId.set(player.externalId, clubs);
  }
  const etlPlayers = [
    ...new Map(input.etlPlayers.map((player) => [player.externalId, player])).values(),
  ].sort((a, b) => a.externalId.localeCompare(b.externalId));

  const proposal: FootywireIdentityProposal = {
    schemaVersion: 1,
    provider: FOOTYWIRE_STATS_PROVIDER,
    reviewed: false,
    reviewedBy: '',
    reviewedAt: '',
    warning:
      'Name and club are candidate evidence only. Check every mapping and every unmatched player; ' +
      'remove wrong mappings, add reviewed ones, then set reviewed, reviewedBy and reviewedAt.',
    alreadyMapped: 0,
    mappings: [],
    unmatched: [],
  };

  for (const etlPlayer of etlPlayers) {
    if (mapped.has(etlPlayer.externalId)) {
      proposal.alreadyMapped += 1;
      continue;
    }
    const clubs = clubsByExternalId.get(etlPlayer.externalId) ?? new Set<string>();
    const candidates = [
      ...new Set(
        input.etlPlayers
          .filter((player) => player.externalId === etlPlayer.externalId)
          .flatMap((player) => candidatesByKey.get(identityKey(player.name, player.club)) ?? [])
      ),
    ].sort();
    if (clubs.size > 1) {
      proposal.unmatched.push({
        ...etlPlayer,
        reason: 'AMBIGUOUS',
        candidatePlayerIds: candidates,
      });
    } else if (candidates.length === 1 && !linkedPlayers.has(candidates[0])) {
      proposal.mappings.push({ ...etlPlayer, playerId: candidates[0] });
    } else {
      proposal.unmatched.push({
        ...etlPlayer,
        reason: candidates.length === 0 ? 'NO_CANDIDATE' : 'AMBIGUOUS',
        candidatePlayerIds: candidates,
      });
    }
  }
  return proposal;
}

export function validateReviewedFootywireIdentityManifest(
  value: unknown
): ReviewedFootywireIdentityManifest {
  const manifest = (value ?? {}) as Record<string, unknown>;
  if (manifest.schemaVersion !== 1) throw new Error('Manifest schemaVersion must be 1');
  if (manifest.provider !== FOOTYWIRE_STATS_PROVIDER) {
    throw new Error(`Manifest provider must be "${FOOTYWIRE_STATS_PROVIDER}"`);
  }
  if (manifest.reviewed !== true) throw new Error('Manifest must be reviewed before it is used');
  if (typeof manifest.reviewedBy !== 'string' || !manifest.reviewedBy.trim()) {
    throw new Error('Manifest reviewedBy is required');
  }
  if (
    typeof manifest.reviewedAt !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T/.test(manifest.reviewedAt) ||
    !Number.isFinite(Date.parse(manifest.reviewedAt))
  ) {
    throw new Error('Manifest reviewedAt must be an ISO timestamp');
  }
  if (!Array.isArray(manifest.mappings)) throw new Error('Manifest mappings must be a list');

  const mappings = manifest.mappings.map((mapping, index) => {
    const { externalId, playerId } = (mapping ?? {}) as Record<string, unknown>;
    if (
      typeof externalId !== 'string' ||
      !externalId.trim() ||
      typeof playerId !== 'string' ||
      !playerId.trim()
    ) {
      throw new Error(`Manifest mapping ${index} needs an externalId and a playerId`);
    }
    return { externalId: externalId.trim(), playerId: playerId.trim() };
  });

  return {
    schemaVersion: 1,
    provider: FOOTYWIRE_STATS_PROVIDER,
    reviewed: true,
    reviewedBy: manifest.reviewedBy.trim(),
    reviewedAt: manifest.reviewedAt,
    mappings,
  };
}

export type FootywireIdentityMappingPlan = {
  create: FootywireIdentityMapping[];
  unchanged: FootywireIdentityMapping[];
  blockers: string[];
};

export function planFootywireIdentityMappings(input: {
  mappings: readonly FootywireIdentityMapping[];
  existingIdentities: readonly FootywireIdentityMapping[];
  existingPlayerIds: ReadonlySet<string>;
}): FootywireIdentityMappingPlan {
  const playerByExternal = new Map(
    input.existingIdentities.map((identity) => [identity.externalId, identity.playerId])
  );
  const externalByPlayer = new Map(
    input.existingIdentities.map((identity) => [identity.playerId, identity.externalId])
  );
  const seen = new Set<string>();
  const create: FootywireIdentityMapping[] = [];
  const unchanged: FootywireIdentityMapping[] = [];
  const blockers: string[] = [];

  for (const mapping of input.mappings) {
    const { externalId, playerId } = mapping;
    if (seen.has(externalId)) {
      blockers.push(`${externalId} is mapped more than once in the manifest`);
      continue;
    }
    seen.add(externalId);

    const linkedPlayer = playerByExternal.get(externalId);
    if (linkedPlayer === playerId) {
      unchanged.push(mapping);
      continue;
    }
    if (linkedPlayer) {
      blockers.push(`${externalId} is already linked to ${linkedPlayer}, not ${playerId}`);
      continue;
    }
    if (!input.existingPlayerIds.has(playerId)) {
      blockers.push(`${externalId} names player ${playerId}, which does not exist`);
      continue;
    }
    const linkedExternal = externalByPlayer.get(playerId);
    if (linkedExternal) {
      blockers.push(
        `${playerId} already has Footywire id ${linkedExternal}; it cannot also take ${externalId}`
      );
      continue;
    }
    externalByPlayer.set(playerId, externalId);
    create.push(mapping);
  }

  return { create, unchanged, blockers };
}

type IdentityClient = Pick<Prisma.TransactionClient, 'player' | 'playerExternalIdentity'>;

async function planWithClient(client: IdentityClient, manifest: ReviewedFootywireIdentityManifest) {
  const externalIds = manifest.mappings.map((mapping) => mapping.externalId);
  const playerIds = manifest.mappings.map((mapping) => mapping.playerId);
  const [existingIdentities, players] = await Promise.all([
    client.playerExternalIdentity.findMany({
      where: {
        provider: FOOTYWIRE_STATS_PROVIDER,
        OR: [{ externalId: { in: externalIds } }, { playerId: { in: playerIds } }],
      },
      select: { externalId: true, playerId: true },
    }),
    client.player.findMany({ where: { id: { in: playerIds } }, select: { id: true } }),
  ]);
  return planFootywireIdentityMappings({
    mappings: manifest.mappings,
    existingIdentities,
    existingPlayerIds: new Set(players.map((player) => player.id)),
  });
}

/**
 * The plan's links whose stored stat rows may take the link's `playerId`. The manifest names no
 * season and the ETL id is only a slugged name, so an id ever seen at two clubs in one season is two
 * namesakes: none of its rows are touched, and it is reported in `sharedExternalIds`.
 */
async function planStatRowLinks(
  client: Pick<Prisma.TransactionClient, '$queryRaw'>,
  plan: FootywireIdentityMappingPlan
) {
  const mappings = [...plan.create, ...plan.unchanged];
  const shared = await client.$queryRaw<{ externalId: string }[]>`
    SELECT DISTINCT seasons."externalId"
      FROM (SELECT "footywirePlayerUid" AS "externalId"
              FROM "PlayerMatchStat"
             WHERE "footywirePlayerUid" = ANY(${mappings.map((m) => m.externalId)}::text[])
             GROUP BY "footywirePlayerUid", "season"
            HAVING COUNT(DISTINCT "teamAbbr") > 1) AS seasons
     ORDER BY seasons."externalId"`;
  const sharedExternalIds = shared.map((row) => row.externalId);
  const linkable = mappings.filter((mapping) => !sharedExternalIds.includes(mapping.externalId));
  return {
    externalIds: linkable.map((mapping) => mapping.externalId),
    playerIds: linkable.map((mapping) => mapping.playerId),
    sharedExternalIds,
  };
}

/**
 * Dry run: what applying the manifest would create, keep and refuse, and which stored stat rows it
 * would link. `statRowsByPlayer` gives the seasons and clubs behind `statRowsToLink`, for example
 * `2012 SYD: 21, 2026 WBD: 9`: a namesake from another season looks the same as a traded player, so
 * only the reviewer can tell them apart. Writes nothing.
 */
export async function planFootywireIdentityManifest(
  client: IdentityClient & Pick<Prisma.TransactionClient, '$queryRaw'>,
  manifestValue: unknown
): Promise<
  FootywireIdentityMappingPlan & {
    statRowsToLink: number;
    statRowsByPlayer: Record<string, string>;
    sharedExternalIds: string[];
  }
> {
  const plan = await planWithClient(
    client,
    validateReviewedFootywireIdentityManifest(manifestValue)
  );
  const { externalIds, sharedExternalIds } = await planStatRowLinks(client, plan);
  const unlinked = await client.$queryRaw<
    { externalId: string; season: number; club: string; rows: number }[]
  >`
    SELECT "footywirePlayerUid" AS "externalId", "season", "teamAbbr" AS "club",
           COUNT(*)::int AS "rows"
      FROM "PlayerMatchStat"
     WHERE "footywirePlayerUid" = ANY(${externalIds}::text[])
       AND "playerId" IS NULL
     GROUP BY "footywirePlayerUid", "season", "teamAbbr"
     ORDER BY "footywirePlayerUid", "season", "teamAbbr"`;
  const statRowsByPlayer: Record<string, string> = {};
  for (const { externalId, season, club, rows } of unlinked) {
    const earlier = statRowsByPlayer[externalId];
    statRowsByPlayer[externalId] = `${earlier ? `${earlier}, ` : ''}${season} ${club}: ${rows}`;
  }
  return {
    ...plan,
    statRowsToLink: unlinked.reduce((total, { rows }) => total + rows, 0),
    statRowsByPlayer,
    sharedExternalIds,
  };
}

export function applyFootywireIdentityManifest(
  client: Pick<PrismaClient, '$transaction'>,
  manifestValue: unknown
): Promise<{
  created: number;
  unchanged: number;
  statRowsLinked: number;
  sharedExternalIds: string[];
}> {
  const manifest = validateReviewedFootywireIdentityManifest(manifestValue);
  return client.$transaction(
    async (tx) => {
      const plan = await planWithClient(tx, manifest);
      if (plan.blockers.length > 0) throw new FootywireIdentityBlockedError(plan.blockers);
      if (plan.create.length > 0) {
        await tx.playerExternalIdentity.createMany({
          data: plan.create.map((mapping) => ({
            provider: FOOTYWIRE_STATS_PROVIDER,
            externalId: mapping.externalId,
            playerId: mapping.playerId,
            verifiedAt: new Date(manifest.reviewedAt),
          })),
        });
      }
      const { externalIds, playerIds, sharedExternalIds } = await planStatRowLinks(tx, plan);
      // Raw SQL: Prisma would move the rows' `@updatedAt` time, and final-round corrections and the
      // rankings' `since=` period read that as a change to the stats.
      const statRowsLinked = await tx.$executeRaw`
        UPDATE "PlayerMatchStat" AS s
           SET "playerId" = m."playerId"
          FROM (SELECT unnest(${externalIds}::text[]) AS "externalId",
                       unnest(${playerIds}::text[]) AS "playerId") AS m
         WHERE s."footywirePlayerUid" = m."externalId"
           AND s."playerId" IS NULL`;
      return {
        created: plan.create.length,
        unchanged: plan.unchanged.length,
        statRowsLinked,
        sharedExternalIds,
      };
    },
    // The stat row update can outlast Prisma's default 5 second limit.
    { isolationLevel: 'Serializable', maxWait: 10_000, timeout: 300_000 }
  );
}

/**
 * Reviewed Footywire links for the given ETL player ids. Ids with no reviewed link are absent: the
 * caller reports them, it never guesses.
 */
export async function resolveFootywirePlayerIds(
  externalIds: readonly string[],
  client: Pick<Prisma.TransactionClient, 'playerExternalIdentity'>
): Promise<Map<string, string>> {
  const unique = [...new Set(externalIds.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const identities = await client.playerExternalIdentity.findMany({
    where: {
      provider: FOOTYWIRE_STATS_PROVIDER,
      externalId: { in: unique },
      verifiedAt: { not: null },
    },
    select: { externalId: true, playerId: true },
  });
  return new Map(identities.map((identity) => [identity.externalId, identity.playerId]));
}
