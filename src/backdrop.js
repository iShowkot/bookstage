// The writer's own photograph as the background.
//
// Nothing is known about the photo's camera or light, so this is a
// composite, not a re-photograph: the book is drawn by a 50 mm-ish camera at
// the height of its own middle, sized and placed where the writer drags it,
// and lit from what the photo itself shows — its brightness sets the
// exposure, its average colour tints the light, a soft shadow sits under the
// book. Effects use the same camera, so they fall in front of and behind it.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const FOV = 30; // vertical, degrees
const MAX_SIDE = 2400; // a photo larger than this is shrunk to it

export const PLACE_DEFAULT = { x: 0.5, y: 0.8, size: 0.42, turn: -18, light: -0.5, shadow: 0.6 };

// Read a photo file and keep it at a workable size, with what the lighting
// needs to know about it.
export async function loadBackdrop(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const W = Math.round(bitmap.width * k);
  const H = Math.round(bitmap.height * k);
  const plate = document.createElement('canvas');
  plate.width = W;
  plate.height = H;
  plate.getContext('2d').drawImage(bitmap, 0, 0, W, H);
  bitmap.close?.();
  // The canvas stands in for an <img> where the rest of the app expects one.
  plate.naturalWidth = W;
  plate.naturalHeight = H;

  // Its average colour and brightness, in linear light.
  const probe = document.createElement('canvas');
  probe.width = probe.height = 24;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(plate, 0, 0, 24, 24);
  const px = ctx.getImageData(0, 0, 24, 24).data;
  const sum = [0, 0, 0];
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  for (let i = 0; i < px.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += lin(px[i + c]);
  const mean = sum.map((v) => v / (px.length / 4));
  const lum = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2];
  return { id: 'yours', yours: true, plate, mean, lum, name: file.name };
}

let roomEnv = null;
function environment(renderer) {
  if (!roomEnv) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  }
  return roomEnv;
}

// Camera, light and the placed book for one photo and one placement. Each
// call makes its own copy of the book, so the picture and the effects layer
// can each have one.
export function backdropRig(bg, book, place, renderer) {
  const { plate, mean, lum } = bg;
  const W = plate.naturalWidth;
  const H = plate.naturalHeight;
  const d = book.userData.dims;
  const tan = Math.tan(((FOV / 2) * Math.PI) / 180);
  // Far enough that the book is `size` of the picture's height.
  const F = d.H / (place.size * 2 * tan);
  const frameH = 2 * F * tan;
  const frameW = frameH * (W / H);

  const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.02, 60);
  camera.position.set(0, 0, F);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

  // The base of the book where the writer put it; the book stands on it.
  const base = new THREE.Vector3((place.x - 0.5) * frameW, (0.5 - place.y) * frameH, 0);
  const copy = book.clone();
  copy.position.set(base.x, base.y + d.H / 2, 0);
  copy.rotation.y = (place.turn * Math.PI) / 180;
  copy.updateMatrixWorld(true);

  const scene = new THREE.Scene();
  scene.environment = environment(renderer);
  // Light tinted toward the photo's own colour, never all the way.
  const peak = Math.max(...mean, 1e-4);
  const tint = new THREE.Color().setRGB(...mean.map((v) => 0.55 + 0.45 * (v / peak)), THREE.LinearSRGBColorSpace);
  scene.environmentIntensity = 0.55 + 0.6 * Math.min(1, lum * 4);
  const key = new THREE.DirectionalLight(tint, 1.6 + 1.4 * Math.min(1, lum * 4));
  const side = place.light; // -1 from the left .. 1 from the right
  key.position.set(side * 6, 5, 6 - Math.abs(side) * 3).add(copy.position);
  key.target.position.copy(copy.position);
  scene.add(key, key.target);

  const exposure = THREE.MathUtils.clamp(0.35 + Math.sqrt(lum) * 1.6, 0.45, 1.2);
  return {
    id: 'yours',
    W,
    H,
    scene,
    camera,
    copy,
    book: copy,
    base,
    standing: true,
    // Particles fall through the whole picture and leave at its foot.
    grassTop: -frameH / 2 - 0.15,
    density: 1,
    dof: { focus: F, fstop: 5.6, lens: 12 / tan, sensor: 24 },
    film: null,
    exposure,
    frameW,
    frameH,
  };
}

// The photo with the book in it, as a canvas. `scale` < 1 for a quick
// preview while dragging.
export function composeBackdrop(bg, book, renderer, place, { scale = 1 } = {}) {
  const rig = backdropRig(bg, book, place, renderer);
  const W = Math.max(2, Math.round(rig.W * scale));
  const H = Math.max(2, Math.round(rig.H * scale));
  rig.scene.add(rig.copy);

  const keep = {
    size: renderer.getSize(new THREE.Vector2()),
    ratio: renderer.getPixelRatio(),
    tone: renderer.toneMapping,
    exposure: renderer.toneMappingExposure,
    target: renderer.getRenderTarget(),
    clear: renderer.getClearColor(new THREE.Color()),
    alpha: renderer.getClearAlpha(),
    shadows: renderer.shadowMap.enabled,
  };
  renderer.setRenderTarget(null);
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = rig.exposure;
  renderer.clear();
  renderer.render(rig.scene, rig.camera);

  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const ctx = out.getContext('2d');
  ctx.drawImage(bg.plate, 0, 0, W, H);

  // A soft shadow where the book meets the ground: its footprint, seen from
  // the camera, spread and pushed away from the light.
  if (place.shadow > 0) {
    const toPx = (v) => {
      const p = v.clone().project(rig.camera);
      return [(p.x * 0.5 + 0.5) * W, (0.5 - p.y * 0.5) * H];
    };
    const d = book.userData.dims;
    const [cx, cy] = toPx(rig.base);
    const turn = (place.turn * Math.PI) / 180;
    const half = (d.W / 2) * Math.abs(Math.cos(turn)) + (d.T / 2) * Math.abs(Math.sin(turn));
    const [ex] = toPx(rig.base.clone().add(new THREE.Vector3(half, 0, 0)));
    const rx = Math.abs(ex - cx) * 1.25;
    const ry = Math.max(3, rx * 0.12);
    const shift = -place.light * rx * 0.35;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(0,0,0,${0.55 * place.shadow})`);
    g.addColorStop(0.55, `rgba(0,0,0,${0.3 * place.shadow})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(cx + shift, cy);
    ctx.scale(rx, ry);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.drawImage(renderer.domElement, 0, 0, W, H);

  renderer.setRenderTarget(keep.target);
  renderer.toneMapping = keep.tone;
  renderer.toneMappingExposure = keep.exposure;
  renderer.setClearColor(keep.clear, keep.alpha);
  renderer.setPixelRatio(keep.ratio);
  renderer.setSize(keep.size.x, keep.size.y, false);
  return out;
}
