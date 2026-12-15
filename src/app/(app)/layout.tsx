import type { Metadata } from 'next';
import type { ReactElement, ReactNode } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { AuthProvider } from '@/contexts/AuthContext';
import LeagueSocialAppProvider from '@/components/league/social/LeagueSocialAppProvider';
import AppLayout from '@/components/navigation/AppLayout';
import PerformanceMonitor from '@/components/PerformanceMonitor';
import { PageErrorBoundary } from '@/components/ui/ErrorBoundary';
import MotionPreferenceProvider from '@/providers/MotionPreferenceProvider';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { canUseBasketball } from '@/server/basketball/basketballAccess';

export const metadata: Metadata = {
  title: {
    default: 'Statly',
    template: '%s | Statly',
  },
};

export default async function AppRouteLayout({
  children,
}: {
  readonly children: ReactNode;
}): Promise<ReactElement> {
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) {
    const requestPath = (await headers()).get('x-statly-request-path');
    const isPublicAppPage =
      requestPath === '/help' ||
      requestPath === '/leagues/join' ||
      Boolean(requestPath?.startsWith('/leagues/join?')) ||
      requestPath === '/drafts/practice' ||
      Boolean(requestPath?.startsWith('/drafts/practice?'));
    if (!isPublicAppPage) {
      const safeRequestPath =
        requestPath?.startsWith('/') && !requestPath.startsWith('//') ? requestPath : '/';
      redirect(`/login?next=${encodeURIComponent(safeRequestPath)}`);
    }
  }

  return (
    <PageErrorBoundary name="AppRouteLayout">
      <MotionPreferenceProvider>
        <PerformanceMonitor />
        <AuthProvider initialUserId={userId}>
          <LeagueSocialAppProvider>
            <AppLayout showBasketball={userId ? canUseBasketball(userId) : false}>
              {children}
            </AppLayout>
          </LeagueSocialAppProvider>
        </AuthProvider>
      </MotionPreferenceProvider>
    </PageErrorBoundary>
  );
}
