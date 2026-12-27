import { randomBytes } from 'crypto';
import {
  DraftType,
  LeagueRole,
  PickOrder,
  TradeReviewMode,
  WaiverRule,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { hasPrismaErrorCode } from '@/lib/prismaErrors';
import { buildExternalUserEmail } from '@/lib/externalUserEmail';
import { isValidKeeperCount, MAX_KEEPER_COUNT } from '@/lib/keeperRules';
import { getLeagueMemberDocId } from '@/lib/leagueMembership';
import {
  normalizeCreateLeagueInput,
  validateLeagueCategories,
  validateLeagueName,
  type NormalizedCreateLeagueInput,
} from '@/server/leagues/createLeagueContract';
import {
  LEAGUE_CONSTRAINTS,
  type CreateLeagueRequest,
  type League,
  type LeagueMember,
} from '@/types/leagues';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';
import { startLeagueSeason } from '@/server/leagues/activeSeason';
import { getBloodsuckerLeagueSizeError } from '@/server/leagues/leagueFormat';
import { containsObjectionableWord } from '@/server/moderation/objectionableWords';
import {
  BLOODSUCKER_UNAVAILABLE_MESSAGE,
  isBloodsuckerSelectable,
} from '@/lib/leagueFormatOptions';
import {
  cleanMigrationText,
  sanitizeMigrationSlots,
  type ParsedMigrationSlot,
} from '@/lib/leagues/migrationImport';

type LeagueCreationClient = Pick<PrismaClient, '$transaction' | 'league'>;

export interface CreateLeagueIdentity {
  leagueId?: string;
  inviteCode?: string;
  createdAt?: Date;
}

export interface CreateLeagueCommand {
  userId: string;
  input: CreateLeagueRequest;
  identity?: CreateLeagueIdentity;
}

export interface CanonicalLeagueCreation {
  league: League;
  ownerMember: Omit<LeagueMember, 'id'> & { id: string };
  settingsId: string;
  seasonId: string;
}

interface CreateLeagueDependencies {
  prisma?: LeagueCreationClient;
  now?: () => Date;
  generateInviteCode?: () => string;
}

export class LeagueCreationError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code:
      | 'VALIDATION'
      | 'CONFLICT'
      | 'PROJECTION'
      | 'BLOODSUCKER_UNAVAILABLE'
      | 'BLOODSUCKER_INSUFFICIENT_TEAMS'
  ) {
    super(message);
    this.name = 'LeagueCreationError';
  }
}

export async function createLeague(
  command: CreateLeagueCommand,
  dependencies: CreateLeagueDependencies = {}
): Promise<CanonicalLeagueCreation> {
  return createCanonicalLeague(command, dependencies);
}

