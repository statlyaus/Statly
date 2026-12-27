import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { jumperLoader } from '@/components/ui/JumperImage';

const PUBLIC = join(process.cwd(), 'public');
const jumpers = readdirSync(join(PUBLIC, 'brand/jumpers')).filter((file) => file.endsWith('.webp'));

/** A WebP file with transparency keeps its width, less one, in the three bytes from offset 24. */
const webpWidth = (path: string) => readFileSync(path).readUIntLE(24, 3) + 1;

describe('jumper images', () => {
  it('picks the smallest copy that is wide enough, then the painting itself', () => {
    const load = (width: number) => jumperLoader({ src: '/brand/jumpers/geelong.webp', width });

    expect(load(64)).toBe('/brand/jumpers/128/geelong.webp');
    expect(load(128)).toBe('/brand/jumpers/128/geelong.webp');
    expect(load(129)).toBe('/brand/jumpers/256/geelong.webp');
    expect(load(384)).toBe('/brand/jumpers/384/geelong.webp');
    expect(load(640)).toBe('/brand/jumpers/geelong.webp?w=584');
  });

  it('has every copy of every club jumper, at the width its folder says', () => {
    expect(jumpers).toHaveLength(18);
    for (const file of jumpers) {
      for (const width of [128, 256, 384]) {
        const copy = jumperLoader({ src: `/brand/jumpers/${file}`, width });
        expect(webpWidth(join(PUBLIC, copy)), copy).toBe(width);
      }
    }
  });
});
