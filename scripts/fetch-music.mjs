// Downloads the music for videos from Wikimedia Commons and cuts a short,
// faded excerpt of each. Only recordings that Commons itself lists as public
// domain or CC0 are used: the composition and the performance must both be
// free, because every video people post will carry them.
// Needs ffmpeg. Writes public/music/<id>.aac and manifest.json.
import { mkdir, writeFile, access, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public', 'music');
const tmp = path.join(root, '_music');
const headers = { 'User-Agent': 'bookstage (https://github.com/iShowkot/bookstage)' };
const exists = (f) => access(f).then(() => true, () => false);

// `from`: where the excerpt starts, in seconds, after any silence at the top.
export const TRACKS = [
  { id: 'calm', file: 'Erik Satie - gymnopedies - la 1 ere. lent et douloureux.ogg', work: 'Satie, Gymnopédie No. 1', from: 0 },
  { id: 'romantic', file: 'Nocturne in E flat major, Op. 9 no. 2.mp3', work: 'Chopin, Nocturne Op. 9 No. 2', from: 0 },
  { id: 'dreamy', file: 'Robert Schumann - scenes from childhood, op. 15 - vii. dreaming.ogg', work: 'Schumann, Träumerei', from: 0 },
  { id: 'moody', file: "Ludwig van Beethoven - sonata no. 14 in c sharp minor 'moonlight', op. 27 no. 2 - i. adagio sostenuto.ogg", work: 'Beethoven, Moonlight Sonata, I', from: 0 },
];
const SECONDS = 6;

async function info(file) {
  const q = new URLSearchParams({ action: 'query', format: 'json', titles: `File:${file}`, prop: 'imageinfo', iiprop: 'url|extmetadata' });
  const j = await (await fetch(`https://commons.wikimedia.org/w/api.php?${q}`, { headers })).json();
  const ii = Object.values(j.query.pages)[0].imageinfo?.[0];
  if (!ii) throw new Error('not on Commons');
  const m = ii.extmetadata || {};
  const strip = (v) => (v || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return { url: ii.url, page: ii.descriptionurl, license: strip(m.LicenseShortName?.value), artist: strip(m.Artist?.value).slice(0, 120) };
}

await mkdir(out, { recursive: true });
await mkdir(tmp, { recursive: true });
const ready = [];
for (const t of TRACKS) {
  try {
    const meta = await info(t.file);
    if (!/^(public domain|cc0)/i.test(meta.license)) throw new Error(`licence is "${meta.license}"`);
    const src = path.join(tmp, t.id + path.extname(t.file));
    if (!(await exists(src))) {
      const r = await fetch(meta.url, { headers });
      if (!r.ok) throw new Error(`download ${r.status}`);
      await writeFile(src, Buffer.from(await r.arrayBuffer()));
    }
    const fadeOut = 1.4;
    execFileSync('ffmpeg', [
      '-v', 'error', '-y', '-i', src,
      '-af', [
        'silenceremove=start_periods=1:start_threshold=-48dB',
        `atrim=start=${t.from}:duration=${SECONDS}`,
        'asetpts=PTS-STARTPTS',
        'loudnorm=I=-16:TP=-1.5:LRA=11',
        'afade=t=in:d=0.12',
        `afade=t=out:st=${SECONDS - fadeOut}:d=${fadeOut}`,
      ].join(','),
      '-ar', '44100', '-ac', '2', '-c:a', 'aac', '-b:a', '160k', '-f', 'adts', path.join(out, `${t.id}.aac`),
    ]);
    ready.push({ id: t.id, work: t.work, license: meta.license, artist: meta.artist, source: meta.page });
    console.log(`${t.id}: ready (${meta.license})`);
  } catch (e) {
    console.warn(`${t.id}: skipped, ${e.message}`);
  }
}
await writeFile(path.join(out, 'manifest.json'), JSON.stringify({ seconds: SECONDS, tracks: ready }, null, 1));
console.log(`${ready.length} of ${TRACKS.length} tracks in public/music/`);
if (ready.length < TRACKS.length) console.log(`::warning title=Music::Only ${ready.length} of ${TRACKS.length} music tracks were prepared.`);
