import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { TippingHomePage } from '@/components/tipping/TippingHomePage';

export const metadata: Metadata = publicPageMetadata({
  title: 'Statly tipping | AFL footy tipping comps',
  description:
    'Tip the winner of every AFL match, run a tipping comp with your mates, and see how the tips split once each game bounces.',
  path: 'https://tipping.statly.com.au',
});

export default function TippingPage(): ReactElement {
  return <TippingHomePage homeHref="/" />;
}
