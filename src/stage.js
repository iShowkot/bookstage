// The stage: renderer, camera, light, the studio set, and export.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { SCENES, defaultsFor } from './scenes.js';
import { placeById, placeFile, placesManifest } from './places.js';

// Real photographed lighting. Each file is a small 360° capture of an actual
// place (from Poly Haven, CC0, repackaged by @pmndrs/assets), loaded only
// when a scene first needs it.
const ENVS = {
  studio: () => import('@pmndrs/assets/hdri/studio.exr'),
  apartment: () => import('@pmndrs/assets/hdri/apartment.exr'),
  lobby: () => import('@pmndrs/assets/hdri/lobby.exr'),
  hall: () => import('@pmndrs/assets/hdri/hall.exr'),
  park: () => import('@pmndrs/assets/hdri/park.exr'),
  forest: () => import('@pmndrs/assets/hdri/forest.exr'),
  sunset: () => import('@pmndrs/assets/hdri/sunset.exr'),
  dawn: () => import('@pmndrs/assets/hdri/dawn.exr'),
  city: () => import('@pmndrs/assets/hdri/city.exr'),
  venice: () => import('@pmndrs/assets/hdri/venice.exr'),
  esplanade: () => import('@pmndrs/assets/hdri/esplanade.exr'),
};
const envCache = new Map();
function loadEnv(name) {
  if (!envCache.has(name)) {
    envCache.set(
      name,
      ENVS[name]().then((m) => new EXRLoader().loadAsync(m.default)).then((t) => {
        t.mapping = THREE.EquirectangularReflectionMapping;
        return t;
      })
    );
  }
  return envCache.get(name);
}

const D2R = Math.PI / 180;
const FOV = 22;

// Read the light out of a 360° capture: where the brightest source is, how
// much of the light it accounts for, and how bright the place is overall.
// That lets any place cast a believable shadow and sit at a sensible exposure
// without hand-tuning each one.
function readLight(tex) {
  const { data, width: W, height: H } = tex.image;
  const val = tex.type === THREE.HalfFloatType ? THREE.DataUtils.fromHalfFloat : (x) => x;
  const BW = 64;
  const BH = 32;
  const sum = new Float32Array(BW * BH * 3);
  const n = new Uint32Array(BW * BH);
  const step = Math.max(1, Math.round(W / 1024));
  for (let y = 0; y < H; y += step) {
    const row = Math.min(BH - 1, Math.floor(((tex.flipY ? y : H - 1 - y) / H) * BH)); // 0 = straight up
    for (let x = 0; x < W; x += step) {
      const i = (y * W + x) * 4;
      const b = row * BW + Math.min(BW - 1, Math.floor((x / W) * BW));
      sum[b * 3] += val(data[i]);
      sum[b * 3 + 1] += val(data[i + 1]);
      sum[b * 3 + 2] += val(data[i + 2]);
      n[b]++;
    }
  }
  const lum = new Float32Array(BW * BH);
  for (let b = 0; b < BW * BH; b++) {
    const k = 1 / Math.max(1, n[b]);
    sum[b * 3] *= k;
    sum[b * 3 + 1] *= k;
    sum[b * 3 + 2] *= k;
    lum[b] = 0.2126 * sum[b * 3] + 0.7152 * sum[b * 3 + 1] + 0.0722 * sum[b * 3 + 2];
  }
  const el = (row) => (0.5 - (row + 0.5) / BH) * Math.PI;
  const dirOf = (row, col) => {
    const phi = ((col + 0.5) / BW - 0.5) * 2 * Math.PI;
    const e = el(row);
    return new THREE.Vector3(Math.cos(e) * Math.cos(phi), Math.sin(e), Math.cos(e) * Math.sin(phi));
  };

  // Overall brightness, ignoring the few blinding patches (the sun, a bare
  // bulb) that would otherwise drag the exposure down.
  const cap = [...lum].sort((a, b) => a - b)[Math.floor(lum.length / 2)] * 6 || 1;
  let total = 0;
  let ambient = 0;
  let weight = 0;
  const tint = [0, 0, 0];
  for (let r = 0; r < BH; r++) {
    const w = Math.cos(el(r));
    for (let c = 0; c < BW; c++) {
      const l = lum[r * BW + c];
      total += l * w;
      ambient += Math.min(l, cap) * w;
      const k = (Math.min(l, cap) / Math.max(l, 1e-6)) * w;
      for (let ch = 0; ch < 3; ch++) tint[ch] += sum[(r * BW + c) * 3 + ch] * k;
      weight += w;
    }
  }
  ambient /= weight;

  // The main light: the brightest patch above the horizon.
  let best = 0;
  let bestL = -1;
  for (let r = 0; r < BH / 2 - 1; r++) {
    for (let c = 0; c < BW; c++) if (lum[r * BW + c] > bestL) [best, bestL] = [r * BW + c, lum[r * BW + c]];
  }
  const br = Math.floor(best / BW);
  const bc = best % BW;
  const dir = new THREE.Vector3();
  const colour = new THREE.Color(0, 0, 0);
  let patch = 0;
  for (let r = Math.max(0, br - 1); r <= br + 1; r++) {
    for (let k = -1; k <= 1; k++) {
      const c = (bc + k + BW) % BW;
      const b = r * BW + c;
      dir.addScaledVector(dirOf(r, c), lum[b]);
      colour.r += sum[b * 3];
      colour.g += sum[b * 3 + 1];
      colour.b += sum[b * 3 + 2];
      patch += lum[b] * Math.cos(el(r));
    }
  }
  dir.normalize();
  const share = THREE.MathUtils.clamp(patch / Math.max(total, 1e-6), 0, 1); // 0 overcast .. 1 bare sun
  const hard = THREE.MathUtils.smoothstep(share, 0.03, 0.4);
  return {
    az: Math.atan2(dir.x, dir.z) / D2R,
    el: THREE.MathUtils.clamp(Math.asin(dir.y) / D2R, 24, 80),
    // In direct sun the exposure is set for the sunlit side, as a camera would.
    exposure: THREE.MathUtils.clamp((0.6 / Math.max(ambient, 1e-4)) * (1 - 0.55 * THREE.MathUtils.smoothstep(share, 0.2, 0.7)), 0.15, 8),
    shadow: 0.2 + hard * 0.34,
    radius: 9 - hard * 6.5,
    share,
    tint,
  };
}

