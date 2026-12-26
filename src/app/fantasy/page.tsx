import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { FantasyHomePage } from '@/components/fantasyHome/FantasyHomePage';
import { STATLY_FANTASY_ORIGIN } from '@/lib/statlyOrigins';

export const metadata: Metadata = publicPageMetadata({
  title: 'Statly Fantasy | Category head-to-head AFL fantasy',
  description:
    'Draft your AFL squad, set your weekly lineup, and compete head to head across nine real Footywire stat categories.',
  path: STATLY_FANTASY_ORIGIN,
});

export default function FantasyPage(): ReactElement {
  return <FantasyHomePage homeHref="/" />;
}
