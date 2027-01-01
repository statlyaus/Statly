import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { UltimateFootyMovePage } from '@/components/fantasyHome/UltimateFootyMovePage';
import { STATLY_FANTASY_ORIGIN } from '@/lib/statlyOrigins';

export const metadata: Metadata = publicPageMetadata({
  title: 'Move your Ultimate Footy league to Statly',
  description:
    'Paste your ladder to see your Ultimate Footy league on Statly, free. Coaches claim their own team from one invite link, and keepers come too.',
  path: `${STATLY_FANTASY_ORIGIN}/ultimate-footy`,
});

export default function UltimateFootyPage(): ReactElement {
  return <UltimateFootyMovePage homeHref="/" />;
}
