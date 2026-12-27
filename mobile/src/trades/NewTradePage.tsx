import { useMutation, useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  getTradeAcceptanceConsequence,
  getTradeRulesForOffer,
} from '@/components/league/trades/tradeRulePresentation';

import { ApiError } from '~/api/client';
import type { HomeLeague } from '~/api/types';
import { LeagueGate } from '~/league/LeagueGate';
import { ClubLead, spokenPlayer } from '~/players/PlayerFacts';
import { useInvalidateLeague } from '~/players/playersApi';
import { rowColumns, spokenStats } from '~/players/playersModel';
import { plural } from '~/lib/words';
import { space } from '~/theme';
import { Button, confirmHaptic } from '~/ui/Button';
import { confirm } from '~/ui/confirm';
import { Field } from '~/ui/Field';
import { Row, Section } from '~/ui/List';
import { Screen } from '~/ui/Screen';
import { Segments } from '~/ui/Segments';
import { Sheet } from '~/ui/Sheet';
import { Empty, errorMessage, QueryView } from '~/ui/States';
import { TeamBadge } from '~/ui/TeamBadge';
import { Text } from '~/ui/Text';

import {
  answerTrade,
  fetchTrade,
  fetchTrades,
  proposeTrade,
  tradeKeys,
  useIdempotencyKey,
  type TradeThread,
} from './tradesApi';
import {
  counterDraft,
  draftAround,
  draftProblem,
  otherTeam,
  statsLine,
  stillThere,
  toggle,
  type Draft,
} from './tradesModel';
import { TradeSides } from './TradeSides';
import type { Trade, TradeTeam, TradesSnapshot } from './tradesTypes';

type Params = { memberId?: string; playerId?: string; counter?: string };

export default function NewTradePage() {
  const params = useLocalSearchParams<Params>();
  return (
    <LeagueGate>
      {(league) => <TradeDesk key={league.leagueId} league={league} params={params} />}
    </LeagueGate>
  );
}

export function TradeDesk({ league, params }: { league: HomeLeague; params: Params }) {
  const router = useRouter();
  const { counter } = params;
  const desk = useQuery({
    queryKey: counter ? tradeKeys.trade(league.leagueId, counter) : tradeKeys.desk(league.leagueId),
    queryFn: async ({ signal }): Promise<TradeThread> =>
      counter
        ? fetchTrade(league.leagueId, counter, signal)
        : { trade: null, league: await fetchTrades(league.leagueId, 'inbox', null, signal) },
    refetchOnMount: 'always',
  });
  const title = counter ? 'Make a counter offer' : 'Offer a trade';

  return (
    <>
      <Stack.Screen options={{ title }} />
      <QueryView query={desk}>
        {({ trade, league: trades }) => {
          const me = trades.teams.find((team) => team.isViewer);
          const closed =
            trades.closedReason ??
            (!me ? 'Only coaches with a team can offer a trade.' : null) ??
            (counter && !trade?.allowedActions.includes('counter')
              ? 'This offer cannot be countered any more. It may have been answered or have expired.'
              : null);
          return closed || !me ? (
            <Screen>
              <Empty
                title={counter ? 'No counter offer' : 'Trades are closed'}
                message={closed ?? undefined}
                action={{ title: 'Open trades', onPress: () => router.dismissTo('/trades') }}
              />
            </Screen>
          ) : (
            <OfferForm league={league} trades={trades} me={me} countering={trade} params={params} />
          );
        }}
      </QueryView>
    </>
  );
}

const sameOffer = (a: Draft, b: Draft) =>
  a.sending.join() === b.sending.join() && a.receiving.join() === b.receiving.join();

interface OfferFormProps {
  league: HomeLeague;
  trades: TradesSnapshot;
  me: TradeTeam;
  /** The trade being countered, or null for a new offer. */
  countering: Trade | null;
  params: Params;
}

