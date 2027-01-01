import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { PRIVATE_NO_STORE_HEADERS, withJsonError } from '@/lib/apiResponse';

import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { activeSeasonIdOf, currentFixtureRoundWhere } from '@/server/leagues/activeSeason';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import {
  normalizeCompetitionRules,
  type CompetitionRules,
} from '@/server/leagues/competitionRules';
import {
  deleteCompetitionFixture,
  publishCompetition,
  saveCompetitionFixture,
  setCompetitionRoundFallbackDeadline,
  swapCompetitionFixtureTeams,
} from '@/server/leagues/competitionService';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';
import { normalizeFantasyCategoryKeys, type FantasyCategoryKey } from '@/types/fantasyCategories';

type RouteContext = { params: Promise<{ id: string }> };

const NOT_LOADED = 'Competition settings did not load. Try again in a few minutes.';
// The failure can come after the write, so this cannot promise that nothing was saved.
const UNCONFIRMED_CHANGE =
  'We cannot confirm your change was saved. Reload the page to check, then try again.';

function parseCategories(value: unknown): FantasyCategoryKey[] {
  return normalizeFantasyCategoryKeys(value, ['goals']);
}

function parsePositiveRound(value: unknown): number | null {
  const normalized = typeof value === 'number' ? String(value) : String(value ?? '').trim();
  if (!/^[1-9]\d*$/.test(normalized)) return null;

  const round = Number(normalized);
  return Number.isSafeInteger(round) ? round : null;
}

async function parseRequestObject(request: NextRequest): Promise<Record<string, unknown> | null> {
  const body: unknown = await request.json().catch(() => null);
  return body !== null && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : null;
}

function publishedRulesLockedResponse() {
  return NextResponse.json(
    {
      error: 'Published competition rules cannot be changed.',
    },
    { status: 409 }
  );
}

function invalidMutationBodyResponse() {
  return NextResponse.json({ error: 'A valid JSON object is required.' }, { status: 400 });
}

async function authorizeCompetitionRequest(request: NextRequest, leagueId: string) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };

  const access = await getLeagueMembershipAccess(leagueId, userId);
  if (!access.isMember) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }

  const league = await prisma.league.findUnique({
    where: { id: leagueId },
    include: { settings: true },
  });
  if (!league?.settings)
    return { error: NextResponse.json({ error: 'League not found' }, { status: 404 }) };

  return { league, memberId: access.memberId, canManage: access.canManage };
}

type CompetitionAccess = Exclude<
  Awaited<ReturnType<typeof authorizeCompetitionRequest>>,
  { error: NextResponse }
>;

