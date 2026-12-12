// The scenes. Two kinds: sets built in code from simple geometry and
// generated textures, and real photographed places (see places.js) where the
// book rests on a small built surface in front of a 360° photograph.
//
// A scene describes: what it is made of (build), where the book or books go
// (arrange), how it is lit, where the camera starts and how far it may roam,
// and the few options that are safe to change.
import * as THREE from 'three';
import { PLACES } from './places.js';
import { MIXED_SHELF } from './shelf-books.js';
import { inkFor } from './textures.js';

const D2R = Math.PI / 180;

// ---------- generated textures ----------

function rng(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function canvasTex(c, repeatX = 1, repeatY = 1) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 8;
  return t;
}

function shade(hex, k) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return '#' + c.getHexString();
}

// Long-grain wood: streaks of slightly lighter and darker tone, with a seam
// between boards.
function woodTexture(base, boards = 4) {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const rnd = rng(11);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, S, S);
  const bh = S / boards;
  for (let b = 0; b < boards; b++) {
    ctx.fillStyle = shade(base, 0.9 + rnd() * 0.2);
    ctx.globalAlpha = 0.5;
    ctx.fillRect(0, b * bh, S, bh);
    ctx.globalAlpha = 1;
    for (let i = 0; i < 90; i++) {
      const y = b * bh + rnd() * bh;
      ctx.strokeStyle = shade(base, rnd() > 0.5 ? 0.78 : 1.14);
      ctx.globalAlpha = 0.06 + rnd() * 0.14;
      ctx.lineWidth = 0.6 + rnd() * 2.2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      const wob = (rnd() - 0.5) * 10;
      ctx.bezierCurveTo(S * 0.33, y + wob, S * 0.66, y - wob, S, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = shade(base, 0.45);
    ctx.fillRect(0, b * bh, S, 2);
  }
  ctx.globalAlpha = 1;
  return c;
}

function weaveTexture(base) {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const rnd = rng(5);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, S, S);
  const n = 8;
  for (let y = 0; y < S; y += n) {
    for (let x = 0; x < S; x += n) {
      const over = ((x + y) / n) % 2 === 0;
      ctx.fillStyle = shade(base, (over ? 1.07 : 0.9) + (rnd() - 0.5) * 0.06);
      ctx.fillRect(x + 1, y + 1, n - 1, n - 1);
    }
  }
  return c;
}

function plasterTexture(base) {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const rnd = rng(3);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#fff' : '#000';
    ctx.globalAlpha = 0.007;
    const r = 1 + rnd() * 5;
    ctx.fillRect(rnd() * S, rnd() * S, r, r);
  }
  return c;
}

export function gradientTexture(top, bottom) {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const WOODS = {
  oak: '#b3936b',
  walnut: '#6b4530',
  white: '#e9e5dc',
  black: '#2a2826',
};
const WOOD_OPTION = (id, label, def = 'oak') => ({
  id, label, type: 'swatch', default: WOODS[def], values: Object.values(WOODS),
});
const WALLS = ['#e8e4dc', '#d9d2c3', '#c6d0cc', '#b9c4d1', '#d7b9a6', '#7d8c86', '#3d4a52', '#26282b'];

function surface(mat, w, d, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.receiveShadow = true;
  return m;
}

function wall(mat, w, h, z) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(0, h / 2 - 0.5, z);
  m.receiveShadow = true;
  return m;
}

function woodMaterial(hex, repeatX, repeatY, boards) {
  return new THREE.MeshStandardMaterial({
    map: canvasTex(woodTexture(hex, boards), repeatX, repeatY),
    roughness: 0.62,
  });
}

function setWood(mat, hex, boards) {
  const { x, y } = mat.map.repeat;
  mat.map.dispose();
  mat.map = canvasTex(woodTexture(hex, boards), x, y);
  mat.needsUpdate = true;
}

function wallMaterial(hex) {
  return new THREE.MeshStandardMaterial({ map: canvasTex(plasterTexture('#ffffff'), 6, 3), color: hex, roughness: 0.95 });
}