function OfferForm({ league, trades, me, countering, params }: OfferFormProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const rivals = trades.teams.filter((team) => !team.isViewer);
  const [rivalId, setRivalId] = useState<string | null>(() => {
    if (countering) return otherTeam(countering, me.memberId).memberId;
    const asked = rivals.find(
      (team) =>
        team.memberId === params.memberId ||
        team.players.some((player) => player.id === params.playerId)
    );
    return asked?.memberId ?? (rivals.length === 1 ? rivals[0]!.memberId : null);
  });
  const [started] = useState<Draft>(() =>
    countering
      ? counterDraft(countering, me.memberId)
      : draftAround(params.playerId, trades, rivalId)
  );
  const [draft, setDraft] = useState(started);
  // The offer this answers. A newer one must be read before it is countered.
  const [version] = useState(countering?.version ?? 0);
  const [side, setSide] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  const [message, setMessage] = useState('');
  const [leavingFor, setLeavingFor] = useState<string | null>(null);

  const [discarding, setDiscarding] = useState(false);
  const changed = message !== '' || !sameOffer(draft, started);

  usePreventRemove(changed && !leavingFor && !discarding, ({ repeat }) => {
    void confirm({
      title: countering ? 'Discard this counter offer?' : 'Discard this offer?',
      message: 'It has not been sent.',
      action: 'Discard',
      destructive: true,
    }).then((agreed) => {
      if (!agreed) return;
      setDiscarding(true);
      repeat();
    });
  });
  useEffect(() => {
    // The trade's own page says where it stands, which is what the server saved.
    if (leavingFor)
      router.dismissTo({ pathname: '/trades/[tradeId]', params: { tradeId: leavingFor } });
  }, [leavingFor, router]);

  const rival = rivals.find((team) => team.memberId === rivalId);
  if (!rival) {
    return (
      <Screen>
        <Section title="Trade with">
          {rivals.map((team) => (
            <Row
              key={team.memberId}
              title={team.teamName}
              subtitle={plural(team.players.length, 'player', 'players')}
              leading={
                <TeamBadge
                  name={team.teamName}
                  logoUrl={team.teamLogoUrl}
                  framing={team.teamLogoFraming}
                />
              }
              opens
              onPress={() => setRivalId(team.memberId)}
            />
          ))}
        </Section>
      </Screen>
    );
  }

  // Rosters can change while the offer is being put together.
  const picked: Draft = {
    receiving: stillThere(draft.receiving, rival.players),
    sending: stillThere(draft.sending, me.players),
  };
  const [shown, field] = side === 0 ? ([rival, 'receiving'] as const) : ([me, 'sending'] as const);
  const columns = rowColumns(trades.playerStats.columns, 'value');
  const problem = draftProblem(picked);

  return (
    <Screen
      footer={
        <View style={[styles.footer, { paddingBottom: space.lg + insets.bottom }]}>
          {problem ? (
            <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
              {problem}
            </Text>
          ) : null}
          <Button
            title="Review offer"
            disabled={problem !== null}
            onPress={() => setReviewing(true)}
          />
        </View>
      }
    >
      <Section>
        <Row
          title={`Trading with ${rival.teamName}`}
          leading={
            <TeamBadge
              name={rival.teamName}
              logoUrl={rival.teamLogoUrl}
              framing={rival.teamLogoFraming}
            />
          }
          trailing={
            countering || rivals.length === 1 ? undefined : (
              <Button
                title="Change"
                accessibilityLabel="Change the team you are trading with"
                variant="plain"
                onPress={() => {
                  setRivalId(null);
                  setDraft({ ...draft, receiving: [] });
                }}
              />
            )
          }
        />
      </Section>
      <Segments
        labels={[`You get (${picked.receiving.length})`, `You give (${picked.sending.length})`]}
        selected={side}
        onSelect={setSide}
      />
      <Section
        title={side === 0 ? `Players at ${rival.teamName}` : 'Your players'}
        footer="Averages per game this season."
      >
        {[...shown.players]
          .sort((a, b) => a.name.localeCompare(b.name, 'en-AU'))
          .map((player) => {
            const line = trades.playerStats.playersById[player.id];
            return (
              <Row
                key={player.id}
                title={player.name}
                subtitle={statsLine(player, line, columns)}
                leading={<ClubLead club={player.club} />}
                accessibilityLabel={`${spokenPlayer(player)}. ${
                  line?.gamesPlayed ? spokenStats(columns, line.values) : 'No matches recorded'
                }`}
                selected={picked[field].includes(player.id)}
                onPress={() => setDraft({ ...picked, [field]: toggle(picked[field], player.id) })}
              />
            );
          })}
      </Section>
      {reviewing ? (
        <ReviewSheet
          league={league}
          trades={trades}
          me={me}
          rival={rival}
          draft={picked}
          message={message}
          onMessage={setMessage}
          countering={countering && { id: countering.id, version }}
          onClose={() => setReviewing(false)}
          onLeave={setLeavingFor}
        />
      ) : null}
    </Screen>
  );
}