async function loadCompetition(
  id: string,
  authorization: CompetitionAccess
): Promise<NextResponse> {
  const categories = parseCategories(authorization.league.categoriesJson);
  const rules = normalizeCompetitionRules(
    authorization.league.settings.competitionRulesJson,
    categories[0] ?? 'goals'
  );
  const [rounds, audits, commissioners, teams] = await Promise.all([
    prisma.leagueCompetitionRound.findMany({
      where: currentFixtureRoundWhere({
        leagueId: id,
        seasonId: activeSeasonIdOf(authorization.league),
        fixtureVersion: authorization.league.settings.competitionRulesVersion,
      }),
      orderBy: { round: 'asc' },
      include: {
        matchups: {
          include: {
            homeMember: { select: { teamName: true } },
            awayMember: { select: { teamName: true } },
            byeMember: { select: { teamName: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    }),
    prisma.leagueCompetitionAudit.findMany({
      where: { leagueId: id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { actorMember: { select: { teamName: true } } },
    }),
    prisma.leagueMember.findMany({
      where: {
        leagueId: id,
        isActive: true,
        OR: [{ userId: authorization.league.ownerId }, { isCoCommissioner: true }],
      },
      select: {
        id: true,
        teamName: true,
        isCoCommissioner: true,
        userId: true,
        isActive: true,
        status: true,
      },
      orderBy: { joinedAt: 'asc' },
    }),
    // Only active teams: the same set publishCompetition schedules and saveCompetitionFixture accepts.
    prisma.leagueMember.findMany({
      where: { leagueId: id, isActive: true },
      select: { id: true, teamName: true, draftSlot: true, isActive: true, status: true },
      orderBy: [{ draftSlot: 'asc' }, { joinedAt: 'asc' }],
    }),
  ]);

  const activeCommissioners = commissioners
    .filter(isActivePrismaMembership)
    .map(({ id: memberId, teamName, isCoCommissioner, userId }) => ({
      id: memberId,
      teamName,
      isCoCommissioner,
      userId,
    }));
  const activeTeams = teams
    .filter(isActivePrismaMembership)
    .map(({ id: memberId, teamName, draftSlot }) => ({
      id: memberId,
      teamName,
      draftSlot,
    }));

  return NextResponse.json(
    {
      success: true,
      data: {
        canManage: authorization.canManage,
        teamCount: activeTeams.length,
        maxTeams: authorization.league.settings.maxTeams,
        rosterSize: authorization.league.settings.rosterSize,
        categories,
        lineupSlots: authorization.league.settings.lineupSlotsJson,
        status: authorization.league.settings.competitionStatus,
        fixtureVersion: authorization.league.settings.competitionRulesVersion,
        publishedAt: authorization.league.settings.competitionPublishedAt?.toISOString() ?? null,
        rules,
        commissioners: activeCommissioners,
        teams: activeTeams,
        rounds: rounds.map((round) => ({
          id: round.id,
          round: round.round,
          aflRound: round.aflRound,
          phase: round.phase,
          status: round.status,
          startsAt: round.startsAt?.toISOString() ?? null,
          endsAt: round.endsAt?.toISOString() ?? null,
          fallbackLockAt: round.fallbackLockAt?.toISOString() ?? null,
          matchups: round.matchups.map((matchup) => ({
            id: matchup.id,
            bracketKey: matchup.bracketKey,
            homeMemberId: matchup.homeMemberId,
            awayMemberId: matchup.awayMemberId,
            byeMemberId: matchup.byeMemberId,
            homeTeam: matchup.homeMember?.teamName ?? null,
            awayTeam: matchup.awayMember?.teamName ?? null,
            byeTeam: matchup.byeMember?.teamName ?? null,
          })),
        })),
        audit: audits.map((audit) => ({
          id: audit.id,
          eventType: audit.eventType,
          actorTeamName: audit.actorMember?.teamName ?? null,
          payload: audit.payloadJson,
          createdAt: audit.createdAt.toISOString(),
        })),
      },
    },
    { headers: PRIVATE_NO_STORE_HEADERS }
  );
}

async function saveRules(
  request: NextRequest,
  id: string,
  authorization: CompetitionAccess
): Promise<NextResponse> {
  if (!authorization.canManage) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (authorization.league.settings.competitionStatus !== 'SETUP') {
    return publishedRulesLockedResponse();
  }

  const body = await parseRequestObject(request);
  if (!body) return invalidMutationBodyResponse();
  const categories = parseCategories(authorization.league.categoriesJson);
  const rules = normalizeCompetitionRules(body.rules, categories[0] ?? 'goals');

  const updated = await prisma.leagueSettings.updateMany({
    where: { id: authorization.league.settings.id, competitionStatus: 'SETUP' },
    data: { competitionRulesJson: rules },
  });
  if (updated.count === 0) {
    return publishedRulesLockedResponse();
  }

  return NextResponse.json({ success: true, data: { rules } });
}

async function publishRules(
  request: NextRequest,
  id: string,
  authorization: CompetitionAccess
): Promise<NextResponse> {
  if (!authorization.canManage) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (authorization.league.settings.competitionStatus !== 'SETUP') {
    return publishedRulesLockedResponse();
  }

  const body = await parseRequestObject(request);
  if (!body) return invalidMutationBodyResponse();
  const categories = parseCategories(authorization.league.categoriesJson);
  const rules: CompetitionRules =
    body.rules === undefined
      ? normalizeCompetitionRules(
          authorization.league.settings.competitionRulesJson,
          categories[0] ?? 'goals'
        )
      : normalizeCompetitionRules(body.rules, categories[0] ?? 'goals');
  const result = await publishCompetition({
    leagueId: id,
    actorMemberId: authorization.memberId,
    rules,
  });
  if (!result.ok && result.code === 'COMPETITION_ALREADY_PUBLISHED') {
    return publishedRulesLockedResponse();
  }
  if (!result.ok)
    return NextResponse.json(
      {
        error: 'Competition cannot be published',
        details: result.errors,
        ...(result.code ? { code: result.code } : {}),
      },
      { status: 400 }
    );

  return NextResponse.json({ success: true, data: result });
}

async function changeRound(
  request: NextRequest,
  id: string,
  authorization: CompetitionAccess
): Promise<NextResponse> {
  if (!authorization.canManage) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = await parseRequestObject(request);
  if (!body) return invalidMutationBodyResponse();
  const action = body.action;
  const round = parsePositiveRound(body.round);
  if (round === null) {
    return NextResponse.json({ error: 'Choose a valid competition round.' }, { status: 400 });
  }

  if (action === 'SET_DEADLINE') {
    const fallbackLockAt = new Date(String(body.fallbackLockAt));
    if (Number.isNaN(fallbackLockAt.getTime())) {
      return NextResponse.json({ error: 'Choose a valid fallback deadline.' }, { status: 400 });
    }
    const result = await setCompetitionRoundFallbackDeadline({
      leagueId: id,
      round,
      actorMemberId: authorization.memberId,
      fallbackLockAt,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ success: true });
  }

  if (action === 'SAVE_FIXTURE') {
    const fixture =
      body.fixture && typeof body.fixture === 'object' && !Array.isArray(body.fixture)
        ? (body.fixture as Record<string, unknown>)
        : null;
    if (!fixture) {
      return NextResponse.json({ error: 'A valid fixture is required.' }, { status: 400 });
    }
    const result = await saveCompetitionFixture({
      leagueId: id,
      round,
      actorMemberId: authorization.memberId,
      fixture: {
        matchupId: typeof fixture.matchupId === 'string' ? fixture.matchupId : null,
        homeMemberId: typeof fixture.homeMemberId === 'string' ? fixture.homeMemberId : null,
        awayMemberId: typeof fixture.awayMemberId === 'string' ? fixture.awayMemberId : null,
        byeMemberId: typeof fixture.byeMemberId === 'string' ? fixture.byeMemberId : null,
      },
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ success: true, data: result.fixture });
  }

  if (action === 'SWAP_TEAMS') {
    const { matchupId, outgoingMemberId, incomingMemberId } = body;
    if (
      typeof matchupId !== 'string' ||
      typeof outgoingMemberId !== 'string' ||
      typeof incomingMemberId !== 'string'
    ) {
      return NextResponse.json({ error: 'Choose two teams to swap.' }, { status: 400 });
    }
    const result = await swapCompetitionFixtureTeams({
      leagueId: id,
      round,
      actorMemberId: authorization.memberId,
      matchupId,
      outgoingMemberId,
      incomingMemberId,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ success: true });
  }

  if (action === 'DELETE_FIXTURE') {
    if (typeof body.matchupId !== 'string' || !body.matchupId) {
      return NextResponse.json({ error: 'Choose a fixture to delete.' }, { status: 400 });
    }
    const result = await deleteCompetitionFixture({
      leagueId: id,
      round,
      actorMemberId: authorization.memberId,
      matchupId: body.matchupId,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: 'Choose a valid competition action.' }, { status: 400 });
}

export async function GET(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return withJsonError(NOT_LOADED, async () => {
    const { id } = await context.params;
    const authorization = await authorizeCompetitionRequest(request, id);
    if (authorization.error) return authorization.error;
    return loadCompetition(id, authorization);
  });
}

export async function PUT(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return withJsonError(UNCONFIRMED_CHANGE, async () => {
    const { id } = await context.params;
    const authorization = await authorizeCompetitionRequest(request, id);
    if (authorization.error) return authorization.error;
    return saveRules(request, id, authorization);
  });
}

export async function POST(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return withJsonError(UNCONFIRMED_CHANGE, async () => {
    const { id } = await context.params;
    const authorization = await authorizeCompetitionRequest(request, id);
    if (authorization.error) return authorization.error;
    return publishRules(request, id, authorization);
  });
}

export async function PATCH(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return withJsonError(UNCONFIRMED_CHANGE, async () => {
    const { id } = await context.params;
    const authorization = await authorizeCompetitionRequest(request, id);
    if (authorization.error) return authorization.error;
    return changeRound(request, id, authorization);
  });
}
