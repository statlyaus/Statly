'use client';

import type { ReactElement } from 'react';

import { useVisitorZone, zoneLabel } from './fixtureTime';

/** Whose time the page's clock times are in. */
export function ZoneNote(): ReactElement {
  return <>{zoneLabel(useVisitorZone())}</>;
}
