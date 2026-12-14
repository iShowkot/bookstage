// Composed shots: photographs rendered offline (see shots/ on the `shots`
// branch) into which the writer's own book is drawn, live, in the browser.
//
// Each shot ships as layers:
//   <name>-plate.jpg   the place without a book, but wearing its shadow
//   <name>-front.webp  the same picture with a book-shaped hole, so grass
//                      and petals that cross the book stay in front of it
//   <name>-shade.png   how the surroundings shade a book lying there
//   <name>.json        the camera, the book's position and the light
// The book is rendered here with the same camera and light, shaded by the
// map, and slipped between the plate and the front layer.
import * as THREE from 'three';
import { gradeCanvas } from './grade.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const base = `${import.meta.env.BASE_URL}shots/`;
const D2R = Math.PI / 180;

// Each shot is one angle on one scene. `density` scales how many particles
// an effect puts in the frame (a close view sees less air). `effect` is what
// the scene opens with. `dof` is the lens, for shots rendered before it was
// written into their .json.
export const SHOTS = [
  { id: 'grass-standing', scene: 'grass', angle: 'standing', density: 1, dof: { fstop: 2.4, lens: 85 } },
  { id: 'grass-close', scene: 'grass', angle: 'close', density: 0.55, dof: { fstop: 5.6, lens: 70 } },
  { id: 'grass-flat', scene: 'grass', angle: 'above', density: 0.45, dof: { fstop: 4, lens: 50 } },
  { id: 'steps-standing', scene: 'steps', angle: 'close', density: 0.5, dof: { fstop: 2, lens: 70 } },
  { id: 'steps-wide', scene: 'steps', angle: 'wide', density: 1, dof: { fstop: 4, lens: 40 } },
  { id: 'bed-above', scene: 'bed', angle: 'above', density: 0.6, dof: { fstop: 8, lens: 50 } },
];
// Views the writer can turn by dragging: the camera walks round the book in
// steps, each a full render (shots/scene.py, TURN). `sens`: degrees turned
// by a drag across the whole picture.
export const TURNS = {
  'grass-standing': { from: -90, to: 90, step: 15, sens: 150 },
  // `open`: start on the turning frames' own front view (its framing differs).
  'grass-close': { from: -90, to: 90, step: 15, sens: 150, open: true },
  'grass-flat': { from: -90, to: 90, step: 15, sens: 150 },
};
export const TURN_SHOTS = Object.entries(TURNS).flatMap(([base, s]) => {
  const entry = SHOTS.find((x) => x.id === base);
  const out = [];
  for (let a = s.from; a <= s.to; a += s.step) {
    // The standing view's angles came first and keep their short names.
    const id = `${base === 'grass-standing' ? entry.scene : base}-turn-${a < 0 ? 'm' : 'p'}${Math.abs(a)}`;
    out.push({ ...entry, id, turnOf: base, turn: a });
  }
  return out;
});
export const findShot = (id) => SHOTS.find((x) => x.id === id) || TURN_SHOTS.find((x) => x.id === id);

export const PHOTO_SCENES = [
  // `look`: vivid lifts olive grass to fresh green (see grade.js); natural
  // keeps the render's own colours, as stone and moss want.
  { id: 'grass', label: 'sceneGrass', tone: '#55683a', effect: 'petals', look: 'vivid' },
  { id: 'steps', label: 'sceneSteps', tone: '#7a6a52', effect: 'leaves', look: 'natural' },
  { id: 'bed', label: 'sceneBed', tone: '#cdbb9c', effect: 'none', look: 'natural' },
];
export const ANGLE_LABELS = { standing: 'angleStanding', close: 'angleClose', above: 'angleAbove', wide: 'angleWide' };
export const shotsOf = (scene) => SHOTS.filter((x) => x.scene === scene);

export { fromBlender };
export const shotFile = (id, suffix) => `${base}${id}${suffix}`;

// Which shots have their pictures on this server.
let manifest;
export function shotsManifest() {
  manifest ??= fetch(`${base}manifest.json`)
    .then((r) => (r.ok ? r.json() : { shots: [] }))
    .catch(() => ({ shots: [] }));
  return manifest;
}

// Blender is Z-up, three.js is Y-up.
const AXES = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
const fromBlender = (rows) => new THREE.Matrix4().multiplyMatrices(AXES, new THREE.Matrix4().set(...rows.flat()));

const image = (url) =>
  new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error(`could not load ${url}`));
    img.src = url;
  });

const cache = new Map();
export function loadShot(id) {
  if (!cache.has(id)) {
    cache.set(
      id,
      (async () => {
        const meta = await fetch(`${base}${id}.json`).then((r) => {
          if (!r.ok) throw new Error(`shot ${id} is not on this server`);
          return r.json();
        });
        const [plate, front, shadeImg, filmImg, sky] = await Promise.all([
          image(`${base}${id}-plate.webp`),
          image(`${base}${id}-front.webp`),
          image(`${base}${id}-shade.webp`),
          image(`${base}${id}-film.png`),
          new HDRLoader().loadAsync(`${base}${id}-sky.hdr`),
        ]);
        sky.mapping = THREE.EquirectangularReflectionMapping;
        const shade = new THREE.Texture(shadeImg);
        shade.colorSpace = THREE.NoColorSpace;
        shade.needsUpdate = true;
        return { id, meta, plate, front, shade, sky, film: filmCube(filmImg, meta.film.size) };
      })().catch((e) => {
        cache.delete(id);
        throw e;
      })
    );
  }
  return cache.get(id);
}

