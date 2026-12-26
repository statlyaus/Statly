import { useRouter } from 'expo-router';

import { useLeague } from './LeagueProvider';

/** Shows a league the coach has just joined or made, once Home has loaded it. */
export function useOpenLeague(): (leagueId: string) => Promise<void> {
  const router = useRouter();
  const { home, selectLeague } = useLeague();
  return async (leagueId) => {
    selectLeague(leagueId);
    await home.refetch();
    router.dismissTo('/home');
  };
}
