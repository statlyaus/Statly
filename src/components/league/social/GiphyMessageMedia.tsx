'use client';

import { Expand, Pause, Play, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { usePrefersReducedMotion } from '@/lib/motionPreference';
import type { SocialGif } from '@/types/social';

import { getGiphyClient, type GiphyGif } from './giphyClient';

interface GiphyMessageMediaProps {
  gif: SocialGif;
}

function getGifImage(
  gif: GiphyGif,
  preferStill: boolean
): { url: string; width: number; height: number; hasStill: boolean } | null {
  const still =
    gif.images.downsized_still ?? gif.images.original_still ?? gif.images.fixed_width_still;
  const animated = gif.images.downsized_medium ?? gif.images.original;
  const image = preferStill ? (still ?? animated) : (animated ?? still);
  if (!image?.url) return null;

  return {
    url: image.url,
    width: Number(image.width) || 480,
    height: Number(image.height) || 360,
    hasStill: Boolean(still?.url),
  };
}

export default function GiphyMessageMedia({ gif }: GiphyMessageMediaProps): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const expandButtonRef = useRef<HTMLButtonElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [resolvedGif, setResolvedGif] = useState<GiphyGif | null>(null);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const giphyUrl = `https://giphy.com/gifs/${encodeURIComponent(gif.id)}`;

  useEffect(() => {
    const client = getGiphyClient();
    if (!client) {
      setFailed(true);
      return;
    }

    let cancelled = false;
    setResolvedGif(null);
    setFailed(false);
    void client
      .gif(gif.id)
      .then(({ data }) => {
        if (cancelled) return;
        if (getGifImage(data, false)) {
          setResolvedGif(data);
        } else {
          setFailed(true);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [gif.id]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (expanded && !dialog.open) {
      dialog.showModal();
    } else if (!expanded && dialog.open) {
      dialog.close();
    }
  }, [expanded]);

  const preferStill = reducedMotion && !playing;
  const resolvedImage = resolvedGif ? getGifImage(resolvedGif, preferStill) : null;
  const imageAlt = resolvedGif?.title?.trim() || 'GIF';

  return (
    <div className="mt-2 max-w-[22.5rem]">
      {resolvedGif && resolvedImage ? (
        <>
          {/* The whole GIF, scaled to fit: cropping it to a fixed box cut off the captions many GIFs
              carry along the bottom. */}
          <div className="ground-white relative bg-accent">
            {/* eslint-disable-next-line @next/next/no-img-element -- Dynamic GIPHY CDN GIFs must load directly without Next image re-encoding. */}
            <img
              src={resolvedImage.url}
              alt={imageAlt}
              width={resolvedImage.width}
              height={resolvedImage.height}
              loading="lazy"
              decoding="async"
              className="mx-auto block h-auto max-h-60 w-auto max-w-full"
            />
            <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
              {reducedMotion && resolvedImage.hasStill ? (
                <button
                  type="button"
                  onClick={() => setPlaying((current) => !current)}
                  className={buttonStyles({
                    size: 'sm',
                    className: 'ground-white',
                  })}
                  aria-label={playing ? 'Pause GIF' : 'Play GIF'}
                  aria-pressed={playing}
                >
                  {playing ? (
                    <Pause className="size-4" aria-hidden="true" />
                  ) : (
                    <Play className="size-4" aria-hidden="true" />
                  )}
                  {playing ? 'Pause' : 'Play'}
                </button>
              ) : null}
              <button
                ref={expandButtonRef}
                type="button"
                onClick={() => setExpanded(true)}
                className={buttonStyles({
                  size: 'sm',
                  className: 'ground-white',
                })}
                aria-label="Expand GIF"
              >
                <Expand className="size-4" aria-hidden="true" />
                Expand
              </button>
            </div>
          </div>
          <dialog
            ref={dialogRef}
            aria-labelledby={`giphy-preview-${gif.id}`}
            onCancel={() => setExpanded(false)}
            onClose={() => {
              setExpanded(false);
              expandButtonRef.current?.focus();
            }}
            className="ground-white m-auto max-h-[90dvh] w-[min(44rem,calc(100vw-2rem))] max-w-none rounded-cut-float border-[2.5px] border-foreground bg-card p-0 text-foreground shadow-hard backdrop:bg-overlay"
          >
            <div className="flex min-h-14 items-center justify-between gap-3 border-b border-border px-4">
              <h2 id={`giphy-preview-${gif.id}`} className="text-sm font-semibold">
                GIF preview
              </h2>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className={`inline-flex size-10 items-center justify-center rounded-cut text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground active:bg-accent ${focusOutline}`}
                aria-label="Close GIF preview"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="max-h-[calc(90dvh-3.5rem)] overflow-auto p-4">
              <div className="mx-auto max-w-2xl overflow-hidden bg-accent">
                {/* eslint-disable-next-line @next/next/no-img-element -- Dynamic GIPHY CDN GIFs must load directly without Next image re-encoding. */}
                <img
                  src={resolvedImage.url}
                  alt={imageAlt}
                  width={resolvedImage.width}
                  height={resolvedImage.height}
                  decoding="async"
                  className="h-auto w-full"
                />
              </div>
              <a
                href="https://giphy.com/"
                target="_blank"
                rel="noopener noreferrer"
                className={`mt-2 block rounded-cut text-right text-xs font-bold tracking-wide text-muted-foreground underline-offset-4 hover:text-foreground hover:underline ${focusOutline}`}
              >
                Powered by GIPHY
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </div>
          </dialog>
        </>
      ) : failed ? (
        <a
          href={giphyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonStyles({ className: 'ground-white' })}
        >
          View GIF on GIPHY
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        <div
          role="status"
          className="ground-white flex aspect-video items-center justify-center bg-accent text-sm text-muted-foreground"
        >
          Loading GIF…
        </div>
      )}
      {resolvedGif && resolvedImage ? (
        <a
          href="https://giphy.com/"
          target="_blank"
          rel="noopener noreferrer"
          className={`mt-1 block rounded-cut text-right text-[0.6875rem] font-bold tracking-wide text-muted-foreground underline-offset-4 hover:text-foreground hover:underline ${focusOutline}`}
        >
          Powered by GIPHY
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : null}
    </div>
  );
}
