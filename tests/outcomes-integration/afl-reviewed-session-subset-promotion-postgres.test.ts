import { describe } from 'vitest';

import { reviewedRetainedSubsetCases } from './reviewedRetainedSubsetCases';

describe.each([
  'consecutive',
  'enumerated',
  'multi_document',
  'supplemental_selection',
  'rookie_exclusion',
])('reviewed retained subset (%s)', reviewedRetainedSubsetCases);
