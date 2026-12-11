// The stage: renderer, camera, light, the studio set, and export.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { SCENES, defaultsFor } from './scenes.js';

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

const FOV = 22;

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

const D2R = Math.PI / 180;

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

  setScene(id) {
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
    this.ready = this.applyEnv(id);
    return this.ready;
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
    const e = this.def.light.el * D2R;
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
    const vFov = FOV * D2R;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
    const dist = (r / Math.sin(Math.min(vFov, hFov) / 2)) * def.camera.k;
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
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * quality;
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
