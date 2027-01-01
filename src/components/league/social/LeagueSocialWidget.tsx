'use client';

import { MessageCircle, WifiOff, X } from 'lucide-react';
import { useCallback, type CSSProperties } from 'react';
import dynamic from 'next/dynamic';
import { createPortal } from 'react-dom';
import { usePathname, useSearchParams } from 'next/navigation';

import { buttonStyles } from '@/components/ui/controlStyles';
import { useIsPhone } from '@/hooks/useIsPhone';
import { useVisualViewport } from '@/hooks/useVisualViewport';
import { cn } from '@/lib/utils';
import type { SocialMessage } from '@/types/social';

import { activityDiscussionContext, useLeagueSocialWidget } from './LeagueSocialWidgetProvider';
import { useSocialWidgetModal } from './useSocialWidgetModal';
import { UNREAD_POLL_INTERVAL_MS, useSocialWidgetUnread } from './useSocialWidgetUnread';

export { UNREAD_POLL_INTERVAL_MS };

function LeagueSocialShellLoading(): React.JSX.Element {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-full min-h-0 flex-1 items-center justify-center gap-2 bg-card px-4 text-sm text-muted-foreground"
    >
      <MessageCircle
        className="size-5 animate-pulse motion-reduce:animate-none"
        aria-hidden="true"
      />
      <span>Loading league chat…</span>
    </div>
  );
}

const LeagueSocialShell = dynamic(() => import('./LeagueSocialShell'), {
  ssr: false,
  loading: LeagueSocialShellLoading,
});