export async function createCanonicalLeague(
  command: CreateLeagueCommand,
  dependencies: CreateLeagueDependencies = {}
): Promise<CanonicalLeagueCreation> {
  const client = dependencies.prisma ?? prisma;
  const now = command.identity?.createdAt ?? dependencies.now?.() ?? new Date();
  const normalized = normalizeAndValidateInput(command.input);
  const ownerTeamName = normalizeOwnerTeamName(command.input.ownerTeamName, normalized.name);
  const migrationSlots = validateMigrationSlotsInput(
    command.input.migrationSlots,
    ownerTeamName,
    normalized.maxTeams
  );
  const draftStart = parseDraftStart(command.input.draftDate);
  const tradeDeadline = command.input.tradeSettings?.tradeDeadline
    ? parseValidatedDate(command.input.tradeSettings.tradeDeadline, 'Trade deadline')
    : null;
  const description = normalizeDescription(command.input.description);
  const inviteCode = await reserveInviteCode(command, client, dependencies.generateInviteCode);
  const memberId = command.identity?.leagueId
    ? getLeagueMemberDocId(command.identity.leagueId, command.userId)
    : undefined;

  try {
    return await client.$transaction(async (tx) => {
      await tx.user.upsert({
        where: { id: command.userId },
        update: {},
        create: {
          id: command.userId,
          email: buildExternalUserEmail(command.userId),
          passwordHash: 'firebase-auth',
          displayName: `${normalized.name} Owner`,
          timeZone: normalized.timeZone,
        },
      });

      const settings = await tx.leagueSettings.create({
        data: buildSettingsData(command.input, normalized, draftStart, tradeDeadline),
      });
      const league = await tx.league.create({
        data: {
          ...(command.identity?.leagueId ? { id: command.identity.leagueId } : {}),
          name: normalized.name,
          inviteCode,
          ownerId: command.userId,
          settingsId: settings.id,
          categoriesJson: normalized.categories,
          visibility: normalized.visibility,
          description,
          createdAt: now,
        },
      });

      // A draft after the Grand Final, or a league created after it, plays next season.
      const seasonId = await startLeagueSeason(tx, league.id, draftStart ?? now);

      const ownerMember = await tx.leagueMember.create({
        data: {
          ...(memberId ? { id: memberId } : {}),
          leagueId: league.id,
          userId: command.userId,
          role: LeagueRole.OWNER,
          teamName: ownerTeamName,
          joinedAt: now,
          isActive: true,
          status: 'ACTIVE',
        },
      });

      if (migrationSlots.length > 0) {
        await tx.leagueMigrationSlot.createMany({
          data: migrationSlots.map((slot) => ({
            leagueId: league.id,
            teamName: slot.teamName,
            placeholderCoach: slot.placeholderCoach,
            prevFinishRank: slot.prevFinishRank,
            legacyBadge: slot.legacyBadge,
            status: 'UNCLAIMED',
            createdAt: now,
          })),
        });
      }

      return {
        league: buildLeagueResponse({
          command,
          normalized,
          id: league.id,
          inviteCode,
          createdAt: now,
          draftStart,
          description,
        }),
        ownerMember: {
          id: ownerMember.id,
          leagueId: league.id,
          userId: command.userId,
          role: 'owner',
          teamName: ownerMember.teamName,
          joinedAt: ownerMember.joinedAt.toISOString(),
          isActive: ownerMember.isActive,
        },
        settingsId: settings.id,
        seasonId,
      };
    });
  } catch (error) {
    if (isInviteCodeUniqueConstraintError(error)) {
      throw new LeagueCreationError(
        'That league code was just claimed. Please try creating the league again.',
        409,
        'CONFLICT'
      );
    }
    throw error;
  }
}

function normalizeAndValidateInput(input: CreateLeagueRequest): NormalizedCreateLeagueInput {
  const categories = Array.isArray(input.categories)
    ? validateLeagueCategories(input.categories)
    : { ok: true as const, value: [...REAL_DATA_NINE_CATEGORY_PRESET] };
  if (!categories.ok) {
    throw new LeagueCreationError(categories.error, 400, 'VALIDATION');
  }
  const normalized = normalizeCreateLeagueInput({ ...input, categories: categories.value });

  const name = validateLeagueName(normalized.name);
  if (!name.ok) {
    throw new LeagueCreationError(name.error, 400, 'VALIDATION');
  }
  if (
    !Number.isInteger(normalized.maxTeams) ||
    normalized.maxTeams < LEAGUE_CONSTRAINTS.maxTeams.min ||
    normalized.maxTeams > LEAGUE_CONSTRAINTS.maxTeams.max
  ) {
    throw new LeagueCreationError(
      `League size must be ${LEAGUE_CONSTRAINTS.maxTeams.min}-${LEAGUE_CONSTRAINTS.maxTeams.max} teams`,
      400,
      'VALIDATION'
    );
  }
  if (normalized.leagueFormat === 'BLOODSUCKER' && !isBloodsuckerSelectable()) {
    throw new LeagueCreationError(BLOODSUCKER_UNAVAILABLE_MESSAGE, 400, 'BLOODSUCKER_UNAVAILABLE');
  }
  const sizeError = getBloodsuckerLeagueSizeError(normalized.leagueFormat, normalized.maxTeams);
  if (sizeError) {
    throw new LeagueCreationError(sizeError, 400, 'BLOODSUCKER_INSUFFICIENT_TEAMS');
  }
  if (input.keeperCount !== undefined && !isValidKeeperCount(input.keeperCount, MAX_KEEPER_COUNT)) {
    throw new LeagueCreationError(
      `Keepers per team must be a whole number between 0 and ${MAX_KEEPER_COUNT}`,
      400,
      'VALIDATION'
    );
  }
  return normalized;
}

