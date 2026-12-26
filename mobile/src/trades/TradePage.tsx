import { useMutation, useQuery } from '@tanstack/react-query';
import { Stack, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatLeagueTime } from '@/lib/leagueTime';
import { getTradeAcceptanceSummary } from '@/components/league/trades/tradeRulePresentation';

import { ApiError } from '~/api/client';
import type { HomeLeague } from '~/api/types';
import { LeagueGate } from '~/league/LeagueGate';
import { useInvalidateLeague } from '~/players/playersApi';
import { space } from '~/theme';
import { Button, confirmHaptic } from '~/ui/Button';
import { confirm } from '~/ui/confirm';
import { Field } from '~/ui/Field';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { Sheet } from '~/ui/Sheet';
import { Empty, errorMessage, QueryView } from '~/ui/States';
import { Text } from '~/ui/Text';

import {
  answerTrade,
  fetchTrade,
  tradeKeys,
  useIdempotencyKey,
  type TradeActionInput,
} from './tradesApi';
import {
  heldLine,
  sidesLine,
  STATUS_NAMES,
  teamNameIn,
  tradeOutcome,
  tradeSides,
  tradeState,
  tradeTitle,
} from './tradesModel';
import { TradeSides } from './TradeSides';
import type { Trade, TradesSnapshot } from './tradesTypes';

interface Outcome {
  words: string;
  /** The version that was answered. */
  version: number;
}

export default function TradePage() {
  const { tradeId } = useLocalSearchParams<{ tradeId: string }>();
  return (
    <LeagueGate>
      {(league) => (
        <LeagueTrade key={`${league.leagueId}:${tradeId}`} league={league} tradeId={tradeId} />
      )}
    </LeagueGate>
  );
}

export function LeagueTrade({ league, tradeId }: { league: HomeLeague; tradeId: string }) {
  const router = useRouter();
  const focused = useIsFocused();
  const thread = useQuery({
    queryKey: tradeKeys.trade(league.leagueId, tradeId),
    queryFn: ({ signal }) => fetchTrade(league.leagueId, tradeId, signal),
    subscribed: focused,
  });
  // Kept here: a trade between other teams leaves a reviewer's lists as soon as it is settled.
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  return (
    <Screen onRefresh={() => void thread.refetch()} refreshing={thread.isRefetching}>
      <QueryView query={thread}>
        {({ trade, league: trades }) =>
          trade ? (
            <Offer
              trade={trade}
              trades={trades}
              league={league}
              outcome={outcome}
              onOutcome={setOutcome}
            />
          ) : outcome ? (
            <Empty
              title={outcome.words}
              message="Both teams can see it in their trade history."
              action={{ title: 'Open trades', onPress: () => router.dismissTo('/trades') }}
            />
          ) : (
            <Empty
              title="Trade not found"
              message={`There is no trade here that you can see in ${league.leagueName}. It may belong to another of your leagues.`}
              action={{ title: 'Open trades', onPress: () => router.dismissTo('/trades') }}
            />
          )
        }
      </QueryView>
    </Screen>
  );
}

function Offer({
  trade,
  trades,
  league,
  outcome,
  onOutcome,
}: {
  trade: Trade;
  trades: TradesSnapshot;
  league: HomeLeague;
  outcome: Outcome | null;
  onOutcome: (outcome: Outcome | null) => void;
}) {
  const router = useRouter();
  const viewerId = trades.viewerMemberId;
  const offer = trade.currentOffer;
  const summary = getTradeAcceptanceSummary({
    ...trades.rules,
    reviewMode: offer.reviewMode,
    vetoThreshold: offer.vetoThreshold,
  });
  const answered = outcome?.version === trade.version;
  const held = heldLine(trade);
  const rejection = trade.events.findLast((event) => event.reason)?.reason;
  const earlier = trade.offerHistory
    .filter((entry) => entry.id !== offer.id)
    .sort((a, b) => b.sequence - a.sequence);

  return (
    <>
      <Stack.Screen options={{ title: tradeTitle(trade, viewerId) }} />
      <View style={styles.block}>
        {outcome ? (
          <Text variant="strong" tone="success" accessibilityLiveRegion="polite">
            {outcome.words}
          </Text>
        ) : null}
        {answered ? null : (
          <Text variant="strong">{tradeState(trade, viewerId, league.timeZone)}</Text>
        )}
        {trade.status === 'PENDING' && !answered ? (
          <Text tone="secondary">{`If it is accepted: ${lowerFirst(summary)}`}</Text>
        ) : null}
        {rejection ? <Text>{`Reason given: ${rejection}`}</Text> : null}
      </View>
      {held ? <Notice message={held} /> : null}
      {trades.closedReason && trade.status === 'PENDING' ? (
        <Notice message={trades.closedReason} />
      ) : null}
      <TradeSides
        sides={tradeSides(trade, offer, viewerId)}
        stats={trades.playerStats}
        onOpenPlayer={(id) => router.push({ pathname: '/player/[id]', params: { id } })}
      />
      {offer.message ? (
        <Section title={`Message from ${teamNameIn(trade, offer.proposerMemberId)}`}>
          <Text style={styles.message}>{offer.message}</Text>
        </Section>
      ) : null}
      <Actions
        trade={trade}
        league={league}
        viewerId={viewerId}
        answered={answered}
        onOutcome={onOutcome}
      />
      {earlier.length > 0 ? (
        <Section title="Earlier offers">
          {earlier.map((entry) => (
            <Row
              key={entry.id}
              title={`${teamNameIn(trade, entry.proposerMemberId)}, ${formatLeagueTime(entry.createdAt, league.timeZone)}`}
              subtitle={`${STATUS_NAMES[entry.status]}. ${sidesLine(tradeSides(trade, entry, viewerId))}`}
            />
          ))}
        </Section>
      ) : null}
    </>
  );
}

