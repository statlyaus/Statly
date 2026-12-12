'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import './navigationProgress.css';

/** A page that lands within this long needs no sign (Apple HIG, "Loading"). */
const SHOW_AFTER_MS = 150;
/** A page that never lands (a dropped connection) must not leave the bar moving forever. */
const GIVE_UP_AFTER_MS = 15_000;

/** The address a click on this element would open in place, if it is another page of this site. */
function pageOpenedBy(event: MouseEvent): string | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return null;
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (!(link instanceof HTMLAnchorElement)) return null;
  if ((link.target && link.target !== '_self') || link.hasAttribute('download')) return null;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin || url.pathname.startsWith('/api/')) return null;
  const page = url.pathname + url.search;
  return page === window.location.pathname + window.location.search ? null : page;
}

function Bar() {
  const pathname = usePathname();
  // Null outside the App Router (the Pages Router types); this shell only renders inside it.
  const search = useSearchParams()?.toString() ?? '';
  const [shown, setShown] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const stop = () => {
    for (const timer of timers.current) clearTimeout(timer);
    timers.current = [];
    setShown(false);
  };

  useEffect(() => {
    const start = (event: MouseEvent) => {
      if (pageOpenedBy(event) === null) return;
      stop();
      timers.current = [
        setTimeout(() => setShown(true), SHOW_AFTER_MS),
        setTimeout(stop, GIVE_UP_AFTER_MS),
      ];
    };
    // Capture, because next/link cancels the click's default before it bubbles.
    document.addEventListener('click', start, true);
    // Back, Forward or a page restored from the back-forward cache ends the wait without a click.
    window.addEventListener('popstate', stop);
    window.addEventListener('pageshow', stop);
    return () => {
      document.removeEventListener('click', start, true);
      window.removeEventListener('popstate', stop);
      window.removeEventListener('pageshow', stop);
      for (const timer of timers.current) clearTimeout(timer);
    };
  }, []);

  // The new page has landed.
  useEffect(stop, [pathname, search]);

  // Visual only: the router announces the new page's title to screen readers when it lands.
  return shown ? (
    <div data-navigation-progress aria-hidden="true" className="nav-progress" />
  ) : null;
}

/**
 * A thin sun bar along the bottom of the public header while the next page is on the way. The public
 * pages have no loading screen (#1598: it hid them from anyone without scripts), so without this a
 * tap on a link changed nothing for up to a second. Scripts only: without them the browser's own
 * page load shows progress.
 */
export function NavigationProgress() {
  // useSearchParams needs a Suspense boundary on a page rendered ahead of time.
  return (
    <Suspense fallback={null}>
      <Bar />
    </Suspense>
  );
}
