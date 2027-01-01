import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PREMADE_WIDTHS, premadeSrc } from '@/components/ui/PremadeImage';

const PUBLIC = join(process.cwd(), 'public');

/** A WebP file with transparency keeps its width, less one, in the three bytes from offset 24. */
const webpWidth = (path: string) => {
  const file = readFileSync(path);
  return file.toString('latin1', 12, 16) === 'VP8X'
    ? file.readUIntLE(24, 3) + 1
    : file.readUInt16LE(26) & 0x3fff;
};
const pictures = (folder: string) =>
  readdirSync(join(PUBLIC, folder))
    .filter((file) => file.endsWith('.webp'))
    .map((file) => `/${folder}/${file}`);

describe('ready-sized pictures', () => {
  it('picks the smallest copy that is wide enough, then the widest there is', () => {
    const load = (width: number) =>
      premadeSrc('market', '/Assets/stories/market/stadium.webp', width);

    expect(load(320)).toBe('/Assets/stories/market/640/stadium.webp');
    expect(load(640)).toBe('/Assets/stories/market/640/stadium.webp');
    expect(load(641)).toBe('/Assets/stories/market/828/stadium.webp');
    expect(load(3840)).toBe('/Assets/stories/market/1264/stadium.webp');
  });

  it.each([
    [
      'market',
      ['/Assets/stories/market/stadium.webp', ...pictures('Assets/stories/market/layers')],
      10,
    ],
  ] as const)('has every copy of every %s picture, at the right width', (set, originals, count) => {
    expect(originals).toHaveLength(count);
    for (const original of originals) {
      const fullWidth = webpWidth(join(PUBLIC, original));
      expect(fullWidth).toBeLessThanOrEqual(Math.max(...PREMADE_WIDTHS[set]));
      for (const width of PREMADE_WIDTHS[set]) {
        const copy = premadeSrc(set, original, width);
        expect(existsSync(join(PUBLIC, copy)), copy).toBe(true);
        expect(webpWidth(join(PUBLIC, copy)), copy).toBe(Math.min(width, fullWidth));
      }
    }
  });
});
