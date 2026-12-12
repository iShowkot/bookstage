// Music for videos. Each track is a few seconds of a public-domain recording,
// prepared at build time (scripts/fetch-music.mjs) as AAC in ADTS frames, so
// the video can carry it as it is, with no audio encoder needed in the browser.
const base = `${import.meta.env.BASE_URL}music/`;

let manifest;
export function musicManifest() {
  manifest ??= fetch(`${base}manifest.json`)
    .then((r) => (r.ok ? r.json() : { tracks: [] }))
    .catch(() => ({ tracks: [] }));
  return manifest;
}

export const musicUrl = (id) => `${base}${id}.aac`;

const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

// Split an ADTS stream into raw AAC frames, with the decoder setup the MP4
// needs (AudioSpecificConfig).
export async function loadTrack(id) {
  const bytes = new Uint8Array(await (await fetch(musicUrl(id))).arrayBuffer());
  const frames = [];
  let config;
  for (let i = 0; i + 7 <= bytes.length; ) {
    if (bytes[i] !== 0xff || (bytes[i + 1] & 0xf6) !== 0xf0) {
      i++;
      continue;
    }
    const protectionAbsent = bytes[i + 1] & 1;
    const profile = bytes[i + 2] >> 6; // object type - 1
    const rateIndex = (bytes[i + 2] >> 2) & 0xf;
    const channels = ((bytes[i + 2] & 1) << 2) | (bytes[i + 3] >> 6);
    const length = ((bytes[i + 3] & 3) << 11) | (bytes[i + 4] << 3) | (bytes[i + 5] >> 5);
    const header = protectionAbsent ? 7 : 9;
    if (length < header || i + length > bytes.length) break;
    config ??= {
      sampleRate: RATES[rateIndex],
      numberOfChannels: channels,
      description: new Uint8Array([((profile + 1) << 3) | (rateIndex >> 1), ((rateIndex & 1) << 7) | (channels << 3)]),
    };
    frames.push(bytes.subarray(i + header, i + length));
    i += length;
  }
  if (!config) throw new Error('not an AAC file');
  return { ...config, frames, bytes, frameSeconds: 1024 / config.sampleRate };
}
