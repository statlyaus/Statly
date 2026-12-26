import { useRouter } from 'expo-router';
import { Share } from 'react-native';

import { formatLeagueTime } from '@/lib/leagueTime';
import { leagueJoinUrl } from '@/lib/statlyOrigins';

import type { HomeLeague } from '~/api/types';
import { LeagueGate } from '~/league/LeagueGate';
import { useLeague } from '~/league/LeagueProvider';
import { ordinal, plural } from '~/lib/words';
import { PushCard } from '~/push/PushCard';
import { Badge } from '~/ui/Badge';
import { Button } from '~/ui/Button';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { ScoreLine } from '~/ui/ScoreLine';
import { Screen } from '~/ui/Screen';
import { errorMessage } from '~/ui/States';
import { TeamBadge } from '~/ui/TeamBadge';
import { Text } from '~/ui/Text';

import { resultLine, statusLine, todos } from './homeModel';

export default function HomePage() {
  return <LeagueGate>{(league) => <LeagueHome league={league} />}</LeagueGate>;
}

function LeagueHome({ league }: { league: HomeLeague }) {
  const router = useRouter();
  const { home } = useLeague();
  const { matchup, ladder, record } = league;
  const waiting = todos(league);
  const spots = league.maxTeams - league.memberCount;
  const beforeDraft = ['draft_scheduled', 'season_setup'].includes(league.status.kind);

  return (
    <Screen onRefresh={() => void home.refetch()} refreshing={home.isRefetching}>
      {home.isError ? (
        <Notice tone="outage" message={`Not up to date. ${errorMessage(home.error)}`} />
      ) : null}

      <Section>
        <Row
          title={league.leagueName}
          subtitle={statusLine(league, new Date())}
          leading={
            <TeamBadge
              name={league.teamName}
              logoUrl={league.logoUrl}
              framing={league.logoFraming}
            />
          }
          trailing={
            league.status.kind === 'draft_live' || league.status.kind === 'round_live' ? (
              <Badge label="Live" tone="live" />
            ) : null
          }
        />
      </Section>

      {waiting.length ? (
        <Section title="Waiting on you">
          {waiting.map((todo) => (
            <Row
              key={todo.key}
              title={todo.title}
              subtitle={todo.detail}
              opens
              onPress={() => router.push(todo.href)}
            />
          ))}
        </Section>
      ) : null}

      <PushCard />

      {matchup ? (
        <Section
          title={matchup.roundLabel}
          footer={
            matchup.status === 'scheduled' && matchup.startsAt
              ? `Starts ${formatLeagueTime(matchup.startsAt, league.timeZone)}`
              : matchup.status === 'live' && matchup.endsAt
                ? `Ends ${formatLeagueTime(matchup.endsAt, league.timeZone)}`
                : undefined
          }
        >
          {matchup.opponent ? (
            <ScoreLine
              you={{ ...league, categoryWins: matchup.yourCategoryWins }}
              opponent={{ ...matchup.opponent, categoryWins: matchup.opponentCategoryWins }}
              result={resultLine(matchup)}
              started={matchup.status !== 'scheduled'}
            />
          ) : (
            <Row title={resultLine(matchup)} />
          )}
          <Row title="See every category" opens onPress={() => router.push('/matchup')} />
        </Section>
      ) : null}

      {beforeDraft && spots > 0 && league.inviteCode ? (
        <Section
          title="Fill your league"
          footer={`${plural(league.memberCount, 'team', 'teams')} in. ${plural(spots, 'spot', 'spots')} left.`}
        >
          <Row title="Invite code" value={league.inviteCode} />
          <Row
            title="Share the invite link"
            tone="link"
            onPress={() =>
              void Share.share({
                message: `Join ${league.leagueName} on Statly: ${leagueJoinUrl(league.inviteCode!)}`,
              })
            }
          />
        </Section>
      ) : null}

      {ladder?.length ? (
        <Section
          title="Ladder"
          action={<Button title="See all" variant="plain" onPress={() => router.push('/ladder')} />}
          footer={
            record
              ? `You are ${ordinal(record.rank)} of ${record.teams}: ${record.wins} won, ${record.losses} lost, ${record.draws} drawn.`
              : undefined
          }
        >
          {ladder.map((row) => (
            <Row
              key={row.position}
              title={row.teamName}
              value={`${row.wins}–${row.losses}–${row.draws}`}
              accessibilityLabel={`${ordinal(row.position)}, ${row.teamName}, ${row.wins} won, ${row.losses} lost, ${row.draws} drawn`}
              leading={
                <>
                  <Text tone="secondary" style={{ minWidth: 20, fontVariant: ['tabular-nums'] }}>
                    {row.position}
                  </Text>
                  <TeamBadge name={row.teamName} logoUrl={row.logoUrl} framing={row.logoFraming} />
                </>
              }
              trailing={row.isYou ? <Badge label="You" tone="yours" /> : null}
            />
          ))}
        </Section>
      ) : null}

      <Section title="Your league">
        <Row title="Teams" opens onPress={() => router.push('/teams')} />
        <Row title="Trades" opens onPress={() => router.push('/trades')} />
        <Row title="Waivers" opens onPress={() => router.push('/waivers')} />
        <Row title="Notifications" opens onPress={() => router.push('/notifications')} />
      </Section>
    </Screen>
  );
}
