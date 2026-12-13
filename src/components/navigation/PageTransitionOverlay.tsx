'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';

import { SherrinMark } from '@/components/brand/StatlyWordmark';

import './pageTransitionOverlay.css';

/** Only trigger the full-screen cobalt wave + Sherrin on longer loads so fast and typical (~450ms) routes stay uninterrupted. */
export const SHOW_AFTER_MS = 650;
/** Duration of the curved cobalt SVG wave sweep in or out. */
export const WAVE_DURATION_MS = 280;
/** Safety timeout so a dropped connection never leaves the overlay stuck on screen. */
export const GIVE_UP_AFTER_MS = 15_000;

const FLAT_COVER_PATH = 'M 0 0 L 100 0 L 100 100 L 0 100 Z';
const FLAT_HIDDEN_PATH = 'M 0 100 Q 50 100 100 100 L 100 100 L 0 100 Z';

type Phase = 'idle' | 'entering' | 'holding' | 'exiting';

/**
 * Returns the destination pathname when a click opens another route on this site, or `null` for
 * same-pathname links (query-only filters, hash jumps), external links, downloads, API routes, or
 * modified clicks.
 */
export function destinationPathnameByClick(event: MouseEvent): string | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return null;
  }
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (!(link instanceof HTMLAnchorElement)) return null;
  if ((link.target && link.target !== '_self') || link.hasAttribute('download')) return null;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin || url.pathname.startsWith('/api/')) return null;
  if (url.pathname === window.location.pathname) return null;
  return url.pathname;
}

