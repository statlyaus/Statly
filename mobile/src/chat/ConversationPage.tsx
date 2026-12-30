import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';

import { textToMentions } from '@/lib/socialMentions';
import type { SocialMention, SocialMessage } from '@/types/social';

import type { HomeLeague } from '~/api/types';
import { LeagueGate } from '~/league/LeagueGate';
import { colors, maxContentWidth, space } from '~/theme';
import { confirmHaptic } from '~/ui/Button';
import { HeaderButton } from '~/ui/HeaderButton';
import { Notice } from '~/ui/Notice';
import { Empty, errorMessage, QueryView } from '~/ui/States';

import {
  chatKeys,
  editMessage,
  hideConversation,
  LEAGUE_CHAT,
  markConversationRead,
  openDirect,
  sendDirectMessage,
  sendMessage,
} from './chatApi';
import { messageLines, plainText } from './chatModel';
import { Composer } from './Composer';
import { KeyboardPage } from './KeyboardPage';
import { MessageBubble, UnsentBubble } from './MessageBubble';
import { PostingGate } from './PostingGate';
import { useActionSheet } from './useActionSheet';
import { useBlockCoach } from './useBlockCoach';
import { useChatSummary, useConversations, useMessages } from './useChat';
import { useContentActions } from './useContentActions';
import { useLiveChat } from './useLiveChat';
import { useOutbox } from './useOutbox';

/** The route for a coach named by `memberId`, whether or not the two have written before. */
export const DIRECT = 'direct';
const MESSAGE_LENGTH = 1000;
const NOBODY: SocialMention[] = [];

export default function ConversationPage() {
  const { conversationId, memberId } = useLocalSearchParams<{
    conversationId: string;
    memberId?: string;
  }>();
  return (
    <LeagueGate>
      {(league) =>
        conversationId === DIRECT && memberId ? (
          <DirectConversation
            key={league.leagueId + memberId}
            league={league}
            memberId={memberId}
          />
        ) : (
          <Conversation
            key={league.leagueId + conversationId}
            league={league}
            conversationId={conversationId}
          />
        )
      }
    </LeagueGate>
  );
}

function DirectConversation({ league, memberId }: { league: HomeLeague; memberId: string }) {
  const direct = useQuery({
    queryKey: chatKeys.direct(league.leagueId, memberId),
    queryFn: () => openDirect(league.leagueId, memberId),
    // Opening also brings back a conversation the coach hid, so it runs once a visit: never from a
    // reload while the page closes, and never answered from an earlier visit.
    staleTime: 'static',
    gcTime: 0,
  });
  return (
    <QueryView query={direct}>
      {({ conversationId }) => (
        <Conversation league={league} conversationId={conversationId} memberId={memberId} />
      )}
    </QueryView>
  );
}

interface ConversationProps {
  league: HomeLeague;
  /** Null until the first message to `memberId` creates it. */
  conversationId: string | null;
  memberId?: string;
}