interface ReviewSheetProps {
  league: HomeLeague;
  trades: TradesSnapshot;
  me: TradeTeam;
  rival: TradeTeam;
  draft: Draft;
  message: string;
  onMessage: (message: string) => void;
  countering: { id: string; version: number } | null;
  onClose: () => void;
  /** Leaves this page for a trade's own page. */
  onLeave: (tradeId: string) => void;
}

function ReviewSheet({
  league,
  trades,
  me,
  rival,
  draft,
  message,
  onMessage,
  countering,
  onClose,
  onLeave,
}: ReviewSheetProps) {
  const refreshLeague = useInvalidateLeague(league.leagueId);
  const keyFor = useIdempotencyKey();

  const send = useMutation({
    mutationFn: () => {
      const words = message.trim();
      const offer = {
        sendingPlayerIds: draft.sending,
        receivingPlayerIds: draft.receiving,
        ...(words ? { message: words } : {}),
      };
      if (countering) {
        const input = {
          action: 'counter' as const,
          expectedVersion: countering.version,
          ...offer,
        };
        return answerTrade(league.leagueId, countering.id, {
          ...input,
          idempotencyKey: keyFor(input),
        });
      }
      const input = { recipientMemberId: rival.memberId, ...offer };
      return proposeTrade(league.leagueId, { ...input, idempotencyKey: keyFor(input) });
    },
    onSuccess: (answer) => {
      confirmHaptic();
      void refreshLeague();
      onClose();
      onLeave(answer.threadId);
    },
    onError: (error) => {
      if (error instanceof ApiError && !error.offline) void refreshLeague();
    },
  });
  const stale = send.error instanceof ApiError && send.error.code === 'STALE_VERSION';

  const chosen = (team: TradeTeam, ids: readonly string[]) =>
    team.players.filter((player) => ids.includes(player.id));
  const rules = getTradeRulesForOffer(trades.rules, {
    commissionerIsParty: me.isCommissioner || rival.isCommissioner,
    eligibleVoters: trades.teams.length - 2,
  });

  return (
    <Sheet title={countering ? 'Review your counter' : 'Review your offer'} onClose={onClose}>
      <TradeSides
        sides={[
          { heading: 'You get', players: chosen(rival, draft.receiving) },
          { heading: 'You give', players: chosen(me, draft.sending) },
        ]}
        stats={trades.playerStats}
      />
      <View style={styles.block}>
        <Field
          label="Message (optional)"
          hint={`${rival.teamName} sees this with the offer.`}
          value={message}
          onChangeText={onMessage}
          maxLength={1000}
          multiline
        />
        <Text tone="secondary">
          {`${getTradeAcceptanceConsequence(rules, rival.teamName)} The offer expires after ${plural(
            trades.rules.offerExpiryHours,
            'hour',
            'hours'
          )} if nobody answers.`}
        </Text>
        {send.isError ? (
          <Text tone="danger" accessibilityRole="alert">
            {stale
              ? 'This trade changed before your counter arrived, so nothing was sent. Read the latest offer first.'
              : `Offer not sent. ${errorMessage(send.error)}`}
          </Text>
        ) : null}
        {stale && countering ? (
          <Button
            title="Read the latest offer"
            onPress={() => {
              onClose();
              onLeave(countering.id);
            }}
          />
        ) : (
          <Button
            title={countering ? 'Send counter offer' : 'Send offer'}
            busy={send.isPending}
            onPress={() => send.mutate()}
          />
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  block: { paddingHorizontal: space.lg, gap: space.md },
  footer: { padding: space.lg, gap: space.sm },
});
