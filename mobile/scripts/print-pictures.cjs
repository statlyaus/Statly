// Prints a small copy of every picture in a folder as a data URL, one line each.
// Usage: node print-pictures.cjs <folder>
const { existsSync, globSync } = require('node:fs');
const { join } = require('node:path');

// The website's copy: the app itself has no use for it.
const sharp = require('../../node_modules/sharp');

async function main(folder) {
  if (!existsSync(folder)) return;
  for (const file of globSync('**/*.png', { cwd: folder }).sort()) {
    try {
      const small = await sharp(join(folder, file))
        .resize({ width: 390 })
        .webp({ quality: 45 })
        .toBuffer();
      console.log(`PICTURE ${file} data:image/webp;base64,${small.toString('base64')}`);
    } catch (error) {
      // A picture cut short when the walk-through broke must not hide the ones before it.
      console.log(`PICTURE ${file} could not be read: ${error.message}`);
    }
  }
}

void main(process.argv[2]);
