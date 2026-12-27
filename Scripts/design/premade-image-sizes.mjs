/**
 * Makes the ready-sized copies that `src/components/ui/PremadeImage.tsx` serves. Run it after adding
 * or changing a club jumper or a home hero picture (after slice-market-hero.mjs for the layers).
 *
 * Run: node Scripts/design/premade-image-sizes.mjs
 */
import fs from 'node:fs';
import sharp from 'sharp';

const JUMPER = [128, 256, 384, 584];
const MARKET = [640, 828, 1080, 1264];
const layers = fs
  .readdirSync('public/Assets/stories/market/layers')
  .filter((file) => file.endsWith('.webp'));
const jumpers = fs.readdirSync('public/brand/jumpers').filter((file) => file.endsWith('.webp'));

const SETS = [
  { dir: 'public/brand/jumpers', files: jumpers, widths: JUMPER },
  { dir: 'public/Assets/stories/market', files: ['stadium.webp'], widths: MARKET },
  { dir: 'public/Assets/stories/market/layers', files: layers, widths: MARKET },
];

for (const { dir, files, widths } of SETS) {
  for (const width of widths) {
    fs.mkdirSync(`${dir}/${width}`, { recursive: true });
    let bytes = 0;
    for (const file of files) {
      const { size } = await sharp(`${dir}/${file}`)
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 75 })
        .toFile(`${dir}/${width}/${file}`);
      bytes += size;
    }
    console.log(`${dir}/${width}: ${files.length} files, ${Math.round(bytes / 1024)} KB`);
  }
}
