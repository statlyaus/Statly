import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, View } from 'react-native';

import { links } from '~/config';
import { LeagueGate } from '~/league/LeagueGate';
import { space } from '~/theme';
import { Button, confirmHaptic } from '~/ui/Button';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { errorMessage, QueryView } from '~/ui/States';
import { Text } from '~/ui/Text';

import { acceptStandards, chatKeys } from './chatApi';
import { useChatSummary } from './useChat';

const RULES = [
  'No harassment, bullying, threats or hate, including about race, religion, gender, sexuality or disability.',
  'No sexual, violent or illegal content.',
  'No spam, scams or unsafe links.',
  'Nobody else’s private details.',
];

export default function StandardsPage() {
  return <LeagueGate>{(league) => <Standards leagueId={league.leagueId} />}</LeagueGate>;
}

function Standards({ leagueId }: { leagueId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const summary = useChatSummary(leagueId);
  const accept = useMutation({
    mutationFn: () => acceptStandards(leagueId),
    onSuccess: async () => {
      confirmHaptic();
      await queryClient.invalidateQueries({ queryKey: chatKeys.summary(leagueId) });
      router.back();
    },
  });
  return (
    <Screen>
      <View style={styles.box}>
        <Text variant="heading">Statly does not tolerate abuse</Text>
        <Text>
          That goes for league chat, direct messages, the board and team names. Sledge the trade,
          not the person.
        </Text>
        {RULES.map((rule) => (
          <View key={rule} style={styles.rule}>
            <Text accessible={false}>•</Text>
            <Text style={styles.words}>{rule}</Text>
          </View>
        ))}
      </View>
      <View style={styles.box}>
        <Text variant="heading">What happens when someone breaks them</Text>
        <Text>
          You can report any message, post or reply, and block any coach, from the three dots beside
          it. Statly looks at every report within 24 hours. We remove what breaks these rules and
          close the accounts of coaches who post it.
        </Text>
      </View>
      <Section>
        <Row
          title="Terms of use"
          tone="link"
          onPress={() => void WebBrowser.openBrowserAsync(links.terms)}
        />
      </Section>
      {accept.isError ? (
        <Notice tone="error" message={`Not saved. ${errorMessage(accept.error)}`} />
      ) : null}
      <QueryView query={summary}>
        {({ standardsAccepted }) =>
          standardsAccepted && !accept.isPending ? (
            <Text tone="secondary" style={styles.box}>
              You have agreed to these rules in this league.
            </Text>
          ) : (
            <View style={styles.box}>
              <Button
                title="Agree to the chat rules"
                busy={accept.isPending}
                onPress={() => accept.mutate()}
              />
            </View>
          )
        }
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: { paddingHorizontal: space.lg, gap: space.md },
  rule: { flexDirection: 'row', gap: space.sm },
  words: { flex: 1 },
});
