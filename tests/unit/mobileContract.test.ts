import { describe, expectTypeOf, it } from 'vitest';

import type { ManagerHome } from '@/server/dashboard/managerHome';

import type { ManagerHome as MobileManagerHome } from '../../mobile/src/api/types';

/**
 * The phone app describes the answers it reads in its own types, because it cannot import server code.
 * These fail `npm run typecheck:tests` when a route's answer stops carrying what the app reads. An old
 * version of the app stays on phones for months, so a failure here means "keep the field", not "edit the
 * app's copy".
 */
describe('answers the phone app reads', () => {
  it('home', () => {
    expectTypeOf<ManagerHome>().toExtend<MobileManagerHome>();
  });
});
