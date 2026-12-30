'use client';

import { createContext, useContext, useEffect } from 'react';
import type React from 'react';
import { usePathname } from 'next/navigation';

import SignInExpiredPrompt from '@/components/auth/SignInExpiredPrompt';
import { clearLoginAutoRedirect } from '@/lib/loginLoopGuard';
import { SectionErrorBoundary } from '../ui/ErrorBoundary';
import MainNavigation from './MainNavigation';
import { SkipToContentLink } from './SkipToContentLink';

interface AppLayoutProps {
  children: React.ReactNode;
  mode?: 'auto' | 'shell';
  /** Whether the caller may use fantasy basketball (`canUseBasketball`); a nested layout inherits it. */
  showBasketball?: boolean;
}

// Set by the outermost AppLayout; a nested one (the draft room's shell) reads it.
const AppLayoutContext = createContext<{ showBasketball: boolean } | null>(null);
const draftHubRoutes = new Set(['create', 'history', 'settings']);

export function isImmersiveAppPath(pathname: string): boolean {
  const segments = pathname.split('/').filter(Boolean);

  return segments.length === 2 && segments[0] === 'drafts' && !draftHubRoutes.has(segments[1]);
}

export default function AppLayout({
  children,
  mode = 'auto',
  showBasketball,
}: AppLayoutProps): React.ReactNode {
  const outer = useContext(AppLayoutContext);
  const isNested = outer !== null;
  const basketballVisible = showBasketball ?? outer?.showBasketball ?? false;
  const pathname = usePathname();
  // Only server-authenticated pages render this shell: reaching it means the /login redirect landed.
  useEffect(clearLoginAutoRedirect, []);
  const shell = (
    <div
      data-app-shell
      data-product="fantasy"
      className="min-h-screen w-full min-w-0 bg-background"
    >
      <SkipToContentLink href="#main-content">Skip to content</SkipToContentLink>
      <MainNavigation showBasketball={basketballVisible} />
      {/* From md up the league chat button floats over the bottom corner, so the page's content ends
          above it. The room is inside the page itself, which paints its own background. */}
      <main
        id="main-content"
        tabIndex={-1}
        className="w-full min-w-0 outline-none md:[&>:last-child]:pb-20 print:[&>:last-child]:pb-0"
      >
        {children}
      </main>
    </div>
  );

  if (isNested) {
    return mode === 'shell' ? shell : children;
  }

  const content = mode === 'shell' || !isImmersiveAppPath(pathname ?? '') ? shell : children;

  return (
    <SectionErrorBoundary name="AppLayout">
      <AppLayoutContext.Provider value={{ showBasketball: basketballVisible }}>
        <SignInExpiredPrompt />
        {content}
      </AppLayoutContext.Provider>
    </SectionErrorBoundary>
  );
}
