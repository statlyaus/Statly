'use client';

import { RouteErrorState } from '@/components/ui/RouteErrorState';

// Renders inside the tipping shell, so its menu stays usable when one page fails.
export default function TippingRouteError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <RouteErrorState
      error={error}
      retry={retry}
      boundary="tipping-route"
      homeHref="/tipping/hub"
      homeLabel="Go to tipping hub"
      hint="Try again, or head back to the tipping hub."
    />
  );
}
