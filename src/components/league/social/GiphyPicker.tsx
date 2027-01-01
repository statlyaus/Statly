'use client';

import { ImagePlus, Search, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';

import { buttonStyles, fieldStyles, focusInset, focusOutline } from '@/components/ui/controlStyles';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useDebounce } from '@/hooks/useDebounce';
import { usePrefersReducedMotion } from '@/lib/motionPreference';
import { cn } from '@/lib/utils';
import type { SocialGif } from '@/types/social';

import { GIPHY_WEB_SDK_KEY, getGiphyClient, type GiphyGif, registerGiphySent } from './giphyClient';
import { createSocialComposerAttemptKey } from './socialComposerDraft';

interface GiphyPickerProps {
  disabled?: boolean;
  onSelect: (gif: SocialGif, idempotencyKey: string) => Promise<void>;
  apiKey?: string;
  compact?: boolean;
}

const PICKER_RESULT_LIMIT = 20;

function getGifPreview(
  gif: GiphyGif,
  preferStill: boolean
): { url: string; width: number; height: number } | null {
  const still = gif.images.fixed_width_still ?? gif.images.original_still;
  const animated = gif.images.fixed_width ?? gif.images.downsized_medium ?? gif.images.original;
  const image = preferStill ? (still ?? animated) : (animated ?? still);
  if (!image?.url) return null;

  return {
    url: image.url,
    width: Number(image.width) || 200,
    height: Number(image.height) || 150,
  };
}

