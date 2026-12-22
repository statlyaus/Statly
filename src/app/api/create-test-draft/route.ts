import type { NextRequest } from 'next/server';
import { successResponse, errorResponse } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { DraftType, DraftStatus, LeagueRole } from '@prisma/client';
import { addMinutes } from 'date-fns';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';
import {
  DEVELOPMENT_AUTH_DISPLAY_NAME,
  DEVELOPMENT_AUTH_EMAIL,
  DEVELOPMENT_AUTH_USER_ID,
} from '@/lib/devAuth';
import {
  LOCAL_TEST_DRAFT_POSITION_LIMITS,
  getBenchSizeFromPositionLimits,
  getRosterSizeFromPositionLimits,
} from '@/lib/draftSettings';
import { calculateDraftCapacity } from '@/server/draft/domain/draftCapacity';
import { startLeagueSeason } from '@/server/leagues/activeSeason';
import {
  developmentToolsNotFoundResponse,
  isDevelopmentToolsEnabled,
} from '@/server/developmentTools';
import { MIN_LEAGUE_TEAMS } from '@/server/leagues/leagueCapacity';

/**
 * Create a test draft for development/testing
 */
export async function POST(request: NextRequest) {
  if (!isDevelopmentToolsEnabled()) {
    return developmentToolsNotFoundResponse();
  }

  try {
    logger.info('Creating test draft');
    const body = await request.json().catch(() => ({}));
    const quickCompletionMode = body?.mode === 'quick-completion';

    // Create test draft with lobby opening in 1 minute and draft starting in 6 minutes
    const now = new Date();
    const lobbyOpenTime = addMinutes(now, 1);
    const draftStartTime = addMinutes(now, 6);
    // Quick mode stays short through its small roster; it still needs enough teams to start.
    const teamCount = quickCompletionMode ? MIN_LEAGUE_TEAMS : 12;
    const positionLimits = { ...LOCAL_TEST_DRAFT_POSITION_LIMITS };
    const rosterSize = getRosterSizeFromPositionLimits(positionLimits);
    const benchSize = getBenchSizeFromPositionLimits(positionLimits);
    const activePlayerCount = await prisma.player.count({ where: { active: true } });
    const capacity = calculateDraftCapacity({
      teamCount,
      positionLimits,
      activePlayerCount,
    });

    const result = await prisma.$transaction(async (tx) => {
      // Create league settings first
      const settings = await tx.leagueSettings.create({
        data: {
          rosterSize,
          benchSize,
          maxTeams: teamCount,
          pickSeconds: 120,
          positionLimitsJson: positionLimits,
          draftType: DraftType.SNAKE,
          startAt: draftStartTime,
          timeZone: 'UTC',
          locked: false,
        },
      });

      // The league's owner must exist before the league (League_ownerId_fkey); a fresh database has no
      // development user until this tool creates one.
      await tx.user.upsert({
        where: { id: DEVELOPMENT_AUTH_USER_ID },
        update: {},
        create: {
          id: DEVELOPMENT_AUTH_USER_ID,
          email: DEVELOPMENT_AUTH_EMAIL,
          passwordHash: 'test_hash',
          displayName: DEVELOPMENT_AUTH_DISPLAY_NAME,
          timeZone: 'Australia/Melbourne',
        },
      });

      // Create league
      const league = await tx.league.create({
        data: {
          name: `${quickCompletionMode ? 'Quick Test Draft League' : 'Test Draft League'} - ${now
            .toISOString()
            .slice(0, 16)}`,
          inviteCode: `TEST${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
          ownerId: DEVELOPMENT_AUTH_USER_ID,
          settingsId: settings.id,
          categoriesJson: [...REAL_DATA_NINE_CATEGORY_PRESET],
        },
      });
      // The final pick seeds waiver priority in the active season, so the draft needs one to complete.
      const seasonId = await startLeagueSeason(tx, league.id, draftStartTime);

      // Create draft
      const draft = await tx.draft.create({
        data: {
          leagueId: league.id,
          seasonId,
          status: DraftStatus.SCHEDULED,
          lobbyStatus: 'CLOSED',
          lobbyOpenAt: lobbyOpenTime,
          currentPick: 1,
          totalPicks: capacity.totalPicks,
          round: 1,
        },
      });

      // Create a full local league: one human team plus CPU teams.
      const members = [];
      for (let i = 1; i <= teamCount; i++) {
        const userId = i === 1 ? DEVELOPMENT_AUTH_USER_ID : `test-bot-user-${i - 1}`;
        const displayName = i === 1 ? DEVELOPMENT_AUTH_DISPLAY_NAME : `CPU Team ${i - 1}`;
        await tx.user.upsert({
          where: { id: userId },
          update: { displayName },
          create: {
            id: userId,
            email: i === 1 ? DEVELOPMENT_AUTH_EMAIL : `${userId}@statly.local`,
            passwordHash: 'test_hash',
            displayName,
            timeZone: 'Australia/Melbourne',
          },
        });

        const member = await tx.leagueMember.create({
          data: {
            leagueId: league.id,
            userId,
            role: i === 1 ? LeagueRole.OWNER : LeagueRole.MANAGER,
            teamName: i === 1 ? 'Your Team' : `CPU Team ${i - 1}`,
            draftSlot: i,
          },
        });
        members.push(member);
      }

      // Create draft order
      for (let i = 0; i < members.length; i++) {
        await tx.draftOrder.create({
          data: {
            draftId: draft.id,
            memberId: members[i].id,
            slot: i + 1,
          },
        });
      }

      return { draft, league, settings, members };
    });

    const response = {
      success: true,
      draft: {
        id: result.draft.id,
        status: result.draft.status,
        lobbyStatus: result.draft.lobbyStatus,
        lobbyOpenAt: result.draft.lobbyOpenAt,
        leagueId: result.league.id,
        leagueName: result.league.name,
        mode: quickCompletionMode ? 'quick-completion' : 'standard',
        teamCount,
        totalRounds: capacity.rosterSpotsPerTeam,
        totalPicks: result.draft.totalPicks,
        draftStartTime,
        lobbyOpenTime,
        url: `/drafts/${result.draft.id}`,
      },
      message: 'Test draft created successfully',
      instructions: [
        `1. Visit: /drafts/${result.draft.id}`,
        `2. Lobby will open at: ${lobbyOpenTime.toISOString()}`,
        `3. Draft will start at: ${draftStartTime.toISOString()}`,
        '4. You can test the lobby functionality',
      ],
    };

    logger.info('Test draft created', {
      draftId: result.draft.id,
      leagueId: result.league.id,
      lobbyOpenTime,
      draftStartTime,
    });

    return successResponse(response);
  } catch (error) {
    logger.error('Failed to create test draft', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    return errorResponse(
      `Failed to create test draft: ${error instanceof Error ? error.message : 'Unknown error'}`,
      500
    );
  }
}

/**
 * Get instructions for testing
 */
export async function GET(_request: NextRequest) {
  if (!isDevelopmentToolsEnabled()) {
    return developmentToolsNotFoundResponse();
  }

  return successResponse({
    message: 'Test Draft Creator',
    instructions: [
      'POST to this endpoint to create a test draft',
      'The draft will be scheduled to start in 6 minutes',
      'The lobby will open in 1 minute',
      'You can then test the lobby functionality',
    ],
    endpoints: {
      createDraft: 'POST /api/create-test-draft',
      listDrafts: 'GET /api/drafts/list',
      testLobby: 'GET /api/test-lobby',
    },
  });
}
