'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, type ReactNode } from 'react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';

interface LeaveGuardOptions {
  /** Whether anything is unsaved. */
  readonly active: boolean;
  /** What would be lost, as a sentence. */
  readonly description: string;
  readonly cancelLabel: string;
}

/**
 * Asks before unsaved work is lost: the browser's own prompt on a reload or an outside link, and a
 * dialog on any link inside the app, which `beforeunload` never sees. Anything that leaves without a
 * link, such as a tab button, goes through `leave`. The browser's Back button inside the app cannot
 * be held, so it is not covered.
 */
export function useLeaveGuard({ active, description, cancelLabel }: LeaveGuardOptions): {
  readonly leave: (action: () => void) => Promise<void>;
  readonly go: (href: string) => Promise<void>;
  readonly dialog: ReactNode;
} {
  const router = useRouter();
  const { confirm, dialog } = useConfirmDialog();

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
    if (!active) return;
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
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [active, go]);

  return { leave, go, dialog };
}
