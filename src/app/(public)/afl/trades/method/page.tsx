import type { Metadata } from 'next';

import { publicPageMetadata } from '@/app/siteMetadata';
import { TradeMethodPage } from '@/components/aflTradeMethod/TradeMethodPage';

export const metadata: Metadata = publicPageMetadata({
  title: 'How Statly values trades | Statly',
  description:
    'How Statly adds up each side of an AFL trade in Player Approximate Value (PAV), worked through with the 2021 Jordan Dawson trade.',
  path: '/afl/trades/method',
});

/** The public method page: one real trade's result, then where each number in it comes from. */
export default function Page() {
  return <TradeMethodPage />;
}
