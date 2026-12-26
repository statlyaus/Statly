import { createHash } from 'node:crypto';

import type { Prisma, PrismaClient } from '@prisma/client';

import { getTeamName } from '@/lib/teamLogos';
import { describePositionChange } from '@/lib/players/positionChange';

import {
  combineFootywirePositions,
  normalizeClub,
  normalizePlayerName,
  parseLineupPositions,
  type FootywirePositionRow,
} from './footywirePositions';

/**
 * Reviewed canonical `Player` catalogue importer (docs/runbooks/player-identity.md).
 *
 * Reads Footywire club-list NDJSON (`etl/fetch_fw_positions.R`) and reconciles it against the
 * PostgreSQL `Player` table through a two-step reviewed manifest workflow:
 *
 * 1. `--propose` generates an unreviewed manifest with a SHA-256 `sourceFingerprint` of the
 *    existing `Player` table: `creates`, `updates` (club/position/reactivation), `deactivations`,
 *    `ambiguous` namesakes, and `skippedWithoutPosition`.
 * 2. A human reviews every entry, resolves any ambiguous namesakes, and sets `reviewed: true`,
 *    `reviewedBy`, and `reviewedAt`.
 * 3. `--manifest <file>` plans without writing (failing non-zero on any blocker) and
 *    `--manifest <file> --apply` applies the reviewed manifest inside one serializable
 *    transaction, refusing to write if the `Player` table changed or any blocker exists.
 *
 * Never deletes or silently merges `Player` rows.
 */

export const PLAYER_CATALOGUE_SOURCE = 'footywire-club-lists';
export const EXPECTED_AFL_CLUB_COUNT = 18;
export const MASS_DEACTIVATION_THRESHOLD_RATIO = 0.3;

export interface CatalogueExistingPlayer {
  id: string;
  name: string;
  club: string;
  position: string;
  active: boolean;
}

export interface CatalogueCreateEntry {
  name: string;
  club: string;
  position: string;
}

export interface CatalogueUpdateChanges {
  club?: { from: string; to: string };
  position?: { from: string; to: string };
  active?: { from: boolean; to: boolean };
}

export interface CatalogueUpdateEntry {
  playerId: string;
  name: string;
  club: string;
  position: string;
  active: boolean;
  changes: CatalogueUpdateChanges;
}

export interface CatalogueDeactivationEntry {
  playerId: string;
  name: string;
  club: string;
  position: string;
}

export type CatalogueAmbiguityReason =
  'DUPLICATE_IN_FEED' | 'MULTIPLE_EXISTING_PLAYERS' | 'NAMESAKE_CLUB_MISMATCH';

export interface CatalogueAmbiguousEntry {
  name: string;
  club: string;
  position: string | null;
  reason: CatalogueAmbiguityReason;
  candidatePlayerIds: string[];
}

export interface PlayerCatalogueProposal {
  schemaVersion: 1;
  source: typeof PLAYER_CATALOGUE_SOURCE;
  sourceFingerprint: string;
  reviewed: false;
  reviewedBy: '';
  reviewedAt: '';
  warning: string;
  summary: {
    feedRows: number;
    distinctClubs: number;
    creates: number;
    updates: number;
    deactivations: number;
    unchanged: number;
    ambiguous: number;
    skippedWithoutPosition: number;
  };
  creates: CatalogueCreateEntry[];
  updates: CatalogueUpdateEntry[];
  deactivations: CatalogueDeactivationEntry[];
  ambiguous: CatalogueAmbiguousEntry[];
  skippedWithoutPosition: Array<{ name: string; club: string }>;
}

export interface ReviewedPlayerCatalogueManifest {
  schemaVersion: 1;
  source: typeof PLAYER_CATALOGUE_SOURCE;
  sourceFingerprint: string;
  reviewed: true;
  reviewedBy: string;
  reviewedAt: string;
  allowMassDeactivation?: boolean;
  creates: CatalogueCreateEntry[];
  updates: Array<{
    playerId: string;
    club: string;
    position: string;
    active: boolean;
  }>;
  deactivations: Array<{ playerId: string }>;
}

