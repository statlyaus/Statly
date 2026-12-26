import { useRouter } from 'expo-router';

import type { HomeLeague } from '~/api/types';
import { LeagueGate } from '~/league/LeagueGate';
import { ordinal, plural } from '~/lib/words';
import { usePullToRefresh } from '~/matchup/usePullToRefresh';
import { Badge } from '~/ui/Badge';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { errorMessage, QueryView } from '~/ui/States';
import { TeamBadge } from '~/ui/TeamBadge';

import { useMembers, useStandings } from './ladderApi';
import { recordWords, roleWord } from './ladderModel';

export default function TeamsPage() {
  return (
    <LeagueGate>{(league) => <LeagueTeams key={league.leagueId} league={league} />}</LeagueGate>
  );
}

function LeagueTeams({ league }: { league: HomeLeague }) {
  const router = useRouter();
  const standings = useStandings(league.leagueId);
  const members = useMembers(league.leagueId);
  const pull = usePullToRefresh(() => Promise.all([standings.refetch(), members.refetch()]));
  const roles = new Map(members.data?.map((member) => [member.id, roleWord(member.role)]));
  return (
    <Screen {...pull}>
      <QueryView query={standings}>
        {(data) => {
          const started = data.completedRounds.length > 0;
          return (
            <>
              {members.isError ? (
                <Notice
                  tone="outage"
                  message={`Commissioners are not marked. ${errorMessage(members.error)}`}
                />
              ) : null}
              <Section
                footer={`${plural(data.teams.length, 'team', 'teams')} of ${league.maxTeams}.`}
              >
                {data.teams.map((team) => (
                  <Row
                    key={team.memberId}
                    title={team.teamName}
                    subtitle={
                      [
                        started ? `${ordinal(team.rank)}. ${recordWords(team)}` : null,
                        roles.get(team.memberId),
                      ]
                        .filter(Boolean)
                        .join('. ') || undefined
                    }
                    leading={
                      <TeamBadge
                        name={team.teamName}
                        logoUrl={team.teamLogoUrl}
                        framing={team.teamLogoFraming}
                      />
                    }
                    trailing={
                      team.memberId === data.viewerMemberId ? (
                        <Badge label="You" tone="yours" />
                      ) : null
                    }
                    opens
                    onPress={() =>
                      router.push({
                        pathname: '/teams/[memberId]',
                        params: { memberId: team.memberId },
                      })
                    }
                  />
                ))}
              </Section>
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}