function Conversation({ league, conversationId: routeId, memberId }: ConversationProps) {
  const { leagueId, timeZone } = league;
  const router = useRouter();
  const queryClient = useQueryClient();
  const summary = useChatSummary(leagueId);
  // Only the list says who a chat opened by its id is with.
  const conversations = useConversations(leagueId, !memberId && routeId !== LEAGUE_CHAT);
  const listed = conversations.data?.conversations.find((item) => item.id === routeId);
  // A link may carry league chat's own id.
  const conversationId =
    routeId !== null &&
    (routeId === summary.data?.leagueConversationId || listed?.kind === 'league')
      ? LEAGUE_CHAT
      : routeId;
  const isLeague = conversationId === LEAGUE_CHAT;
  const dm = listed?.kind === 'dm' ? listed : undefined;
  const coach = dm?.otherCoach;
  const coachId = memberId ?? coach?.memberId;
  // What has not been sent is kept by coach, because a conversation has no id until its first message
  // is saved. The id stands in for a chat that a list loaded since the page opened does not have.
  const [unsentTarget, setUnsentTarget] = useState<string | null>(null);
  const notListed =
    conversations.isSuccess && conversations.isFetchedAfterMount && !conversations.isFetching;
  if (unsentTarget === null && (isLeague || coachId || notListed)) {
    // Kept for the visit: the chat can join or leave the list while the page is open.
    setUnsentTarget(!isLeague && coachId ? `to:${coachId}` : conversationId);
  }
  const members = summary.data?.mentionableMembers ?? NOBODY;
  const title = isLeague
    ? 'League chat'
    : (coach?.teamName ?? members.find((member) => member.memberId === coachId)?.teamName ?? '');

  const withMentions = (text: string, message?: SocialMessage) =>
    textToMentions(text, [...members, ...(message?.mentions ?? [])]);

  const messages = useMessages(leagueId, conversationId);
  const lines = messageLines(messages.data, new Date());
  const [editing, setEditing] = useState<SocialMessage | null>(null);
  const { more, extras } = useContentActions(leagueId);

  useLiveChat(leagueId, [
    chatKeys.summary(leagueId),
    ...(conversationId ? [chatKeys.messages(leagueId, conversationId)] : []),
  ]);
  useMarkRead(leagueId, conversationId, lines.find((line) => !line.message.isOwn)?.message.id);

  const outbox = useOutbox(leagueId, unsentTarget ?? '', async (content, key) => {
    if (conversationId) {
      return {
        conversationId,
        message: await sendMessage(
          leagueId,
          conversationId,
          isLeague ? withMentions(content) : content,
          key
        ),
      };
    }
    const sent = await sendDirectMessage(leagueId, memberId!, content, key);
    queryClient.setQueryData(chatKeys.direct(leagueId, memberId!), {
      conversationId: sent.conversationId,
    });
    return sent;
  });

  const edit = useMutation({
    mutationFn: ({ message, text }: { message: SocialMessage; text: string }) =>
      editMessage(leagueId, message.id, isLeague ? withMentions(text, message) : text),
    onSuccess: async () => {
      confirmHaptic();
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey: chatKeys.all(leagueId) });
    },
  });

  const leave = () => router.dismissTo('/chat');
  const blocking = useBlockCoach(leagueId);
  const hide = useMutation({
    mutationFn: (id: string) => hideConversation(leagueId, id),
    onSuccess: () => {
      leave();
      return queryClient.invalidateQueries({ queryKey: chatKeys.all(leagueId) });
    },
  });
  const menuError = blocking.error ?? hide.error;

  // Without either there is no message box, so the page says why.
  const noBox =
    summary.isError && !summary.data
      ? errorMessage(summary.error)
      : unsentTarget === null && conversations.isFetchedAfterMount && !conversations.isSuccess
        ? 'Your chats did not load, so you cannot write here yet. This page keeps trying to load them.'
        : null;

  const canPublish = summary.data?.canPublish ?? false;
  const { mutate: saveEdit, reset: resetEdit } = edit;
  const onMore = (message: SocialMessage) =>
    more({
      contentType: 'message',
      id: message.id,
      author: message.author,
      isOwn: message.isOwn,
      text: plainText(message),
      onEdit:
        canPublish && message.content
          ? () => {
              resetEdit();
              setEditing(message);
            }
          : undefined,
    });

  const unsent = outbox.unsent.map((message) => (
    <UnsentBubble
      key={message.key}
      message={message}
      onRetry={() => outbox.retry(message)}
      onDiscard={() => outbox.discard(message.key)}
    />
  ));
  const label = isLeague ? 'Message league chat' : `Message ${title || 'this coach'}`;

  const list =
    lines.length || unsent.length ? (
      <FlatList
        inverted
        data={lines}
        keyExtractor={(line) => line.message.id}
        renderItem={({ item }) => (
          <MessageBubble {...item} viewerMemberId={summary.data?.memberId} onMore={onMore} />
        )}
        ListHeaderComponent={<View>{unsent}</View>}
        ListFooterComponent={
          messages.isFetchingNextPage ? (
            <ActivityIndicator
              color={colors.cobalt}
              accessibilityLabel="Loading earlier messages"
            />
          ) : undefined
        }
        onEndReached={() => {
          if (messages.hasNextPage && !messages.isFetching) void messages.fetchNextPage();
        }}
        onEndReachedThreshold={1}
        // Someone reading back stays where they are; at the newest message the list follows along.
        maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 80 }}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.messages}
      />
    ) : (
      <Empty
        title="No messages yet"
        message={
          isLeague
            ? 'Every coach in the league sees what you write here.'
            : 'Only the two of you see these messages, unless one of you reports one.'
        }
      />
    );

  return (
    <>
      <Stack.Screen
        options={{
          title,
          headerRight:
            isLeague || !coachId
              ? undefined
              : () => (
                  <CoachMenu
                    conversationId={conversationId}
                    memberId={coachId}
                    teamName={title}
                    onHide={hide.mutate}
                    onBlock={() =>
                      void blocking
                        .block({ memberId: coachId, teamName: title })
                        .then((blocked) => blocked && leave())
                    }
                  />
                ),
        }}
      />
      <KeyboardPage
        footer={
          <PostingGate
            summary={summary.data}
            timeZone={timeZone}
            closed={
              dm?.isFormerMember
                ? 'This coach has left the league. You can still read your messages.'
                : null
            }
          >
            {unsentTarget === null ? null : editing ? (
              <Composer
                key={editing.id}
                label="Edit message"
                maxLength={MESSAGE_LENGTH}
                initial={plainText(editing)}
                busy={edit.isPending}
                error={edit.isError ? `Not saved. ${errorMessage(edit.error)}` : null}
                onSend={(text) => saveEdit({ message: editing, text })}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <Composer
                key="new"
                unsentKey={`${leagueId}:${unsentTarget}`}
                label={label}
                maxLength={MESSAGE_LENGTH}
                mentionable={isLeague ? members : NOBODY}
                onSend={outbox.send}
              />
            )}
          </PostingGate>
        }
      >
        {extras}
        {menuError ? <Notice tone="error" message={errorMessage(menuError)} /> : null}
        {noBox ? <Notice tone="error" message={noBox} /> : null}
        {conversationId === null ? list : <QueryView query={messages}>{() => list}</QueryView>}
      </KeyboardPage>
    </>
  );
}