function mug(colour = '#f2efe8') {
  const g = new THREE.Group();
  const pts = [
    [0.0, 0.0], [0.036, 0.0], [0.039, 0.004], [0.041, 0.09], [0.0395, 0.092],
    [0.037, 0.09], [0.035, 0.008], [0.0, 0.006],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const ceramic = new THREE.MeshPhysicalMaterial({ color: colour, roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.2, side: THREE.DoubleSide });
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 48), ceramic);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0055, 12, 32, Math.PI * 1.25), ceramic);
  handle.position.set(0.04, 0.048, 0);
  handle.rotation.z = -Math.PI * 0.625;
  const tea = new THREE.Mesh(new THREE.CircleGeometry(0.0355, 40), new THREE.MeshPhysicalMaterial({ color: '#8a4b1f', roughness: 0.08 }));
  tea.rotation.x = -Math.PI / 2;
  tea.position.y = 0.078;
  g.add(body, handle, tea);
  g.traverse((o) => o.isMesh && ((o.castShadow = true), (o.receiveShadow = true)));
  tea.castShadow = false;
  return g;
}

function pencil() {
  const g = new THREE.Group();
  const L = 0.165;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0036, L, 6), new THREE.MeshStandardMaterial({ color: '#d9a521', roughness: 0.45 }));
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0036, 0.016, 6), new THREE.MeshStandardMaterial({ color: '#d8b890', roughness: 0.8 }));
  tip.position.y = L / 2 + 0.008;
  const lead = new THREE.Mesh(new THREE.ConeGeometry(0.0012, 0.005, 6), new THREE.MeshStandardMaterial({ color: '#2b2b2b', roughness: 0.5 }));
  lead.position.y = L / 2 + 0.0145;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.012, 12), new THREE.MeshStandardMaterial({ color: '#b9b9b4', roughness: 0.3, metalness: 0.8 }));
  band.position.y = -L / 2 - 0.006;
  const rubber = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0036, 0.01, 12), new THREE.MeshStandardMaterial({ color: '#d98a86', roughness: 0.9 }));
  rubber.position.y = -L / 2 - 0.017;
  g.add(shaft, tip, lead, band, rubber);
  g.traverse((o) => o.isMesh && (o.castShadow = true));
  const lay = new THREE.Group();
  g.rotation.z = Math.PI / 2;
  g.position.y = 0.0034;
  lay.add(g);
  return lay;
}

// Anonymous neighbours for the shelf: muted cloth-bound volumes with no
// titles, so nothing competes with the writer's book.
const SHELF_TONES = ['#7b2f2a', '#28414f', '#c7b693', '#3b4a39', '#8a6a3f', '#1f1f22', '#a9a297', '#5c3f52', '#b0563a', '#31506b', '#d8cfb9', '#4a3a2c'];
// A plain printed spine for a shelf neighbour: title at the head, author at
// the foot, reading top to bottom. Kept small; these sit beside the writer's
// book and are never the subject. Made once per book and reused.
const spineCache = new Map();
function shelfSpine(colour, title, author, t, h) {
  const key = `${colour}|${title}|${t.toFixed(3)}|${h.toFixed(3)}`;
  if (spineCache.has(key)) return spineCache.get(key);
  const H = 640;
  const W = Math.max(16, Math.round((H * t) / h));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, W, H);
  ctx.translate(W / 2, H / 2);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = inkFor(colour);
  ctx.textBaseline = 'middle';
  const family = 'Georgia, "Noto Serif Bengali", "Noto Sans Bengali", "Noto Serif Devanagari", "Noto Sans Devanagari", "Nirmala UI", "Kohinoor Bangla", "Kohinoor Devanagari", "Noto Serif JP", "Noto Serif CJK JP", "Hiragino Mincho ProN", "Yu Mincho", "Noto Sans CJK JP", serif';
  const fit = (text, weight, px, max) => {
    do ctx.font = `${weight} ${px}px ${family}`;
    while (ctx.measureText(text).width > max && --px > 7);
  };
  const m = H * 0.07;
  fit(title, 600, Math.round(W * 0.52), (H - m * 2) * 0.6);
  ctx.textAlign = 'left';
  ctx.fillText(title, -H / 2 + m, 0);
  ctx.globalAlpha = 0.8;
  fit(author, 400, Math.round(W * 0.36), (H - m * 2) * 0.34);
  ctx.textAlign = 'right';
  ctx.fillText(author, H / 2 - m, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  spineCache.set(key, tex);
  return tex;
}

