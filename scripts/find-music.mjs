// One-off: list piano recordings on Wikimedia Commons that are in the public
// domain as recordings (not just as compositions), with their length.
const api = 'https://commons.wikimedia.org/w/api.php';
const headers = { 'User-Agent': 'bookstage (https://github.com/iShowkot/bookstage)' };
const terms = ['musopen gymnopedie', 'musopen nocturne', 'musopen clair de lune', 'musopen arabesque', 'musopen reverie', 'musopen traumerei', 'musopen consolation', 'musopen liebestraum', 'musopen prelude', 'musopen moonlight', 'musopen waltz', 'musopen romance', 'musopen berceuse', 'musopen pavane', 'musopen gnossienne', 'musopen impromptu', 'musopen song without words', 'musopen meditation'];
const seen = new Set();
for (const term of terms) {
  const q = new URLSearchParams({ action: 'query', format: 'json', generator: 'search', gsrsearch: `${term} filetype:audio`, gsrnamespace: '6', gsrlimit: '20', prop: 'imageinfo', iiprop: 'url|size|extmetadata|mediatype' });
  const r = await fetch(`${api}?${q}`, { headers });
  const j = await r.json();
  for (const p of Object.values(j.query?.pages || {})) {
    if (seen.has(p.title)) continue;
    seen.add(p.title);
    const ii = p.imageinfo?.[0] || {};
    const m = ii.extmetadata || {};
    const lic = m.LicenseShortName?.value || '?';
    const len = ii.duration ?? m.Length?.value ?? '';
    console.log(`MUSIC | ${lic} | ${Math.round(ii.size / 1e3)} kB | ${p.title} | ${(m.Artist?.value || '').replace(/<[^>]+>/g, '').slice(0, 60)}`);
  }
}