export function getDraftIdFromPathname(pathname: string | null): string | null {
  const match = pathname?.match(/^\/drafts\/([^/]+)\/?$/);
  if (!match || ['create', 'history', 'settings'].includes(match[1])) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

function formatUnread(unread: number): string {
  return unread > 99 ? '99+' : String(unread);
}

export default function LeagueSocialWidget({
  currentUserId,
}: {
  currentUserId: string;
}): React.JSX.Element | null {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const {
    leagueId,
    leagueName,
    mode,
    hasOpened,
    composerContext,
    requestedCoach,
    clearRequestedCoach,
    launcherSlot,
    open,
    minimize,
    clearComposerContext,
  } = useLeagueSocialWidget();

  const isPhone = useIsPhone();
  const isOpen = mode === 'open';
  const visualViewport = useVisualViewport(isOpen);
  const socialPageView = searchParams?.get('view');
  // The full chat page replaces the pop-up; the Posts and Activity pages keep it.
  const isDedicatedSocialPage =
    /^\/leagues\/[^/]+\/social(?:\/|$)/.test(pathname ?? '') &&
    socialPageView !== 'board' &&
    socialPageView !== 'activity';
  const draftId = getDraftIdFromPathname(pathname);

  const discussActivity = useCallback(
    (activity: SocialMessage) => {
      open({ view: 'chat', context: activityDiscussionContext(activity) });
    },
    [open]
  );

  const { hasAccess, totalUnread, displayLeagueName, connectionNotice, refreshUnread } =
    useSocialWidgetUnread({ leagueId, leagueName, currentUserId });

  const { isMobileModal, panelRef, launcherRef, minimizeButtonRef, handleMinimize } =
    useSocialWidgetModal({ isOpen, minimize, refreshUnread });

  // The league comes from a cookie away from its pages, so it can be one the coach has left.
  if (!leagueId || !hasAccess || isDedicatedSocialPage) return null;

  // On a phone the button would cover the page and the league's tab bar, so it sits in the header.
  const headerSlot = isPhone ? launcherSlot : null;
  const launcher = isOpen ? null : (
    <button
      ref={launcherRef}
      type="button"
      onClick={() => open()}
      aria-label={totalUnread > 0 ? `Open league chat, ${totalUnread} unread` : 'Open league chat'}
      aria-expanded="false"
      title={totalUnread > 0 ? `Open league chat (${totalUnread} unread)` : 'Open league chat'}
      className={
        headerSlot
          ? buttonStyles({ variant: 'ghost', className: 'relative size-11 px-0' })
          : cn(
              buttonStyles({ variant: 'primary' }),
              'fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom)+var(--page-bar))] right-[calc(1.5rem+env(safe-area-inset-right))] z-40 size-14 rounded-cut-float px-0 shadow-hard print:hidden'
            )
      }
    >
      <MessageCircle className={headerSlot ? 'size-5' : 'size-7'} aria-hidden="true" />
      {totalUnread > 0 ? (
        <span
          className={cn(
            'absolute inline-flex min-h-5 min-w-5 items-center justify-center bg-product-accent text-xs font-bold text-product-accent-foreground',
            headerSlot
              ? 'right-0.5 top-0.5 rounded-sm px-1'
              : '-right-1 -top-1 px-1.5 ring-2 ring-card'
          )}
        >
          <span className="sr-only">{totalUnread} unread</span>
          <span aria-hidden="true">{formatUnread(totalUnread)}</span>
        </span>
      ) : null}
    </button>
  );

  return (
    <>
      {headerSlot ? createPortal(launcher, headerSlot) : launcher}

      {hasOpened ? (
        <aside
          ref={panelRef}
          role={isMobileModal ? 'dialog' : undefined}
          aria-modal={isMobileModal ? 'true' : undefined}
          aria-label="League chat"
          aria-hidden={!isOpen}
          inert={!isOpen}
          style={
            visualViewport.height !== null
              ? ({
                  '--vv-height': `${visualViewport.height}px`,
                  '--vv-top': `${visualViewport.offsetTop}px`,
                } as CSSProperties)
              : undefined
          }
          className={`fixed inset-0 max-sm:top-[var(--vv-top,0px)] max-sm:h-[var(--vv-height,100dvh)] z-[45] max-md:z-[60] flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden border-0 bg-card text-foreground sm:shadow-hard transition-[translate,scale,opacity] duration-200 motion-reduce:transition-none sm:inset-auto sm:bottom-[calc(1.5rem+var(--phone-tab-bar)+var(--page-bar))] sm:right-6 sm:origin-bottom-right sm:h-[clamp(36.25rem,76dvh,45rem)] sm:max-h-[calc(100dvh-3rem-var(--phone-tab-bar)-var(--page-bar))] sm:w-[clamp(26.25rem,32vw,30rem)] sm:max-w-[calc(100vw-3rem)] sm:rounded-cut-float sm:border sm:border-border print:hidden ${
            isOpen
              ? 'translate-y-0 opacity-100 sm:scale-100'
              : 'pointer-events-none translate-y-full opacity-0 sm:translate-y-4 sm:scale-95'
          }`}
        >
          <div className="flex min-h-14 shrink-0 items-center gap-3 pl-4 pr-2 pt-[env(safe-area-inset-top)]">
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
                <h2 className="heading-card truncate text-foreground">
                  {displayLeagueName ?? 'League chat'}
                </h2>
                {connectionNotice !== 'hidden' ? (
                  <span
                    role="status"
                    className="inline-flex shrink-0 items-center gap-1 font-medium"
                  >
                    <span aria-hidden="true">·</span>
                    <WifiOff className="size-3.5" aria-hidden="true" />
                    {connectionNotice === 'offline' ? 'Offline' : 'Reconnecting…'}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                ref={minimizeButtonRef}
                type="button"
                onClick={handleMinimize}
                className={cn(buttonStyles({ variant: 'ghost', size: 'md' }), 'size-11 px-0')}
                aria-label="Close league chat"
                title="Close"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <LeagueSocialShell
            key={leagueId}
            leagueId={leagueId}
            currentUserId={currentUserId}
            view="chat"
            showHeader={false}
            compact
            visible={isOpen}
            composerLabel={`Message the members of ${displayLeagueName ?? 'this league'}`}
            composerSurface={draftId ? { type: 'draft-chat', draftId } : { type: 'league-chat' }}
            composerContext={composerContext}
            onClearComposerContext={clearComposerContext}
            onDiscussActivity={discussActivity}
            requestedCoach={requestedCoach}
            onCoachRequested={clearRequestedCoach}
            title={displayLeagueName ? `${displayLeagueName} chat` : 'League chat'}
            className="h-full !min-h-0 flex-1 rounded-none border-0 shadow-none"
          />
        </aside>
      ) : null}
    </>
  );
}