/** Contextual status copy announced by the overlay while the next route renders. */
export function loadingLabelForPathname(pathname: string): string {
  if (pathname === '/dashboard') return 'Loading your dashboard…';
  if (pathname.startsWith('/leagues')) return 'Loading league…';
  if (pathname.startsWith('/basketball')) return 'Loading basketball…';
  if (pathname.startsWith('/rankings')) return 'Loading rankings…';
  if (pathname.startsWith('/players')) return 'Loading players…';
  if (pathname.startsWith('/matches')) return 'Loading matches…';
  if (pathname.startsWith('/drafts') || pathname.startsWith('/draft')) return 'Loading draft…';
  if (pathname.startsWith('/afl/trades')) return 'Loading trades…';
  return 'Loading the page…';
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Quadratic Bézier SVG path for the cobalt wave sweeping up (`in`) or off the top (`out`). */
export function computeWavePath(direction: 'in' | 'out', rawProgress: number): string {
  const clamped = Math.max(0, Math.min(1, rawProgress));
  const t = easeInOutCubic(clamped);
  if (direction === 'in') {
    const edgeY = 100 * (1 - t);
    const ctrlY = Math.max(0, edgeY - Math.sin(clamped * Math.PI) * 30);
    return `M 0 ${edgeY.toFixed(2)} Q 50 ${ctrlY.toFixed(2)} 100 ${edgeY.toFixed(2)} L 100 100 L 0 100 Z`;
  }
  const edgeY = 100 * (1 - t);
  const ctrlY = Math.min(100, edgeY + Math.sin(clamped * Math.PI) * 26);
  return `M 0 0 L 100 0 L 100 ${edgeY.toFixed(2)} Q 50 ${ctrlY.toFixed(2)} 0 ${edgeY.toFixed(2)} Z`;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function Overlay() {
  const pathname = usePathname();
  const search = useSearchParams()?.toString() ?? '';
  const [phase, setPhase] = useState<Phase>('idle');
  const [label, setLabel] = useState('Loading the page…');
  const phaseRef = useRef<Phase>('idle');
  const pathRef = useRef<SVGPathElement | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const rafRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const syncPhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const clearScheduled = useCallback(() => {
    for (const timer of timersRef.current) clearTimeout(timer);
    timersRef.current = [];
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const hideImmediately = useCallback(() => {
    clearScheduled();
    if (pathRef.current) {
      pathRef.current.setAttribute('d', FLAT_HIDDEN_PATH);
    }
    syncPhase('idle');
  }, [clearScheduled, syncPhase]);

  const animateWave = useCallback((direction: 'in' | 'out', onComplete: () => void) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (prefersReducedMotion()) {
      if (pathRef.current) {
        pathRef.current.setAttribute('d', direction === 'in' ? FLAT_COVER_PATH : FLAT_HIDDEN_PATH);
      }
      onComplete();
      return;
    }

    const startTime = performance.now();
    const step = (now: number) => {
      if (!mountedRef.current) return;
      const progress = Math.min(1, (now - startTime) / WAVE_DURATION_MS);
      if (pathRef.current) {
        pathRef.current.setAttribute('d', computeWavePath(direction, progress));
      }
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
        onComplete();
      }
    };

    rafRef.current = requestAnimationFrame(step);
  }, []);

  const finishTransition = useCallback(() => {
    clearScheduled();
    const current = phaseRef.current;
    if (current === 'idle') return;
    if (prefersReducedMotion()) {
      hideImmediately();
      return;
    }
    syncPhase('exiting');
    animateWave('out', () => {
      if (!mountedRef.current) return;
      syncPhase('idle');
    });
  }, [animateWave, clearScheduled, hideImmediately, syncPhase]);

  useEffect(() => {
    mountedRef.current = true;
    const handleClick = (event: MouseEvent) => {
      const targetPathname = destinationPathnameByClick(event);
      if (targetPathname === null) return;

      clearScheduled();
      setLabel(loadingLabelForPathname(targetPathname));

      const showTimer = setTimeout(() => {
        if (!mountedRef.current) return;
        if (prefersReducedMotion()) {
          syncPhase('holding');
          return;
        }
        syncPhase('entering');
        // Wait one frame for the SVG path element to mount before starting the morph.
        rafRef.current = requestAnimationFrame(() => {
          animateWave('in', () => {
            if (!mountedRef.current) return;
            syncPhase('holding');
          });
        });
      }, SHOW_AFTER_MS);

      const giveUpTimer = setTimeout(() => {
        if (!mountedRef.current) return;
        finishTransition();
      }, GIVE_UP_AFTER_MS);

      timersRef.current = [showTimer, giveUpTimer];
    };

    // Capture phase runs before next/link prevents default on the click.
    document.addEventListener('click', handleClick, true);
    window.addEventListener('popstate', hideImmediately);
    window.addEventListener('pageshow', hideImmediately);

    return () => {
      mountedRef.current = false;
      document.removeEventListener('click', handleClick, true);
      window.removeEventListener('popstate', hideImmediately);
      window.removeEventListener('pageshow', hideImmediately);
      clearScheduled();
    };
  }, [animateWave, clearScheduled, finishTransition, hideImmediately, syncPhase]);

  // The new route has landed: cancel any pending smart-guard timer or sweep the wave out.
  useEffect(() => {
    finishTransition();
  }, [pathname, search, finishTransition]);

  if (phase === 'idle') return null;

  const showEmblem = phase === 'holding';
  // Keep the full cover path on both holding and exiting so React never flashes the hidden path
  // for a frame when transitioning from holding into the exit sweep.
  const initialPath = phase === 'entering' ? FLAT_HIDDEN_PATH : FLAT_COVER_PATH;

  return (
    <div
      data-page-transition-overlay
      data-phase={phase}
      className="ground-cobalt page-transition-overlay print:hidden"
    >
      <svg
        className="page-transition-wave"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <path ref={pathRef} className="page-transition-wave-path" d={initialPath} />
      </svg>
      <div
        role="status"
        aria-live="polite"
        data-visible={showEmblem ? 'true' : 'false'}
        className="page-transition-centre"
      >
        <div className="page-transition-emblem">
          <svg
            viewBox="0 0 160 112"
            aria-hidden="true"
            focusable="false"
            className="page-transition-rays"
          >
            <line x1="22" y1="26" x2="11" y2="18" />
            <line x1="80" y1="12" x2="80" y2="2" />
            <line x1="138" y1="26" x2="149" y2="18" />
            <line x1="142" y1="78" x2="152" y2="85" />
            <line x1="18" y1="78" x2="8" y2="85" />
          </svg>
          <SherrinMark accentLaces className="page-transition-ball" />
        </div>
        <span className="page-transition-label">{label}</span>
      </div>
    </div>
  );
}

/**
 * Full-viewport cobalt SVG wave transition with Statly's hand-drawn Sherrin centred on cobalt.
 * Activates only on longer loads (≥650ms) so fast and typical route changes stay on Statly's
 * lightweight progress bar and skeletons, and public SSR pages never hide behind a loader (#1598).
 */
export function PageTransitionOverlay() {
  return (
    <Suspense fallback={null}>
      <Overlay />
    </Suspense>
  );
}