const lowerFirst = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

const STALE =
  'This trade changed before your answer arrived, so nothing was sent. The latest version is shown here.';

function Actions({
  trade,
  league,
  viewerId,
  answered,
  onOutcome,
}: {
  trade: Trade;
  league: HomeLeague;
  viewerId: string;
  /** The version on screen has had its answer, and the next one is loading. */
  answered: boolean;
  onOutcome: (outcome: Outcome | null) => void;
}) {
  const router = useRouter();
  const refreshLeague = useInvalidateLeague(league.leagueId);
  const keyFor = useIdempotencyKey();
  const [rejecting, setRejecting] = useState(false);

  const answer = useMutation({
    mutationFn: (input: TradeActionInput) =>
      answerTrade(league.leagueId, trade.id, { ...input, idempotencyKey: keyFor(input) }),
    onMutate: () => onOutcome(null),
    onSuccess: async (result, { action }) => {
      confirmHaptic();
      onOutcome({ words: tradeOutcome(action, result.status), version: trade.version });
      setRejecting(false);
      await refreshLeague();
    },
    // Refused because something moved. Waiting for the refresh keeps the old offer from being answered.
    onError: async (error) => {
      if (error instanceof ApiError && !error.offline) await refreshLeague();
    },
  });
  const can = (action: Trade['allowedActions'][number]) =>
    trade.allowedActions.includes(action) && !answered;
  const failure = answer.isError
    ? answer.error instanceof ApiError && answer.error.code === 'STALE_VERSION'
      ? STALE
      : errorMessage(answer.error)
    : null;
  const pressed = answer.isPending ? answer.variables.action : null;

  const sides = sidesLine(tradeSides(trade, trade.currentOffer, viewerId));
  async function ask(
    action: 'accept' | 'decline' | 'withdraw' | 'approve' | 'veto',
    question: Parameters<typeof confirm>[0]
  ) {
    // The version is the one on screen when the question was asked.
    const expectedVersion = trade.version;
    if (await confirm(question)) answer.mutate({ action, expectedVersion });
  }

  return (
    <View style={styles.block}>
      {failure && !rejecting ? (
        <Text tone="danger" accessibilityRole="alert">
          {failure}
        </Text>
      ) : null}
      {can('accept') ? (
        <Button
          title="Accept trade"
          busy={pressed === 'accept'}
          disabled={answer.isPending}
          onPress={() =>
            void ask('accept', {
              title: 'Accept this trade?',
              message: sides,
              action: 'Accept trade',
            })
          }
        />
      ) : null}
      {can('counter') ? (
        <Button
          title="Make a counter offer"
          variant="outline"
          disabled={answer.isPending}
          onPress={() => router.push({ pathname: '/trades/new', params: { counter: trade.id } })}
        />
      ) : null}
      {can('decline') ? (
        <Button
          title="Decline trade"
          variant="plain"
          busy={pressed === 'decline'}
          disabled={answer.isPending}
          onPress={() =>
            void ask('decline', {
              title: 'Decline this trade?',
              message: 'This closes the offer and cannot be undone.',
              action: 'Decline trade',
              destructive: true,
            })
          }
        />
      ) : null}
      {can('withdraw') ? (
        <Button
          title="Withdraw offer"
          variant="outline"
          busy={pressed === 'withdraw'}
          disabled={answer.isPending}
          onPress={() =>
            void ask('withdraw', {
              title: 'Withdraw this offer?',
              message: 'This closes the offer and cannot be undone.',
              action: 'Withdraw offer',
              destructive: true,
            })
          }
        />
      ) : null}
      {can('approve') ? (
        <Button
          title="Approve trade"
          busy={pressed === 'approve'}
          disabled={answer.isPending}
          onPress={() =>
            void ask('approve', {
              title: 'Approve this trade?',
              message: 'The players swap straight away.',
              action: 'Approve trade',
            })
          }
        />
      ) : null}
      {can('reject') ? (
        <Button
          title="Reject trade"
          variant="danger"
          disabled={answer.isPending}
          onPress={() => {
            answer.reset();
            setRejecting(true);
          }}
        />
      ) : null}
      {can('veto') ? (
        <Button
          title="Vote to veto"
          variant="danger"
          busy={pressed === 'veto'}
          disabled={answer.isPending}
          onPress={() =>
            void ask('veto', {
              title: 'Vote to veto this trade?',
              message: `${trade.currentOffer.vetoCount} of ${trade.currentOffer.vetoThreshold} votes are in. Your vote cannot be taken back.`,
              action: 'Vote to veto',
              destructive: true,
            })
          }
        />
      ) : null}
      {rejecting ? (
        <RejectSheet
          busy={answer.isPending}
          error={failure}
          onClose={() => setRejecting(false)}
          onReject={(reason) =>
            answer.mutate({ action: 'reject', reason, expectedVersion: trade.version })
          }
        />
      ) : null}
    </View>
  );
}

function RejectSheet({
  busy,
  error,
  onClose,
  onReject,
}: {
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onReject: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const missing = reason.trim() === '';
  return (
    <Sheet title="Reject this trade" onClose={onClose}>
      <View style={styles.block}>
        <Field
          label="Reason"
          hint="Both teams see this."
          value={reason}
          onChangeText={setReason}
          maxLength={500}
          multiline
          error={tried && missing ? 'Enter a reason, so both teams know why.' : null}
        />
        {error ? (
          <Text tone="danger" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <Button
          title="Reject trade"
          variant="danger"
          busy={busy}
          onPress={() => {
            setTried(true);
            if (!missing) onReject(reason.trim());
          }}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  block: { paddingHorizontal: space.lg, gap: space.md },
  message: { padding: space.lg },
});
