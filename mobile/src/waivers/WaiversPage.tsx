import { useMutation, useQuery } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { formatLeagueTime } from '@/lib/leagueTime';

import type { HomeLeague } from '~/api/types';
import { LeagueGate } from '~/league/LeagueGate';
import { useInvalidateLeague } from '~/players/playersApi';
import { space } from '~/theme';
import { Button, confirmHaptic } from '~/ui/Button';
import { confirm } from '~/ui/confirm';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { errorMessage, QueryView } from '~/ui/States';
import { Text } from '~/ui/Text';

import { cancelClaim, fetchWaivers, fetchWaiverTeams, waiverKeys } from './waiversApi';
import {
  budget,
  claimLine,
  dollars,
  isBudgetLeague,
  nextDecision,
  pendingClaims,
  playerName,
  resultLine,
} from './waiversModel';
import type { WaiverClaim, WaiversSnapshot, WaiverTeam } from './waiversTypes';

export default function WaiversPage() {
  return (
    <LeagueGate>{(league) => <LeagueWaivers key={league.leagueId} league={league} />}</LeagueGate>
  );
}

export function LeagueWaivers({ league }: { league: HomeLeague }) {
  const focused = useIsFocused();
  const waivers = useQuery({
    queryKey: waiverKeys.snapshot(league.leagueId),
    queryFn: ({ signal }) => fetchWaivers(league.leagueId, signal),
    subscribed: focused,
  });
  // Only names for the results, which read well enough without them.
  const teams = useQuery({
    queryKey: waiverKeys.teams(league.leagueId),
    queryFn: ({ signal }) => fetchWaiverTeams(league.leagueId, signal),
    subscribed: focused,
  });
  return (
    <Screen onRefresh={() => void waivers.refetch()} refreshing={waivers.isRefetching}>
      <QueryView query={waivers}>
        {(data) => (
          <>
            {data.closedReason ? <Notice message={data.closedReason} /> : null}
            <Standing waivers={data} league={league} />
            <Claims waivers={data} league={league} />
            <Results waivers={data} teams={teams.data ?? []} league={league} />
          </>
        )}
      </QueryView>
    </Screen>
  );
}

function Standing({ waivers, league }: { waivers: WaiversSnapshot; league: HomeLeague }) {
  const money = budget(waivers);
  const next = nextDecision(waivers);
  return (
    <Section
      footer={
        isBudgetLeague(waivers)
          ? 'The highest bid wins. You only pay when a claim wins.'
          : 'The first team in the order that claims a player gets them.'
      }
    >
      {isBudgetLeague(waivers) ? (
        <Row
          title="Budget"
          subtitle={
            money && money.held > 0
              ? `${dollars(money.held)} held for claims, ${dollars(money.left)} left to bid`
              : undefined
          }
          value={money ? dollars(money.balance) : 'Not loaded'}
        />
      ) : (
        <Row
          title="Your place in the waiver order"
          value={waivers.waiverPriority ? String(waivers.waiverPriority) : 'Not set'}
        />
      )}
      {next ? (
        <Row title="Next claim decided" subtitle={formatLeagueTime(next, league.timeZone)} />
      ) : null}
    </Section>
  );
}

function Claims({ waivers, league }: { waivers: WaiversSnapshot; league: HomeLeague }) {
  const router = useRouter();
  const refreshLeague = useInvalidateLeague(league.leagueId);
  const claims = pendingClaims(waivers);
  const cancel = useMutation({
    mutationFn: (claim: WaiverClaim) => cancelClaim(league.leagueId, claim.id),
    onSuccess: () => {
      confirmHaptic();
      return refreshLeague();
    },
    // It may have been decided a moment ago.
    onError: () => void refreshLeague(),
  });

  return (
    <View style={styles.group}>
      {cancel.isError ? (
        <Notice tone="error" message={`Claim not cancelled. ${errorMessage(cancel.error)}`} />
      ) : null}
      <Section
        title="Your claims"
        footer={
          claims.length < 2
            ? undefined
            : isBudgetLeague(waivers)
              ? 'Higher bids are decided first. To change a bid, cancel the claim and send it again.'
              : 'Decided in this order. To change it, cancel a claim and send it again: new claims go last.'
        }
      >
        {claims.length === 0 ? (
          <View style={styles.empty}>
            <Text tone="secondary">
              You have no claims waiting. Claim a player who is on waivers and it shows here.
            </Text>
            <Button
              title="Find players"
              variant="outline"
              onPress={() => router.navigate('/players')}
            />
          </View>
        ) : (
          claims.map((claim, index) => (
            <ClaimRow
              key={claim.id}
              place={index + 1}
              claim={claim}
              waivers={waivers}
              league={league}
              busy={cancel.isPending && cancel.variables?.id === claim.id}
              disabled={cancel.isPending}
              onCancel={() => cancel.mutate(claim)}
            />
          ))
        )}
      </Section>
    </View>
  );
}

interface ClaimRowProps {
  place: number;
  claim: WaiverClaim;
  waivers: WaiversSnapshot;
  league: HomeLeague;
  busy: boolean;
  disabled: boolean;
  onCancel: () => void;
}

function ClaimRow({ place, claim, waivers, league, busy, disabled, onCancel }: ClaimRowProps) {
  const name = playerName(waivers.playersIndex, claim.playerId);
  return (
    <Row
      title={`${place}. ${name}`}
      subtitle={claimLine(claim, waivers.playersIndex, league.timeZone)}
      trailing={
        <Button
          title="Cancel"
          accessibilityLabel={`Cancel claim for ${name}`}
          variant="plain"
          busy={busy}
          disabled={disabled}
          onPress={async () => {
            const agreed = await confirm({
              title: `Cancel your claim for ${name}?`,
              message:
                typeof claim.bidAmount === 'number'
                  ? `Your ${dollars(claim.bidAmount)} bid goes back to your budget.`
                  : undefined,
              action: 'Cancel claim',
              destructive: true,
            });
            if (agreed) onCancel();
          }}
        />
      }
    />
  );
}

/** The league's results, with why one of yours missed out. */
function Results({
  waivers,
  teams,
  league,
}: {
  waivers: WaiversSnapshot;
  teams: WaiverTeam[];
  league: HomeLeague;
}) {
  const names = new Map(teams.map((team) => [team.id, team.teamName]));
  return (
    <Section title="Recent results">
      {waivers.activity.length === 0 ? (
        <Text tone="secondary" style={styles.empty}>
          No claims decided yet. Every result shows here once the first waiver run is done.
        </Text>
      ) : (
        waivers.activity.map((result) => {
          const own = waivers.claims.some((claim) => claim.id === result.claimId);
          const team = own ? 'You' : (names.get(result.teamId ?? '') ?? 'Another team');
          return (
            <Row
              key={result.id}
              title={resultLine(result, team, waivers.playersIndex)}
              subtitle={[
                result.reason && own ? `${result.reason}.` : null,
                formatLeagueTime(result.timestamp, league.timeZone),
              ]
                .filter(Boolean)
                .join(' ')}
            />
          );
        })
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.md },
  empty: { padding: space.lg, gap: space.md },
});