// White balance, as a photographer would set it on location. Open shade is
// blue and a lamp-lit room is orange; left alone, that cast lands on the cover
// and the writer's colours come out wrong. This returns a copy of the capture
// with most of the cast taken out of the light. The backdrop keeps its own
// colour, so the place still looks like itself.
function balanced(tex, sun, strength = 0.85, calm = 0.5) {
  const [r, g, b] = sun.tint;
  const mean = (r + g + b) / 3 || 1;
  const gain = [r, g, b].map((v) => THREE.MathUtils.clamp(1 + (mean / Math.max(v, 1e-6) - 1) * strength, 0.5, 2));
  const src = tex.image.data;
  const half = tex.type === THREE.HalfFloatType;
  const out = new src.constructor(src.length);
  for (let i = 0; i < src.length; i += 4) {
    const px = [0, 1, 2].map((ch) => (half ? THREE.DataUtils.fromHalfFloat(src[i + ch]) : src[i + ch]) * gain[ch]);
    // One overall correction cannot fix a blue sky on one side and green
    // grass on the other, so the light is also made a little less coloured.
    const grey = 0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2];
    for (let ch = 0; ch < 3; ch++) {
      const v = px[ch] + (grey - px[ch]) * calm;
      out[i + ch] = half ? THREE.DataUtils.toHalfFloat(Math.min(v, 65000)) : v;
    }
    out[i + 3] = src[i + 3];
  }
  const copy = new THREE.DataTexture(out, tex.image.width, tex.image.height, tex.format, tex.type);
  copy.mapping = THREE.EquirectangularReflectionMapping;
  copy.colorSpace = tex.colorSpace;
  copy.flipY = tex.flipY;
  copy.minFilter = copy.magFilter = THREE.LinearFilter;
  copy.needsUpdate = true;
  return copy;
}

// Phones and small GPUs get the smaller backdrop.
const SMALL = () => matchMedia('(max-width: 760px)').matches || (navigator.deviceMemory || 8) <= 4;

