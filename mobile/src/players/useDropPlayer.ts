import { useMutation } from '@tanstack/react-query';

import { ApiError } from '~/api/client';
import { useAuth } from '~/auth/AuthProvider';
import { confirmHaptic } from '~/ui/Button';
import { confirm } from '~/ui/confirm';
import { errorMessage } from '~/ui/States';

import { dropPlayer, useInvalidateLeague } from './playersApi';

/** Asks first, then drops. The player leaves the team now and goes on waivers. */
export function useDropPlayer(leagueId: string) {
  const { user } = useAuth();
  const refreshLeague = useInvalidateLeague(leagueId);
  const drop = useMutation({
    mutationFn: ({ id }: { id: string; name: string }) => dropPlayer(leagueId, user?.uid ?? '', id),
    onSuccess: () => {
      confirmHaptic();
      return refreshLeague();
    },
    // A lost answer may still be a drop that went through. Not waited for: the button would stay busy,
    // with no word of what happened, until every reload had failed too.
    onError: () => void refreshLeague(),
  });

  async function ask(player: { id: string; name: string }) {
    if (!user) return;
    const agreed = await confirm({
      title: `Drop ${player.name}?`,
      message:
        'They leave your squad and lineup now and go on waivers, where another team can claim them. Any trade offer with them in it is called off. You cannot undo this.',
      action: 'Drop player',
      destructive: true,
    });
    if (agreed) drop.mutate({ id: player.id, name: player.name });
  }

  /** What to say about the last drop, given whether the player is still on the team. */
  function outcome(onTeam: boolean): { dropped: boolean; problem: string | null } {
    const lost = drop.error instanceof ApiError && drop.error.offline;
    if (!drop.isError || !onTeam) return { dropped: drop.isSuccess || lost, problem: null };
    const { name } = drop.variables;
    return {
      dropped: false,
      problem: lost
        ? `No answer came back, so ${name} may or may not have been dropped. Check your team before you try again.`
        : `${name} was not dropped. ${errorMessage(drop.error)}`,
    };
  }

  return { ask, outcome, isPending: drop.isPending, player: drop.variables };
}
