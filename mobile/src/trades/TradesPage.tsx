import { useInfiniteQuery, type UseInfiniteQueryResult } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { TradeView } from '@/lib/trades/tradeViews';

import type { HomeLeague } from '~/api/types';
import { LeagueGate } from '~/league/LeagueGate';
import { space } from '~/theme';
import { Button } from '~/ui/Button';
import { Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { Segments } from '~/ui/Segments';
import { Empty, errorMessage, Loading } from '~/ui/States';

import { TradeRow } from './TradeRow';
import { fetchTrades, tradeKeys } from './tradesApi';
import type { TradesSnapshot } from './tradesTypes';

const OPEN_VIEWS = ['inbox', 'review', 'sent'] as const;
const TITLES: Record<TradeView, string> = {
  inbox: 'Waiting on you',
  review: 'In review',
  sent: 'Waiting on them',
  history: 'Finished trades',
};

type ViewQuery = UseInfiniteQueryResult<{ pages: TradesSnapshot[] }>;

export default function TradesPage() {
  return (
    <LeagueGate>{(league) => <LeagueTrades key={league.leagueId} league={league} />}</LeagueGate>
  );
}

function useTradeView(leagueId: string, view: TradeView, enabled: boolean): ViewQuery {
  const focused = useIsFocused();
  return useInfiniteQuery({
    queryKey: tradeKeys.view(leagueId, view),
    queryFn: ({ pageParam, signal }) => fetchTrades(leagueId, view, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    enabled,
    subscribed: focused,
  });
}

function LeagueTrades({ league }: { league: HomeLeague }) {
  const router = useRouter();
  const [segment, setSegment] = useState(0);
  const showsHistory = segment === 1;
  const inbox = useTradeView(league.leagueId, 'inbox', true);
  const review = useTradeView(league.leagueId, 'review', true);
  const sent = useTradeView(league.leagueId, 'sent', true);
  const history = useTradeView(league.leagueId, 'history', showsHistory);

  const views: [TradeView, ViewQuery][] = showsHistory
    ? [['history', history]]
    : OPEN_VIEWS.map((view) => [view, { inbox, review, sent }[view]]);
  const queries = views.map(([, query]) => query);
  const refetch = () => queries.forEach((query) => void query.refetch());

  const failed = queries.find((query) => query.isError);
  const loaded = queries.every((query) => query.data);
  const snapshot = inbox.data?.pages[0];
  const count = queries.reduce(
    (sum, query) => sum + (query.data?.pages.flatMap((page) => page.trades).length ?? 0),
    0
  );
  const canOffer = snapshot !== undefined && !snapshot.closedReason;
  const newOffer = () => router.push('/trades/new');

  return (
    <Screen onRefresh={refetch} refreshing={queries.some((query) => query.isRefetching)}>
      <Segments labels={['Open', 'History']} selected={segment} onSelect={setSegment} />
      {snapshot?.closedReason ? <Notice message={snapshot.closedReason} /> : null}
      {loaded && failed ? (
        <Notice tone="outage" message={`Not up to date. ${errorMessage(failed.error)}`} />
      ) : null}

      {!loaded && failed ? (
        <Empty
          title="Could not load trades"
          message={errorMessage(failed.error)}
          action={{ title: 'Try again', onPress: refetch }}
        />
      ) : !loaded ? (
        <Loading label="Loading trades" />
      ) : count === 0 ? (
        <Empty
          title={showsHistory ? 'No finished trades' : 'No open trades'}
          message={
            showsHistory
              ? 'Trades show here once they are completed, declined or closed.'
              : 'Offers you send and receive show here until they are settled.'
          }
          action={
            canOffer && !showsHistory ? { title: 'Offer a trade', onPress: newOffer } : undefined
          }
        />
      ) : (
        <>
          {canOffer && !showsHistory ? (
            <View style={styles.offer}>
              <Button title="Offer a trade" onPress={newOffer} />
            </View>
          ) : null}
          {views.map(([view, query]) => (
            <ViewSection
              key={view}
              view={view}
              query={query}
              timeZone={league.timeZone}
              onOpen={(tradeId) =>
                router.push({ pathname: '/trades/[tradeId]', params: { tradeId } })
              }
            />
          ))}
        </>
      )}
    </Screen>
  );
}

function ViewSection({
  view,
  query,
  timeZone,
  onOpen,
}: {
  view: TradeView;
  query: ViewQuery;
  timeZone: string;
  onOpen: (tradeId: string) => void;
}) {
  const pages = query.data?.pages ?? [];
  if (!pages.some((page) => page.trades.length > 0)) return null;
  return (
    <View style={styles.group}>
      <Section title={TITLES[view]}>
        {pages.flatMap((page) =>
          page.trades.map((trade) => (
            <TradeRow
              key={trade.id}
              trade={trade}
              league={page}
              timeZone={timeZone}
              onPress={() => onOpen(trade.id)}
            />
          ))
        )}
      </Section>
      {query.hasNextPage ? (
        <Button
          title="Show more trades"
          variant="plain"
          busy={query.isFetchingNextPage}
          onPress={() => void query.fetchNextPage()}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  offer: { paddingHorizontal: space.lg },
  group: { gap: space.sm },
});