// Real first-edition covers (public domain, see scripts/fetch-covers.mjs),
// standing face out among the spines. Loaded once; until a cover arrives its
// book stands in plain cloth, and the picture is redrawn when it does.
const coverBase = `${import.meta.env.BASE_URL}covers/`;
let coverList = null;
const coverTex = new Map();
function shelfCovers() {
  coverList ??= fetch(`${coverBase}manifest.json`)
    .then((r) => (r.ok ? r.json() : { covers: [] }))
    .then((m) => m.covers || [])
    .catch(() => []);
  return coverList;
}
shelfCovers();
function coverMaterial(cover) {
  const mat = new THREE.MeshStandardMaterial({ color: '#8a7a64', roughness: 0.7 });
  const done = (tex) => {
    mat.map = tex;
    mat.color.set('#ffffff');
    mat.needsUpdate = true;
    dispatchEvent(new Event('bookstage-dirty'));
  };
  if (coverTex.has(cover.id)) done(coverTex.get(cover.id));
  else
    new THREE.TextureLoader().loadAsync(`${coverBase}${cover.id}.webp`).then((tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      coverTex.set(cover.id, tex);
      done(tex);
    }, () => {});
  return mat;
}
// Which covers face out, and where along each run of spines.
const FACE_OUT = { 1: [[4, 'gatsby'], [10, 'rashomon']], [-1]: [[5, 'kokoro'], [11, 'agnibeena']] };
let shelfCoverData = [];
shelfCovers().then((c) => {
  shelfCoverData = c;
  if (c.length) dispatchEvent(new Event('bookstage-shelf'));
});

function shelfBooks(group, fromX, dir, count, frontZ, seed, maxH, offset = 0) {
  const rnd = rng(seed);
  const titles = MIXED_SHELF;
  let x = fromX;
  const faces = new Map((FACE_OUT[dir] || []).map(([i, id]) => [i, shelfCoverData.find((c) => c.id === id)]).filter(([, c]) => c));
  for (let i = 0; i < count; i++) {
    const face = faces.get(i);
    if (face) {
      // A real cover, standing face out, leaning back a little against the wall.
      const h = Math.min(maxH, 0.2);
      const w = h * face.aspect;
      const t = 0.024;
      const cloth = new THREE.MeshStandardMaterial({ color: '#5b4a3a', roughness: 0.8 });
      const paper = new THREE.MeshStandardMaterial({ color: '#e7dfcc', roughness: 0.95 });
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), [paper, cloth, paper, paper, coverMaterial(face), cloth]);
      const lean = 0.09;
      m.rotation.x = -lean;
      m.position.set(x + (dir * (w + 0.004)) / 2, (h / 2) * Math.cos(lean) + (t / 2) * Math.sin(lean), frontZ - t / 2 - 0.004 - (h / 2) * Math.sin(lean));
      m.castShadow = m.receiveShadow = true;
      group.add(m);
      x += dir * (w + 0.006);
      continue;
    }
    const t = 0.016 + rnd() * 0.03;
    const h = Math.min(maxH, 0.17 + rnd() * 0.07);
    const d = 0.115 + rnd() * 0.04;
    const tone = SHELF_TONES[Math.floor(rnd() * SHELF_TONES.length)];
    const cloth = new THREE.MeshStandardMaterial({ color: tone, roughness: 0.82 });
    const paper = new THREE.MeshStandardMaterial({ color: '#e7dfcc', roughness: 0.95 });
    const [title, author] = titles[(offset + i) % titles.length];
    const spine = new THREE.MeshStandardMaterial({ map: shelfSpine(tone, title, author, t, h), roughness: 0.82 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(t, h, d), [cloth, cloth, paper, paper, spine, paper]);
    m.position.set(x + (dir * t) / 2, h / 2, frontZ - d / 2);
    m.castShadow = m.receiveShadow = true;
    // The last few lean, the way a not-quite-full shelf does.
    if (i === count - 1 && rnd() > 0.3) {
      m.rotation.z = -dir * 0.16;
      m.position.x += dir * h * 0.085;
      m.position.y -= 0.002;
    }
    group.add(m);
    x += dir * (t + 0.0008);
  }
}

// ---------- scenes ----------