function normalizeOwnerTeamName(raw: string | undefined, leagueName: string): string {
  if (raw === undefined) return `${leagueName} Owner`;
  const trimmed = cleanMigrationText(raw);
  if (!trimmed) return `${leagueName} Owner`;
  const { minLength, maxLength } = LEAGUE_CONSTRAINTS.teamName;
  if (trimmed.length < minLength || trimmed.length > maxLength) {
    throw new LeagueCreationError(
      `Commissioner team name must be ${minLength}-${maxLength} characters`,
      400,
      'VALIDATION'
    );
  }
  refuseObjectionableNames([trimmed]);
  return trimmed;
}

/** Everyone with the invite link reads these, so they meet the same wording rule as a team name. */
function refuseObjectionableNames(names: readonly string[]): void {
  const refused = names.find(containsObjectionableWord);
  if (refused) {
    throw new LeagueCreationError(
      `"${refused}" has a word Statly does not allow. Choose another name.`,
      400,
      'VALIDATION'
    );
  }
}

function validateMigrationSlotsInput(
  slots: CreateLeagueRequest['migrationSlots'],
  ownerTeamName: string,
  maxTeams: number
): ParsedMigrationSlot[] {
  if (slots === undefined || slots === null) return [];
  const result = sanitizeMigrationSlots(slots, {
    ownerTeamName,
    maxSlots: Math.max(maxTeams - 1, 0),
  });
  if (!result.ok) {
    throw new LeagueCreationError(result.error, 400, 'VALIDATION');
  }
  refuseObjectionableNames(
    result.value.flatMap(({ teamName, placeholderCoach }) => [teamName, placeholderCoach ?? ''])
  );
  return result.value;
}

function parseDraftStart(value: string | undefined): Date | null {
  if (!value) return null;
  return parseValidatedDate(value, 'Draft date');
}

function normalizeDescription(value: string | undefined): string | null {
  if (!value) return null;
  const description = value.trim();
  if (!description) return null;
  if (description.length > LEAGUE_CONSTRAINTS.description.maxLength) {
    throw new LeagueCreationError(
      `League description must be ${LEAGUE_CONSTRAINTS.description.maxLength} characters or fewer`,
      400,
      'VALIDATION'
    );
  }
  return description;
}

function parseValidatedDate(value: string, label: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new LeagueCreationError(`${label} must be a valid ISO date`, 400, 'VALIDATION');
  }
  return date;
}

function isInviteCodeUniqueConstraintError(error: unknown): boolean {
  if (!hasPrismaErrorCode(error, 'P2002')) {
    return false;
  }

  const target =
    'meta' in error ? (error.meta as { target?: unknown } | undefined)?.target : undefined;
  const values = Array.isArray(target) ? target : [target];
  return values.some((value) => typeof value === 'string' && value.includes('inviteCode'));
}

async function reserveInviteCode(
  command: CreateLeagueCommand,
  client: LeagueCreationClient,
  generateInviteCode = defaultInviteCode
): Promise<string> {
  const requestedCode = command.identity?.inviteCode;
  const attempts = requestedCode ? 1 : 10;

  for (let attempt = 0; attempt < attempts; attempt++) {
    const inviteCode = requestedCode ?? generateInviteCode();
    const existing = await client.league.findUnique({
      where: { inviteCode },
      select: { id: true },
    });
    if (!existing || existing.id === command.identity?.leagueId) return inviteCode;
  }

  throw new LeagueCreationError('Could not allocate a unique league code', 409, 'CONFLICT');
}

