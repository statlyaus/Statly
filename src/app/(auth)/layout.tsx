import type { ReactElement, ReactNode } from 'react';

import { AuthProvider } from '@/contexts/AuthContext';
import { PageErrorBoundary } from '@/components/ui/ErrorBoundary';

export default function AuthRouteLayout({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return (
    <PageErrorBoundary name="AuthRouteLayout">
      <AuthProvider>{children}</AuthProvider>
    </PageErrorBoundary>
  );
}