const flat = (d, x, y, z, spin) => ({ p: [x, y + d.T / 2, z], r: [-Math.PI / 2, spin, 0] });

export const SCENES = {
  studio: {
    shadowFloor: true,
    views: true,
    poses: true,
    transparent: true,
    options: [{ id: 'backdrop', label: 'backdrop', type: 'swatch', default: '#e7e3dc', values: ['#e7e3dc', '#ffffff', '#cfd6d4', '#e9d9c6', '#c9b8a6', '#8c9a93', '#39424a', '#1b1b1a'], custom: true }],
    light: { az: 40, el: 58, intensity: 2.6, colour: '#ffffff', env: 0.55, radius: 10, map: 512, shadow: 0.26 },
    camera: { az: -28, el: 9, k: 1.12, polar: [2, 89], azRange: null },
    background: (o) => o.backdrop,
    build: () => ({ group: new THREE.Group(), apply() {}, layout() {} }),
    arrange(d, o, pose) {
      if (pose === 'flat') {
        return { books: [{ p: [0, d.T / 2, 0], r: [-Math.PI / 2, 0, 0] }], contacts: [{ x: 0, z: 0, w: d.W, d: d.H }], focus: { c: [0, d.T / 2, 0], r: Math.hypot(d.W, d.H, d.T) / 2 }, above: true };
      }
      return { books: [{ p: [0, d.H / 2, 0], r: [0, 0, 0] }], contacts: [{ x: 0, z: 0, w: d.W, d: d.T }], focus: { c: [0, d.H / 2, 0], r: Math.hypot(d.W, d.H, d.T) / 2 } };
    },
  },

  desk: {
    env: 'apartment',
    envTurn: 60,
    options: [WOOD_OPTION('table', 'optTable', 'oak'), { id: 'wall', label: 'optWall', type: 'swatch', default: WALLS[0], values: WALLS }],
    light: { az: -50, el: 52, intensity: 2.9, colour: '#fff3e2', env: 0.5, radius: 4, map: 1024, shadow: 0 },
    camera: { az: -16, el: 40, k: 1.0, polar: [18, 78], azRange: [-60, 60] },
    background: (o) => o.wall,
    build(o) {
      const group = new THREE.Group();
      const top = woodMaterial(o.table, 5, 3.4, 4);
      const wallMat = wallMaterial(o.wall);
      group.add(surface(top, 7, 3.6, 0, 0, 1.25), wall(wallMat, 9, 4, -0.55));
      const cup = mug();
      const pen = pencil();
      group.add(cup, pen);
      return {
        group,
        apply(id, v) {
          if (id === 'table') setWood(top, v, 4);
          if (id === 'wall') wallMat.color.set(v);
        },
        layout(d) {
          cup.position.set(d.W / 2 + 0.085, 0, -d.H / 2 + 0.04);
          cup.rotation.y = 0.6;
          pen.position.set(-d.W / 2 - 0.07, 0, 0.03);
          pen.rotation.y = 1.18;
        },
      };
    },
    arrange(d) {
      return {
        books: [flat(d, 0, 0, 0, 0.2)],
        contacts: [{ x: 0, z: 0, w: d.W, d: d.H, rot: 0.2 }],
        focus: { c: [0.02, 0, -0.01], r: Math.hypot(d.W, d.H) / 2 + 0.07 },
      };
    },
  },

  shelf: {
    options: [
      { id: 'display', label: 'optDisplay', type: 'choice', default: 'face', values: [['face', 'optFaceOut'], ['spine', 'optSpineOut']] },
      WOOD_OPTION('wood', 'optShelf', 'walnut'),
      { id: 'wall', label: 'optWall', type: 'swatch', default: WALLS[1], values: WALLS },
    ],
    light: { az: 28, el: 50, intensity: 2.3, colour: '#fff1dc', env: 0.6, radius: 5, map: 1024, shadow: 0 },
    camera: { az: -14, el: 5, k: 1.2, polar: [62, 93], azRange: [-42, 42] },
    background: (o) => o.wall,
    build(o) {
      const group = new THREE.Group();
      const wood = woodMaterial(o.wood, 3, 0.4, 2);
      const wallMat = wallMaterial(o.wall);
      const board = (y) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(5, 0.028, 0.26), wood);
        m.position.set(0, y - 0.014, -0.07);
        m.castShadow = m.receiveShadow = true;
        return m;
      };
      const lower = board(0);
      const upper = board(0.4);
      const back = wall(wallMat, 9, 4, -0.2);
      const neighbours = new THREE.Group();
      group.add(lower, upper, back, neighbours);
      return {
        group,
        apply(id, v) {
          if (id === 'wood') setWood(wood, v, 2);
          if (id === 'wall') wallMat.color.set(v);
        },
        layout(d, opts) {
          const gap = Math.max(d.H + 0.07, 0.3);
          upper.position.y = gap + 0.014 + 0.028;
          neighbours.clear();
          const half = opts.display === 'spine' ? d.T / 2 + 0.001 : d.W / 2 + 0.035;
          shelfBooks(neighbours, half, 1, 16, 0.045, 31, gap - 0.03, 0);
          shelfBooks(neighbours, -half, -1, 16, 0.045, 77, gap - 0.03, 16);
        },
      };
    },
    arrange(d, o) {
      if (o.display === 'spine') {
        return {
          books: [{ p: [0, d.H / 2, 0.045 - d.W / 2], r: [0, Math.PI / 2, 0] }],
          contacts: [],
          focus: { c: [0, d.H / 2, 0.04], r: d.H * 0.62 },
        };
      }
      const lean = 0.1;
      return {
        books: [{ p: [0, (d.H / 2) * Math.cos(lean) + (d.T / 2) * Math.sin(lean), -0.02], r: [-lean, 0, 0] }],
        contacts: [{ x: 0, z: -0.02, w: d.W, d: d.T + 0.02 }],
        focus: { c: [0, d.H / 2, 0], r: Math.hypot(d.W, d.H) / 2 + 0.03 },
      };
    },
  },

  store: {
    env: 'hall',
    options: [WOOD_OPTION('table', 'optTable', 'white'), { id: 'wall', label: 'optWall', type: 'swatch', default: WALLS[6], values: WALLS }],
    light: { az: 35, el: 60, intensity: 2.8, colour: '#fff6ea', env: 0.6, radius: 5, map: 1024, shadow: 0 },
    camera: { az: 14, el: 20, k: 1.0, polar: [30, 86], azRange: [-65, 65] },
    background: (o) => o.wall,
    build(o) {
      const group = new THREE.Group();
      const top = woodMaterial(o.table, 5, 4, 5);
      const wallMat = wallMaterial(o.wall);
      group.add(surface(top, 8, 5, 0, 0, 1), wall(wallMat, 12, 5, -1.5));
      return {
        group,
        apply(id, v) {
          if (id === 'table') setWood(top, v, 5);
          if (id === 'wall') wallMat.color.set(v);
        },
        layout() {},
      };
    },
    arrange(d) {
      const n = Math.max(3, Math.min(7, Math.round(0.07 / d.T)));
      const sx = -d.W * 0.5;
      const jitter = [0.05, -0.03, 0.02, -0.06, 0.04, -0.02, 0.03];
      const books = [];
      for (let i = 0; i < n; i++) books.push({ p: [sx + jitter[i] * 0.05, d.T / 2 + i * d.T * 1.01, 0.03], r: [-Math.PI / 2, 0.12 + jitter[i], 0] });
      const ux = d.W * 0.62;
      books.push({ p: [ux, d.H / 2, -d.H * 0.32], r: [0, -0.32, 0] });
      const top = Math.max(d.H, n * d.T);
      return {
        books,
        contacts: [
          { x: sx, z: 0.03, w: d.W, d: d.H, rot: 0.12 },
          { x: ux, z: -d.H * 0.32, w: d.W, d: d.T, rot: -0.32 },
        ],
        focus: { c: [0.03, top * 0.42, -0.04], r: Math.hypot(d.W * 2.3, top, d.H) / 2 },
      };
    },
  },

  nook: {
    env: 'sunset',
    envTurn: -40,
    options: [{ id: 'fabric', label: 'optFabric', type: 'swatch', default: '#d9cdb8', values: ['#d9cdb8', '#c79a3e', '#93a086', '#b86a4b', '#7a8ea3', '#4a4744'] }],
    light: { az: -62, el: 38, intensity: 3.1, colour: '#ffd9ae', env: 0.32, radius: 5, map: 1024, shadow: 0 },
    camera: { az: 12, el: 50, k: 1.0, polar: [14, 66], azRange: [-70, 70] },
    background: (o) => shade(o.fabric, 0.42),
    build(o) {
      const group = new THREE.Group();
      const cloth = new THREE.MeshStandardMaterial({ map: canvasTex(weaveTexture('#ffffff'), 90, 90), color: o.fabric, roughness: 1 });
      // A blanket is never flat: low rolling folds, flattened where the book rests.
      const geo = new THREE.PlaneGeometry(5, 5, 180, 180);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const r = Math.hypot(x, y);
        const calm = THREE.MathUtils.smoothstep(r, 0.16, 0.42);
        const z = (Math.sin(x * 9 + y * 4) * 0.009 + Math.sin(y * 13 - x * 5) * 0.006 + Math.sin(x * 23) * 0.002) * calm;
        pos.setZ(i, z - 0.0005);
      }
      geo.computeVertexNormals();
      const blanket = new THREE.Mesh(geo, cloth);
      blanket.rotation.x = -Math.PI / 2;
      blanket.receiveShadow = true;
      const cup = mug('#e9e2d4');
      group.add(blanket, cup);
      return {
        group,
        apply(id, v) {
          if (id === 'fabric') cloth.color.set(v);
        },
        layout(d) {
          cup.position.set(-d.W / 2 - 0.075, 0.002, -d.H / 2 + 0.02);
          cup.rotation.y = 2.4;
        },
      };
    },
    arrange(d) {
      return {
        books: [flat(d, 0, 0, 0, -0.28)],
        contacts: [{ x: 0, z: 0, w: d.W, d: d.H, rot: -0.28 }],
        focus: { c: [-0.02, 0, -0.01], r: Math.hypot(d.W, d.H) / 2 + 0.06 },
      };
    },
  },

  floating: {
    views: true,
    transparent: true,
    noContact: true,
    options: [{ id: 'backdrop', label: 'backdrop', type: 'swatch', default: '#24343f', values: ['#24343f', '#7a2d2a', '#c9793c', '#e6d9c3', '#5d7a63', '#3c3558', '#e9e9e6', '#161616'], custom: true }],
    light: { az: 35, el: 50, intensity: 2.8, colour: '#ffffff', env: 0.6, radius: 10, map: 512, shadow: 0 },
    camera: { az: 0, el: 2, k: 1.2, polar: [20, 160], azRange: null },
    background: (o) => gradientTexture(shade(o.backdrop, 1.18), shade(o.backdrop, 0.62)),
    build: () => ({ group: new THREE.Group(), apply() {}, layout() {} }),
    arrange(d) {
      return {
        books: [{ p: [0, 0, 0], r: [-0.14, -0.52, 0.1] }],
        contacts: [],
        focus: { c: [0, 0, 0], r: Math.hypot(d.W, d.H, d.T) / 2 },
      };
    },
  },
};

