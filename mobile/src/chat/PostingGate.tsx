import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatLeagueTime } from '@/lib/leagueTime';

import { space } from '~/theme';
import { Button } from '~/ui/Button';
import { Text } from '~/ui/Text';

import { postingBlock } from './chatModel';
import type { ChatSummary } from './chatTypes';

interface PostingGateProps {
  summary: Pick<ChatSummary, 'canPublish' | 'standardsAccepted' | 'mutedUntil'> | undefined;
  timeZone: string;
  /** Why nobody can write here, such as a locked post. */
  closed?: string | null;
  children: ReactNode;
}

/** The message box, or the reason there is none. */
export function PostingGate({ summary, timeZone, closed, children }: PostingGateProps) {
  const router = useRouter();
  if (closed) return <Reason>{closed}</Reason>;
  if (!summary) return null;
  switch (postingBlock(summary)) {
    case 'standards':
      return (
        <View style={styles.box}>
          <Text>Read and agree to the chat rules before your first message.</Text>
          <Button title="Read the chat rules" onPress={() => router.push('/chat/standards')} />
        </View>
      );
    case 'muted':
      return (
        <Reason>
          {`Your commissioner has muted you${summary.mutedUntil ? ` until ${formatLeagueTime(summary.mutedUntil, timeZone)}` : ''}. You can still read everything here.`}
        </Reason>
      );
    case null:
      return children;
  }
}

function Reason({ children }: { children: string }) {
  return (
    <View style={styles.box}>
      <Text tone="secondary">{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({ box: { padding: space.lg, gap: space.md } });
