import { describe } from 'vitest';

import { reviewedRetainedSubsetCases } from './reviewedRetainedSubsetCases';

describe.each(['window', 'capacity'])('reviewed retained subset (%s)', reviewedRetainedSubsetCases);
