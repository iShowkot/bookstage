// Downloads the photographed places from Poly Haven (CC0) and shrinks them
// for the web. Run with `npm run places`. Output goes to public/places/,
// which is not committed: the deploy workflow runs this before each build.
//
// Per place it writes
//   <id>-light.hdr   1k HDR, used only to light the book
//   <id>-4k.webp     backdrop for desktops
//   <id>-2k.webp     backdrop for phones
//   <id>-thumb.webp  picker thumbnail
// and a manifest.json listing the places that arrived whole. A place that
// fails to download is skipped, and the site falls back to its stand-in.
import { mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public', 'places');
const src = await readFile(path.join(root, 'src', 'places.js'), 'utf8');
const places = [...src.matchAll(/\{ id: '([\w-]+)', asset: '([\w-]+)'/g)].map((m) => ({ id: m[1], asset: m[2] }));
if (!places.length) throw new Error('No places found in src/places.js');

// Poly Haven asks API users to identify themselves.
const headers = { 'User-Agent': 'bookstage (https://github.com/iShowkot/bookstage)' };
const exists = (f) => access(f).then(() => true, () => false);

async function get(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((res) => setTimeout(res, 1500 * i));
    }
  }
}

async function one({ id, asset }) {
  const f = (kind) => path.join(out, `${id}-${kind}`);
  const wanted = ['light.hdr', '4k.webp', '2k.webp', 'thumb.webp'];
  if ((await Promise.all(wanted.map((k) => exists(f(k))))).every(Boolean)) return 'cached';

  // Ask the API where the files are; fall back to the usual addresses if the
  // answer is not in the shape expected.
  let files = {};
  try {
    files = JSON.parse(await get(`https://api.polyhaven.com/files/${asset}`));
  } catch {}
  const hdrUrl = files.hdri?.['1k']?.hdr?.url ?? `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/${asset}_1k.hdr`;
  const jpgUrl = files.tonemapped?.url ?? `https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/${asset}.jpg`;

  await writeFile(f('light.hdr'), await get(hdrUrl));
  const jpg = await get(jpgUrl);
  // A 360° image is twice as wide as tall. The thumbnail is cut from the
  // middle, which is the direction the place faces by default.
  const img = sharp(jpg, { limitInputPixels: false });
  const { width, height } = await img.metadata();
  await img.clone().resize(4096, 2048).webp({ quality: 80 }).toFile(f('4k.webp'));
  await img.clone().resize(2048, 1024).webp({ quality: 78 }).toFile(f('2k.webp'));
  const tw = Math.round(width / 6);
  const th = Math.round(height / 3.2);
  await img
    .clone()
    .extract({ left: Math.round((width - tw) / 2), top: Math.round((height - th) / 2), width: tw, height: th })
    .resize(128, 128, { fit: 'cover' })
    .webp({ quality: 72 })
    .toFile(f('thumb.webp'));
  return 'downloaded';
}

await mkdir(out, { recursive: true });
const ok = [];
for (const p of places) {
  try {
    console.log(`${p.id} (${p.asset}): ${await one(p)}`);
    ok.push(p.id);
  } catch (e) {
    console.warn(`${p.id} (${p.asset}): skipped, ${e.message}`);
  }
}
await writeFile(path.join(out, 'manifest.json'), JSON.stringify({ places: ok }));
console.log(`${ok.length} of ${places.length} places ready in public/places/`);
// Never fail the build over this: the site still works on its stand-ins.
// The warning shows up on the workflow run so a broken download is noticed.
if (ok.length < places.length) console.log(`::warning title=Places::Only ${ok.length} of ${places.length} photographed places were downloaded. The rest fall back to low-detail stand-ins.`);
