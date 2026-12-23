'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, type ReactNode } from 'react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';

/**
 * Asks before unsaved tips are lost: the browser's own prompt on a reload or an outside link, and a
 * dialog on any link inside the app, which `beforeunload` never sees. The browser's Back button
 * inside the app cannot be held, so it is not covered.
 */
export function useUnsavedTipsGuard(unsaved: number): {
  readonly go: (href: string) => Promise<void>;
  readonly dialog: ReactNode;
} {
  const router = useRouter();
  const { confirm, dialog } = useConfirmDialog();

  const go = useCallback(
    async (href: string) => {
      const leave =
        unsaved === 0 ||
        (await confirm({
          title: 'Leave without saving?',
          description: `${unsaved === 1 ? 'One tip is' : `${unsaved} tips are`} not saved yet and will be lost.`,
          confirmLabel: 'Leave without saving',
          cancelLabel: 'Keep tipping',
          tone: 'danger',
        }));
      if (leave) router.push(href);
    },
    [confirm, router, unsaved]
  );

  useEffect(() => {
    if (unsaved === 0) return;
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
  }, [go, unsaved]);

  return { go, dialog };
}