// The film response arrives as a strip of slices: red across each slice,
// green up it, one slice per step of blue.
function filmCube(img, n) {
  const c = document.createElement('canvas');
  c.width = n * n;
  c.height = n;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const src = ctx.getImageData(0, 0, n * n, n).data;
  const data = new Uint8Array(n * n * n * 4);
  for (let b = 0; b < n; b++) {
    for (let g = 0; g < n; g++) {
      for (let r = 0; r < n; r++) {
        const from = ((n - 1 - g) * n * n + b * n + r) * 4;
        data.set(src.subarray(from, from + 4), (b * n * n + g * n + r) * 4);
      }
    }
  }
  const tex = new THREE.Data3DTexture(data, n, n, n);
  tex.format = THREE.RGBAFormat;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

// The last step of the book's render: multiply by the shading map in linear
// light, then the film response the photograph itself was developed with.
const finish = new THREE.ShaderMaterial({
  uniforms: { tBook: { value: null }, tShade: { value: null }, tFilm: { value: null }, film: { value: new THREE.Vector3(32, -10, 16) } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    precision highp sampler3D;
    uniform sampler2D tBook; uniform sampler2D tShade; uniform sampler3D tFilm; uniform vec3 film; varying vec2 vUv;
    void main() {
      vec4 book = texture2D(tBook, vUv);
      vec3 light = book.a > 0.0 ? book.rgb / book.a : vec3(0.0);
      // Stored halved and gamma-encoded; see shots/scene.py.
      light *= pow(texture2D(tShade, vUv).rgb, vec3(2.2)) * 2.0;
      // Scene light to a position in the film cube, on its log scale.
      vec3 t = clamp((log2(max(light, 1e-7) / 0.18) - film.y) / film.z, 0.0, 1.0);
      vec3 developed = texture(tFilm, (t * (film.x - 1.0) + 0.5) / film.x).rgb;
      gl_FragColor = vec4(developed * book.a, book.a);
    }`,
  blending: THREE.NoBlending,
  depthTest: false,
  depthWrite: false,
  toneMapped: false,
});
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), finish);
const quadScene = new THREE.Scene().add(quad);
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

// The writer's book, the light and the camera of a shot, ready to render.
// Other trim sizes keep the sample's resting point: bottom edge and front face
// when standing, centre and underside when lying. Anything larger than the
// stand-in is scaled to fit.
export function shotRig(shot, book) {
  const { meta, plate } = shot;
  const W = plate.naturalWidth;
  const H = plate.naturalHeight;
  const d = book.userData.dims;
  const [, sh, st] = meta.book.size;
  const [mw, mh] = meta.slab.size;
  const fit = Math.min(1, mw / d.W, mh / d.H);
  const copy = book.clone();
  copy.matrixAutoUpdate = false;
  const standing = meta.book.pose === 'standing';
  const offset = standing ? new THREE.Vector3(0, (d.H * fit - sh) / 2, (st - d.T * fit) / 2) : new THREE.Vector3(0, 0, (d.T * fit - st) / 2);
  copy.matrix
    .copy(fromBlender(meta.book.matrix))
    .multiply(new THREE.Matrix4().makeTranslation(offset))
    .multiply(new THREE.Matrix4().makeScale(fit, fit, fit));
  copy.updateMatrixWorld(true);

  const scene = new THREE.Scene();
  scene.environment = shot.sky;
  // Blender turns the sky the other way round from three.js (measured).
  scene.environmentRotation.y = -meta.sky.turn * D2R;
  scene.environmentIntensity = meta.sky.strength;
  const [dx, dy, dz] = meta.sun.direction;
  const sun = new THREE.DirectionalLight(new THREE.Color().setRGB(...meta.sun.colour, THREE.LinearSRGBColorSpace), meta.sun.energy);
  sun.position.set(dx, dz, -dy).multiplyScalar(10);
  scene.add(sun, sun.target);
  // The sun that was cut out of the sky copy, as a lamp of its own.
  if (meta.sky.sun?.direction) {
    const e = meta.sky.sun.irradiance;
    const peak = Math.max(...e, 1e-6);
    const skySun = new THREE.DirectionalLight(new THREE.Color().setRGB(e[0] / peak, e[1] / peak, e[2] / peak, THREE.LinearSRGBColorSpace), peak);
    const [sx, sy, sz] = meta.sky.sun.direction;
    skySun.position.set(sx, sz, -sy).multiplyScalar(10);
    scene.add(skySun, skySun.target);
  }

  const camera = new THREE.PerspectiveCamera(meta.camera.fovY, W / H, 0.02, 60);
  camera.matrixAutoUpdate = false;
  camera.matrix.copy(fromBlender(meta.camera.matrix));
  camera.updateMatrixWorld(true);
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

  const entry = findShot(shot.id) || {};
  const lens = meta.dof?.lens ?? entry.dof?.lens ?? 18 / Math.tan((meta.camera.fovY * D2R) / 2);
  const focus = meta.dof?.focus ?? camera.position.clone().setFromMatrixPosition(camera.matrixWorld).distanceTo(new THREE.Vector3().setFromMatrixPosition(copy.matrix));
  const dof = { lens, fstop: meta.dof?.fstop ?? entry.dof?.fstop ?? 4, focus, sensor: meta.dof?.sensor ?? 36 };
  return {
    id: shot.id,
    scene,
    camera,
    copy,
    book,
    W,
    H,
    standing,
    dof,
    grassTop: meta.grass?.top ?? 0.09,
    natural: PHOTO_SCENES.find((x) => x.id === entry.scene)?.look === 'natural',
    density: entry.density ?? 1,
    film: { cube: shot.film, size: meta.film.size, low: meta.film.low, stops: meta.film.stops },
  };
}

// Draw `book` (a group built by buildBook, with userData.dims) into the shot.
// Returns a 2D canvas holding the finished picture.
// `scale` < 1 composes a smaller picture: the screen needs far less than the
// file (and a phone's graphics memory thanks it); saving composes at 1.
export function composeShot(shot, book, renderer, { debug, scale = 1 } = {}) {
  const { meta, plate, front } = shot;
  const rig = shotRig(shot, book);
  const { scene, camera, copy } = rig;
  const W = Math.max(2, Math.round(rig.W * scale));
  const H = Math.max(2, Math.round(rig.H * scale));
  scene.add(copy);
  // Walking round a book in sunlight passes through the angle where the sun
  // mirrors off the cover. In a mockup the cover must stay readable, so the
  // turning views give the book a calmer, more matte surface.
  const turning = Boolean(findShot(shot.id)?.turnOf);
  const sheen = [];
  copy.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      if (m.isMeshPhysicalMaterial) {
        sheen.push([m, m.specularIntensity, m.roughness]);
        m.specularIntensity = turning ? 0.12 : 1;
        if (turning) m.roughness = Math.max(m.roughness, 0.85);
      }
    }
  });

  // Keep what the stage was doing, borrow its renderer, put everything back.
  const keep = {
    size: renderer.getSize(new THREE.Vector2()),
    ratio: renderer.getPixelRatio(),
    tone: renderer.toneMapping,
    exposure: renderer.toneMappingExposure,
    target: renderer.getRenderTarget(),
    clear: renderer.getClearColor(new THREE.Color()),
    alpha: renderer.getClearAlpha(),
  };
  const target = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4, colorSpace: THREE.LinearSRGBColorSpace });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  finish.uniforms.tFilm.value = shot.film;
  finish.uniforms.film.value.set(meta.film.size, meta.film.low, meta.film.stops);
  finish.uniforms.tBook.value = target.texture;
  finish.uniforms.tShade.value = shot.shade;
  renderer.clear();
  renderer.render(quadScene, quadCam);

  const layer = (src) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    c.getContext('2d').drawImage(src, 0, 0, W, H);
    return c;
  };
  // The scene's look (see grade.js): the full grade on the photograph
  // (brightness only, for a natural place), brightness only on the book. The graded photograph is kept.
  const bookLayer = layer(renderer.domElement);
  if (!debug) {
    gradeCanvas(bookLayer, renderer, { tone: true });
    if (!shot.graded || shot.graded.W !== W) {
      const p = layer(plate);
      gradeCanvas(p, renderer, { tone: rig.natural });
      const f = layer(front);
      gradeCanvas(f, renderer, { tone: rig.natural });
      shot.graded = { W, plate: p, front: f };
    }
  }
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const ctx = out.getContext('2d');
  if (debug !== 'book') ctx.drawImage(debug ? plate : shot.graded.plate, 0, 0, W, H);
  ctx.drawImage(bookLayer, 0, 0, W, H);
  if (debug !== 'book' && debug !== 'nofront') {
    // What comes in front of the book matters only over the book. Elsewhere
    // the plate already shows the same place, and drawing the front there
    // would trace the (larger) hole left for any book as a faint seam.
    const over = document.createElement('canvas');
    over.width = W;
    over.height = H;
    const o = over.getContext('2d');
    o.drawImage(debug ? front : shot.graded.front, 0, 0, W, H);
    o.globalCompositeOperation = 'destination-in';
    o.drawImage(bookLayer, 0, 0, W, H);
    ctx.drawImage(over, 0, 0);
  }

  target.dispose();
  for (const [m, v, r] of sheen) ((m.specularIntensity = v), (m.roughness = r));
  renderer.setRenderTarget(keep.target);
  renderer.toneMapping = keep.tone;
  renderer.toneMappingExposure = keep.exposure;
  renderer.setClearColor(keep.clear, keep.alpha);
  renderer.setPixelRatio(keep.ratio);
  renderer.setSize(keep.size.x, keep.size.y, false);
  return out;
}
