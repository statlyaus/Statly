import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';

import { links } from '~/config';
import { useLeague } from '~/league/LeagueProvider';
import { Row, Section } from '~/ui/List';
import { Screen } from '~/ui/Screen';
import { QueryView } from '~/ui/States';
import { TeamBadge } from '~/ui/TeamBadge';

export default function Leagues() {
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
      <Section footer="Leagues are set up on the Statly website. Once yours exists, it shows here.">
        <Row
          title="Join a league with a code"
          tone="link"
          onPress={() => router.replace('/leagues/join')}
        />
        <Row
          title="Create a league on the website"
          tone="link"
          onPress={() => void WebBrowser.openBrowserAsync(links.createLeague)}
        />
      </Section>
    </Screen>
  );
}
