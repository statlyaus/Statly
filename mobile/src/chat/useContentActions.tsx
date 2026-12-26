import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { Linking } from 'react-native';

import type { SocialAuthor, SocialContentType } from '@/types/social';

import { confirmHaptic } from '~/ui/Button';
import { confirm } from '~/ui/confirm';
import { Notice } from '~/ui/Notice';
import { errorMessage } from '~/ui/States';

import { chatKeys, deleteContent } from './chatApi';
import { teamNameOf, textParts } from './chatModel';
import { useActionSheet, type Action } from './useActionSheet';
import { useBlockCoach } from './useBlockCoach';

export interface Content {
  contentType: SocialContentType;
  id: string;
  author: SocialAuthor | null;
  isOwn: boolean;
  /** As the reader sees it, for copying. */
  text: string;
  /** Left out when the coach cannot edit it now. */
  onEdit?: () => void;
}

/**
 * What "More" and a long press offer on a message, post or reply. Someone else's can always be
 * reported and its author blocked; the coach's own can be edited or deleted.
 */
export function useContentActions(leagueId: string, onDeleted?: () => void) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { ask, sheet } = useActionSheet();
  const blocking = useBlockCoach(leagueId);
  const deleting = useMutation({
    mutationFn: ({ contentType, id }: Content) => deleteContent(leagueId, contentType, id),
    onSuccess: () => {
      confirmHaptic();
      onDeleted?.();
      return queryClient.invalidateQueries({ queryKey: chatKeys.all(leagueId) });
    },
  });

  async function remove(content: Content) {
    const agreed = await confirm({
      title: `Delete your ${content.contentType}?`,
      message: `Your league sees “${WORD[content.contentType]} removed” in its place. You cannot undo this.`,
      action: 'Delete',
      destructive: true,
    });
    if (agreed) deleting.mutate(content);
  }

  function more(content: Content) {
    const { contentType, id, author, isOwn, text, onEdit } = content;
    const teamName = teamNameOf(author);
    const memberId = author?.memberId;
    const actions: Action[] = textParts(text).flatMap((part) =>
      part.kind === 'link'
        ? [{ title: `Open ${part.text}`, onPress: () => void Linking.openURL(part.url) }]
        : []
    );
    if (text) {
      actions.push({ title: 'Copy text', onPress: () => void Clipboard.setStringAsync(text) });
    }
    if (isOwn) {
      if (onEdit) actions.push({ title: `Edit ${contentType}`, onPress: onEdit });
      actions.push({
        title: `Delete ${contentType}`,
        destructive: true,
        onPress: () => void remove(content),
      });
    } else {
      actions.push({
        title: `Report ${contentType}`,
        destructive: true,
        onPress: () =>
          router.push({
            pathname: '/chat/report',
            params: { contentType, contentId: id, teamName, ...(memberId ? { memberId } : {}) },
          }),
      });
      if (memberId) {
        actions.push({
          title: 'Block this coach',
          destructive: true,
          onPress: () => void blocking.block({ memberId, teamName }),
        });
      }
    }
    ask({
      title: isOwn ? `Your ${contentType}` : `${WORD[contentType]} from ${teamName}`,
      actions,
    });
  }

  const error = blocking.error ?? deleting.error;
  return {
    more,
    /** The sheet and any failure. Render once in the page. */
    extras: (
      <>
        {error ? <Notice tone="error" message={errorMessage(error)} /> : null}
        {sheet}
      </>
    ),
  };
}

const WORD = { message: 'Message', post: 'Post', reply: 'Reply' } as const;
