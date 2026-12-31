import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { autosubLine, playersLeftLine, statsReadLine } from '@/lib/leagues/matchupPlayers';
import { formatLeagueTime } from '@/lib/leagueTime';

import type { HomeLeague } from '~/api/types';
import { LeagueGate } from '~/league/LeagueGate';
import { PlayerLine } from '~/team/PlayerLine';
import { slotCode, slotName } from '~/team/teamModel';
import type { LineupSlot } from '~/team/teamTypes';
import { maxDenseFontScale, space, touchTarget } from '~/theme';
import { Badge } from '~/ui/Badge';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { ResultMark, resultWord } from '~/ui/ResultMark';
import { ScoreLine } from '~/ui/ScoreLine';
import { Screen } from '~/ui/Screen';
import { Segments } from '~/ui/Segments';
import { Sheet } from '~/ui/Sheet';
import { Empty, QueryView } from '~/ui/States';
import { Text } from '~/ui/Text';

import { useMatchup, type MatchupChoice } from './matchupApi';
import {
  bracketName,
  categoryLines,
  clubEffectLine,
  gameLine,
  resultLine,
  roundStats,
  sided,
  whenLine,
  type CategoryLine,
  type SidedMatchup,
} from './matchupModel';
import type {
  MatchupAnswer,
  MatchupPlayer,
  MatchupStatus,
  ScoreboardMatchup,
} from './matchupTypes';
import { RoundSwitcher } from './RoundSwitcher';

export default function MatchupPage() {
  return (
    <LeagueGate>{(league) => <LeagueMatchup key={league.leagueId} league={league} />}</LeagueGate>
  );
}

const YOURS_NOW: MatchupChoice = { round: null, matchupId: null };

function LeagueMatchup({ league }: { league: HomeLeague }) {
  const [choice, setChoice] = useState<MatchupChoice>(YOURS_NOW);
  const [listing, setListing] = useState(false);
  const atStart = choice.round === null && choice.matchupId === null;
  // Off screen it only lists the rounds, so it is not kept up to date. A long time away clears it from
  // memory, and then the list is asked for again.
  const current = useMatchup(
    league.leagueId,
    YOURS_NOW,
    atStart || (({ state }) => state.data === undefined)
  );
  const chosen = useMatchup(league.leagueId, choice, !atStart);
  const query = atStart ? current : chosen;
  const round = choice.round ?? query.data?.round ?? null;

  const choose = (next: MatchupChoice) =>
    setChoice({ ...next, round: next.round === current.data?.round ? null : next.round });

  return (
    <>
      <Screen onRefresh={query.refetch}>
        {current.data && round !== null ? (
          <RoundSwitcher
            rounds={current.data.availableRounds.map((option) => ({ round: option }))}
            round={round}
            onChange={(to) => choose({ round: to, matchupId: null })}
          />
        ) : null}
        <QueryView query={query}>
          {(data) => (
            <Matchup
              data={data}
              league={league}
              onList={() => setListing(true)}
              onYours={() => choose({ round: data.round, matchupId: null })}
            />
          )}
        </QueryView>
      </Screen>
      {listing && query.data ? (
        <Sheet title={`Round ${query.data.round} matchups`} onClose={() => setListing(false)}>
          <Section>
            {query.data.leagueMatchups.map((matchup) => (
              <ScoreboardRow
                key={matchup.id}
                matchup={matchup}
                selected={matchup.id === query.data?.matchups[0]?.id}
                onPress={() => {
                  setListing(false);
                  choose({
                    round: query.data!.round,
                    matchupId: matchup.isViewer ? null : matchup.id,
                  });
                }}
              />
            ))}
          </Section>
        </Sheet>
      ) : null}
    </>
  );
}

const STATUS_WORDS: Record<MatchupStatus, string> = {
  SCHEDULED: 'Not started',
  LIVE: 'Live',
  FINAL: 'Final',
};

function ScoreboardRow({
  matchup,
  selected,
  onPress,
}: {
  matchup: ScoreboardMatchup;
  selected: boolean;
  onPress: () => void;
}) {
  const { home, away, status } = matchup;
  const started = status !== 'SCHEDULED';
  const word = STATUS_WORDS[status];
  return (
    <Row
      title={`${home.teamName} v ${away.teamName}`}
      subtitle={[word, matchup.isViewer ? 'your matchup' : null].filter(Boolean).join(', ')}
      value={started ? `${home.categoryWins}–${away.categoryWins}` : undefined}
      selected={selected}
      accessibilityLabel={
        started
          ? `${home.teamName} ${home.categoryWins}, ${away.teamName} ${away.categoryWins}. ${word}`
          : `${home.teamName} against ${away.teamName}. ${word}`
      }
      onPress={onPress}
    />
  );
}