// ---------- real places ----------

// A table top, a slatted outdoor table or a stone ledge: just enough built
// surface for the book to rest on. Everything around it is the photograph.
const PLANKS = { weathered: '#9a8f80', oak: '#b3936b', teak: '#8a5f3c', white: '#e4e1d8', green: '#4d6b52' };
const STONES = ['#b9b5ac', '#8f8c86', '#d9d4c8', '#5f6163', '#a99a86'];

function stoneTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const rnd = rng(9);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = rnd() > 0.55 ? '#000' : '#fff';
    ctx.globalAlpha = 0.02 + rnd() * 0.05;
    const r = 0.5 + rnd() * 2.2;
    ctx.beginPath();
    ctx.arc(rnd() * S, rnd() * S, r, 0, 7);
    ctx.fill();
  }
  return c;
}

const TOP_R = 0.46;

function placeSurface(kind, colour) {
  const group = new THREE.Group();
  let recolour;
  if (kind === 'planks') {
    const wood = woodMaterial(colour, 3, 0.25, 1);
    const slats = 13;
    const sw = 0.095;
    const gap = 0.008;
    for (let i = 0; i < slats; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.026, sw), wood);
      m.position.set(0, -0.013, (i - (slats - 1) / 2) * (sw + gap));
      m.receiveShadow = true;
      group.add(m);
    }
    recolour = (v) => setWood(wood, v, 1);
  } else {
    const stone = kind === 'stone';
    const mat = stone
      ? new THREE.MeshStandardMaterial({ map: canvasTex(stoneTexture(), 3, 3), color: colour, roughness: 0.86 })
      : woodMaterial(colour, 1.6, 1.6, 5);
    if (!stone) mat.roughness = 0.5;
    // A round top with a softly turned edge.
    const edge = 0.006;
    const pts = [[0, 0], [TOP_R - edge, 0], [TOP_R - edge * 0.3, -edge * 0.3], [TOP_R, -edge], [TOP_R, -0.03], [0, -0.03]].map(([x, y]) => new THREE.Vector2(x, y));
    const top = new THREE.Mesh(new THREE.LatheGeometry(pts, 96), mat);
    // Lathe UVs wrap around the axis; lay the grain flat across the top instead.
    const pos = top.geometry.attributes.position;
    const uv = top.geometry.attributes.uv;
    // The rim takes one flat tone from the middle of the texture.
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < -edge * 0.5) uv.setXY(i, 0.5, 0.5);
      else uv.setXY(i, pos.getX(i) / (TOP_R * 2) + 0.5, pos.getZ(i) / (TOP_R * 2) + 0.5);
    }
    top.receiveShadow = true;
    group.add(top);
    recolour = stone ? (v) => mat.color.set(v) : (v) => setWood(mat, v, 5);
  }
  // Catches the book's shadow without adding light of its own, so the
  // surface keeps the brightness the photograph gives it.
  const catcher = new THREE.Mesh(
    kind === 'planks' ? new THREE.PlaneGeometry(1.5, 1.33) : new THREE.CircleGeometry(TOP_R - 0.004, 64),
    new THREE.ShadowMaterial({ opacity: 0.3 })
  );
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.y = 0.0002;
  catcher.receiveShadow = true;
  group.add(catcher);
  return { group, catcher, recolour };
}

