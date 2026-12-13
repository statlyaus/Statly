import type { ReactElement, ReactNode } from 'react';

import { AuthProvider } from '@/contexts/AuthContext';
import { PageErrorBoundary } from '@/components/ui/ErrorBoundary';
import MotionPreferenceProvider from '@/providers/MotionPreferenceProvider';

export default function AuthRouteLayout({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return (
    <PageErrorBoundary name="AuthRouteLayout">
      <MotionPreferenceProvider>
        <AuthProvider>{children}</AuthProvider>
      </MotionPreferenceProvider>
    </PageErrorBoundary>
  );
}
