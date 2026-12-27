import type { NextRequest } from 'next/server';

import { blockCoach } from '@/server/leagues/social/socialBlockCommands';

import { readSocialJson, withLeagueSocialRoute } from '../socialRoute';

/** Blocks the coach behind a league member. The block holds in every league. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withLeagueSocialRoute(
    request,
    params,
    async ({ leagueId, userId }) => blockCoach(leagueId, userId, await readSocialJson(request)),
    201
  );
}
