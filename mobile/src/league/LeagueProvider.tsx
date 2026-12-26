import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { api } from '~/api/client';
import type { HomeLeague, ManagerHome } from '~/api/types';
import { useAuth } from '~/auth/AuthProvider';

const STORAGE_KEY = 'statly.selected-league';

interface LeagueContextValue {
  home: UseQueryResult<ManagerHome>;
  /** The league every tab shows, or null before one loads or when the coach has none. */
  league: HomeLeague | null;
  selectLeague: (leagueId: string) => void;
}

const LeagueContext = createContext<LeagueContextValue | null>(null);

export const homeQueryKey = (userId: string | undefined) => ['home', userId] as const;

export function LeagueProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const home = useQuery({
    queryKey: homeQueryKey(user?.uid),
    queryFn: ({ signal }) => api<ManagerHome>('/api/dashboard/home', { signal }),
    enabled: user !== null,
    refetchInterval: 60_000,
  });

  useEffect(() => {
    void AsyncStorage.getItem(STORAGE_KEY).then((stored) =>
      setSelectedId((current) => current ?? stored)
    );
  }, []);

  const selectLeague = useCallback((leagueId: string) => {
    setSelectedId(leagueId);
    void AsyncStorage.setItem(STORAGE_KEY, leagueId);
  }, []);

  const value = useMemo<LeagueContextValue>(() => {
    const leagues = home.data?.leagues ?? [];
    return {
      home,
      league: leagues.find((entry) => entry.leagueId === selectedId) ?? leagues[0] ?? null,
      selectLeague,
    };
  }, [home, selectedId, selectLeague]);

  return <LeagueContext value={value}>{children}</LeagueContext>;
}

export function useLeague(): LeagueContextValue {
  const value = use(LeagueContext);
  if (!value) throw new Error('useLeague must be used inside LeagueProvider');
  return value;
}