/** Reads the conversation up to now each time a new message from someone else is on screen. */
function useMarkRead(leagueId: string, conversationId: string | null, newest: string | undefined) {
  const queryClient = useQueryClient();
  const focused = useIsFocused();
  const mark = useEffectEvent(async (id: string) => {
    try {
      await markConversationRead(leagueId, id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: chatKeys.conversations(leagueId) }),
        queryClient.invalidateQueries({ queryKey: chatKeys.summary(leagueId) }),
      ]);
    } catch {
      // Still unread: the next message or visit marks it again.
    }
  });
  useEffect(() => {
    if (focused && conversationId && newest) void mark(conversationId);
  }, [focused, conversationId, newest]);
}

interface CoachMenuProps {
  conversationId: string | null;
  memberId: string;
  teamName: string;
  onHide: (conversationId: string) => void;
  onBlock: () => void;
}

function CoachMenu({ conversationId, memberId, teamName, onHide, onBlock }: CoachMenuProps) {
  const router = useRouter();
  const { ask, sheet } = useActionSheet();
  return (
    <>
      <HeaderButton
        icon="ellipsis-horizontal"
        label={`More for ${teamName}`}
        onPress={() =>
          ask({
            title: teamName,
            actions: [
              {
                title: 'See their team',
                onPress: () => router.push({ pathname: '/teams/[memberId]', params: { memberId } }),
              },
              ...(conversationId
                ? [
                    {
                      title: 'Hide until the next message',
                      onPress: () => onHide(conversationId),
                    },
                  ]
                : []),
              {
                title: 'Report this coach',
                destructive: true,
                onPress: () =>
                  router.push({
                    pathname: '/chat/report',
                    params: { contentType: 'member', contentId: memberId, teamName, memberId },
                  }),
              },
              {
                title: 'Block this coach',
                destructive: true,
                onPress: onBlock,
              },
            ],
          })
        }
      />
      {sheet}
    </>
  );
}

const styles = StyleSheet.create({
  messages: {
    flexGrow: 1,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
  },
});