async function loadBackdrop(id, size) {
  const tex = await new THREE.TextureLoader().loadAsync(placeFile(id, `${size}.webp`));
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// The larger backdrop is worth fetching only on a big screen with a good
// connection. Measured on the live site, 1 MB took over a minute on a slow one.
const FAST = () => {
  const c = navigator.connection;
  return !c || (!c.saveData && (!c.effectiveType || c.effectiveType === '4g') && (c.downlink ?? 10) >= 5);
};

const lightCache = new Map();
async function loadPlace(place, small) {
  const { places } = await placesManifest();
  if (places.includes(place.id)) {
    try {
      if (!lightCache.has(place.id)) {
        lightCache.set(
          place.id,
          new HDRLoader().loadAsync(placeFile(place.id, 'light.hdr')).then((env) => {
            const sun = readLight(env);
            const light = balanced(env, sun);
            env.dispose();
            return { env: light, sun };
          })
        );
      }
      const [light, backdrop] = await Promise.all([
        lightCache.get(place.id),
        loadBackdrop(place.id, '2k'),
      ]);
      return { id: place.id, ...light, backdrop, real: true, sharp: small };
    } catch {
      lightCache.delete(place.id);
    }
  }
  // No full files here (a fresh clone, or the download failed): use the small
  // stand-in capture for light and, heavily blurred, for the backdrop.
  const raw = await loadEnv(place.standIn);
  raw.userData.sun ??= readLight(raw);
  raw.userData.balanced ??= balanced(raw, raw.userData.sun);
  return { id: place.id, env: raw.userData.balanced, raw, sun: raw.userData.sun, backdrop: null, real: false };
}

// A soft rounded-rectangle falloff. The dark core covers the middle
// (1 - 2 * PAD) of the texture; the plane is scaled so the core matches the
// object's footprint.
const PAD = 0.22;
function contactTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  ctx.filter = `blur(${S * PAD * 0.42}px)`;
  ctx.fillStyle = '#000';
  ctx.fillRect(S * PAD, S * PAD, S * (1 - PAD * 2), S * (1 - PAD * 2));
  return new THREE.CanvasTexture(c);
}

