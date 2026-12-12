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
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { placeFile } from './places.js';

const base = `${import.meta.env.BASE_URL}shots/`;
const D2R = Math.PI / 180;

export const SHOTS = [{ id: 'grass-standing', label: 'shotGrassStanding', tone: '#55683a' }];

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
        const [plate, front, shadeImg, sky] = await Promise.all([
          image(`${base}${id}-plate.jpg`),
          image(`${base}${id}-front.webp`),
          image(`${base}${id}-shade.png`),
          new HDRLoader().loadAsync(placeFile(meta.sky.place || 'park', 'light.hdr')),
        ]);
        sky.mapping = THREE.EquirectangularReflectionMapping;
        const shade = new THREE.Texture(shadeImg);
        shade.colorSpace = THREE.NoColorSpace;
        shade.needsUpdate = true;
        return { id, meta, plate, front, shade, sky };
      })().catch((e) => {
        cache.delete(id);
        throw e;
      })
    );
  }
  return cache.get(id);
}

// The last step of the book's render: multiply by the shading map in linear
// light, then the same film response the photograph was given.
const finish = new THREE.ShaderMaterial({
  uniforms: { tBook: { value: null }, tShade: { value: null }, gain: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    uniform sampler2D tBook; uniform sampler2D tShade; uniform float gain; varying vec2 vUv;
    void main() {
      vec4 book = texture2D(tBook, vUv);
      // Stored halved and gamma-encoded; see shots/scene.py.
      vec3 shade = pow(texture2D(tShade, vUv).rgb, vec3(2.2)) * 2.0;
      gl_FragColor = vec4(book.rgb * shade * gain, book.a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  blending: THREE.NoBlending,
  depthTest: false,
  depthWrite: false,
});
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), finish);
const quadScene = new THREE.Scene().add(quad);
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

// Draw `book` (a group built by buildBook, with userData.dims) into the shot.
// Returns a 2D canvas holding the finished picture.
export function composeShot(shot, book, renderer, { debug } = {}) {
  const { meta, plate, front } = shot;
  const W = plate.naturalWidth;
  const H = plate.naturalHeight;

  // The book, standing exactly where the sample stood. Other trim sizes keep
  // the same resting point: bottom edge and front face when standing, centre
  // and underside when lying. Anything larger than the stand-in is scaled to fit.
  const d = book.userData.dims;
  const [sw, sh, st] = meta.book.size;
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
  const sheen = [];
  copy.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      if (m.isMeshPhysicalMaterial) sheen.push([m, m.specularIntensity]), (m.specularIntensity = 1);
    }
  });

  const scene = new THREE.Scene();
  scene.environment = shot.sky;
  scene.environmentRotation.y = (180 - meta.sky.turn) * D2R;
  scene.environmentIntensity = meta.sky.strength;
  const [dx, dy, dz] = meta.sun.direction;
  const sun = new THREE.DirectionalLight(new THREE.Color().setRGB(...meta.sun.colour, THREE.LinearSRGBColorSpace), meta.sun.energy);
  sun.position.set(dx, dz, -dy).multiplyScalar(10);
  scene.add(copy, sun, sun.target);

  const camera = new THREE.PerspectiveCamera(meta.camera.fovY, W / H, 0.02, 60);
  camera.matrixAutoUpdate = false;
  camera.matrix.copy(fromBlender(meta.camera.matrix));
  camera.updateMatrixWorld(true);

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
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 2 ** meta.exposure;
  finish.uniforms.tBook.value = target.texture;
  finish.uniforms.tShade.value = shot.shade;
  renderer.clear();
  renderer.render(quadScene, quadCam);

  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const ctx = out.getContext('2d');
  if (debug !== 'book') ctx.drawImage(plate, 0, 0, W, H);
  ctx.drawImage(renderer.domElement, 0, 0, W, H);
  if (debug !== 'book' && debug !== 'nofront') ctx.drawImage(front, 0, 0, W, H);

  target.dispose();
  for (const [m, v] of sheen) m.specularIntensity = v;
  renderer.setRenderTarget(keep.target);
  renderer.toneMapping = keep.tone;
  renderer.toneMappingExposure = keep.exposure;
  renderer.setClearColor(keep.clear, keep.alpha);
  renderer.setPixelRatio(keep.ratio);
  renderer.setSize(keep.size.x, keep.size.y, false);
  return out;
}
