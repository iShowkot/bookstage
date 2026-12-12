// Look for public-domain first-edition covers on Wikimedia Commons and print
// what is there, with each file's licence. Run in CI (Commons is reachable
// there); the results are read by hand before anything is used.
const API = 'https://commons.wikimedia.org/w/api.php';
const QUERIES = [
  'Great Gatsby Cover 1925', 'Frankenstein 1818 first edition', 'Dracula 1897 first edition cover', 'Moby-Dick 1851 first edition',
  'Alice Adventures in Wonderland 1865 cover', 'Pride and Prejudice 1813 first edition', 'Ulysses 1922 first edition cover', 'Time Machine 1895 first edition cover',
  'Gitanjali cover 1912', 'গীতাঞ্জলি', 'Pather Panchali 1929', 'পথের পাঁচালী', 'Sultana Dream 1908', 'Anandamath book', 'অগ্নিবীণা', 'দেবদাস 1917',
  'गबन Premchand', 'Gaban Premchand pdf', 'चंद्रकांता', 'Chandrakanta 1888', 'सेवासदन', 'Kamayani 1936', 'मधुशाला', 'Premchand book cover',
  '吾輩ハ猫デアル 初版', 'I Am a Cat 1905 first edition', 'こゝろ 初版', 'Kokoro 1914 first edition', '坊っちゃん 初版', '羅生門 初版', '草枕 漱石', 'たけくらべ 一葉',
];
const q = async (params) => (await fetch(`${API}?${new URLSearchParams({ format: 'json', origin: '*', ...params })}`, { headers: { 'User-Agent': 'Bookstage/1.0 (https://github.com/iShowkot/bookstage)' } })).json();
for (const query of QUERIES) {
  const res = await q({ action: 'query', generator: 'search', gsrsearch: query, gsrnamespace: '6', gsrlimit: '6', prop: 'imageinfo', iiprop: 'size|mime|extmetadata', iiextmetadatafilter: 'LicenseShortName|DateTimeOriginal' });
  console.log(`\n## ${query}`);
  for (const p of Object.values(res.query?.pages || {})) {
    const ii = p.imageinfo?.[0] || {};
    const md = ii.extmetadata || {};
    console.log(`- ${p.title} | ${ii.width}x${ii.height} ${ii.mime} | ${md.LicenseShortName?.value || '?'} | ${(md.DateTimeOriginal?.value || '').replace(/<[^>]+>/g, '').slice(0, 30)}`);
  }
}
