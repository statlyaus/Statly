import { useRouter } from 'expo-router';

import { Row, Section } from '~/ui/List';
import { Screen } from '~/ui/Screen';
import { QueryView } from '~/ui/States';
import { TeamBadge } from '~/ui/TeamBadge';

import { useLeague } from './LeagueProvider';

export default function LeaguesPage() {
  const router = useRouter();
  const { home, league, selectLeague } = useLeague();
  return (
    <Screen onRefresh={() => void home.refetch()} refreshing={home.isRefetching}>
      <QueryView query={home}>
        {({ leagues }) =>
          leagues.length ? (
            <Section>
              {leagues.map((entry) => (
                <Row
                  key={entry.leagueId}
                  title={entry.leagueName}
                  subtitle={entry.teamName}
                  leading={
                    <TeamBadge
                      name={entry.teamName}
                      logoUrl={entry.logoUrl}
                      framing={entry.logoFraming}
                    />
                  }
                  selected={entry.leagueId === league?.leagueId}
                  onPress={() => {
                    selectLeague(entry.leagueId);
                    router.back();
                  }}
                />
              ))}
            </Section>
          ) : null
        }
      </QueryView>
      <Section>
        <Row
          title="Join a league with a code"
          tone="link"
          onPress={() => router.replace('/leagues/join')}
        />
        <Row title="Create a league" tone="link" onPress={() => router.replace('/leagues/new')} />
      </Section>
    </Screen>
  );
}
