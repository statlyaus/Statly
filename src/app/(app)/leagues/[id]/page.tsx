import type { Metadata } from 'next';
import type React from 'react';
import LeaguePageClient from './LeaguePageClient';
import { NotLeagueMember } from '@/components/league/NotLeagueMember';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { loadAuthorizedLeagueDetail } from '@/server/leagues/leagueDetail';
import { loadMemberLeagueOptions } from '@/server/leagues/memberLeagueOptions';
import { loadAuthorizedLeagueOverview } from '@/server/leagues/overviewReadModel';
import {
  loadAuthorizedLeagueTradeCentre,
  loadAuthorizedLeagueTradeDigest,
} from '@/server/leagues/trades/tradeReadModel';
import {
  TRADE_VIEWS,
  TradeServiceError,
  type TradeView,
} from '@/server/leagues/trades/tradeContracts';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) return { title: 'League' };
  const result = await loadAuthorizedLeagueDetail(id, userId);
  return { title: result.ok && result.league?.name ? result.league.name : 'League' };
}

export default async function LeaguePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ tab?: string; tradeView?: string; tradeCursor?: string }>;
}): Promise<React.ReactElement> {
  const { id } = await params;
  const query = searchParams ? await searchParams : {};
  const userId = await getAuthenticatedUserIdFromServerContext();
  // The database is a city away, so nothing here waits for another read. Each loader checks the
  // viewer's membership itself, and a refused viewer gets none of the results.
  const [result, tradeCentreResult, tradeDigestResult, initialOverview] = await Promise.all([
    loadAuthorizedLeagueDetail(id, userId),
    query.tab === 'trades'
      ? loadTradeCentre(id, userId, toTradeView(query.tradeView), query.tradeCursor)
      : { data: null, error: null },
    loadTradeDigest(id, userId),
    userId && (!query.tab || query.tab === 'overview') ? loadOverview(id, userId) : null,
  ]);

  if (!result.ok && userId && (result.status === 403 || result.status === 404)) {
    return <NotLeagueMember leagues={await loadMemberLeagueOptions(userId)} />;
  }

  if (!result.ok) {
    return (
      <LeaguePageClient
        key={userId ?? 'signed-out'}
        league={null}
        members={[]}
        leagueId={id}
        initialUserId={userId}
        errorMsg={toLeaguePageError(result.status)}
      />
    );
  }

  return (
    <LeaguePageClient
      key={userId ?? 'signed-out'}
      league={result.league}
      members={result.members}
      leagueId={id}
      initialUserId={userId}
      initialTradeCentre={tradeCentreResult.data}
      initialTradeCentreError={tradeCentreResult.error}
      initialTradeDigest={tradeDigestResult.data}
      initialOverview={initialOverview}
      initialTab={query.tab}
    />
  );
}

function toTradeView(value: string | undefined): TradeView {
  return TRADE_VIEWS.includes(value as TradeView) ? (value as TradeView) : 'inbox';
}

async function loadTradeCentre(
  leagueId: string,
  userId: string | null,
  view: TradeView,
  cursor?: string
) {
  try {
    return {
      data: await loadAuthorizedLeagueTradeCentre({ leagueId, userId, view, cursor }),
      error: null,
    };
  } catch (error) {
    if (error instanceof TradeServiceError) {
      return { data: null, error: error.message };
    }
    console.error('Failed to load league trade centre', {
      leagueId,
      error: error instanceof Error ? error.message : String(error),
    });
    return { data: null, error: 'The Trade Centre is temporarily unavailable.' };
  }
}

async function loadTradeDigest(leagueId: string, userId: string | null) {
  try {
    return { data: await loadAuthorizedLeagueTradeDigest({ leagueId, userId }) };
  } catch (error) {
    if (!(error instanceof TradeServiceError)) {
      console.error('Failed to load league trade digest', {
        leagueId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return { data: null };
  }
}

// Null sends the Overview tab to the API, which shows its own error and retry.
async function loadOverview(leagueId: string, userId: string) {
  try {
    return await loadAuthorizedLeagueOverview({ leagueId, userId });
  } catch (error) {
    console.error('Failed to load league overview', {
      leagueId,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

function toLeaguePageError(status: number): string {
  if (status === 401) return 'Sign in to view this league.';
  return 'This league could not be loaded. Try again in a moment.';
}
