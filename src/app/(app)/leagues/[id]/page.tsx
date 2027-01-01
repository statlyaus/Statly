import type { Metadata } from 'next';
import type React from 'react';
import { preload } from 'react-dom';
import LeaguePageClient from './LeaguePageClient';
import { NotLeagueMember } from '@/components/league/NotLeagueMember';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { loadAuthorizedLeagueDetail } from '@/server/leagues/leagueDetail';
import { leaguePlayersUrl } from '@/components/league/players/leaguePlayersUrl';
import { toRoundChoice } from '@/components/league/roundChoice';
import { opensOnFirstWaiverQuery } from '@/components/waivers/waiverFirstQuery';
import {
  loadAuthorizedLineup,
  loadAuthorizedMatchups,
  loadAuthorizedPlayersPreview,
  loadAuthorizedStandings,
  loadAuthorizedWaivers,
} from '@/server/leagues/leagueTabData';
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
import { isPhoneRequest } from '@/server/phoneRequest';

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
  searchParams?: Promise<{
    tab?: string;
    round?: string;
    matchup?: string;
    playerId?: string;
    tradeView?: string;
    tradeId?: string;
    tradeCursor?: string;
  }>;
}): Promise<React.ReactElement> {
  const { id } = await params;
  const query = searchParams ? await searchParams : {};
  const userId = await getAuthenticatedUserIdFromServerContext();
  const roundChoice = toRoundChoice(
    new URLSearchParams({ round: String(query.round ?? ''), matchup: String(query.matchup ?? '') })
  );
  if (userId && query.tab === 'players') {
    // The players are too many to send with the page, so the browser asks for them straight away
    // rather than once the tab's code has loaded.
    preload(leaguePlayersUrl(id), {
      as: 'fetch',
      crossOrigin: 'anonymous',
    });
  }
  // Not waited for: the page goes out first, and this follows in the same response.
  // Only phones show it, and a wrong guess only brings back the loading message.
  const initialPlayers =
    userId && query.tab === 'players' && (await isPhoneRequest())
      ? loadTabData('players', id, () => loadAuthorizedPlayersPreview({ leagueId: id, userId }))
      : null;
  // The database is a city away, so nothing here waits for another read. Each loader checks the
  // viewer's membership itself, and a refused viewer gets none of the results.
  const [
    result,
    tradeCentreResult,
    tradeDigestResult,
    initialOverview,
    initialMatchups,
    initialStandings,
    initialLineup,
    initialWaivers,
  ] = await Promise.all([
    loadAuthorizedLeagueDetail(id, userId),
    query.tab === 'trades'
      ? loadTradeCentre({
          leagueId: id,
          userId,
          view: toTradeView(query.tradeView),
          // One trade from a link, or a page of the view.
          ...(isTradeId(query.tradeId)
            ? { tradeId: query.tradeId }
            : { cursor: query.tradeCursor }),
        })
      : { data: null, error: null },
    loadTradeDigest(id, userId),
    userId && (!query.tab || query.tab === 'overview')
      ? loadTabData('overview', id, () => loadAuthorizedLeagueOverview({ leagueId: id, userId }))
      : null,
    userId && query.tab === 'matchups'
      ? loadTabData('matchups', id, () =>
          loadAuthorizedMatchups({
            leagueId: id,
            userId,
            ...roundChoice,
          })
        )
      : null,
    // On every tab, for the league's header.
    userId
      ? loadTabData('standings', id, () => loadAuthorizedStandings({ leagueId: id, userId }))
      : null,
    userId && query.tab === 'lineup'
      ? loadTabData('lineup', id, () =>
          loadAuthorizedLineup({
            leagueId: id,
            userId,
            round: String(roundChoice.round ?? 'next'),
          })
        )
      : null,
    userId && query.tab === 'waivers' && opensOnFirstWaiverQuery(query)
      ? loadTabData('waivers', id, () =>
          loadAuthorizedWaivers({ leagueId: id, userId, playerId: query.playerId })
        )
      : null,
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
      initialMatchups={initialMatchups}
      initialStandings={initialStandings}
      initialLineup={initialLineup}
      initialWaivers={initialWaivers}
      initialPlayers={initialPlayers}
      initialTab={query.tab}
    />
  );
}

function toTradeView(value: string | undefined): TradeView {
  return TRADE_VIEWS.includes(value as TradeView) ? (value as TradeView) : 'inbox';
}

const isTradeId = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w-]{1,128}$/.test(value);

async function loadTradeCentre(input: Parameters<typeof loadAuthorizedLeagueTradeCentre>[0]) {
  try {
    return { data: await loadAuthorizedLeagueTradeCentre(input), error: null };
  } catch (error) {
    if (error instanceof TradeServiceError) {
      return { data: null, error: error.message };
    }
    console.error('Failed to load league trade centre', {
      leagueId: input.leagueId,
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

// Null sends the tab to its API, which shows its own error and retry.
async function loadTabData<T>(tab: string, leagueId: string, load: () => Promise<T>) {
  try {
    return await load();
  } catch (error) {
    console.error(`Failed to load league ${tab}`, {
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
