// Real photographed places. Each one is a 360° capture of an actual location
// from Poly Haven (CC0). The same capture is what you see behind the book and
// the light that falls on it, so the book takes on that place's real colour
// and direction of light.
//
// The files are not kept in the repository. `npm run places` downloads and
// shrinks them into public/places/ (the deploy workflow does this for the
// live site). Without them each place falls back to a small stand-in capture
// from @pmndrs/assets, so the tool still runs on a fresh clone.
//
// `asset` is the Poly Haven id. `turn` is the direction the place faces when
// first opened, chosen by eye on the live site. `surface` is what the book rests on.
// `tone` colours the picker chip until the thumbnail arrives.
export const PLACES = [
  { id: 'cafe', turn: 90, asset: 'comfy_cafe', label: 'placeCafe', surface: 'wood', wood: 'walnut', standIn: 'lobby', tone: '#8a6a4c' },
  { id: 'restaurant', asset: 'bush_restaurant', label: 'placeRestaurant', surface: 'wood', wood: 'oak', standIn: 'apartment', tone: '#b08a5e' },
  { id: 'reading', turn: 270, asset: 'reading_room', label: 'placeReading', surface: 'wood', wood: 'oak', standIn: 'apartment', tone: '#c9b79a' },
  { id: 'lounge', turn: 270, asset: 'lythwood_lounge', label: 'placeLounge', surface: 'wood', wood: 'walnut', standIn: 'lobby', tone: '#9a6b3d' },
  { id: 'pier', turn: 180, asset: 'lake_pier', label: 'placePier', surface: 'planks', wood: 'weathered', standIn: 'sunset', tone: '#d79a6a' },
  { id: 'lakeside', turn: 270, asset: 'lakeside', label: 'placeLakeside', surface: 'stone', standIn: 'park', tone: '#5f8fb5' },
  { id: 'garden', asset: 'garden_nook', label: 'placeGarden', surface: 'planks', wood: 'weathered', standIn: 'forest', tone: '#6f8f52' },
  { id: 'park', turn: 270, asset: 'rooitou_park', label: 'placePark', surface: 'planks', wood: 'oak', standIn: 'park', tone: '#b8a04e' },
  { id: 'waterfront', turn: 270, asset: 'golden_bay', label: 'placeWaterfront', surface: 'stone', standIn: 'dawn', tone: '#3b4f7a' },
];

export const placeById = (id) => PLACES.find((p) => p.id === id);

const base = import.meta.env.BASE_URL;
export const placeFile = (id, kind) => `${base}places/${id}-${kind}`;

// Which places have their full files on this server. One small request, made
// the first time anyone asks.
let manifest;
export function placesManifest() {
  manifest ??= fetch(`${base}places/manifest.json`)
    .then((r) => (r.ok ? r.json() : { places: [] }))
    .catch(() => ({ places: [] }));
  return manifest;
}
