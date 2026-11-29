import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// One empty state (style guide, "Numbers, empty states, loading"; ticket 14b): only
// src/components/ui/EmptyState.tsx rolls the Sherrin in, so every empty view moves the same way and
// stops within five seconds.
const EMPTY_STATE = join('src', 'components', 'ui', 'EmptyState.tsx');

describe('one empty state', () => {
  it('only the shared EmptyState rolls the Sherrin', () => {
    const offenders = readdirSync(join(process.cwd(), 'src'), { recursive: true, encoding: 'utf8' })
      .filter((path) => /\.(tsx?|jsx?)$/.test(path) && !/\.(test|spec)\./.test(path))
      .map((path) => join('src', path))
      .filter((path) => path !== EMPTY_STATE)
      .filter((path) => /animate-sherrin/.test(readFileSync(path, 'utf8')));

    expect(offenders).toEqual([]);
  });
});
