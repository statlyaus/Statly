import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';

import type { SocialConversationSummary } from '@/types/social';

import type { HomeLeague } from '~/api/types';
import { links } from '~/config';
import { LeagueGate } from '~/league/LeagueGate';
import { Badge } from '~/ui/Badge';
import { Button } from '~/ui/Button';
import { Row, Section } from '~/ui/List';
import { Screen } from '~/ui/Screen';
import { Segments } from '~/ui/Segments';
import { QueryView } from '~/ui/States';

import { Board } from './Board';
import { chatKeys, LEAGUE_CHAT } from './chatApi';
import { chatWhen, lastMessageLine } from './chatModel';
import { useChatSummary, useConversations } from './useChat';
import { useLiveChat } from './useLiveChat';
import { usePull } from './usePull';

export default function ChatPage() {
  return <LeagueGate>{(league) => <Chat key={league.leagueId} league={league} />}</LeagueGate>;
}

function Chat({ league }: { league: HomeLeague }) {
  const { leagueId } = league;
  const [view, setView] = useState(0);
  const summary = useChatSummary(leagueId);
  const conversations = useConversations(leagueId);
  useLiveChat(leagueId, [
    chatKeys.summary(leagueId),
    view === 0 ? chatKeys.conversations(leagueId) : chatKeys.posts(leagueId),
  ]);
  const pull = usePull(() => Promise.all([summary.refetch(), conversations.refetch()]));
  const unread = summary.data?.unread;
  const count = (label: string, waiting = 0) => (waiting ? `${label} (${waiting} new)` : label);
  const views = (
    <Segments
      labels={[
        count('Messages', unread && unread.chat + unread.conversations),
        count('Board', unread?.board),
      ]}
      selected={view}
      onSelect={setView}
    />
  );

  if (view === 1) return <Board league={league} header={views} summary={summary.data} />;
  return (
    <Screen {...pull}>
      {views}
      <QueryView query={conversations}>
        {(data) => <Conversations conversations={data.conversations} />}
      </QueryView>
      <Safety leagueId={leagueId} canManage={summary.data?.canManage ?? false} />
    </Screen>
  );
}

function Conversations({ conversations }: { conversations: SocialConversationSummary[] }) {
  const router = useRouter();
  const direct = conversations.filter((item) => item.kind === 'dm');
  const league = conversations.find((item) => item.kind === 'league');
  return (
    <>
      {league ? (
        <Section>
          <ConversationRow item={league} title="League chat" conversationId={LEAGUE_CHAT} />
        </Section>
      ) : null}
      <Section
        title="Direct messages"
        action={
          <Button title="New message" variant="plain" onPress={() => router.push('/chat/new')} />
        }
      >
        {direct.length ? (
          direct.map((item) => (
            <ConversationRow
              key={item.id}
              item={item}
              title={item.otherCoach.teamName}
              conversationId={item.id}
            />
          ))
        ) : (
          <Row
            title="No direct messages yet"
            subtitle="Write to one coach about a trade, or anything else."
          />
        )}
      </Section>
    </>
  );
}

interface ConversationRowProps {
  item: SocialConversationSummary;
  title: string;
  conversationId: string;
}

function ConversationRow({ item, title, conversationId }: ConversationRowProps) {
  const router = useRouter();
  const line = lastMessageLine(item.lastMessage, item.kind);
  const when = item.lastMessage ? chatWhen(item.lastMessage.createdAt, new Date()) : null;
  return (
    <Row
      title={title}
      subtitle={when ? `${line} · ${when}` : line}
      accessibilityLabel={[title, item.unread ? `${item.unread} new` : null, line, when]
        .filter(Boolean)
        .join(', ')}
      trailing={item.unread ? <Badge label={`${item.unread} new`} tone="info" /> : null}
      opens
      onPress={() =>
        router.push({ pathname: '/chat/[conversationId]', params: { conversationId } })
      }
    />
  );
}

function Safety({ leagueId, canManage }: { leagueId: string; canManage: boolean }) {
  const router = useRouter();
  return (
    <Section
      title="Staying safe"
      footer="Tap the three dots on any message, post or reply to report it or block the coach."
    >
      <Row title="Chat rules" opens onPress={() => router.push('/chat/standards')} />
      <Row title="Blocked coaches" opens onPress={() => router.push('/account/blocked')} />
      {canManage ? (
        <Row
          title="Review reports"
          subtitle="Opens Statly in your browser"
          tone="link"
          onPress={() =>
            void WebBrowser.openBrowserAsync(`${links.league(leagueId)}/social/reports`)
          }
        />
      ) : null}
    </Section>
  );
}
