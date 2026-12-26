// Draws the store icon, splash mark, Android adaptive layer and notification glyph from the brand
// Sherrin (public/favicon.svg). Run with `node scripts/make-assets.mjs` after the mark changes.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const sharp = createRequire(new URL('../../package.json', import.meta.url))('sharp');
const favicon = await readFile(new URL('../../public/favicon.svg', import.meta.url), 'utf8');
const mark = favicon.match(/<g[\s\S]*<\/g>/)[0];
const art = (scale, background = '') => {
  const inset = (120 - 120 * scale) / 2;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">${background}<g transform="translate(${inset} ${inset}) scale(${scale})">${mark}</g></svg>`
  );
};
const write = (name, svg, size, opaque = false) => {
  const image = sharp(svg, { density: 1200 }).resize(size, size);
  return (opaque ? image.flatten({ background: '#1a2cff' }).removeAlpha() : image)
    .png()
    .toFile(new URL(`../assets/${name}.png`, import.meta.url).pathname);
};

await Promise.all([
  // Apple rejects an icon with an alpha channel.
  write('icon', art(0.9, '<rect width="120" height="120" fill="#1a2cff"/>'), 1024, true),
  // Android masks the outer third of an adaptive icon.
  write('adaptive-foreground', art(0.62), 1024),
  write('splash', art(1), 640),
  write('notification', art(1.1), 96),
]);
