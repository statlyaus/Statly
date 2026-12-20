import type { Metadata } from 'next';
import type { ReactElement, ReactNode } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import PerformanceMonitor from '@/components/PerformanceMonitor';
import { TippingAppShell } from '@/components/tipping/TippingAppShell';
import { PageErrorBoundary } from '@/components/ui/ErrorBoundary';
import { AuthProvider } from '@/contexts/AuthContext';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import MotionPreferenceProvider from '@/providers/MotionPreferenceProvider';

export const metadata: Metadata = {
  title: {
    default: 'Statly Tipping',
    template: '%s | Statly Tipping',
  },
};

export default async function TippingRouteLayout({
  children,
}: {
  readonly children: ReactNode;
}): Promise<ReactElement> {
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) {
    const requestPath = (await headers()).get('x-statly-request-path');
    const safeRequestPath =
      requestPath?.startsWith('/') && !requestPath.startsWith('//') ? requestPath : '/tipping/hub';
    redirect(`/login?next=${encodeURIComponent(safeRequestPath)}`);
  }

  return (
    <PageErrorBoundary name="TippingRouteLayout">
      <MotionPreferenceProvider>
        <PerformanceMonitor />
        <AuthProvider initialUserId={userId}>
          <TippingAppShell>{children}</TippingAppShell>
        </AuthProvider>
      </MotionPreferenceProvider>
    </PageErrorBoundary>
  );
}
