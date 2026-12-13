import type { NextRequest, NextResponse } from 'next/server';
import { PRIVATE_NO_STORE_HEADERS, successResponse, errorResponse } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import {
  developmentToolsNotFoundResponse,
  isDevelopmentToolsEnabled,
} from '@/server/developmentTools';

/**
 * Debug endpoint to check draft data structure
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  if (!isDevelopmentToolsEnabled()) {
    return developmentToolsNotFoundResponse();
  }

  try {
    const { id: draftId } = await params;

    // First, check if draft exists at all
    const draft = await prisma.draft.findUnique({
      where: { id: draftId },
    });

    if (!draft) {
      return errorResponse('Draft not found', 404);
    }

    // Get full draft data with relations
    const fullDraft = await prisma.draft.findUnique({
      where: { id: draftId },
      include: {
        league: {
          include: {
            settings: true,
            members: {
              include: {
                user: {
                  select: {
                    id: true,
                    displayName: true,
                    email: true,
                  },
                },
              },
            },
          },
        },
        picks: {
          include: {
            player: {
              select: {
                id: true,
                name: true,
                position: true,
                club: true,
              },
            },
          },
        },
      },
    });

    // Check what columns exist on the draft table
    const draftColumns = Object.keys(draft);

    const debugInfo = {
      draftExists: !!draft,
      draftId: draft.id,
      draftStatus: draft.status,
      draftColumns,
      hasLobbyStatus: 'lobbyStatus' in draft,
      hasLobbyOpenAt: 'lobbyOpenAt' in draft,
      leagueExists: !!fullDraft?.league,
      settingsExist: !!fullDraft?.league?.settings,
      startTime: fullDraft?.league?.settings?.startAt,
      membersCount: fullDraft?.league?.members?.length || 0,
      picksCount: fullDraft?.picks?.length || 0,
      fullDraftStructure: fullDraft,
    };

    logger.info('Draft debug info', debugInfo);

    return successResponse(debugInfo, 200, undefined, PRIVATE_NO_STORE_HEADERS);
  } catch (error) {
    logger.error('Failed to get debug info', {
      draftId: (await params).id,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    return errorResponse(
      `Debug failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      500
    );
  }
}
