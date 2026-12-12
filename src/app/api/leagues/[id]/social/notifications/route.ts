import type { NextRequest } from 'next/server';

import {
  listLeagueNotifications,
  markLeagueNotificationsRead,
} from '@/server/leagues/social/socialNotifications';

import { readSocialJson, withLeagueSocialRoute } from '../socialRoute';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withLeagueSocialRoute(request, params, ({ leagueId, userId }) =>
    listLeagueNotifications(leagueId, userId)
  );
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withLeagueSocialRoute(request, params, async ({ leagueId, userId }) =>
    markLeagueNotificationsRead(leagueId, userId, await readSocialJson(request))
  );
}