function defaultInviteCode(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = randomBytes(LEAGUE_CONSTRAINTS.code.length);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

function buildSettingsData(
  input: CreateLeagueRequest,
  normalized: NormalizedCreateLeagueInput,
  draftStart: Date | null,
  tradeDeadline: Date | null
): Prisma.LeagueSettingsCreateInput {
  return {
    rosterSize: 18,
    benchSize: 4,
    maxTeams: normalized.maxTeams,
    pickSeconds: 120,
    keeperCount: normalized.keeperCount,
    draftType: input.draftType === 'linear' ? DraftType.LINEAR : DraftType.SNAKE,
    pickOrder: input.pickOrder === 'manual' ? PickOrder.MANUAL : PickOrder.RANDOM,
    // Every league starts on rolling priority waivers with no FAAB budget (BR-03 for Bloodsucker).
    waiverRule: WaiverRule.ROLLING,
    startAt: draftStart,
    timeZone: normalized.timeZone,
    locked: false,
    scoringMode: normalized.scoringMode,
    fixtureGenerationMode: normalized.fixtureGenerationMode,
    leagueFormat: normalized.leagueFormat,
    lineupSlotsJson: normalized.lineupSlots,
    categoryDirectionsJson: normalized.categoryDirections,
    tradeLimit: input.tradeSettings?.tradeLimit ?? 10,
    tradeReviewMode:
      input.tradeSettings?.tradeReview === 'admin'
        ? TradeReviewMode.ADMIN
        : input.tradeSettings?.tradeReview === 'veto'
          ? TradeReviewMode.VETO
          : TradeReviewMode.NONE,
    tradeDeadline,
    tradeOfferExpiryHours: input.tradeSettings?.offerExpiryHours ?? 72,
    tradeReviewHours: input.tradeSettings?.reviewHours ?? 24,
    tradeVetoThreshold: input.tradeSettings?.vetoThreshold ?? 3,
  };
}

function buildLeagueResponse(input: {
  command: CreateLeagueCommand;
  normalized: NormalizedCreateLeagueInput;
  id: string;
  inviteCode: string;
  createdAt: Date;
  draftStart: Date | null;
  description: string | null;
}): League {
  return {
    id: input.id,
    name: input.normalized.name,
    code: input.inviteCode,
    type: input.normalized.visibility === 'PUBLIC' ? 'public' : 'private',
    ownerId: input.command.userId,
    maxTeams: input.normalized.maxTeams,
    categories: input.normalized.categories,
    tradeSettings: {
      tradeLimit: input.command.input.tradeSettings?.tradeLimit ?? 10,
      tradeReview: input.command.input.tradeSettings?.tradeReview ?? 'none',
      ...(input.command.input.tradeSettings?.tradeDeadline
        ? { tradeDeadline: input.command.input.tradeSettings.tradeDeadline }
        : {}),
    },
    waiverWire: {
      waiverOrder: [],
      waiverPeriodHours: input.command.input.waiverWire?.waiverPeriodHours ?? 24,
    },
    createdAt: input.createdAt.toISOString(),
    status: 'preseason',
    timeZone: input.normalized.timeZone,
    ...(input.description ? { description: input.description } : {}),
    ...(input.draftStart ? { draftDate: input.draftStart.toISOString() } : {}),
    draftType: input.command.input.draftType ?? 'snake',
    pickOrder: input.command.input.pickOrder ?? 'random',
    waiverRule: 'rolling',
    scoringMode: input.normalized.scoringMode,
    fixtureGenerationMode: input.normalized.fixtureGenerationMode,
    leagueFormat: input.normalized.leagueFormat,
    lineupSlots: input.normalized.lineupSlots,
    categoryDirections: input.normalized.categoryDirections,
  };
}
