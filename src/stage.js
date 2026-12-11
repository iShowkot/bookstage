// The stage: renderer, camera, light, the studio set, and export.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const FOV = 22;

// A rounded-rectangle falloff matching the book's footprint plus padding.
function contactTexture(w = 1, d = 1, pad = 0.2) {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const px = (pad / (w + pad * 2)) * S;
  const py = (pad / (d + pad * 2)) * S;
  ctx.filter = `blur(${Math.max(2, Math.min(px, py) * 0.42)}px)`;
  ctx.fillStyle = '#000';
  ctx.fillRect(px, py, S - px * 2, S - py * 2);
  const t = new THREE.CanvasTexture(c);
  return t;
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
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;

    const scene = (this.scene = new THREE.Scene());
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    scene.environmentIntensity = 0.55;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 50);
    const controls = (this.controls = new OrbitControls(this.camera, canvas));
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.maxPolarAngle = Math.PI * 0.495; // never look up from under the floor
    controls.autoRotateSpeed = 1.2;
    controls.addEventListener('change', () => (this.dirty = true));

    const key = (this.key = new THREE.DirectionalLight(0xffffff, 2.6));
    key.castShadow = true;
    // A deliberately small shadow map with a wide blur: each texel covers
    // more floor, so the blur spreads centimetres instead of millimetres and
    // the shadow reads as a large soft studio light.
    key.shadow.mapSize.set(512, 512);
    key.shadow.radius = 10;
    key.shadow.blurSamples = 25;
    key.shadow.bias = -0.0005;
    scene.add(key, key.target);

    // The floor only catches shadow. With the background colour behind it,
    // the backdrop reads as one seamless sweep, and with no background the
    // shadow survives into a transparent PNG.
    const floor = (this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.ShadowMaterial({ opacity: 0.26 })
    ));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Soft darkening right where the book meets the surface. Without it a
    // rendered object looks like it is hovering.
    const contact = (this.contact = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: contactTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
        toneMapped: false,
      })
    ));
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.0002;
    contact.renderOrder = 1;
    scene.add(contact);

    this.backdrop = '#e7e3dc';
    this.lightAngle = 40;
    this.pose = 'standing';
    this.book = null;
    this.dirty = true;
    this.running = false;
    scene.background = new THREE.Color(this.backdrop);
  }

  setBook(book) {
    if (this.book) {
      this.scene.remove(this.book);
      this.book.userData.dispose();
    }
    this.book = book;
    this.scene.add(book);
    this.applyPose();
  }

  setPose(pose) {
    this.pose = pose;
    this.applyPose();
    this.frame();
  }

  applyPose() {
    const b = this.book;
    if (!b) return;
    const { W, H, T } = b.userData.dims;
    b.rotation.set(0, 0, 0);
    if (this.pose === 'flat') {
      b.rotation.x = -Math.PI / 2;
      b.position.set(0, T / 2, 0);
      this.size = new THREE.Vector3(W, T, H);
    } else {
      b.position.set(0, H / 2, 0);
      this.size = new THREE.Vector3(W, H, T);
    }
    const pad = Math.max(0.03, this.size.y * 0.16);
    this.contact.scale.set(this.size.x + pad * 2, this.size.z + pad * 2, 1);
    this.contactPad = pad;
    this.contact.material.map = contactTexture(this.size.x, this.size.z, pad);
    this.placeLight();
    this.dirty = true;
  }

  placeLight() {
    if (!this.size) return;
    const r = this.size.length() / 2;
    const a = THREE.MathUtils.degToRad(this.lightAngle);
    const centre = new THREE.Vector3(0, this.size.y / 2, 0);
    const dir = new THREE.Vector3(Math.sin(a) * 0.6, 1.25, Math.cos(a) * 0.6).normalize();
    this.key.position.copy(centre).addScaledVector(dir, r * 6);
    this.key.target.position.copy(centre);
    const s = this.key.shadow.camera;
    const reach = r * 4;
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

  setBackdrop(hex) {
    this.backdrop = hex;
    this.scene.background = new THREE.Color(hex);
    this.dirty = true;
  }

  setShadow(on) {
    this.floor.visible = on;
    this.contact.visible = on;
    this.dirty = true;
  }

  // Put the camera where the whole book is in view for the current frame shape.
  frame(view = this.pose === 'flat' ? 'above' : 'threeQuarter') {
    if (!this.size) return;
    const r = this.size.length() / 2;
    const vFov = THREE.MathUtils.degToRad(FOV);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
    const dist = (r / Math.sin(Math.min(vFov, hFov) / 2)) * 1.12;
    const centre = new THREE.Vector3(0, this.size.y / 2, 0);
    const views = {
      front: [0, 4],
      threeQuarter: [-28, 9],
      spine: [-62, 7],
      back: [180, 6],
      above: [-22, 52],
    };
    const [az, el] = views[view].map(THREE.MathUtils.degToRad);
    this.camera.position.set(
      centre.x + dist * Math.sin(az) * Math.cos(el),
      centre.y + dist * Math.sin(el),
      centre.z + dist * Math.cos(az) * Math.cos(el)
    );
    this.controls.target.copy(centre);
    this.controls.minDistance = r * 1.3;
    this.controls.maxDistance = dist * 3;
    this.controls.update();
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
    if (transparent && type === 'image/png') {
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
