import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { STATLY_TIPPING_ORIGIN } from '@/components/navigation/statlyProducts';
import { TippingHomePage } from '@/components/tipping/TippingHomePage';
import { loadPublicTippingPreview } from '@/server/tipping/readModels';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = publicPageMetadata({
  title: 'Statly Tipping | AFL footy tipping comps',
  description:
    'Tip the winner of every AFL match, run a tipping comp with your mates, and see how the tips split once each game bounces.',
  path: STATLY_TIPPING_ORIGIN,
});

export default async function TippingPage(): Promise<ReactElement> {
  const preview = await loadPublicTippingPreview();
  return <TippingHomePage homeHref="/" preview={preview} />;
}
