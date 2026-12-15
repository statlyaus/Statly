import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { FantasyHomePage } from '@/components/fantasyHome/FantasyHomePage';

export const metadata: Metadata = publicPageMetadata({
  title: 'Statly Fantasy | Category head-to-head AFL fantasy',
  description:
    'Draft your AFL squad, set your weekly lineup, and compete head to head across nine real Footywire stat categories.',
  path: '/fantasy',
});

export default function FantasyPage(): ReactElement {
  return <FantasyHomePage homeHref="/" />;
}
