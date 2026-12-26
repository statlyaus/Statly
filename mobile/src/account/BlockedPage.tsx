import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { BlockedCoach } from '@/types/social';

import { blocksQueryKey, getBlocks, unblockCoach } from '~/chat/chatApi';
import { usePull } from '~/chat/usePull';
import { Button, confirmHaptic } from '~/ui/Button';
import { confirm } from '~/ui/confirm';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { Empty, errorMessage, QueryView } from '~/ui/States';

export default function BlockedPage() {
  const queryClient = useQueryClient();
  const blocks = useQuery({ queryKey: blocksQueryKey, queryFn: ({ signal }) => getBlocks(signal) });
  const pull = usePull(blocks.refetch);
  const unblock = useMutation({
    mutationFn: ({ id }: BlockedCoach) => unblockCoach(id),
    onSuccess: async () => {
      confirmHaptic();
      // Their messages come back in every league.
      void queryClient.invalidateQueries({ queryKey: ['chat'] });
      await queryClient.invalidateQueries({ queryKey: blocksQueryKey });
    },
  });

  async function ask(coach: BlockedCoach) {
    const agreed = await confirm({
      title: `Unblock ${coach.displayName}?`,
      message: 'You will see what they write again, and either of you can message the other.',
      action: 'Unblock',
    });
    if (agreed) unblock.mutate(coach);
  }

  return (
    <Screen {...pull}>
      {unblock.isError ? (
        <Notice tone="error" message={`Still blocked. ${errorMessage(unblock.error)}`} />
      ) : null}
      <QueryView query={blocks}>
        {(data) =>
          data.blocks.length ? (
            <Section footer="You do not see what a blocked coach writes, and neither of you can message the other. Scores, trades and waivers carry on as normal.">
              {data.blocks.map((coach) => (
                <Row
                  key={coach.id}
                  title={coach.displayName}
                  subtitle={[...new Set(coach.teamNames)].join(', ') || undefined}
                  trailing={
                    <Button
                      title="Unblock"
                      variant="plain"
                      busy={unblock.isPending && unblock.variables.id === coach.id}
                      accessibilityHint={`Lets you and ${coach.displayName} see each other’s messages`}
                      onPress={() => void ask(coach)}
                    />
                  }
                />
              ))}
            </Section>
          ) : (
            <Empty
              title="No blocked coaches"
              message="To block someone, tap the three dots beside anything they write in chat."
            />
          )
        }
      </QueryView>
    </Screen>
  );
}
