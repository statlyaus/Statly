'use client';

import { type ReactElement, useEffect, useId, useRef, useState } from 'react';

import { useRouter } from 'next/navigation';

import { floatingStyles, menuItemStyles } from '@/components/ui/controlStyles';
import { useDebounce } from '@/hooks/useDebounce';
import { fetchApi } from '@/lib/api';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { SearchClearButton } from '@/components/ui/SearchClearButton';
import { SearchField } from '@/components/ui/SearchField';
import { cn } from '@/lib/utils';
import type { PlayerSearchResult } from '@/types/players';
import { Spinner } from '@/components/ui/Spinner';

interface PlayerSearchProps {
  placeholder?: string;
  className?: string;
}

/** The last finished search. */
interface SearchOutcome {
  query: string;
  players: PlayerSearchResult[];
  failed: boolean;
}

const MIN_QUERY_LENGTH = 2;
const NO_SEARCH: SearchOutcome = { query: '', players: [], failed: false };

export default function PlayerSearch({
  placeholder = 'Search players...',
  className = '',
}: PlayerSearchProps): ReactElement {
  const [query, setQuery] = useState('');
  const [outcome, setOutcome] = useState(NO_SEARCH);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const listboxId = useId();
  const trimmedQuery = query.trim();
  const debouncedQuery = useDebounce(trimmedQuery, 300);
  const isLoading = debouncedQuery.length >= MIN_QUERY_LENGTH && outcome.query !== debouncedQuery;
  // While someone is still typing, the last players stay on show so the list does not flicker.
  const players = isLoading ? [] : outcome.players;
  const showListbox = isOpen && trimmedQuery.length >= MIN_QUERY_LENGTH;
  const activeOptionId =
    showListbox && players[selectedIndex]
      ? `${listboxId}-option-${players[selectedIndex].id}`
      : undefined;

  useEffect(() => {
    setOutcome(NO_SEARCH);
    if (debouncedQuery.length < MIN_QUERY_LENGTH) return;

    const controller = new AbortController();

    const searchPlayers = async () => {
      let next: SearchOutcome;
      try {
        const data = (await fetchApi(`players/search?q=${encodeURIComponent(debouncedQuery)}`, {
          signal: controller.signal,
        })) as { players?: PlayerSearchResult[] };
        next = { query: debouncedQuery, players: data.players ?? [], failed: false };
      } catch {
        next = { query: debouncedQuery, players: [], failed: true };
      }
      if (controller.signal.aborted) return;
      setOutcome(next);
      setSelectedIndex(next.players.length > 0 ? 0 : -1);
    };

    void searchPlayers();

    return () => {
      controller.abort();
    };
  }, [debouncedQuery]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(e.target.value);
    setIsOpen(true);
    setSelectedIndex(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
        if (!isOpen) {
          setIsOpen(true);
        }
        if (players.length === 0) return;
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % players.length);
        break;
      case 'ArrowUp':
        if (!showListbox || players.length === 0) return;
        e.preventDefault();
        setSelectedIndex((prev) => (prev <= 0 ? players.length - 1 : prev - 1));
        break;
      case 'Enter':
        if (!showListbox || e.nativeEvent.isComposing) return;
        e.preventDefault();
        {
          // Only a player picked with the arrows, or the first answer to what is typed now. Before
          // that answer arrives, the list still shows the players of an earlier search.
          const answered = outcome.query === trimmedQuery;
          const player = players[selectedIndex >= 0 ? selectedIndex : answered ? 0 : -1];
          if (player) handlePlayerSelect(player);
          else showInPlayersList();
        }
        break;
      case 'Escape':
        if (showListbox) {
          e.preventDefault();
          setIsOpen(false);
          setSelectedIndex(-1);
        } else if (query.length > 0) {
          e.preventDefault();
          handleClear();
        }
        break;
    }
  };

  const handleClear = () => {
    setQuery('');
    setSelectedIndex(-1);
    setIsOpen(false);
    inputRef.current?.focus();
  };

  /** The Players page filters the whole list by the same words. */
  const showInPlayersList = () => {
    setIsOpen(false);
    setSelectedIndex(-1);
    router.push(`/players?q=${encodeURIComponent(trimmedQuery)}`);
  };

  const handlePlayerSelect = (player: PlayerSearchResult) => {
    setQuery(player.name);
    setIsOpen(false);
    setSelectedIndex(-1);
    router.push(`/players/${encodeURIComponent(player.id)}`);
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <div className="relative">
        <SearchField
          ref={inputRef}
          value={query}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onFocus={() => setIsOpen(true)}
          placeholder={placeholder}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showListbox}
          aria-controls={showListbox ? listboxId : undefined}
          aria-activedescendant={activeOptionId}
          aria-label="Search players"
          className={cn('[&::-webkit-search-cancel-button]:hidden', query.length > 0 && 'pr-11')}
        />
        {query.length > 0 ? <SearchClearButton onClear={handleClear} /> : null}
      </div>

      {showListbox && (
        <div className={cn(floatingStyles(), 'absolute z-50 mt-1 w-full')}>
          {/* The padding keeps square rows off the cut corners and their focus outline inside the
              scroll area. */}
          <div className="max-h-96 overflow-y-auto p-2">
            <div id={listboxId} role="listbox" aria-label="Player results">
              {players.length > 0 ? (
                <div>
                  {players.map((player, index) => (
                    <button
                      key={player.id}
                      id={`${listboxId}-option-${player.id}`}
                      type="button"
                      role="option"
                      aria-selected={index === selectedIndex}
                      className={menuItemStyles({ position: 'aria-selected' })}
                      onMouseEnter={() => setSelectedIndex(index)}
                      onClick={() => handlePlayerSelect(player)}
                    >
                      <div className="w-full min-w-0 py-2">
                        <div className="break-words font-semibold text-foreground">
                          {player.name}
                        </div>
                        <div className="flex items-center space-x-2 text-sm font-normal text-muted-foreground">
                          {/* The club is its 13px square and abbreviation; text never sits on club colour. */}
                          {player.team ? <ClubSquare club={player.team} /> : null}
                          {player.team && player.position ? <span>•</span> : null}
                          {player.position ? <span>{player.position}</span> : null}
                        </div>
                      </div>
                    </button>
                  ))}
                  {players.length === 20 && (
                    <div className="border-t px-4 py-2 text-center text-sm text-muted-foreground">
                      Showing top 20 results. Refine your search for more specific results.
                    </div>
                  )}
                </div>
              ) : isLoading || trimmedQuery !== debouncedQuery ? (
                <div className="px-4 py-3 text-center text-muted-foreground" role="status">
                  <Spinner size="sm" />
                  <span className="ml-2">Searching...</span>
                </div>
              ) : outcome.failed ? (
                <div className="px-4 py-3 text-sm text-muted-foreground" role="alert">
                  Search is not working right now. Try again in a moment.
                </div>
              ) : (
                <div className="px-4 py-3 text-sm text-muted-foreground" role="status">
                  No players found for &ldquo;{query}&rdquo;
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
