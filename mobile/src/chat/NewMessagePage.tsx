import { Redirect, useLocalSearchParams, useRouter, type Href } from 'expo-router';

import { LeagueGate } from '~/league/LeagueGate';
import { Row, Section } from '~/ui/List';
import { Screen } from '~/ui/Screen';
import { Empty, QueryView } from '~/ui/States';

import { useChatSummary } from './useChat';
import { usePull } from './usePull';

const directTo = (memberId: string): Href => ({
  pathname: '/chat/[conversationId]',
  params: { conversationId: 'direct', memberId },
});

/** Picks the coach to write to. A link that already names one goes straight to them. */
export default function NewMessagePage() {
  const { memberId } = useLocalSearchParams<{ memberId?: string }>();
  if (memberId) return <Redirect href={directTo(memberId)} />;
  return (
    <LeagueGate>
      {(league) => <PickCoach key={league.leagueId} leagueId={league.leagueId} />}
    </LeagueGate>
  );
}

function PickCoach({ leagueId }: { leagueId: string }) {
  const router = useRouter();
  const summary = useChatSummary(leagueId);
  const pull = usePull(summary.refetch);
  return (
    <Screen {...pull}>
      <QueryView query={summary}>
        {({ mentionableMembers }) =>
          mentionableMembers.length ? (
            <Section title="Who to">
              {mentionableMembers.map(({ memberId, teamName }) => (
                <Row
                  key={memberId}
                  title={teamName}
                  opens
                  onPress={() => router.replace(directTo(memberId))}
                />
              ))}
            </Section>
          ) : (
            <Empty
              title="No one to message yet"
              message="You are the only coach in this league. Share the invite code from Home to fill it."
              action={{ title: 'Go to Home', onPress: () => router.navigate('/home') }}
            />
          )
        }
      </QueryView>
    </Screen>
  );
}