function placeScene(place) {
  const tones = place.surface === 'stone' ? STONES : Object.values(place.surface === 'planks' ? PLANKS : WOODS);
  const first = place.surface === 'stone' ? STONES[0] : (place.surface === 'planks' ? PLANKS : WOODS)[place.wood];
  return {
    place: place.id,
    label: place.label,
    tone: place.tone,
    fov: 30,
    views: true,
    poses: true,
    options: [{ id: 'surface', label: place.surface === 'stone' ? 'optStone' : 'optTable', type: 'swatch', default: first, values: tones }],
    // The key light here only casts the shadow; its direction, softness and
    // strength are read from the photograph when it loads (see stage.js).
    light: { az: 40, el: 50, intensity: 0.0001, colour: '#ffffff', env: 1, radius: 5, map: 1024, shadow: 0 },
    camera: { az: -24, el: 9, k: 1.3, polar: [30, 87], azRange: null },
    background: () => place.tone,
    build(o) {
      const s = placeSurface(place.surface, o.surface);
      return { group: s.group, catcher: s.catcher, apply: (id, v) => id === 'surface' && s.recolour(v), layout() {} };
    },
    arrange(d, o, pose) {
      if (pose === 'flat') {
        return { books: [flat(d, 0, 0, 0, 0.25)], contacts: [{ x: 0, z: 0, w: d.W, d: d.H, rot: 0.25 }], focus: { c: [0, d.T / 2, 0], r: Math.hypot(d.W, d.H, d.T) / 2 }, above: true };
      }
      return { books: [{ p: [0, d.H / 2, 0], r: [0, 0, 0] }], contacts: [{ x: 0, z: 0, w: d.W, d: d.T }], focus: { c: [0, d.H / 2, 0], r: Math.hypot(d.W, d.H, d.T) / 2 } };
    },
  };
}

for (const place of PLACES) SCENES[place.id] = placeScene(place);

export const PLACE_ORDER = PLACES.map((p) => p.id);
export const SET_ORDER = ['studio', 'floating', 'desk', 'shelf', 'store', 'nook'];
export const defaultsFor = (id) => Object.fromEntries(SCENES[id].options.map((o) => [o.id, o.default]));
export { D2R };
