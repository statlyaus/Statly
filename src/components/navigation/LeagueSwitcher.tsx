'use client';

import { useEffect, useMemo, useState } from 'react';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Check, ChevronDown } from 'lucide-react';

import { useAuth } from '@/contexts/AuthContext';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { buildPreferenceCookie, LAST_LEAGUE_ID_COOKIE, readCookieValue } from '@/lib/uiPreferences';

interface LeagueLite {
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

export default function LeagueSwitcher() {
  const { user } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const search = useSearchParams();

  const [{ leagueId, tail }, setRouteCtx] = useState(() => {
    const ctx = extractLeagueContext(pathname || '/');
    return { leagueId: ctx.leagueId, tail: ctx.tail };
  });

  useEffect(() => {
    const ctx = extractLeagueContext(pathname || '/');
    setRouteCtx({ leagueId: ctx.leagueId, tail: ctx.tail });
  }, [pathname]);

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
  }, []);

  useEffect(() => {
    if (!leagueId || typeof document === 'undefined') return;
    if (lastLeagueId === leagueId) return;
    setLastLeagueId(leagueId);
    document.cookie = buildPreferenceCookie(LAST_LEAGUE_ID_COOKIE, leagueId);
  }, [lastLeagueId, leagueId]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        setLoadFailed(false);
        if (!user) {
          setLeagues([]);
          setLoading(false);
          return;
        }
        setLoading(true);
        const r = await fetch(`/api/leagues/user/${user.uid}`);
        if (!r.ok) throw new Error(`League list request failed with ${r.status}`);
        const j = await r.json();
        const list = Array.isArray(j) ? j : j?.leagues ? j.leagues : j?.data?.leagues || [];
        if (mounted)
          setLeagues(list.map((l: { id: string; name: string }) => ({ id: l.id, name: l.name })));
      } catch (_e) {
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
    };
  }, [user, loadAttempt]);

  const currentId =
    (leagueId && leagues.some((l) => l.id === leagueId) ? leagueId : undefined) ||
    (lastLeagueId && leagues.some((l) => l.id === lastLeagueId) ? lastLeagueId : undefined);

  const onChange = (nextId: string) => {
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
      const qs = search?.toString();
      const suffix = qs && qs.length > 0 ? `?${qs}` : '';
      if (tail != null && tail !== '') {
        router.push(`/leagues/${nextId}${tail}${suffix}`);
      } else {
        router.push(`/leagues/${nextId}${suffix}`);
      }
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
        onChange(topLeague.id);
        setIsOpen(false);
        setQuery('');
      }
    }
  };

  return (
    <div className="relative inline-flex items-center gap-2">
      <Popover open={isOpen} onOpenChange={handleOpenChange}>
        <PopoverTrigger className="ground-stone flex items-center gap-2 rounded-full border border-border bg-muted px-3 py-2 text-sm font-semibold text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar-foreground">
          <span className="max-w-[140px] truncate xl:max-w-[180px] 2xl:max-w-[240px]">
            {buttonLabel}
          </span>
          <ChevronDown
            className={`h-4 w-4 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </PopoverTrigger>
        <PopoverContent
          aria-label="Select league"
          className="w-[min(20rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] min-w-0 p-0"
        >
          <Command>
            <div className="p-2">
              <label htmlFor="league-switcher-search" className="sr-only">
                Search leagues
              </label>
              <CommandInput
                id="league-switcher-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search leagues"
              />
            </div>
            <CommandList>
              {loading ? (
                <CommandEmpty>Loading leagues…</CommandEmpty>
              ) : loadFailed ? (
                <div role="alert" className="space-y-2 px-3 py-4 text-sm">
                  <p className="text-foreground">Could not load your leagues.</p>
                  <button
                    type="button"
                    onClick={() => setLoadAttempt((attempt) => attempt + 1)}
                    className="rounded-md border border-border px-3 py-1.5 font-semibold text-foreground hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
                  >
                    Try again
                  </button>
                </div>
              ) : filteredLeagues.length === 0 ? (
                <CommandEmpty>
                  {leagues.length === 0 ? 'No leagues found' : 'No matches found'}
                </CommandEmpty>
              ) : (
                <CommandGroup>
                  {filteredLeagues.map((league) => {
                    const isActive = league.id === currentId;
                    return (
                      <CommandItem
                        key={league.id}
                        aria-current={isActive ? 'true' : undefined}
                        onClick={() => {
                          onChange(league.id);
                          setIsOpen(false);
                          setQuery('');
                        }}
                      >
                        <span className="truncate">{league.name}</span>
                        {isActive ? (
                          <Check aria-hidden="true" className="ml-auto h-4 w-4 shrink-0" />
                        ) : null}
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
