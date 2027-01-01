import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { MoveLeaguePage } from '@/components/fantasyHome/MoveLeaguePage';
import { STATLY_FANTASY_ORIGIN } from '@/lib/statlyOrigins';

export const metadata: Metadata = publicPageMetadata({
  title: 'Move your AFL fantasy league to Statly',
  description:
    'Paste last season’s ladder and your teams and coaches are in the league when you create it. Each coach claims their team from one invite link. It’s free.',
  path: `${STATLY_FANTASY_ORIGIN}/move-your-league`,
});

export default function MoveYourLeaguePage(): ReactElement {
  return <MoveLeaguePage homeHref="/" />;
}