interface MatchupProps {
  data: MatchupAnswer;
  league: HomeLeague;
  onList: () => void;
  onYours: () => void;
}

function Matchup({ data, league, onList, onYours }: MatchupProps) {
  const router = useRouter();
  const card = data.matchups[0];
  const isViewer = data.leagueMatchups.some((entry) => entry.isViewer && entry.id === card?.id);
  const view = card ? sided(card, isViewer, league.teamName) : null;
  const others = data.leagueMatchups.length - (view ? 1 : 0);

  if (!card && data.leagueMatchups.length === 0) {
    return (
      <Empty
        title="No matchups yet"
        message="They show once your commissioner publishes the competition."
        action={{ title: 'See the teams', onPress: () => router.push('/teams') }}
      />
    );
  }

  const when = card ? whenLine(card, league.timeZone, new Date()) : null;
  return (
    <>
      <Section
        title={card?.phase === 'FINALS' ? bracketName(card.bracketKey) : undefined}
        footer={
          [
            when,
            ...(view?.card.status === 'LIVE'
              ? [view.leftTeam, view.rightTeam].map(({ teamName, players }) => {
                  const left = playersLeftLine(players);
                  return left ? `${teamName}: ${left}` : null;
                })
              : []),
            card?.status === 'LIVE' && data.statsUpdatedAt
              ? statsReadLine(
                  formatLeagueTime(data.statsUpdatedAt, league.timeZone, 'day'),
                  data.liveStats
                )
              : null,
          ]
            .filter(Boolean)
            .join('. ') || undefined
        }
      >
        {view ? (
          <View>
            {view.card.status === 'SCHEDULED' ? null : (
              <View style={styles.status}>
                <Badge
                  label={STATUS_WORDS[view.card.status]}
                  tone={view.card.status === 'LIVE' ? 'live' : 'neutral'}
                />
              </View>
            )}
            <ScoreLine
              you={{
                teamName: view.leftTeam.teamName,
                logoUrl: view.leftTeam.teamLogoUrl,
                logoFraming: view.leftTeam.teamLogoFraming,
                categoryWins: view.leftWins,
              }}
              opponent={{
                teamName: view.rightTeam.teamName,
                logoUrl: view.rightTeam.teamLogoUrl,
                logoFraming: view.rightTeam.teamLogoFraming,
                categoryWins: view.rightWins,
              }}
              result={resultLine(view)}
              started={view.card.status !== 'SCHEDULED'}
            />
          </View>
        ) : (
          <Row
            title={
              card?.byeMember
                ? 'You have a bye this round'
                : card
                  ? 'Your opponent is still to be decided'
                  : 'You have no matchup this round'
            }
          />
        )}
        {view
          ? (view.yours ? [view.rightTeam] : [view.leftTeam, view.rightTeam]).map((team) => (
              <Row
                key={team.id}
                title={`${team.teamName}’s squad`}
                opens
                onPress={() =>
                  router.push({ pathname: '/teams/[memberId]', params: { memberId: team.id } })
                }
              />
            ))
          : null}
        {view && !isViewer ? <Row title="Show your matchup" tone="link" onPress={onYours} /> : null}
        {others > 0 ? (
          <Row
            title={view ? 'Other matchups this round' : 'Matchups this round'}
            value={String(others)}
            opens
            onPress={onList}
          />
        ) : null}
      </Section>

      {card?.waitingOnResults?.map((line) => (
        <Notice key={line} tone="outage" message={line} />
      ))}

      {view ? (
        <>
          <Categories view={view} />
          <Players view={view} timeZone={league.timeZone} />
        </>
      ) : null}
    </>
  );
}

function Categories({ view }: { view: SidedMatchup }) {
  const { leftTeam, rightTeam } = view;
  return (
    <Section title="Categories">
      <View
        style={styles.teams}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text variant="caption" tone="secondary" style={styles.leftName}>
          {leftTeam.teamName}
        </Text>
        <Text variant="caption" tone="secondary" style={styles.rightName}>
          {rightTeam.teamName}
        </Text>
      </View>
      {categoryLines(view).map((line) => (
        <CategoryRow
          key={line.key}
          line={line}
          leftName={view.yours ? 'You' : leftTeam.teamName}
          rightName={rightTeam.teamName}
        />
      ))}
    </Section>
  );
}

