'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

import { leavePage } from '@/components/ui/useLeaveGuard';
import { useAuth } from '@/contexts/AuthContext';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { buildPreferenceCookie, LAST_LEAGUE_ID_COOKIE, readCookieValue } from '@/lib/uiPreferences';

export interface LeagueLite {
  id: string;
  name: string;
}

const RESERVED_LEAGUE_ROUTES = new Set(['join', 'new']);

function extractLeagueContext(pathname: string): {
  base: string;
  leagueId?: string;
  tail?: string;
} {
  // Matches /leagues/:id or /leagues/:id/...; captures id and tail
  const m = pathname.match(/^\/(leagues)\/([^/]+)(\/.*)?$/);
  if (m) {
    if (RESERVED_LEAGUE_ROUTES.has(m[2])) {
      return { base: m[1], leagueId: undefined, tail: '' };
    }
    return { base: m[1], leagueId: m[2], tail: m[3] || '' };
  }
  return { base: '', leagueId: undefined, tail: '' };
}

/** Sent when a league's own details change, so the header reads the names again. */
const LEAGUE_CHANGED_EVENT = 'statly:league-changed';

export function announceLeagueChanged(): void {
  window.dispatchEvent(new Event(LEAGUE_CHANGED_EVENT));
}

/**
 * The same kind of page in another league. A team, post, player or trade belongs to the league being
 * left, so only the tab or the social view goes along.
 */
function leaguePageFor(nextId: string, tail: string, search: URLSearchParams | null): string {
  const [section, detail] = tail.split('/').filter(Boolean);
  const kept = new URLSearchParams();
  for (const key of ['tab', 'view']) {
    const value = search?.get(key);
    if (value) kept.set(key, value);
  }
  if (section === 'teams') kept.set('tab', 'teams');
  const page = section && !detail && section !== 'teams' ? `/${section}` : '';
  const query = kept.toString();
  return `/leagues/${encodeURIComponent(nextId)}${page}${query ? `?${query}` : ''}`;
}

export function useLeagueSwitcher() {
  const { user } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const search = useSearchParams();

  const { leagueId, tail } = extractLeagueContext(pathname || '/');

  const [leagues, setLeagues] = useState<LeagueLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastLeagueId, setLastLeagueId] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const cookieLeagueId = readCookieValue(document.cookie, LAST_LEAGUE_ID_COOKIE) ?? '';
    setLastLeagueId((currentLeagueId) =>
      currentLeagueId === cookieLeagueId ? currentLeagueId : cookieLeagueId
    );
    // Read again on each move: the tool pages' own league menu writes this cookie too.
  }, [pathname, search]);

  useEffect(() => {
    if (!leagueId || typeof document === 'undefined') return;
    if (lastLeagueId === leagueId) return;
    setLastLeagueId(leagueId);
    document.cookie = buildPreferenceCookie(LAST_LEAGUE_ID_COOKIE, leagueId);
  }, [lastLeagueId, leagueId]);

  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();
    const load = async () => {
      try {
        setLoadFailed(false);
        if (!user) {
          setLeagues([]);
          setLoading(false);
          return;
        }
        setLoading(true);
        const r = await authenticatedFetch(
          `/api/leagues/user/${encodeURIComponent(user.uid)}`,
          { signal: controller.signal },
          user.uid
        );
        if (!r.ok) throw new Error(`League list request failed with ${r.status}`);
        const j = await r.json();
        const list = Array.isArray(j) ? j : j?.leagues ? j.leagues : j?.data?.leagues || [];
        if (mounted)
          setLeagues(list.map((l: { id: string; name: string }) => ({ id: l.id, name: l.name })));
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // A failed request is not "no leagues": say so and offer a retry.
        if (mounted) {
          setLeagues([]);
          setLoadFailed(true);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void load();
    return () => {
      mounted = false;
      controller.abort();
    };
  }, [user, loadAttempt]);

  useEffect(() => {
    const reload = () => setLoadAttempt((attempt) => attempt + 1);
    window.addEventListener(LEAGUE_CHANGED_EVENT, reload);
    return () => window.removeEventListener(LEAGUE_CHANGED_EVENT, reload);
  }, []);

  // A league made or joined since the list was read is not on it: read the list once more for it.
  const missingLeagueRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user || loading || loadFailed || !leagueId) return;
    if (leagues.some((league) => league.id === leagueId)) return;
    if (missingLeagueRef.current === leagueId) return;
    missingLeagueRef.current = leagueId;
    setLoadAttempt((attempt) => attempt + 1);
  }, [leagueId, leagues, loadFailed, loading, user]);

  // A tool page names its league in the address, and that wins over the league last opened.
  const currentId = [
    leagueId,
    leagueId ? null : (search?.get('league') ?? search?.get('leagueId')),
    lastLeagueId,
  ].find((id) => id && leagues.some((league) => league.id === id));

  const selectLeague = (nextId: string) => {
    if (!nextId) return;
    setLastLeagueId(nextId);
    if (typeof document !== 'undefined') {
      document.cookie = buildPreferenceCookie(LAST_LEAGUE_ID_COOKIE, nextId);
    }
    if (pathname?.startsWith('/drafts/history')) {
      router.push(`/drafts/history?leagueId=${encodeURIComponent(nextId)}`);
      return;
    }
    if (pathname?.startsWith('/leagues')) {
      router.push(leaguePageFor(nextId, tail ?? '', search));
      return;
    }

    router.push(`/leagues/${nextId}`);
  };

  const currentLeague = leagues.find((l) => l.id === currentId);
  const buttonLabel = currentLeague?.name ?? (loading ? 'Loading leagues…' : 'Select a league');
  const filteredLeagues = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return leagues;
    return leagues.filter((league) => league.name.toLowerCase().includes(normalizedQuery));
  }, [leagues, query]);

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);
    if (!open) {
      setQuery('');
    }
  };

  const handleChooseLeague = (nextId: string) => {
    leavePage(() => selectLeague(nextId));
    setIsOpen(false);
    setQuery('');
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && query.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      setQuery('');
      return;
    }
    if (event.key === 'Enter' && !event.nativeEvent.isComposing && filteredLeagues.length > 0) {
      const topLeague = filteredLeagues[0];
      if (topLeague) {
        event.preventDefault();
        handleChooseLeague(topLeague.id);
      }
    }
  };

  const retryLoad = () => setLoadAttempt((attempt) => attempt + 1);

  return {
    leagues,
    filteredLeagues,
    loading,
    loadFailed,
    isOpen,
    query,
    setQuery,
    currentId,
    buttonLabel,
    handleOpenChange,
    handleChooseLeague,
    handleSearchKeyDown,
    retryLoad,
  };
}