export interface PlayerCataloguePlan {
  create: CatalogueCreateEntry[];
  update: Array<{
    playerId: string;
    name: string;
    club: string;
    position: string;
    previousPosition?: string;
    active: boolean;
  }>;
  deactivate: Array<{ playerId: string; name: string }>;
  unchanged: number;
  blockers: string[];
}

export class PlayerCatalogueSyncBlockedError extends Error {
  constructor(readonly blockers: string[]) {
    super(`Player catalogue manifest is blocked:\n- ${blockers.join('\n- ')}`);
    this.name = 'PlayerCatalogueSyncBlockedError';
  }
}

export function createPlayerCatalogueSourceFingerprint(
  players: readonly CatalogueExistingPlayer[]
): string {
  const normalizedRows = [...players]
    .map((player) => ({
      id: player.id,
      name: player.name,
      club: player.club,
      position: player.position,
      active: player.active,
    }))
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  return createHash('sha256').update(JSON.stringify(normalizedRows)).digest('hex');
}

function abbreviatedStatlyKey(name: string): string | null {
  const match = name.trim().match(/^(.+)\s([A-Za-z])-([A-Za-z' ]+)$/);
  return match ? normalizePlayerName(`${match[1]} ${match[2]} ${match[3]}`) : null;
}

function abbreviatedFootywireKey(firstName: string, surname: string): string | null {
  if (!surname.includes('-')) return null;
  const last = surname.split('-').pop() ?? '';
  return normalizePlayerName(`${firstName} ${surname.trim()[0]} ${last}`);
}

function formatRowName(row: FootywirePositionRow): string {
  return [row.first_name, row.surname]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(' ');
}

function canonicalClubName(rawClub: string): string {
  return getTeamName(rawClub.trim());
}

function normalizeCanonicalPosition(rawPosition: string): string | null {
  const parsed = parseLineupPositions(rawPosition);
  if (parsed.length === 0) return null;
  // Preserve explicit primary/secondary ordering from the input string when valid.
  const parts = rawPosition
    .trim()
    .toUpperCase()
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);
  const validParts = new Set<string>(['DEF', 'MID', 'RUC', 'FWD']);
  if (
    parts.length > 0 &&
    parts.length <= 2 &&
    parts.every((part) => validParts.has(part)) &&
    new Set(parts).size === parts.length
  ) {
    return parts.join('/');
  }
  return parsed.join('/');
}

interface NormalizedFeedRow {
  name: string;
  normalizedName: string;
  lookupKeys: string[];
  club: string;
  normalizedClub: string;
  position: string;
}

export function proposePlayerCatalogueManifest(input: {
  rows: readonly FootywirePositionRow[];
  players: readonly CatalogueExistingPlayer[];
  allowPartialFeed?: boolean;
}): PlayerCatalogueProposal {
  const sourceFingerprint = createPlayerCatalogueSourceFingerprint(input.players);
  const distinctClubs = new Set<string>();
  const skippedWithoutPosition: Array<{ name: string; club: string }> = [];
  const validRows: NormalizedFeedRow[] = [];

  for (const row of input.rows) {
    const name = formatRowName(row);
    if (!name) continue;
    const club = canonicalClubName(row.team);
    const normalizedClub = normalizeClub(club);
    distinctClubs.add(normalizedClub);

    const position = combineFootywirePositions(row.position_1, row.position_2);
    if (!position) {
      skippedWithoutPosition.push({ name, club });
      continue;
    }

    const normalizedName = normalizePlayerName(name);
    if (!normalizedName) continue;
    const lookupKeys = [
      normalizedName,
      abbreviatedFootywireKey(row.first_name ?? '', row.surname ?? ''),
    ].filter((key): key is string => Boolean(key));

    validRows.push({
      name,
      normalizedName,
      lookupKeys,
      club,
      normalizedClub,
      position,
    });
  }

  if (!input.allowPartialFeed && distinctClubs.size < EXPECTED_AFL_CLUB_COUNT) {
    throw new Error(
      `Footywire feed only contains ${distinctClubs.size} AFL club(s); expected all ${EXPECTED_AFL_CLUB_COUNT}. ` +
        'Refusing to propose catalogue changes from a partial feed (pass --allow-partial-feed to override).'
    );
  }

  // Count occurrences within the feed to detect duplicate rows and cross-club namesakes.
  const feedCountByNameAndClub = new Map<string, number>();
  const feedCountByName = new Map<string, number>();
  for (const row of validRows) {
    const pairKey = `${row.normalizedName}|${row.normalizedClub}`;
    feedCountByNameAndClub.set(pairKey, (feedCountByNameAndClub.get(pairKey) ?? 0) + 1);
    feedCountByName.set(row.normalizedName, (feedCountByName.get(row.normalizedName) ?? 0) + 1);
  }

  // Index existing players by (nameKey, normalizedClub) and by nameKey alone.
  const existingByNameAndClub = new Map<string, CatalogueExistingPlayer[]>();
  const existingByName = new Map<string, CatalogueExistingPlayer[]>();
  for (const player of input.players) {
    const clubKey = normalizeClub(player.club);
    const keys = new Set([normalizePlayerName(player.name), abbreviatedStatlyKey(player.name)]);
    for (const key of keys) {
      if (!key) continue;
      const pairKey = `${key}|${clubKey}`;
      existingByNameAndClub.set(pairKey, [...(existingByNameAndClub.get(pairKey) ?? []), player]);
      existingByName.set(key, [...(existingByName.get(key) ?? []), player]);
    }
  }

  const creates: CatalogueCreateEntry[] = [];
  const updates: CatalogueUpdateEntry[] = [];
  const ambiguous: CatalogueAmbiguousEntry[] = [];
  const matchedPlayerIds = new Set<string>();
  const ambiguousCandidateIds = new Set<string>();
  const reportedDuplicateFeedKeys = new Set<string>();
  let unchanged = 0;

  // Pass 1: exact (name, club) matches first so traded-player fallback never steals a player who
  // already matched at their current club.
  const remainingRows: NormalizedFeedRow[] = [];

  for (const row of validRows) {
    const pairKey = `${row.normalizedName}|${row.normalizedClub}`;
    if ((feedCountByNameAndClub.get(pairKey) ?? 0) > 1) {
      if (!reportedDuplicateFeedKeys.has(pairKey)) {
        reportedDuplicateFeedKeys.add(pairKey);
        const candidates = collectCandidates(row.lookupKeys, (key) =>
          existingByNameAndClub.get(`${key}|${row.normalizedClub}`)
        );
        for (const candidate of candidates) ambiguousCandidateIds.add(candidate.id);
        ambiguous.push({
          name: row.name,
          club: row.club,
          position: row.position,
          reason: 'DUPLICATE_IN_FEED',
          candidatePlayerIds: candidates.map((candidate) => candidate.id).sort(),
        });
      }
      continue;
    }

    const clubMatches = collectCandidates(row.lookupKeys, (key) =>
      existingByNameAndClub.get(`${key}|${row.normalizedClub}`)
    );

    if (clubMatches.length > 1) {
      for (const candidate of clubMatches) ambiguousCandidateIds.add(candidate.id);
      ambiguous.push({
        name: row.name,
        club: row.club,
        position: row.position,
        reason: 'MULTIPLE_EXISTING_PLAYERS',
        candidatePlayerIds: clubMatches.map((candidate) => candidate.id).sort(),
      });
      continue;
    }

    if (clubMatches.length === 1) {
      const player = clubMatches[0];
      matchedPlayerIds.add(player.id);
      const update = buildUpdateEntry(player, row);
      if (update) updates.push(update);
      else unchanged += 1;
      continue;
    }

    remainingRows.push(row);
  }

  // Pass 2: unmatched feed rows -> either a single unambiguous club transfer, an ambiguous
  // namesake, or a brand-new player to create.
  for (const row of remainingRows) {
    const nameMatches = collectCandidates(row.lookupKeys, (key) => existingByName.get(key)).filter(
      (player) => !matchedPlayerIds.has(player.id)
    );
    const feedSharesName = (feedCountByName.get(row.normalizedName) ?? 0) > 1;

    if (nameMatches.length === 0) {
      creates.push({
        name: row.name,
        club: row.club,
        position: row.position,
      });
      continue;
    }

    if (feedSharesName || nameMatches.length > 1) {
      for (const candidate of nameMatches) ambiguousCandidateIds.add(candidate.id);
      ambiguous.push({
        name: row.name,
        club: row.club,
        position: row.position,
        reason: feedSharesName ? 'NAMESAKE_CLUB_MISMATCH' : 'MULTIPLE_EXISTING_PLAYERS',
        candidatePlayerIds: nameMatches.map((candidate) => candidate.id).sort(),
      });
      continue;
    }

    const player = nameMatches[0];
    matchedPlayerIds.add(player.id);
    const update = buildUpdateEntry(player, row);
    if (update) updates.push(update);
    else unchanged += 1;
  }

  // Any currently active Statly player not matched to the feed and not involved in an ambiguity is
  // proposed for deactivation (`active: false`).
  const deactivations: CatalogueDeactivationEntry[] = input.players
    .filter(
      (player) =>
        player.active && !matchedPlayerIds.has(player.id) && !ambiguousCandidateIds.has(player.id)
    )
    .map((player) => ({
      playerId: player.id,
      name: player.name,
      club: player.club,
      position: player.position,
    }))
    .sort(
      (left, right) =>
        left.name.localeCompare(right.name) || left.playerId.localeCompare(right.playerId)
    );

  creates.sort(
    (left, right) => left.club.localeCompare(right.club) || left.name.localeCompare(right.name)
  );
  updates.sort(
    (left, right) =>
      left.name.localeCompare(right.name) || left.playerId.localeCompare(right.playerId)
  );
  ambiguous.sort(
    (left, right) => left.name.localeCompare(right.name) || left.club.localeCompare(right.club)
  );
  skippedWithoutPosition.sort(
    (left, right) => left.club.localeCompare(right.club) || left.name.localeCompare(right.name)
  );

  return {
    schemaVersion: 1,
    source: PLAYER_CATALOGUE_SOURCE,
    sourceFingerprint,
    reviewed: false,
    reviewedBy: '',
    reviewedAt: '',
    warning:
      'Review every create, club/position update, deactivation, and ambiguous namesake before ' +
      'applying. Never merge two players silently. Set reviewed=true, reviewedBy, and reviewedAt ' +
      'without editing sourceFingerprint.',
    summary: {
      feedRows: validRows.length + skippedWithoutPosition.length,
      distinctClubs: distinctClubs.size,
      creates: creates.length,
      updates: updates.length,
      deactivations: deactivations.length,
      unchanged,
      ambiguous: ambiguous.length,
      skippedWithoutPosition: skippedWithoutPosition.length,
    },
    creates,
    updates,
    deactivations,
    ambiguous,
    skippedWithoutPosition,
  };
}

function collectCandidates(
  keys: readonly string[],
  lookup: (key: string) => CatalogueExistingPlayer[] | undefined
): CatalogueExistingPlayer[] {
  const byId = new Map<string, CatalogueExistingPlayer>();
  for (const key of keys) {
    for (const player of lookup(key) ?? []) {
      byId.set(player.id, player);
    }
  }
  return [...byId.values()];
}

function buildUpdateEntry(
  player: CatalogueExistingPlayer,
  row: NormalizedFeedRow
): CatalogueUpdateEntry | null {
  const changes: CatalogueUpdateChanges = {};
  if (normalizeClub(player.club) !== row.normalizedClub || player.club !== row.club) {
    changes.club = { from: player.club, to: row.club };
  }
  if (player.position !== row.position) {
    changes.position = { from: player.position, to: row.position };
  }
  if (!player.active) {
    changes.active = { from: false, to: true };
  }
  if (Object.keys(changes).length === 0) return null;

  return {
    playerId: player.id,
    name: player.name,
    club: row.club,
    position: row.position,
    active: true,
    changes,
  };
}

export function validateReviewedPlayerCatalogueManifest(
  value: unknown
): ReviewedPlayerCatalogueManifest {
  if (!value || typeof value !== 'object') {
    throw new Error('Catalogue manifest must be a JSON object');
  }
  const manifest = value as Record<string, unknown>;
  if (manifest.schemaVersion !== 1) {
    throw new Error('Catalogue manifest schemaVersion must be 1');
  }
  if (manifest.source !== PLAYER_CATALOGUE_SOURCE) {
    throw new Error(`Catalogue manifest source must be "${PLAYER_CATALOGUE_SOURCE}"`);
  }
  if (
    typeof manifest.sourceFingerprint !== 'string' ||
    !/^[a-f0-9]{64}$/.test(manifest.sourceFingerprint)
  ) {
    throw new Error('Catalogue manifest sourceFingerprint must be a SHA-256 hex digest');
  }
  if (manifest.reviewed !== true) {
    throw new Error('Catalogue manifest must be reviewed before it is used');
  }
  if (typeof manifest.reviewedBy !== 'string' || !manifest.reviewedBy.trim()) {
    throw new Error('Catalogue manifest reviewedBy is required');
  }
  if (
    typeof manifest.reviewedAt !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T/.test(manifest.reviewedAt) ||
    !Number.isFinite(Date.parse(manifest.reviewedAt))
  ) {
    throw new Error('Catalogue manifest reviewedAt must be an ISO timestamp');
  }
  if (!Array.isArray(manifest.creates)) {
    throw new Error('Catalogue manifest creates must be a list');
  }
  if (!Array.isArray(manifest.updates)) {
    throw new Error('Catalogue manifest updates must be a list');
  }
  if (!Array.isArray(manifest.deactivations)) {
    throw new Error('Catalogue manifest deactivations must be a list');
  }

  const creates = manifest.creates.map((entry, index) => {
    const row = (entry ?? {}) as Record<string, unknown>;
    if (typeof row.name !== 'string' || !row.name.trim()) {
      throw new Error(`Catalogue create ${index} requires a non-empty name`);
    }
    if (typeof row.club !== 'string' || !row.club.trim()) {
      throw new Error(`Catalogue create ${index} requires a non-empty club`);
    }
    if (typeof row.position !== 'string') {
      throw new Error(`Catalogue create ${index} requires a position`);
    }
    const position = normalizeCanonicalPosition(row.position);
    if (!position) {
      throw new Error(`Catalogue create ${index} has invalid position "${row.position}"`);
    }
    return {
      name: row.name.trim(),
      club: canonicalClubName(row.club),
      position,
    };
  });

  const updates = manifest.updates.map((entry, index) => {
    const row = (entry ?? {}) as Record<string, unknown>;
    if (typeof row.playerId !== 'string' || !row.playerId.trim()) {
      throw new Error(`Catalogue update ${index} requires playerId`);
    }
    if (typeof row.club !== 'string' || !row.club.trim()) {
      throw new Error(`Catalogue update ${index} requires a non-empty club`);
    }
    if (typeof row.position !== 'string') {
      throw new Error(`Catalogue update ${index} requires a position`);
    }
    const position = normalizeCanonicalPosition(row.position);
    if (!position) {
      throw new Error(`Catalogue update ${index} has invalid position "${row.position}"`);
    }
    if (typeof row.active !== 'boolean') {
      throw new Error(`Catalogue update ${index} requires boolean active`);
    }
    return {
      playerId: row.playerId.trim(),
      club: canonicalClubName(row.club),
      position,
      active: row.active,
    };
  });

  const deactivations = manifest.deactivations.map((entry, index) => {
    const row = (entry ?? {}) as Record<string, unknown>;
    if (typeof row.playerId !== 'string' || !row.playerId.trim()) {
      throw new Error(`Catalogue deactivation ${index} requires playerId`);
    }
    return { playerId: row.playerId.trim() };
  });

  return {
    schemaVersion: 1,
    source: PLAYER_CATALOGUE_SOURCE,
    sourceFingerprint: manifest.sourceFingerprint,
    reviewed: true,
    reviewedBy: manifest.reviewedBy.trim(),
    reviewedAt: manifest.reviewedAt,
    ...(manifest.allowMassDeactivation === true ? { allowMassDeactivation: true } : {}),
    creates,
    updates,
    deactivations,
  };
}

export function planPlayerCatalogueOperations(input: {
  manifest: ReviewedPlayerCatalogueManifest;
  existingPlayers: readonly CatalogueExistingPlayer[];
}): PlayerCataloguePlan {
  const blockers: string[] = [];
  const actualFingerprint = createPlayerCatalogueSourceFingerprint(input.existingPlayers);
  if (actualFingerprint !== input.manifest.sourceFingerprint) {
    blockers.push(
      'Player table changed after manifest proposal; generate and review a new manifest'
    );
  }

  const playersById = new Map(input.existingPlayers.map((player) => [player.id, player]));
  const existingByNameAndClub = new Map<string, string[]>();
  for (const player of input.existingPlayers) {
    const key = `${normalizePlayerName(player.name)}|${normalizeClub(player.club)}`;
    existingByNameAndClub.set(key, [...(existingByNameAndClub.get(key) ?? []), player.id]);
  }

  const create: CatalogueCreateEntry[] = [];
  const seenCreates = new Set<string>();
  for (const entry of input.manifest.creates) {
    const key = `${normalizePlayerName(entry.name)}|${normalizeClub(entry.club)}`;
    if (seenCreates.has(key)) {
      blockers.push(`Duplicate create entry for ${entry.name} (${entry.club})`);
      continue;
    }
    seenCreates.add(key);

    const existing = existingByNameAndClub.get(key);
    if (existing && existing.length > 0) {
      blockers.push(
        `Create entry ${entry.name} (${entry.club}) already exists as player ${existing.join(', ')}`
      );
      continue;
    }
    create.push(entry);
  }

  const update: PlayerCataloguePlan['update'] = [];
  const targetedIds = new Set<string>();
  let unchanged = 0;

  for (const entry of input.manifest.updates) {
    if (targetedIds.has(entry.playerId)) {
      blockers.push(`Player ${entry.playerId} appears more than once in updates`);
      continue;
    }
    targetedIds.add(entry.playerId);

    const existing = playersById.get(entry.playerId);
    if (!existing) {
      blockers.push(`Update targets player ${entry.playerId}, which does not exist`);
      continue;
    }

    if (
      existing.club === entry.club &&
      existing.position === entry.position &&
      existing.active === entry.active
    ) {
      unchanged += 1;
      continue;
    }

    const eligibilityChanged = describePositionChange(entry.position, existing.position).hasChanged;
    update.push({
      playerId: existing.id,
      name: existing.name,
      club: entry.club,
      position: entry.position,
      ...(eligibilityChanged ? { previousPosition: existing.position } : {}),
      active: entry.active,
    });
  }

  const deactivate: PlayerCataloguePlan['deactivate'] = [];
  const seenDeactivations = new Set<string>();
  for (const entry of input.manifest.deactivations) {
    if (seenDeactivations.has(entry.playerId)) {
      blockers.push(`Player ${entry.playerId} appears more than once in deactivations`);
      continue;
    }
    seenDeactivations.add(entry.playerId);

    if (targetedIds.has(entry.playerId)) {
      blockers.push(`Player ${entry.playerId} cannot appear in both updates and deactivations`);
      continue;
    }

    const existing = playersById.get(entry.playerId);
    if (!existing) {
      blockers.push(`Deactivation targets player ${entry.playerId}, which does not exist`);
      continue;
    }

    if (!existing.active) {
      unchanged += 1;
      continue;
    }

    deactivate.push({ playerId: existing.id, name: existing.name });
  }

  const activeCount = input.existingPlayers.filter((player) => player.active).length;
  if (
    activeCount > 0 &&
    deactivate.length > 0 &&
    deactivate.length / activeCount > MASS_DEACTIVATION_THRESHOLD_RATIO &&
    !input.manifest.allowMassDeactivation
  ) {
    blockers.push(
      `Manifest would deactivate ${deactivate.length} of ${activeCount} active players ` +
        `(>${Math.round(MASS_DEACTIVATION_THRESHOLD_RATIO * 100)}%); set "allowMassDeactivation": true only after verifying the feed`
    );
  }

  return { create, update, deactivate, unchanged, blockers };
}

type CatalogueClient = Pick<Prisma.TransactionClient, 'player'>;

async function loadExistingPlayers(client: CatalogueClient): Promise<CatalogueExistingPlayer[]> {
  return client.player.findMany({
    select: { id: true, name: true, club: true, position: true, active: true },
  });
}

/** Dry run: validates and plans the reviewed manifest without writing. */
export async function planPlayerCatalogueManifest(
  client: CatalogueClient,
  manifestValue: unknown
): Promise<PlayerCataloguePlan> {
  const manifest = validateReviewedPlayerCatalogueManifest(manifestValue);
  const existingPlayers = await loadExistingPlayers(client);
  return planPlayerCatalogueOperations({ manifest, existingPlayers });
}

/** Applies a reviewed manifest atomically inside one Serializable transaction. */
export function applyPlayerCatalogueManifest(
  client: Pick<PrismaClient, '$transaction'>,
  manifestValue: unknown
): Promise<{ created: number; updated: number; deactivated: number; unchanged: number }> {
  const manifest = validateReviewedPlayerCatalogueManifest(manifestValue);
  return client.$transaction(
    async (tx) => {
      const existingPlayers = await loadExistingPlayers(tx);
      const plan = planPlayerCatalogueOperations({ manifest, existingPlayers });
      if (plan.blockers.length > 0) {
        throw new PlayerCatalogueSyncBlockedError(plan.blockers);
      }

      if (plan.create.length > 0) {
        await tx.player.createMany({
          data: plan.create.map((entry) => ({
            name: entry.name,
            club: entry.club,
            position: entry.position,
            active: true,
          })),
        });
      }

      for (const entry of plan.update) {
        await tx.player.update({
          where: { id: entry.playerId },
          data: {
            club: entry.club,
            position: entry.position,
            ...(entry.previousPosition !== undefined
              ? { previousPosition: entry.previousPosition }
              : {}),
            active: entry.active,
          },
        });
      }

      if (plan.deactivate.length > 0) {
        await tx.player.updateMany({
          where: { id: { in: plan.deactivate.map((entry) => entry.playerId) } },
          data: { active: false },
        });
      }

      return {
        created: plan.create.length,
        updated: plan.update.length,
        deactivated: plan.deactivate.length,
        unchanged: plan.unchanged,
      };
    },
    { isolationLevel: 'Serializable' }
  );
}