function disposeTree(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    for (const m of [].concat(o.material)) {
      m.map?.dispose();
      m.dispose();
    }
  });
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const renderer = (this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    }));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Neutral tone mapping keeps the cover's own colours true; filmic curves
    // would shift a designer's carefully chosen red.
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;

    const scene = (this.scene = new THREE.Scene());
    const pmrem = new THREE.PMREMGenerator(renderer);
    // Shown for the moment it takes the photographed lighting to arrive.
    this.fallbackEnv = scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 60);
    const controls = (this.controls = new OrbitControls(this.camera, canvas));
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.autoRotateSpeed = 1.2;
    controls.addEventListener('change', () => (this.dirty = true));

    const key = (this.key = new THREE.DirectionalLight(0xffffff, 2.6));
    key.castShadow = true;
    // A deliberately small shadow map with a wide blur: each texel covers
    // more surface, so the blur spreads centimetres instead of millimetres
    // and the shadow reads as a large soft light.
    key.shadow.mapSize.set(512, 512);
    key.shadow.blurSamples = 25;
    key.shadow.bias = -0.0005;
    scene.add(key, key.target);

    // In the studio the floor only catches shadow. With the background
    // colour behind it the backdrop reads as one seamless sweep, and with no
    // background the shadow survives into a transparent PNG.
    const floor = (this.floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.26 })));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Soft darkening where each book meets the surface. Without it a
    // rendered object looks like it is hovering.
    this.contactMat = new THREE.MeshBasicMaterial({ map: contactTexture(), transparent: true, depthWrite: false, opacity: 0.6, toneMapped: false });
    this.contacts = new THREE.Group();
    this.copies = new THREE.Group();
    scene.add(this.contacts, this.copies);

    this.options = {};
    this.looks = {}; // per place: turn, background blur, brightness
    this.place = null;
    this.wanted = null;
    this.pullBack = 1; // >1 leaves room around the book (first screen)
    this.pose = 'standing';
    this.shadowOn = true;
    this.master = null;
    this.set = null;
    this.dirty = true;
    this.running = false;
    this.setScene('studio');
  }

  get def() {
    return SCENES[this.sceneId];
  }
  get opts() {
    return this.options[this.sceneId];
  }

  // A place is downloaded first and shown only once it is whole, so on a slow
  // connection the writer keeps looking at the scene they had, not at a
  // blank backdrop.
  setScene(id) {
    const def = SCENES[id];
    this.wanted = id;
    if (!def.place || this.place?.id === def.place) {
      this.enterScene(id);
      return this.ready;
    }
    this.ready = loadPlace(placeById(def.place), SMALL())
      .catch(() => null)
      .then((got) => {
        if (this.wanted !== id) return got?.backdrop?.dispose(); // moved on while it loaded
        this.enterScene(id, got);
      });
    return this.ready;
  }

  enterScene(id, got) {
    if (this.set) {
      this.scene.remove(this.set.group);
      disposeTree(this.set.group);
    }
    this.sceneId = id;
    this.options[id] ??= defaultsFor(id);
    const def = this.def;
    this.set = def.build(this.opts);
    this.scene.add(this.set.group);
    this.lightAngle = def.light.az;
    this.lightEl = def.light.el;
    this.camera.fov = def.fov ?? FOV;
    this.camera.updateProjectionMatrix();
    if (def.place) this.looks[id] ??= { turn: placeById(def.place).turn ?? 0, blur: 0.1, bright: 1 };
    if (this.place && this.place.id !== def.place) {
      this.place.backdrop?.dispose();
      this.place = null;
    }
    this.key.color.set(def.light.colour);
    this.key.intensity = def.light.intensity;
    this.key.shadow.radius = def.light.radius;
    if (this.key.shadow.mapSize.x !== def.light.map) {
      this.key.shadow.mapSize.set(def.light.map, def.light.map);
      this.key.shadow.map?.dispose();
      this.key.shadow.map = null;
    }
    this.scene.environmentIntensity = def.light.env;
    this.floor.material.opacity = def.light.shadow;
    this.applyBackground();
    this.applyShadow();
    this.arrange();
    this.frame();
    if (!def.place) {
      this.ready = this.applyEnv(id);
      return;
    }
    if (got) this.place = got;
    if (got && !got.sharp && FAST()) this.sharpen(got);
    this.scene.environment = this.place?.env ?? this.fallbackEnv;
    this.applyLook();
    this.ready = Promise.resolve();
  }

  async applyEnv(id) {
    const def = SCENES[id];
    try {
      const tex = def.env ? await loadEnv(def.env) : this.fallbackEnv;
      if (this.sceneId !== id) return; // the writer moved on while it loaded
      this.scene.environment = tex;
      this.scene.environmentRotation.y = (def.envTurn || 0) * D2R;
      this.scene.backgroundRotation.y = (def.envTurn || 0) * D2R;
      this.applyBackground();
    } catch {
      this.scene.environment = this.fallbackEnv;
    }
    this.dirty = true;
  }

  get look() {
    return this.looks[this.sceneId];
  }

  // The place first appears with its small backdrop. The large one follows
  // quietly and is swapped in if the writer is still there.
  async sharpen(got) {
    got.sharp = true;
    const big = await loadBackdrop(got.id, '4k').catch(() => null);
    if (!big) return;
    if (this.place !== got) return big.dispose();
    got.backdrop.dispose();
    got.backdrop = big;
    this.applyLook();
  }

  // Everything about a place the writer can change: which way it faces, how
  // far out of focus it is, how bright it is.
  applyLook() {
    const got = this.place;
    const look = this.look;
    if (!got || !look) return;
    const s = this.scene;
    const turn = look.turn * D2R;
    s.environmentRotation.y = s.backgroundRotation.y = turn;
    const old = s.background;
    s.background = got.backdrop ?? got.raw;
    if (old?.isTexture && old !== s.background && old.mapping !== THREE.EquirectangularReflectionMapping) old.dispose();
    // The stand-in is only 512 px wide, so it is always shown well out of focus.
    s.backgroundBlurriness = got.real ? look.blur : Math.max(look.blur, 0.22);
    s.backgroundIntensity = (got.backdrop ? 1 : got.sun.exposure * 0.6) * look.bright;
    s.environmentIntensity = got.sun.exposure * look.bright;
    this.lightAngle = got.sun.az + look.turn;
    this.lightEl = got.sun.el;
    this.key.shadow.radius = got.sun.radius;
    if (this.set.catcher) this.set.catcher.material.opacity = got.sun.shadow;
    this.placeLight();
  }

  setLook(key, value) {
    if (!this.look) return;
    this.look[key] = value;
    this.applyLook();
  }

  setOption(id, value) {
    this.opts[id] = value;
    this.set.apply(id, value);
    this.applyBackground();
    const kind = this.def.options.find((o) => o.id === id)?.type;
    if (kind === 'choice') {
      this.arrange();
      this.frame();
    }
    this.dirty = true;
  }

  applyBackground() {
    if (this.def.place && this.place?.id === this.def.place) return this.applyLook();
    const old = this.scene.background;
    const real = this.def.envBackdrop && this.scene.environment !== this.fallbackEnv;
    const bg = real ? this.scene.environment : this.def.background(this.opts);
    this.scene.background = typeof bg === 'string' ? new THREE.Color(bg) : bg;
    this.scene.backgroundBlurriness = real ? this.def.envBackdrop.blur : 0;
    this.scene.backgroundIntensity = real ? this.def.envBackdrop.gain : 1;
    if (old?.isTexture && old !== bg && old.mapping !== THREE.EquirectangularReflectionMapping) old.dispose();
    this.dirty = true;
  }

  applyShadow() {
    this.floor.visible = this.shadowOn && Boolean(this.def.shadowFloor);
    if (this.set?.catcher) this.set.catcher.visible = this.shadowOn;
    this.contacts.visible = this.shadowOn && !this.def.noContact;
    this.key.castShadow = this.shadowOn;
    this.dirty = true;
  }

  setShadow(on) {
    this.shadowOn = on;
    this.applyShadow();
  }

  setBook(book) {
    this.master?.userData.dispose();
    this.master = book;
    this.arrange();
  }

  setPose(pose) {
    this.pose = pose;
    this.arrange();
    this.frame();
  }

  // Place the book, or every copy of it, where the scene says.
  arrange() {
    if (!this.master) return;
    const d = this.master.userData.dims;
    const plan = (this.plan = this.def.arrange(d, this.opts, this.pose));
    // In a real place a window or the sky behind the camera lays a grey
    // sheen over the cover. A real laminate does that too, but it hides the
    // artwork, so the cover's mirror-like reflection is turned down there.
    const sheen = this.def.place ? 0.35 : 1;
    this.master.traverse((o) => {
      for (const m of [].concat(o.material || [])) if (m.isMeshPhysicalMaterial) m.specularIntensity = sheen;
    });
    this.copies.clear();
    for (const b of plan.books) {
      const copy = this.master.clone();
      copy.rotation.order = 'YXZ';
      copy.position.set(...b.p);
      copy.rotation.set(b.r[0], b.r[1], b.r[2]);
      this.copies.add(copy);
    }
    for (const c of this.contacts.children) c.geometry.dispose();
    this.contacts.clear();
    for (const c of plan.contacts) {
      const k = 1 / (1 - PAD * 2);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(c.w * k * 1.04, c.d * k * 1.04), this.contactMat);
      m.rotation.order = 'YXZ';
      m.rotation.set(-Math.PI / 2, c.rot || 0, 0);
      m.position.set(c.x, 0.0004, c.z);
      m.renderOrder = 1;
      this.contacts.add(m);
    }
    this.set.layout(d, this.opts);
    this.placeLight();
    this.dirty = true;
  }

  placeLight() {
    if (!this.plan) return;
    const { c, r } = this.plan.focus;
    const centre = new THREE.Vector3(...c);
    const a = this.lightAngle * D2R;
    const e = this.lightEl * D2R;
    const dir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
    this.key.position.copy(centre).addScaledVector(dir, r * 6);
    this.key.target.position.copy(centre);
    const s = this.key.shadow.camera;
    const reach = r * 3.4;
    s.left = s.bottom = -reach;
    s.right = s.top = reach;
    s.near = r * 0.5;
    s.far = r * 14;
    s.updateProjectionMatrix();
    // Keep the shadow-only floor inside what the light can see; beyond that
    // edge the soft shadow filter draws a faint line.
    this.floor.scale.setScalar((reach * 1.9) / 40);
    this.floor.position.set(centre.x, 0, centre.z);
    this.dirty = true;
  }

  setLightAngle(deg) {
    this.lightAngle = deg;
    this.placeLight();
  }

  // Put the camera where the scene looks best, or at a named view.
  frame(view) {
    if (!this.plan) return;
    const def = this.def;
    const { c, r } = this.plan.focus;
    const centre = new THREE.Vector3(...c);
    const vFov = this.camera.fov * D2R;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
    // A book is taller than it is wide, so a tall narrow stage can sit closer.
    const tall = this.camera.aspect < 0.8 && !this.plan.above ? 0.8 : 1;
    const dist = (r / Math.sin(Math.min(vFov, hFov) / 2)) * def.camera.k * this.pullBack * tall;
    const views = { front: [0, 4], threeQuarter: [-28, 9], spine: [-62, 7], back: [180, 6], above: [-22, 52] };
    let az = def.camera.az;
    let el = def.camera.el;
    if (view && def.views) [az, el] = views[view];
    else if (this.plan.above) [az, el] = views.above;
    az *= D2R;
    el *= D2R;

    const ctl = this.controls;
    ctl.minPolarAngle = def.camera.polar[0] * D2R;
    ctl.maxPolarAngle = def.camera.polar[1] * D2R;
    ctl.minAzimuthAngle = def.camera.azRange ? def.camera.azRange[0] * D2R : -Infinity;
    ctl.maxAzimuthAngle = def.camera.azRange ? def.camera.azRange[1] * D2R : Infinity;
    ctl.minDistance = r * 1.3;
    ctl.maxDistance = dist * 2.2;
    this.camera.position.set(
      centre.x + dist * Math.sin(az) * Math.cos(el),
      centre.y + dist * Math.sin(el),
      centre.z + dist * Math.cos(az) * Math.cos(el)
    );
    ctl.target.copy(centre);
    ctl.update();
    this.dirty = true;
  }

  resize(cssW, cssH, quality = 1) {
    // Phones with little memory draw at 1.5x: the difference is hard to see
    // on a small screen, and it is less than two thirds of the work.
    const cap = (navigator.deviceMemory || 8) <= 4 ? 1.5 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, cap) * quality;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(cssW, cssH, false);
    this.camera.aspect = cssW / cssH;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
    this.dirty = false;
  }

  start() {
    if (this.running) return;
    this.running = true;
    const tick = () => {
      if (!this.running) return;
      this.controls.update();
      if (this.dirty || this.controls.autoRotate) this.render();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
  }

  // Render the current view at an exact pixel size and hand back a Blob.
  async exportImage({ width, height, type = 'image/png', transparent = false, quality = 0.94 }) {
    const r = this.renderer;
    const max = Math.min(r.capabilities.maxTextureSize, r.capabilities.maxRenderbufferSize ?? 8192);
    const k = Math.min(1, max / Math.max(width, height));
    const W = Math.round(width * k);
    const H = Math.round(height * k);

    const prevSize = r.getSize(new THREE.Vector2());
    const prevRatio = r.getPixelRatio();
    const prevAspect = this.camera.aspect;
    const prevBg = this.scene.background;

    r.setPixelRatio(1);
    r.setSize(W, H, false);
    this.camera.aspect = W / H;
    this.camera.updateProjectionMatrix();
    if (transparent && this.def.transparent && type === 'image/png') {
      this.scene.background = null;
      r.setClearColor(0x000000, 0);
    }
    r.render(this.scene, this.camera);
    const blob = await new Promise((res) => this.canvas.toBlob(res, type, quality));

    this.scene.background = prevBg;
    r.setPixelRatio(prevRatio);
    r.setSize(prevSize.x, prevSize.y, false);
    this.camera.aspect = prevAspect;
    this.camera.updateProjectionMatrix();
    this.render();
    return { blob, width: W, height: H };
  }
}
