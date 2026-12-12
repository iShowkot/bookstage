// Real covers for the bookshelf: first editions old enough to be in the
// public domain, from Wikimedia Commons. Each file's licence is checked on
// every build and anything not listed as public domain is left out; the
// shelf then simply shows spines. Writes public/covers/<id>.webp and
// manifest.json (with credits).
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public', 'covers');
const headers = { 'User-Agent': 'bookstage (https://github.com/iShowkot/bookstage)' };

// crop: the cover's box in the image, as fractions [left, top, right, bottom].
export const COVERS = [
  { id: 'gatsby', file: 'The Great Gatsby Cover 1925 Retouched.jpg', title: 'The Great Gatsby', author: 'F. Scott Fitzgerald', year: 1925 },
  { id: 'dracula', file: 'Dracula1st.jpeg', title: 'Dracula', author: 'Bram Stoker', year: 1897 },
  { id: 'alice', file: "Alice's Adventures in Wonderland cover (1865).jpg", title: "Alice's Adventures in Wonderland", author: 'Lewis Carroll', year: 1865, crop: [0.03, 0.02, 0.97, 0.98] },
  { id: 'timemachine', file: 'The Time Machine (H. G. Wells, William Heinemann, 1895).djvu', page: 1, title: 'The Time Machine', author: 'H. G. Wells', year: 1895, crop: [0.04, 0.03, 0.96, 0.97] },
  { id: 'agnibeena', file: 'Agnibeena first edition book cover by Abanindranath Tagore 1922.jpg', title: 'অগ্নিবীণা', author: 'কাজী নজরুল ইসলাম', year: 1922 },
  { id: 'gitanjali', file: 'গীতাঞ্জলি - রবীন্দ্রনাথ ঠাকুর.djvu', page: 1, title: 'গীতাঞ্জলি', author: 'রবীন্দ্রনাথ ঠাকুর', year: 1920 },
  { id: 'kokoro', file: 'Natsume Sôseki Umschlag "Kokoro".jpg', title: 'こゝろ', author: '夏目漱石', year: 1914, crop: [0.01, 0.03, 0.54, 0.98] },
  { id: 'rashomon', file: 'Rashomon (cover).jpg', title: '羅生門', author: '芥川龍之介', year: 1917 },
  { id: 'cat', file: 'I AM A CAT by K. Ando.jpg', title: 'I Am a Cat', author: 'Natsume Sōseki', year: 1906 },
];

async function info(c) {
  const q = new URLSearchParams({ action: 'query', format: 'json', titles: `File:${c.file}`, prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '800', ...(c.page ? { iiurlparam: `page${c.page}-800px` } : {}) });
  const j = await (await fetch(`https://commons.wikimedia.org/w/api.php?${q}`, { headers })).json();
  const ii = Object.values(j.query.pages)[0].imageinfo?.[0];
  if (!ii) throw new Error('not on Commons');
  const strip = (v) => (v || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return { url: ii.thumburl || ii.url, page: ii.descriptionurl, license: strip(ii.extmetadata?.LicenseShortName?.value) };
}

await mkdir(out, { recursive: true });
const ready = [];
for (const c of COVERS) {
  try {
    const meta = await info(c);
    if (!/^public domain/i.test(meta.license)) throw new Error(`licence is "${meta.license}"`);
    const r = await fetch(meta.url, { headers });
    if (!r.ok) throw new Error(`download ${r.status}`);
    let img = sharp(Buffer.from(await r.arrayBuffer())).rotate();
    const { width: w, height: h } = await img.metadata();
    if (c.crop) {
      const [l, t, rr, b] = c.crop;
      img = img.extract({ left: Math.round(l * w), top: Math.round(t * h), width: Math.round((rr - l) * w), height: Math.round((b - t) * h) });
    }
    const buf = await img.resize({ height: 640, withoutEnlargement: false }).webp({ quality: 80 }).toBuffer();
    const { width, height } = await sharp(buf).metadata();
    await writeFile(path.join(out, `${c.id}.webp`), buf);
    ready.push({ id: c.id, title: c.title, author: c.author, year: c.year, aspect: +(width / height).toFixed(4), license: meta.license, source: meta.page });
    console.log(`cover ${c.id}: ready (${meta.license})`);
  } catch (e) {
    console.log(`cover ${c.id}: left out (${e.message})`);
  }
}
await writeFile(path.join(out, 'manifest.json'), JSON.stringify({ covers: ready }, null, 1));
