'use client';

import { Share } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { buttonStyles, type ButtonStyleProps } from '@/components/ui/controlStyles';
import { copyText } from '@/lib/copyText';
import { cn } from '@/lib/utils';

export interface ShareButtonProps {
  /** What is shared, as the share sheet titles it. The page's title when left out. */
  title?: string;
  /**
   * A plain-text version of the content, so a message or note gets more than a bare link. The
   * page's meta description when left out.
   */
  text?: string;
  /**
   * A site path (`/afl/trades/123`) or a full URL; a path is resolved against this site. The page's
   * own address, filters included, when left out.
   */
  url?: string;
  /** The button's words. "Share" unless the place calls for something plainer. */
  label?: string;
  variant?: ButtonStyleProps['variant'];
  size?: ButtonStyleProps['size'];
  className?: string;
}

const MANUAL_COPY = 'Copy failed. Select the link and copy it.';

type Outcome = { kind: 'idle' } | { kind: 'copied' } | { kind: 'manual'; url: string };

/**
 * The one Share control (Apple HIG, Collaboration and sharing: a Share button in a convenient
 * place that opens the system share sheet). It opens the browser's share sheet where there is one,
 * and copies the link where there is not, so every device gets one button that does the expected
 * thing. If copying fails too, the link appears selected for copying by hand.
 */
export function ShareButton({
  title,
  text,
  url,
  label = 'Share',
  variant = 'outline',
  size = 'md',
  className,
}: ShareButtonProps) {
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });
  const sharingRef = useRef(false);
  const manualRef = useRef<HTMLParagraphElement>(null);
  const manualId = useId();

  useEffect(() => {
    if (outcome.kind !== 'manual') return;
    const link = manualRef.current;
    if (!link) return;
    link.focus();
    window.getSelection()?.selectAllChildren(link);
  }, [outcome]);

  useEffect(() => {
    if (outcome.kind !== 'copied') return;
    const timer = window.setTimeout(() => setOutcome({ kind: 'idle' }), 4000);
    return () => window.clearTimeout(timer);
  }, [outcome]);

  async function share() {
    if (sharingRef.current) return;
    // Read at the click, so a page that changes its address or title as it is used shares what is
    // on screen.
    const absolute = new URL(url ?? window.location.href, window.location.origin).toString();
    const body = text ?? pageDescription();
    const data: ShareData = {
      title: title ?? document.title,
      url: absolute,
      ...(body ? { text: body } : {}),
    };
    if (typeof navigator.share === 'function') {
      sharingRef.current = true;
      try {
        await navigator.share(data);
        return;
      } catch (error) {
        // Closing the sheet or tapping Share while it is already open is not a failure.
        if (
          error instanceof DOMException &&
          (error.name === 'AbortError' || error.name === 'InvalidStateError')
        ) {
          return;
        }
        // Anything else (a denied permission): copy the link instead.
      } finally {
        sharingRef.current = false;
      }
    }
    const copied = await copyText(absolute);
    setOutcome(copied ? { kind: 'copied' } : { kind: 'manual', url: absolute });
  }

  return (
    <div className={cn('flex flex-col items-start gap-1 print:hidden', className)}>
      <button
        type="button"
        onClick={() => void share()}
        className={buttonStyles({ variant, size, className: 'shrink-0' })}
      >
        <Share aria-hidden="true" className="size-4" />
        {outcome.kind === 'copied' ? 'Link copied' : label}
      </button>
      {/* Mounted from the start so screen readers announce the copy when it happens. */}
      <p aria-live="polite" className="sr-only">
        {outcome.kind === 'copied' ? 'Link copied' : outcome.kind === 'manual' ? MANUAL_COPY : ''}
      </p>
      {outcome.kind === 'manual' ? (
        <div className="w-full min-w-64">
          <p id={manualId} className="text-sm text-destructive-text">
            {MANUAL_COPY}
          </p>
          {/* The link is text to copy, not a field to edit (Apple's Labels guidance). */}
          <p
            ref={manualRef}
            tabIndex={-1}
            aria-describedby={manualId}
            className="mt-1 select-all break-all rounded-md bg-muted px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-product-ring"
          >
            {outcome.url}
          </p>
        </div>
      ) : null}
    </div>
  );
}

function pageDescription(): string | undefined {
  return document.querySelector<HTMLMetaElement>('meta[name="description"]')?.content || undefined;
}
