import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import type { SocialPost, SocialReply } from '@/types/social';

import { ApiError } from '~/api/client';
import type { HomeLeague } from '~/api/types';
import { LeagueGate } from '~/league/LeagueGate';
import { colors, maxContentWidth, space } from '~/theme';
import { Button, confirmHaptic } from '~/ui/Button';
import { Empty, errorMessage, QueryView } from '~/ui/States';
import { Text } from '~/ui/Text';
import { usePullToRefresh } from '~/ui/usePullToRefresh';

import { PostTags } from './Board';
import { chatKeys, editReply, getThread, sendReply } from './chatApi';
import { chatWhen, isRemoved, teamNameOf } from './chatModel';
import { ChatText } from './ChatText';
import { Composer } from './Composer';
import { KeyboardPage } from './KeyboardPage';
import { MoreButton } from './MoreButton';
import { PostingGate } from './PostingGate';
import { useChatSummary } from './useChat';
import { useContentActions } from './useContentActions';
import { useLiveChat } from './useLiveChat';
import { keepUnsent } from './unsent';

const REPLY_LENGTH = 10_000;

export default function PostPage() {
  const { postId } = useLocalSearchParams<{ postId: string }>();
  return (
    <LeagueGate>
      {(league) => <Thread key={league.leagueId + postId} league={league} postId={postId} />}
    </LeagueGate>
  );
}

function Thread({ league, postId }: { league: HomeLeague; postId: string }) {
  const { leagueId } = league;
  const router = useRouter();
  const queryClient = useQueryClient();
  const list = useRef<FlatList<SocialReply>>(null);
  const [editing, setEditing] = useState<SocialReply | null>(null);
  const [replies, setReplies] = useState(0);
  const summary = useChatSummary(leagueId);
  const canPublish = summary.data?.canPublish ?? false;
  const { more, extras } = useContentActions(leagueId);
  const threadKey = chatKeys.thread(leagueId, postId);
  const thread = useInfiniteQuery({
    queryKey: threadKey,
    queryFn: ({ pageParam, signal }) => getThread(leagueId, postId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.replies.nextCursor,
  });
  useLiveChat(leagueId, [chatKeys.summary(leagueId), threadKey]);
  const pull = usePullToRefresh(thread.refetch);
  const unsentKey = `${leagueId}:post:${postId}`;

  // The same words sent again after a lost answer are the same reply.
  const attempt = useRef({ body: '', key: '' });
  const save = useMutation({
    mutationFn: (body: string) => {
      if (editing) return editReply(leagueId, editing.id, body);
      if (attempt.current.body !== body) attempt.current = { body, key: randomUUID() };
      return sendReply(leagueId, postId, body, attempt.current.key);
    },
    onSuccess: async () => {
      confirmHaptic();
      const added = !editing;
      setEditing(null);
      if (added) keepUnsent(unsentKey, '');
      setReplies((count) => count + 1);
      attempt.current = { body: '', key: '' };
      await queryClient.invalidateQueries({ queryKey: chatKeys.all(leagueId) });
      if (added) setTimeout(() => list.current?.scrollToEnd(), 100);
    },
  });

  const post = thread.data?.pages[0]?.post;
  // Pages run back in time and each page runs forward.
  const items = [...(thread.data?.pages ?? [])].reverse().flatMap((page) => page.replies.items);

  const gone = thread.isError
    ? thread.error instanceof ApiError && thread.error.status === 404
    : thread.isSuccess && !post;
  if (gone) {
    return (
      <Empty
        title="This post is not here any more"
        message="It is from another season, or you have blocked the coach who wrote it."
        action={{ title: 'Go to chat', onPress: () => router.dismissTo('/chat') }}
      />
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: post?.category.name ?? 'Post' }} />
      <KeyboardPage
        footer={
          post ? (
            <PostingGate
              summary={summary.data}
              timeZone={league.timeZone}
              closed={
                isRemoved(post)
                  ? 'This post was removed, so it takes no more replies.'
                  : post.isLocked
                    ? 'Your commissioner locked this post. You can read it but not reply.'
                    : null
              }
            >
              <Composer
                // A new box once a reply is saved; a failed one keeps its words.
                key={editing?.id ?? `reply-${replies}`}
                label={editing ? 'Edit reply' : 'Write a reply'}
                maxLength={REPLY_LENGTH}
                initial={editing?.body}
                keepText
                unsentKey={editing ? undefined : unsentKey}
                busy={save.isPending}
                error={save.isError ? `Not saved. ${errorMessage(save.error)}` : null}
                onSend={(body) => save.mutate(body)}
                onCancel={editing ? () => setEditing(null) : undefined}
              />
            </PostingGate>
          ) : null
        }
      >
        {extras}
        <QueryView query={thread}>
          {() => (
            <FlatList
              ref={list}
              data={items}
              keyExtractor={(reply) => reply.id}
              {...pull}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              contentContainerStyle={styles.content}
              ListHeaderComponent={
                post ? (
                  <View style={styles.head}>
                    <PostBody
                      post={post}
                      onMore={() =>
                        more({
                          contentType: 'post',
                          id: post.id,
                          author: post.author,
                          isOwn: post.isOwn,
                          text: `${post.title}\n${post.body}`,
                          onEdit: canPublish
                            ? () =>
                                router.push({
                                  pathname: '/chat/posts/new',
                                  params: { postId: post.id },
                                })
                            : undefined,
                        })
                      }
                    />
                    {thread.hasNextPage ? (
                      <Button
                        title="Show earlier replies"
                        variant="outline"
                        busy={thread.isFetchingNextPage}
                        onPress={() => void thread.fetchNextPage()}
                      />
                    ) : null}
                    {items.length ? null : <Text tone="secondary">No replies yet.</Text>}
                  </View>
                ) : undefined
              }
              renderItem={({ item }) => (
                <Reply
                  reply={item}
                  onMore={() =>
                    more({
                      contentType: 'reply',
                      id: item.id,
                      author: item.author,
                      isOwn: item.isOwn,
                      text: item.body,
                      onEdit:
                        canPublish && !post?.isLocked
                          ? () => {
                              save.reset();
                              setEditing(item);
                            }
                          : undefined,
                    })
                  }
                />
              )}
            />
          )}
        </QueryView>
      </KeyboardPage>
    </>
  );
}

