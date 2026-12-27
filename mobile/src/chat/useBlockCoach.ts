import { useMutation, useQueryClient } from '@tanstack/react-query';

import { confirmHaptic } from '~/ui/Button';
import { confirm } from '~/ui/confirm';

import { blockCoach, blocksQueryKey, chatKeys } from './chatApi';
import { conversationsWithoutCoach, withoutCoach } from './chatModel';
import type { ChatConversationList } from './chatTypes';

interface Coach {
  memberId: string;
  teamName: string;
}

/**
 * Blocks a coach after asking. What they wrote leaves every loaded page as soon as the server
 * confirms. Resolves true once blocked.
 */
export function useBlockCoach(leagueId: string) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ memberId }: Coach) => blockCoach(leagueId, memberId),
    onSuccess: (_answer, { memberId }) => {
      queryClient.setQueriesData({ queryKey: chatKeys.all(leagueId) }, (data: unknown) =>
        withoutCoach(data, memberId)
      );
      queryClient.setQueryData<ChatConversationList>(chatKeys.conversations(leagueId), (data) =>
        conversationsWithoutCoach(data, memberId)
      );
      confirmHaptic();
      void queryClient.invalidateQueries({ queryKey: ['chat'] });
      void queryClient.invalidateQueries({ queryKey: blocksQueryKey });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  async function block(coach: Coach): Promise<boolean> {
    const agreed = await confirm({
      title: `Block ${coach.teamName}?`,
      message:
        'Their messages, posts and replies disappear for you in every league you share, and neither of you can message the other directly. Statly does not tell them. You can unblock them from your account.',
      action: 'Block',
      destructive: true,
    });
    if (!agreed) return false;
    return mutation.mutateAsync(coach).then(
      () => true,
      () => false
    );
  }

  return { block, busy: mutation.isPending, error: mutation.error };
}