function CategoryRow({
  line,
  leftName,
  rightName,
}: {
  line: CategoryLine;
  leftName: string;
  rightName: string;
}) {
  const spoken =
    line.leftResult === 'pending'
      ? `${line.label}, not started`
      : `${line.label}. ${leftName} ${line.leftValue}, ${resultWord(line.leftResult)}. ${rightName} ${line.rightValue}, ${resultWord(line.rightResult)}.`;
  return (
    <View
      style={styles.category}
      accessible
      accessibilityLabel={line.note ? `${spoken} ${line.note}.` : spoken}
    >
      <View style={styles.leftScore}>
        <Value text={line.leftValue} won={line.leftResult === 'won'} side="left" />
        {line.leftResult === 'pending' ? null : <ResultMark result={line.leftResult} />}
      </View>
      <View style={styles.label}>
        <Text variant="caption" style={styles.labelText}>
          {line.label}
        </Text>
        {line.note ? (
          <Text variant="caption" tone="secondary" style={styles.labelText}>
            {line.note}
          </Text>
        ) : null}
      </View>
      <View style={styles.rightScore}>
        {line.rightResult === 'pending' ? null : <ResultMark result={line.rightResult} />}
        <Value text={line.rightValue} won={line.rightResult === 'won'} side="right" />
      </View>
    </View>
  );
}

function Value({ text, won, side }: { text: string; won: boolean; side: 'left' | 'right' }) {
  return (
    <Text
      variant={won ? 'strong' : 'body'}
      maxFontSizeMultiplier={maxDenseFontScale}
      style={[styles.value, { textAlign: side }]}
    >
      {text}
    </Text>
  );
}

function Players({ view, timeZone }: { view: SidedMatchup; timeZone: string }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const team = index === 0 ? view.leftTeam : view.rightTeam;
  const starters = team.players.filter((player) => player.slot !== 'INTERCHANGE');
  const interchange = team.players.filter((player) => player.slot === 'INTERCHANGE');
  const noStats = { SCHEDULED: null, LIVE: 'No stats yet', FINAL: 'No stats recorded' }[
    view.card.status
  ];

  const line = (player: MatchupPlayer) => {
    const slot = player.slot as LineupSlot;
    const stats = roundStats(player, view.card.categoryRows);
    return (
      <PlayerLine
        key={player.playerId}
        code={slotCode(slot)}
        spokenCode={slotName(slot)}
        name={player.name}
        club={player.club}
        detail={[
          gameLine(player.game, timeZone),
          player.autosub ? autosubLine(player.autosub) : stats ? null : noStats,
          clubEffectLine(player),
        ]
          .filter(Boolean)
          .join('. ')}
        stats={stats}
        opens
        accessibilityHint="Opens their page"
        onPress={() => router.push({ pathname: '/player/[id]', params: { id: player.playerId } })}
      />
    );
  };

  return (
    <>
      <View style={styles.players}>
        <Text variant="heading" style={styles.playersTitle}>
          Players
        </Text>
        <Segments
          labels={[view.leftTeam.teamName, view.rightTeam.teamName]}
          selected={index}
          onSelect={setIndex}
        />
      </View>
      {team.players.length === 0 ? (
        <Section>
          <Row title={`${team.teamName} has no lineup for this round`} />
        </Section>
      ) : (
        <>
          <Section>{starters.map(line)}</Section>
          {interchange.length ? (
            <Section
              title="Interchange"
              footer="An interchange player comes in when a starter does not play."
            >
              {interchange.map(line)}
            </Section>
          ) : null}
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  status: { alignItems: 'center', paddingTop: space.md },
  teams: {
    flexDirection: 'row',
    gap: space.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  leftName: { flex: 1 },
  rightName: { flex: 1, textAlign: 'right' },
  category: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  leftScore: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minWidth: 80 },
  rightScore: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space.sm,
    minWidth: 80,
  },
  value: { minWidth: 48, fontVariant: ['tabular-nums'] },
  label: { flex: 1 },
  labelText: { textAlign: 'center' },
  players: { gap: space.sm },
  playersTitle: { paddingHorizontal: space.lg },
});
