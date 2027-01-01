import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { UltimateFootyMovePage } from '@/components/fantasyHome/UltimateFootyMovePage';
import { STATLY_FANTASY_ORIGIN } from '@/lib/statlyOrigins';

export const metadata: Metadata = publicPageMetadata({
  title: 'Move your Ultimate Footy league to Statly',
  description:
    'Ultimate Footy lists category leagues at $20 a team. Statly is free. Paste your ladder and each coach claims their team from one invite link.',
  path: `${STATLY_FANTASY_ORIGIN}/ultimate-footy`,
});

export default function UltimateFootyPage(): ReactElement {
  return <UltimateFootyMovePage homeHref="/" />;
}
