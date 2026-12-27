import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, type ReactElement } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import type { SocialPost } from '@/types/social';

import type { HomeLeague } from '~/api/types';
import { plural } from '~/lib/words';
import { colors, maxContentWidth, space } from '~/theme';
import { Badge } from '~/ui/Badge';
import { Button } from '~/ui/Button';
import { Empty, QueryView } from '~/ui/States';
import { Text } from '~/ui/Text';
import { usePullToRefresh } from '~/ui/usePullToRefresh';

import { chatKeys, getPosts, markChannelRead } from './chatApi';
import { chatWhen, isRemoved, teamNameOf } from './chatModel';
import type { ChatSummary } from './chatTypes';
import { MoreButton } from './MoreButton';
import { PostingGate } from './PostingGate';
import { useContentActions } from './useContentActions';

interface BoardProps {
  league: HomeLeague;
  summary: ChatSummary | undefined;
  /** The view switcher, which scrolls with the posts. */
  header: ReactElement;
}

/** The league's longer discussions and its commissioner's announcements. */
export function Board({ league, summary, header }: BoardProps) {
  const { leagueId, timeZone } = league;
  const router = useRouter();
  const queryClient = useQueryClient();
  const focused = useIsFocused();
  const { more, extras } = useContentActions(leagueId);
  const posts = useInfiniteQuery({
    queryKey: chatKeys.posts(leagueId),
    queryFn: ({ pageParam, signal }) => getPosts(leagueId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
  const pull = usePullToRefresh(posts.refetch);
  const items = posts.data?.pages.flatMap((page) => page.items) ?? [];
  const loaded = posts.isSuccess;
  const unread = summary?.unread.board ?? 0;

  useEffect(() => {
    if (!focused || !loaded || !unread) return;
    markChannelRead(leagueId, 'board')
      .then(() => queryClient.invalidateQueries({ queryKey: chatKeys.summary(leagueId) }))
      // Still unread: the next visit marks it again.
      .catch(() => undefined);
  }, [focused, loaded, unread, leagueId, queryClient]);

  return (
    <FlatList
      data={items}
      keyExtractor={(post) => post.id}
      contentInsetAdjustmentBehavior="automatic"
      style={styles.page}
      contentContainerStyle={styles.content}
      {...pull}
      onEndReached={() => {
        if (posts.hasNextPage && !posts.isFetching) void posts.fetchNextPage();
      }}
      ListHeaderComponent={
        <View style={styles.header}>
          {header}
          {extras}
          <PostingGate summary={summary} timeZone={timeZone}>
            <View style={styles.new}>
              <Button title="Write a post" onPress={() => router.push('/chat/posts/new')} />
            </View>
          </PostingGate>
        </View>
      }
      ListEmptyComponent={
        <QueryView query={posts}>
          {() => (
            <Empty
              title="No posts yet"
              message="Posts are for longer talk: rules, draft plans and announcements."
            />
          )}
        </QueryView>
      }
      ListFooterComponent={
        posts.isFetchingNextPage ? (
          <ActivityIndicator color={colors.cobalt} accessibilityLabel="Loading more posts" />
        ) : undefined
      }
      ItemSeparatorComponent={Rule}
      renderItem={({ item }) => (
        <PostRow
          post={item}
          onPress={() =>
            router.push({ pathname: '/chat/posts/[postId]', params: { postId: item.id } })
          }
          onMore={() =>
            more({
              contentType: 'post',
              id: item.id,
              author: item.author,
              isOwn: item.isOwn,
              text: `${item.title}\n${item.body}`,
              onEdit: summary?.canPublish
                ? () => router.push({ pathname: '/chat/posts/new', params: { postId: item.id } })
                : undefined,
            })
          }
        />
      )}
    />
  );
}

const Rule = () => <View style={styles.rule} />;

interface PostRowProps {
  post: SocialPost;
  onPress: () => void;
  onMore: () => void;
}

function PostRow({ post, onPress, onMore }: PostRowProps) {
  const removed = isRemoved(post);
  const teamName = teamNameOf(post.author);
  const about = `${teamName} · ${plural(post.replyCount, 'reply', 'replies')} · ${chatWhen(post.latestActivityAt, new Date())}`;
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[post.title, ...tagsOf(post), about].join(', ')}
        accessibilityHint={removed ? undefined : 'Touch and hold for more'}
        onPress={onPress}
        onLongPress={removed ? undefined : onMore}
        android_ripple={{ color: 'rgba(0,0,0,0.08)' }}
        style={({ pressed }) => [styles.post, pressed && styles.pressed]}
      >
        <PostTags post={post} />
        <Text variant="strong" tone={removed ? 'secondary' : 'default'}>
          {post.title}
        </Text>
        <Text variant="caption" tone="secondary">
          {about}
        </Text>
      </Pressable>
      {removed ? null : (
        <MoreButton
          label={post.isOwn ? 'More for your post' : `More for the post from ${teamName}`}
          onPress={onMore}
        />
      )}
    </View>
  );
}

const tagsOf = (post: SocialPost): string[] => [
  ...(post.isAnnouncement ? ['Announcement'] : [post.category.name]),
  ...(post.isPinned ? ['Pinned'] : []),
  ...(post.isLocked ? ['Locked'] : []),
];

export function PostTags({ post }: { post: SocialPost }) {
  return (
    <View style={styles.tags}>
      {tagsOf(post).map((tag) => (
        <Badge key={tag} label={tag} tone={tag === 'Announcement' ? 'info' : 'neutral'} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: colors.page },
  content: {
    flexGrow: 1,
    paddingVertical: space.lg,
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
  },
  header: { gap: space.lg, paddingBottom: space.lg },
  new: { paddingHorizontal: space.lg },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.hairline },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white },
  post: { flex: 1, padding: space.lg, paddingRight: 0, gap: 6 },
  pressed: { opacity: 0.7 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
