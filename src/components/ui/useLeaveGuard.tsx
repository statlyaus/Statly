'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, type ReactNode } from 'react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';

/** The parts of the browser's Navigation API used here; TypeScript's DOM types do not have it yet. */
interface TraverseEvent extends Event {
  readonly navigationType: 'push' | 'replace' | 'reload' | 'traverse';
  readonly destination: {
    readonly key: string;
    readonly url: string;
    readonly sameDocument: boolean;
  };
}
interface NavigationApi extends EventTarget {
  traverseTo(key: string): {
    readonly committed: Promise<unknown>;
    readonly finished: Promise<unknown>;
  };
}

/** Safari, and every browser on an iPhone. Desktop Chrome also says AppleWebKit, but names itself. */
const isWebKit = () =>
  navigator.userAgent.includes('AppleWebKit') && !navigator.userAgent.includes('Chrome/');

type Leave = (action: () => void) => Promise<void>;

/** The guard of the page with unsaved work, for controls outside that page. */
let heldBy: Leave | null = null;

/** Leaves the page from a control that is not a link, asking first when the page has unsaved work. */
export function leavePage(action: () => void): void {
  if (heldBy) void heldBy(action);
  else action();
}

interface LeaveGuardOptions {
  /** Whether anything is unsaved. */
  readonly active: boolean;
  /** What would be lost, as a sentence. */
  readonly description: string;
  readonly cancelLabel: string;
}

/**
 * Asks before unsaved work is lost: the browser's own prompt on a reload or an outside link, and a
 * dialog on any link or Back press inside the app, which `beforeunload` never sees. Anything that
 * leaves without a link goes through `leave`, or `leavePage` from outside the page. A browser without
 * the Navigation API cannot hold Back, so there it still leaves at once.
 */
export function useLeaveGuard({ active, description, cancelLabel }: LeaveGuardOptions): {
  readonly leave: Leave;
  readonly go: (href: string) => Promise<void>;
  readonly dialog: ReactNode;
} {
  const router = useRouter();
  const { confirm, dismiss, dialog } = useConfirmDialog();
  const goingBack = useRef(false);

  const leave = useCallback(
    async (action: () => void) => {
      const agreed =
        !active ||
        (await confirm({
          title: 'Leave without saving?',
          description,
          confirmLabel: 'Leave without saving',
          cancelLabel,
          tone: 'danger',
        }));
      if (agreed) action();
    },
    [active, cancelLabel, confirm, description]
  );
  const go = useCallback((href: string) => leave(() => router.push(href)), [leave, router]);

  useEffect(() => {
    if (!active) {
      // The browser holds only one Back press per click, so a second one can leave with the question
      // still up. Nothing is left to ask about once the work is gone.
      dismiss();
      return;
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    // Capture runs before the link's own handler, so it covers every link on the page.
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      if ((link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin) return;
      const { pathname, search } = window.location;
      if (url.pathname === pathname && url.search === search) return;
      event.preventDefault();
      event.stopPropagation();
      void go(`${url.pathname}${url.search}${url.hash}`);
    };
    const onNavigate = (event: Event) => {
      const { navigationType, destination } = event as TraverseEvent;
      // A page outside the app loads afresh, so `beforeunload` asks about that one.
      if (navigationType !== 'traverse' || !event.cancelable || !destination.sameDocument) return;
      if (goingBack.current) return;
      const url = new URL(destination.url);
      const { pathname, search } = window.location;
      if (url.pathname === pathname && url.search === search) return;
      event.preventDefault();
      if (isWebKit()) {
        // WebKit moves its place in the history even when the move is held, so the next Back would
        // skip a page. Adding this page again after that place puts the history right. It waits for
        // the answer, because Safari's Back button skips pages added long after the last click.
        const held = window.location.href;
        let left = false;
        const putBack = () => window.history.pushState(window.history.state, '', held);
        void leave(() => {
          left = true;
          putBack();
          // The page the coach asked for is now the one before this, whichever way they were going.
          goingBack.current = true;
          window.addEventListener('popstate', () => (goingBack.current = false), { once: true });
          window.history.back();
        }).then(() => {
          if (!left && window.location.href === held) putBack();
        });
        return;
      }
      void leave(() => {
        goingBack.current = true;
        const back = navigation?.traverseTo(destination.key);
        // Both reject if the coach goes somewhere else first. Either way the next Back is asked about.
        void back?.committed.catch(() => {});
        void back?.finished
          .catch(() => {})
          .finally(() => {
            goingBack.current = false;
          });
      });
    };
    const { navigation } = window as Window & { navigation?: NavigationApi };
    heldBy = leave;
    navigation?.addEventListener('navigate', onNavigate);
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      if (heldBy === leave) heldBy = null;
      navigation?.removeEventListener('navigate', onNavigate);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [active, dismiss, go, leave]);

  return { leave, go, dialog };
}