export default function GiphyPicker({
  disabled = false,
  onSelect,
  apiKey = GIPHY_WEB_SDK_KEY,
  compact = false,
}: GiphyPickerProps): React.JSX.Element | null {
  const client = useMemo(() => getGiphyClient(apiKey), [apiKey]);
  const reducedMotion = usePrefersReducedMotion();
  const searchId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const selectionAttemptRef = useRef<{ gifId: string; idempotencyKey: string } | null>(null);
  const requestVersionRef = useRef(0);
  const [open, setOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearchDraft = useDebounce(searchDraft, 300);
  const [initialGifs, setInitialGifs] = useState<GiphyGif[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [selectionPending, setSelectionPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleOpenChange = useCallback((nextOpen: boolean) => {
    if (!nextOpen) {
      requestVersionRef.current += 1;
      setLoadingMore(false);
    }
    setOpen(nextOpen);
    window.requestAnimationFrame(() => {
      if (nextOpen) {
        searchRef.current?.focus();
      } else {
        rootRef.current?.querySelector<HTMLButtonElement>('[data-giphy-trigger]')?.focus();
      }
    });
  }, []);

  const fetchGifs = useMemo(() => {
    if (!client) return null;
    return (offset: number) =>
      searchTerm
        ? client.search(searchTerm, {
            offset,
            limit: PICKER_RESULT_LIMIT,
            rating: 'g',
            type: 'gifs',
          })
        : client.trending({
            offset,
            limit: PICKER_RESULT_LIMIT,
            rating: 'g',
            type: 'gifs',
          });
  }, [client, searchTerm]);

  useEffect(() => {
    if (!open) return;
    const nextTerm = debouncedSearchDraft.trim().slice(0, 50);
    setSearchTerm((current) => {
      if (current === nextTerm) return current;
      requestVersionRef.current += 1;
      setLoadingMore(false);
      setError(null);
      return nextTerm;
    });
  }, [debouncedSearchDraft, open]);

  useEffect(() => {
    if (!open || !fetchGifs) return;

    let cancelled = false;
    const requestVersion = ++requestVersionRef.current;
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    void fetchGifs(0)
      .then(({ data }) => {
        if (!cancelled && requestVersion === requestVersionRef.current) {
          setInitialGifs(data);
          setHasMore(data.length === PICKER_RESULT_LIMIT);
        }
      })
      .catch(() => {
        if (!cancelled && requestVersion === requestVersionRef.current) {
          setInitialGifs([]);
          setHasMore(false);
          setError('GIPHY is unavailable right now.');
        }
      })
      .finally(() => {
        if (!cancelled && requestVersion === requestVersionRef.current) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fetchGifs, open]);

  const loadMore = useCallback(async () => {
    if (!fetchGifs || loading || loadingMore || !hasMore) return;

    const requestVersion = requestVersionRef.current;
    setLoadingMore(true);
    setError(null);
    try {
      const { data } = await fetchGifs(initialGifs.length);
      if (requestVersion !== requestVersionRef.current) return;
      setInitialGifs((current) => {
        const existingIds = new Set(current.map((gif) => String(gif.id)));
        return [...current, ...data.filter((gif) => !existingIds.has(String(gif.id)))];
      });
      setHasMore(data.length === PICKER_RESULT_LIMIT);
    } catch {
      if (requestVersion === requestVersionRef.current) {
        setError('GIPHY is unavailable right now.');
      }
    } finally {
      if (requestVersion === requestVersionRef.current) {
        setLoadingMore(false);
      }
    }
  }, [fetchGifs, hasMore, initialGifs.length, loading, loadingMore]);

  const selectGif = useCallback(
    async (gif: GiphyGif) => {
      if (selectionPending) return;
      const gifId = String(gif.id);
      const attempt =
        selectionAttemptRef.current?.gifId === gifId
          ? selectionAttemptRef.current
          : {
              gifId,
              idempotencyKey: createSocialComposerAttemptKey('chat-gif'),
            };
      selectionAttemptRef.current = attempt;
      setSelectionPending(true);
      setError(null);
      try {
        await onSelect({ provider: 'giphy', id: gifId }, attempt.idempotencyKey);
        registerGiphySent(gif);
        selectionAttemptRef.current = null;
        handleOpenChange(false);
      } catch {
        setError('GIF not sent. Try again.');
      } finally {
        setSelectionPending(false);
      }
    },
    [handleOpenChange, onSelect, selectionPending]
  );

  if (!client || !fetchGifs) return null;

  function handleSearch(): void {
    requestVersionRef.current += 1;
    setLoadingMore(false);
    setError(null);
    setSearchTerm(searchDraft.trim().slice(0, 50));
  }

  function handleClearSearch(): void {
    requestVersionRef.current += 1;
    setLoadingMore(false);
    setSearchDraft('');
    setSearchTerm('');
    setError(null);
    searchRef.current?.focus();
  }

  function handleSearchKeyDown(event: ReactKeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Escape' && (searchDraft.length > 0 || searchTerm.length > 0)) {
      event.preventDefault();
      event.stopPropagation();
      handleClearSearch();
      return;
    }
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    handleSearch();
  }

  return (
    <div ref={rootRef} className="relative">
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger
          type="button"
          data-giphy-trigger
          disabled={disabled}
          aria-label="Add a GIF"
          className={
            compact
              ? `inline-flex size-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:bg-accent ${focusOutline} disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground`
              : buttonStyles()
          }
        >
          {compact ? (
            <span className="rounded-[0.3125rem] border-[1.5px] border-current px-1 font-display text-[0.6875rem] font-extrabold leading-4">
              GIF
            </span>
          ) : (
            <>
              <ImagePlus className="size-5" aria-hidden="true" />
              GIF
            </>
          )}
        </PopoverTrigger>
        <PopoverContent
          align="start"
          side="top"
          aria-label="Choose a GIF"
          aria-busy={selectionPending}
          className="w-[min(24rem,calc(100vw-2rem))] min-w-0 bg-card p-3 text-foreground"
        >
          <div className="flex items-center gap-2" role="search">
            <label htmlFor={searchId} className="sr-only">
              Search GIPHY
            </label>
            <input
              ref={searchRef}
              id={searchId}
              type="search"
              enterKeyHint="search"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              onKeyDown={handleSearchKeyDown}
              maxLength={50}
              placeholder="Search GIPHY"
              className={cn(fieldStyles(), 'min-w-0 flex-1')}
            />
            <button
              type="button"
              aria-label="Search GIFs"
              onClick={handleSearch}
              className={cn(buttonStyles({ variant: 'primary' }), 'size-11 shrink-0 px-0')}
            >
              <Search className="size-5" aria-hidden="true" />
            </button>
            {searchDraft || searchTerm ? (
              <button
                type="button"
                aria-label="Clear GIF search"
                onClick={handleClearSearch}
                className={cn(buttonStyles(), 'size-11 shrink-0 px-0')}
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <p className="mt-2 text-xs font-medium text-muted-foreground">
            {searchTerm ? `Results for “${searchTerm}”` : 'Trending GIFs'}
          </p>

          <div className="mt-2 max-h-80 min-h-48 overflow-y-auto bg-accent">
            {loading ? (
              <p role="status" className="py-16 text-center text-sm text-muted-foreground">
                Loading GIFs…
              </p>
            ) : initialGifs.length === 0 ? (
              <p
                role={error ? 'alert' : undefined}
                className="px-4 py-16 text-center text-sm text-muted-foreground"
              >
                {error ?? 'No GIFs found'}
              </p>
            ) : (
              // The tiles sit 6px apart inside a scroller, so a focus ring 7px out would be cut off
              // and cover the next GIF: it is drawn inside the tile instead (Apple, Collections). The
              // 8px edge leaves the Load more button's ring whole.
              <div className="grid grid-cols-2 gap-1.5 p-2 sm:grid-cols-3">
                {initialGifs.map((gif) => {
                  const preview = getGifPreview(gif, reducedMotion);
                  if (!preview) return null;

                  const label = gif.title?.trim() || 'GIF';
                  return (
                    <button
                      key={String(gif.id)}
                      type="button"
                      disabled={selectionPending}
                      aria-label={`Choose ${label}`}
                      onClick={() => void selectGif(gif)}
                      className={`group relative min-h-24 overflow-hidden rounded-cut bg-card text-foreground ${focusInset} disabled:cursor-wait disabled:opacity-60`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- Dynamic GIPHY CDN previews must load directly without Next image re-encoding. */}
                      <img
                        src={preview.url}
                        alt=""
                        width={preview.width}
                        height={preview.height}
                        loading="lazy"
                        decoding="async"
                        className="h-full min-h-24 w-full object-cover motion-safe:transition-transform motion-safe:group-hover:scale-[1.02]"
                      />
                    </button>
                  );
                })}
                {hasMore ? (
                  <button
                    type="button"
                    disabled={loadingMore || selectionPending}
                    onClick={() => void loadMore()}
                    className={buttonStyles({ className: 'col-span-full' })}
                  >
                    {loadingMore ? 'Loading more GIFs…' : 'Load more GIFs'}
                  </button>
                ) : null}
              </div>
            )}
          </div>

          {error && initialGifs.length > 0 ? (
            <p role="alert" className="mt-2 text-sm font-medium text-destructive-text">
              {error}
            </p>
          ) : null}

          <a
            href="https://giphy.com/"
            target="_blank"
            rel="noopener noreferrer"
            className={`mt-3 block rounded-cut text-right text-xs font-bold tracking-wide text-foreground underline-offset-4 hover:text-brand-bar hover:underline ${focusOutline}`}
          >
            Powered by GIPHY
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </PopoverContent>
      </Popover>
    </div>
  );
}
