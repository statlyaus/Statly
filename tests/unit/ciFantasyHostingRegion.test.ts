import { describe, expect, it } from 'vitest';

import {
  refusal,
  websiteRegion,
  withWebsiteRegion,
} from '../../Scripts/ci/fantasy-hosting-region.mjs';

const SYDNEY = 'australia-southeast1';
const MELBOURNE = 'australia-southeast2';
const website = (region: string) => ({ serviceId: 'statly-fantasy-web', region });

const live = {
  headers: [{ glob: '**', headers: { 'X-Test': '1' } }],
  redirects: [{ glob: '/old', statusCode: 301, location: '/new' }],
  rewrites: [
    { glob: '/other', run: { serviceId: 'another-service', region: SYDNEY } },
    { glob: '/file', path: '/index.html' },
    { glob: '**', run: website(SYDNEY) },
  ],
};

describe('choosing the website city in Firebase Hosting', () => {
  it('changes the region of the website rule and nothing else', () => {
    const before = structuredClone(live);
    const moved = withWebsiteRegion(live, MELBOURNE);

    expect(websiteRegion(live)).toBe(SYDNEY);
    expect(websiteRegion(moved)).toBe(MELBOURNE);
    expect(moved).toEqual({
      ...live,
      rewrites: [live.rewrites[0], live.rewrites[1], { glob: '**', run: website(MELBOURNE) }],
    });
    expect(withWebsiteRegion(moved, SYDNEY)).toEqual(live);
    expect(live).toEqual(before);
  });

  it('stops when the settings are not the ones it understands', () => {
    const rules = (...runs: object[]) => ({ rewrites: runs.map((run) => ({ glob: '**', run })) });

    expect(() => withWebsiteRegion(live, 'us-central1')).toThrow('Unknown region');
    expect(() => websiteRegion({})).toThrow('No Hosting rule');
    expect(() => websiteRegion(rules(website(SYDNEY), website(MELBOURNE)))).toThrow('several');
    expect(() => websiteRegion(rules({ ...website(SYDNEY), tag: 'fh-1' }))).toThrow('pinned');
  });

  it('sends visitors only to a ready copy of the same website', () => {
    const copy = { image: 'web:abc', ready: true, databaseAnswers: true };

    expect(refusal(copy, 'web:abc')).toBeNull();
    expect(refusal({ ...copy, ready: false }, 'web:abc')).toContain('not ready');
    expect(refusal({ ...copy, databaseAnswers: false }, 'web:abc')).toContain('database');
    expect(refusal(copy, 'web:new')).toContain('different');
    // An undo asked for with --any-version skips the version check, never the others.
    expect(refusal(copy, null)).toBeNull();
    expect(refusal({ ...copy, databaseAnswers: false }, null)).toContain('database');
  });
});
