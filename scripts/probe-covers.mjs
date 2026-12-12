// Download small previews of candidate public-domain covers from Wikimedia
// Commons so they can be looked at before any is used (CI only).
import { mkdirSync, writeFileSync } from 'node:fs';
const API = 'https://commons.wikimedia.org/w/api.php';
const UA = { 'User-Agent': 'Bookstage/1.0 (https://github.com/iShowkot/bookstage)' };
const C = [
  ['gatsby', 'The Great Gatsby Cover 1925 Retouched.jpg'], ['dracula', 'Dracula1st.jpeg'], ['dracula2', 'Dracula-First-Edition-1897 (cropped).jpg'],
  ['alice', "Alice's Adventures in Wonderland cover (1865).jpg"], ['franken', "Christie's auction scan of Frankenstein 1818.jpg"], ['timemachine', 'The Time Machine (H. G. Wells, William Heinemann, 1895).djvu', 1],
  ['agnibeena', 'Agnibeena first edition book cover by Abanindranath Tagore 1922.jpg'], ['gitanjali-de', 'Tagore gitanjali kurtwolff1921.jpg'],
  ['gitanjali-bn', 'গীতাঞ্জলি - রবীন্দ্রনাথ ঠাকুর.djvu', 1], ['gitanjali-bn23', 'গীতাঞ্জলি - রবীন্দ্রনাথ ঠাকুর (১৯২৩).pdf', 1], ['pather', 'পথের পাঁচালী.djvu', 1], ['pather2', 'পথের পাঁচালী.djvu', 3],
  ['anandamath', 'আনন্দমঠ (দ্বিতীয় সংস্করণ, ১৮৮৩).djvu', 1], ['devdas', 'Devdas booklet cover - Bengali version of Devdas (1935).jpg'],
  ['gaban', 'गबन.pdf', 1], ['gaban3', 'गबन.pdf', 3], ['sevasadan', 'सेवासदन.djvu', 1], ['kamayani', 'कामायनी.djvu', 1], ['chandrakanta', 'चंद्रकांता संतति भाग 1.djvu', 1], ['chandra2', 'Chandrakanta Upanyas Vol 2 - Devaki Nandan Khatri.djvu', 1],
  ['kokoro', 'Natsume Sôseki Umschlag "Kokoro".jpg'], ['rashomon', 'Rashomon (cover).jpg'], ['cat-ando', 'I AM A CAT by K. Ando.jpg'], ['cat1906', 'I am a Cat (1906).djvu', 1], ['takekurabe', 'WUL-bunko14 a0095 たけくらべ.pdf', 1], ['kusamakura', 'SSID-11384625 草枕.pdf', 1], ['kusamakura2', 'NDL917015 草枕 part1.pdf', 1],
];
const SEARCH = [];
const _OLD = ['吾輩は猫である', 'Wagahai wa neko de aru', '坊っちやん', 'Botchan Soseki 1907', '羅生門 芥川 1917', 'Rashomon Akutagawa 1917 book', '道草 漱石', '三四郎 初版', 'Ichiyo Higuchi book cover', '金色夜叉'];
mkdirSync('previews', { recursive: true });
const api = async (p) => (await fetch(`${API}?${new URLSearchParams({ format: 'json', ...p })}`, { headers: UA })).json();
for (const [id, file, page] of C) {
  const r = await api({ action: 'query', titles: `File:${file}`, prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '420', ...(page ? { iiurlparam: `page${page}-420px` } : {}), iiextmetadatafilter: 'LicenseShortName' });
  const ii = Object.values(r.query.pages)[0].imageinfo?.[0];
  if (!ii) { console.log(id, 'MISSING'); continue; }
  const img = await fetch(ii.thumburl, { headers: UA });
  writeFileSync(`previews/${id}.jpg`, Buffer.from(await img.arrayBuffer()));
  console.log(id, ii.extmetadata?.LicenseShortName?.value, ii.thumburl);
}
for (const q of SEARCH) {
  const res = await api({ action: 'query', generator: 'search', gsrsearch: q, gsrnamespace: '6', gsrlimit: '6', prop: 'imageinfo', iiprop: 'size|mime|extmetadata', iiextmetadatafilter: 'LicenseShortName' });
  console.log(`\n## ${q}`);
  for (const p of Object.values(res.query?.pages || {})) console.log(`- ${p.title} | ${p.imageinfo?.[0]?.mime} | ${p.imageinfo?.[0]?.extmetadata?.LicenseShortName?.value}`);
}
