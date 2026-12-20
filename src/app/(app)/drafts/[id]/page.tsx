'use client';

import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AlertTriangle, ArrowLeft, LockKeyhole } from 'lucide-react';

import { useAuth } from '@/contexts/AuthContext';
import { DraftProvider } from '@/contexts/DraftContext';
import UnifiedDraftRoom from '@/components/draft/UnifiedDraftRoom';
import { cn } from '@/lib/utils';
import { buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import DraftErrorBoundary from '@/components/ui/ErrorBoundary';
import { Spinner } from '@/components/ui/Spinner';
import AppLayout from '@/components/navigation/AppLayout';
import { withSafeNext } from '@/lib/safeRedirect';

function DraftAccessState({
  title,
  description,
  icon: Icon,
  actionHref = '/drafts',
  actionLabel = 'Draft center',
}: {
  title: string;
  description: string;
  icon: typeof AlertTriangle;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <AppLayout mode="shell">
      <div className="min-h-screen bg-muted px-4 py-10 text-foreground">
        <section className="mx-auto max-w-md rounded-[28px] border border-border bg-card p-6 text-center shadow-[0_22px_70px_-46px_rgba(23,34,48,0.35)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-brand-bar">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
          <Link
            href={actionHref}
            className={buttonStyles({ variant: 'primary', className: 'mt-5 w-full' })}
          >
            {actionLabel}
          </Link>
        </section>
      </div>
    </AppLayout>
  );
}

/**
 * The draft room fills the screen without the app bar (`isImmersiveAppPath`), so this bar keeps one
 * way out on screen in every state: loading, failed, finished, even crashed, since it sits outside
 * the room's error boundary (Apple HIG, "Going full screen"). It is Fantasy's red bar, and its
 * `data-product` gives the whole room Fantasy's colours (style guide, "Product colours").
 */
function DraftRoomBar() {
  return (
    // The marker sits on a wrapper: on the bar itself it would override the red ground's ring.
    <div data-product="fantasy" className="sticky top-0 z-40">
      <nav
        aria-label="Draft room"
        data-draft-room-bar
        className="ground-red flex min-h-[var(--draft-room-bar)] items-center border-b border-border px-4 py-1.5 sm:px-6 lg:px-8"
      >
        <Link href="/drafts" className={cn(buttonStyles(), 'hover:bg-brand-bar-hover')}>
          <ArrowLeft className="size-5" aria-hidden="true" />
          Back to drafts
        </Link>
      </nav>
    </div>
  );
}

export default function DraftPage() {
  const params = useParams();
  const { user, loading } = useAuth();

  if (!params?.id || Array.isArray(params.id)) {
    return (
      <DraftAccessState
        title="Draft room not found"
        description="The draft room could not be found. Return to the draft centre and choose an active room."
        icon={AlertTriangle}
      />
    );
  }

  const draftId = params.id;

  if (loading && !user) {
    return (
      <>
        <DraftRoomBar />
        <div className="flex min-h-[60vh] w-full items-center justify-center bg-muted px-4 py-10">
          <Spinner label="Loading draft room" />
        </div>
      </>
    );
  }

  // Redirect if not authenticated
  if (!user) {
    return (
      <DraftAccessState
        title="Authentication required"
        description="Sign in before entering a live draft room so picks, queues, and readiness stay attached to your team."
        icon={LockKeyhole}
        actionHref={withSafeNext('/login', `/drafts/${encodeURIComponent(draftId)}`)}
        actionLabel="Sign in"
      />
    );
  }

  return (
    <>
      <a
        href="#main-content"
        className={`sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-cut focus:border focus:border-border focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground ${focusOutline}`}
      >
        Skip to content
      </a>
      <DraftRoomBar />
      <DraftErrorBoundary>
        <DraftProvider draftId={draftId} userId={user.uid}>
          <UnifiedDraftRoom draftId={draftId} userId={user.uid} />
        </DraftProvider>
      </DraftErrorBoundary>
    </>
  );
}
