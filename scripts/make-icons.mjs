// App icons for installing Bookstage (home screen, app stores later), drawn
// from the same mark as favicon.svg. Run once; the PNGs are committed.
//   node scripts/make-icons.mjs
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public', 'icons');
await mkdir(out, { recursive: true });

// The book mark, centred. `pad` is the share of the icon left around it:
// maskable icons need a wide safe margin because the phone crops them.
const mark = (size, pad, rounded) => {
  const k = (size * (1 - pad * 2)) / 20; // the mark is 20 units wide (x 6..26 of 32)
  const o = size * pad - 6 * k;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" ${rounded ? `rx="${size * 0.22}"` : ''} fill="#141413"/>
  <g transform="translate(${o} ${o}) scale(${k})">
    <path d="M10 6h11a2 2 0 0 1 2 2v18H12a2 2 0 0 1-2-2z" fill="#e8a04a"/>
    <path d="M10 6v18a2 2 0 0 0 2 2" fill="none" stroke="#141413" stroke-width="1.5"/>
    <rect x="13.5" y="10" width="6.5" height="1.8" fill="#141413"/>
  </g></svg>`);
};

const icons = [
  ['icon-192.png', 192, 0.2, true],
  ['icon-512.png', 512, 0.2, true],
  ['maskable-512.png', 512, 0.28, false],
  ['apple-touch-icon.png', 180, 0.2, false],
];
for (const [name, size, pad, rounded] of icons) {
  await sharp(mark(size, pad, rounded)).png().toFile(path.join(out, name));
  console.log(name);
}