function PostBody({ post, onMore }: { post: SocialPost; onMore: () => void }) {
  const removed = isRemoved(post);
  return (
    <View style={styles.post}>
      <PostTags post={post} />
      <Text variant="heading">{post.title}</Text>
      <Byline item={post} what="post" onMore={onMore} />
      {removed ? null : (
        <Pressable accessible={false} onLongPress={onMore}>
          <ChatText content={post.body} />
        </Pressable>
      )}
    </View>
  );
}

function Reply({ reply, onMore }: { reply: SocialReply; onMore: () => void }) {
  return (
    <View style={styles.reply}>
      <Byline item={reply} what="reply" onMore={onMore} />
      {isRemoved(reply) ? (
        <Text tone="secondary">Reply removed</Text>
      ) : (
        <Pressable accessible={false} onLongPress={onMore}>
          <ChatText content={reply.body} />
        </Pressable>
      )}
    </View>
  );
}

interface BylineProps {
  item: SocialPost | SocialReply;
  what: 'post' | 'reply';
  onMore: () => void;
}

function Byline({ item, what, onMore }: BylineProps) {
  const teamName = teamNameOf(item.author);
  return (
    <View style={styles.byline}>
      <Text variant="caption" tone="secondary" style={styles.who}>
        <Text variant="caption" style={styles.team}>
          {item.isOwn ? 'You' : teamName}
        </Text>
        {` · ${chatWhen(item.createdAt, new Date())}${item.editedAt ? ' · Edited' : ''}`}
      </Text>
      {isRemoved(item) ? null : (
        <MoreButton
          label={item.isOwn ? `More for your ${what}` : `More for the ${what} from ${teamName}`}
          onPress={onMore}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  head: { padding: space.lg, gap: space.lg },
  post: { gap: space.sm },
  reply: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: space.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
  },
  byline: { flexDirection: 'row', alignItems: 'center' },
  who: { flex: 1 },
  team: { fontWeight: '700' },
});
