'use client';

import dynamic from 'next/dynamic';
import { Fragment, Suspense, type ReactNode } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { SocketProvider } from '@/providers/SocketProvider';

import { LeagueSocialWidgetProvider } from './LeagueSocialWidgetProvider';

const LeagueSocialWidget = dynamic(() => import('./LeagueSocialWidget'), { ssr: false });

export default function LeagueSocialAppProvider({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element {
  const { user, loading, initialUserId } = useAuth();
  // While sign-in loads, the person is the one the server rendered the page for. Loading must not
  // rebuild the page, or a form opened in the first moment closes itself and loses what was in it.
  // Signing out or switching account must, or the last person's messages stay on screen.
  const viewer = user?.uid ?? (loading ? initialUserId : null) ?? 'signed-out';

  return (
    <LeagueSocialWidgetProvider>
      <SocketProvider uid={user?.uid ?? null}>
        <Fragment key={viewer}>{children}</Fragment>
        {user ? (
          // The pop-up reads the query string, which needs a Suspense boundary in Next.js.
          <Suspense fallback={null}>
            <LeagueSocialWidget key={user.uid} currentUserId={user.uid} />
          </Suspense>
        ) : null}
      </SocketProvider>
    </LeagueSocialWidgetProvider>
  );
}
