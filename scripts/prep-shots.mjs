// Prepares the composed shots for the site. The pictures are rendered by the
// Shots workflow onto the `shots-renders` branch; this takes a checkout of
// that branch, shrinks the layers for the web and writes public/shots/ with a
// manifest of the shots that are complete.
// Usage: node scripts/prep-shots.mjs <folder with the renders>
import { mkdir, readdir, readFile, copyFile, writeFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = path.resolve(process.argv[2] || '_renders');
const out = path.join(root, 'public', 'shots');
const has = (f) => access(f).then(() => true, () => false);

await mkdir(out, { recursive: true });
const ready = [];
const names = (await has(from)) ? (await readdir(from)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)) : [];
for (const id of names) {
  const src = (s) => path.join(from, `${id}${s}`);
  const dst = (s) => path.join(out, `${id}${s}`);
  const need = ['.jpg', '-plate.jpg', '-front.webp', '-shade.png', '-film.png', '-sky.hdr'];
  if (!(await Promise.all(need.map((s) => has(src(s))))).every(Boolean)) {
    console.warn(`${id}: incomplete, skipped`);
    continue;
  }
  // Renders from before the browser side was settled lack what it needs.
  const meta = JSON.parse(await readFile(src('.json'), 'utf8'));
  if (!meta.film || !meta.sky || !('sun' in meta.sky)) {
    console.warn(`${id}: rendered in an older layout, skipped`);
    continue;
  }
  await copyFile(src('.json'), dst('.json'));
  await copyFile(src('-film.png'), dst('-film.png')); // a lookup table: must stay exact
  await copyFile(src('-sky.hdr'), dst('-sky.hdr'));
  // The foreground layer (grass in front of the book) is mostly soft edges:
  // recompressed it is a third of the size and looks the same.
  await sharp(src('-front.webp')).webp({ quality: 78, alphaQuality: 80, effort: 6 }).toFile(dst('-front.webp'));
  await sharp(src('-plate.jpg')).webp({ quality: 86 }).toFile(dst('-plate.webp'));
  await sharp(src('-shade.png')).webp({ quality: 92 }).toFile(dst('-shade.webp'));
  await sharp(src('.jpg')).resize(128, 128, { fit: 'cover', position: 'attention' }).webp({ quality: 74 }).toFile(dst('-thumb.webp'));
  ready.push(id);
  console.log(`${id}: ready`);
}
await writeFile(path.join(out, 'manifest.json'), JSON.stringify({ shots: ready }));
console.log(`${ready.length} shot(s) in public/shots/`);
