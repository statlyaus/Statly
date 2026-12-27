import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { Stack, useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import type { SocialPost } from '@/types/social';

import type { HomeLeague } from '~/api/types';
import { LeagueGate } from '~/league/LeagueGate';
import { colors, space } from '~/theme';
import { Button, confirmHaptic } from '~/ui/Button';
import { confirm } from '~/ui/confirm';
import { Field } from '~/ui/Field';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { errorMessage, QueryView } from '~/ui/States';

import { chatKeys, createPost, editPost, getThread } from './chatApi';
import type { ChatSummary } from './chatTypes';
import { PostingGate } from './PostingGate';
import { useChatSummary } from './useChat';

/** A new post, or a change to the coach's own when `postId` names one. */
export default function PostFormPage() {
  const { postId } = useLocalSearchParams<{ postId?: string }>();
  return (
    <LeagueGate>
      {(league) => <PostForm key={league.leagueId} league={league} postId={postId} />}
    </LeagueGate>
  );
}

function PostForm({ league, postId }: { league: HomeLeague; postId: string | undefined }) {
  const { leagueId } = league;
  const summary = useChatSummary(leagueId);
  const post = useQuery({
    queryKey: [...chatKeys.thread(leagueId, postId ?? ''), 'edit'],
    queryFn: ({ signal }) => getThread(leagueId, postId!, null, signal).then((data) => data.post),
    enabled: postId !== undefined,
  });
  return (
    <>
      <Stack.Screen options={{ title: postId ? 'Edit post' : 'New post' }} />
      <QueryView query={summary}>
        {(loaded) => (
          <PostingGate summary={loaded} timeZone={league.timeZone}>
            {postId ? (
              <QueryView query={post}>
                {(existing) => <Form leagueId={leagueId} summary={loaded} post={existing} />}
              </QueryView>
            ) : (
              <Form leagueId={leagueId} summary={loaded} />
            )}
          </PostingGate>
        )}
      </QueryView>
    </>
  );
}

interface FormProps {
  leagueId: string;
  summary: ChatSummary;
  post?: SocialPost;
}

function Form({ leagueId, summary, post }: FormProps) {
  const { categories, canManage } = summary;
  const router = useRouter();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(post?.title ?? '');
  const [body, setBody] = useState(post?.body ?? '');
  const [announce, setAnnounce] = useState(false);
  const [picked, setPicked] = useState(
    () => (categories.find((category) => category.key === 'general') ?? categories[0])?.id
  );
  const announcements = categories.find((category) => category.key === 'announcements');
  const categoryId = announce ? announcements?.id : picked;

  // The same post sent again after a lost answer is one post; a changed one is new.
  const attempt = useRef({ content: '', key: '' });
  const save = useMutation({
    mutationFn: () => {
      const words = { title: title.trim(), body: body.trim() };
      if (post) return editPost(leagueId, post.id, words);
      const input = { ...words, categoryId: categoryId!, isAnnouncement: announce };
      const content = JSON.stringify(input);
      if (attempt.current.content !== content) attempt.current = { content, key: randomUUID() };
      return createPost(leagueId, { ...input, idempotencyKey: attempt.current.key });
    },
    onSuccess: () => {
      confirmHaptic();
      void queryClient.invalidateQueries({ queryKey: chatKeys.all(leagueId) });
    },
  });
  const saved = save.isSuccess;
  const [discarding, setDiscarding] = useState(false);
  const changed = title !== (post?.title ?? '') || body !== (post?.body ?? '');

  usePreventRemove(changed && !saved && !discarding, ({ repeat }) => {
    void confirm({
      title: post ? 'Discard your changes?' : 'Discard this post?',
      message: 'What you have written is not saved.',
      action: 'Discard',
      destructive: true,
    }).then((agreed) => {
      if (!agreed) return;
      setDiscarding(true);
      repeat();
    });
  });
  useEffect(() => {
    if (saved) router.back();
  }, [saved, router]);

  return (
    <Screen>
      {save.isError ? (
        <Notice tone="error" message={`Post not saved. ${errorMessage(save.error)}`} />
      ) : null}
      <View style={styles.fields}>
        <Field label="Title" value={title} onChangeText={setTitle} maxLength={150} />
        <Field
          label="Post"
          value={body}
          onChangeText={setBody}
          maxLength={10_000}
          multiline
          style={styles.body}
        />
      </View>
      {!post && canManage && announcements ? (
        <Section footer="Announcements are pinned to the top of the board, and your league gets a notice.">
          <Row
            title="Post as an announcement"
            trailing={
              <Switch
                accessibilityLabel="Post as an announcement"
                value={announce}
                onValueChange={setAnnounce}
                trackColor={{ true: colors.cobalt }}
              />
            }
          />
        </Section>
      ) : null}
      {post || announce ? null : (
        <Section title="Where it goes">
          {categories
            .filter((category) => category !== announcements)
            .map((category) => (
              <Row
                key={category.id}
                title={category.name}
                selected={category.id === picked}
                onPress={() => setPicked(category.id)}
              />
            ))}
        </Section>
      )}
      <View style={styles.fields}>
        <Button
          title={post ? 'Save changes' : 'Publish post'}
          busy={save.isPending || saved}
          disabled={!title.trim() || !body.trim() || (!post && !categoryId)}
          onPress={() => save.mutate()}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fields: { paddingHorizontal: space.lg, gap: space.lg },
  body: { minHeight: 160, textAlignVertical: 'top' },
});
