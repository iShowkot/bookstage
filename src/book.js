// The book as a real object. Built from the trim size and page count, so the
// spine is exactly as thick as the printed book will be. All units are metres.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makePageEdge } from './textures.js';

// How the printed surface catches light.
const FINISHES = {
  matte: { roughness: 0.62, clearcoat: 0, clearcoatRoughness: 0.5 },
  gloss: { roughness: 0.3, clearcoat: 0.85, clearcoatRoughness: 0.1 },
  soft: { roughness: 0.92, clearcoat: 0, clearcoatRoughness: 0.5 },
};

// Thickness of one page (one side of a leaf). Figures follow the spine-width
// formulas print-on-demand services publish: 0.0025 in for cream, 0.002252 in
// for white.
const PAGE_THICKNESS = { cream: 0.0000635, white: 0.0000572 };
const PAPER = { cream: '#efe6d2', white: '#f4f2ec' };

export const FORMATS = {
  paperback: { board: 0.0003, overhang: 0 },
  hardcover: { board: 0.0025, overhang: 0.003 },
};

export function bookDimensions({ format, width, height, pages, paper }) {
  const f = FORMATS[format];
  const block = Math.max(0.0015, pages * PAGE_THICKNESS[paper]);
  return {
    block,
    spine: block + f.board * 2, // width of the spine artwork
    W: width + f.overhang + f.board,
    H: height + f.overhang * 2,
    T: block + f.board * 2,
    coverW: width + f.overhang,
    coverH: height + f.overhang * 2,
  };
}

function tex(canvas, renderer) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export function buildBook(spec, art, renderer) {
  const { format, width: w, height: h, paper } = spec;
  const f = FORMATS[format];
  const d = bookDimensions(spec);
  const { block: T } = d;
  const c = f.board;
  const o = f.overhang;
  const group = new THREE.Group();
  const disposables = [];
  const keep = (x) => (disposables.push(x), x);

  const printed = (canvas) =>
    keep(
      new THREE.MeshPhysicalMaterial({
        map: keep(tex(canvas, renderer)),
        metalness: 0,
        ...FINISHES[spec.finish || 'matte'],
      })
    );
  const plain = (colour, roughness = 0.85) =>
    keep(new THREE.MeshStandardMaterial({ color: colour, roughness }));

  const paperHex = PAPER[paper];
  // A paperback cover is cut flush, exposing its white card core. A case
  // binding wraps the cover material around the board edge.
  const edge = plain(format === 'paperback' ? '#f1eee6' : art.spineColour, 0.7);
  const inside = plain(format === 'paperback' ? '#f1eee6' : '#ebe4d3');
  const front = printed(art.front);
  const back = printed(art.back);
  const spine = printed(art.spine);
  // The thin strips where the spine turns the corner onto each cover.
  const turn = plain(art.spineColour, 0.5);

  const add = (geo, mats, x, y, z) => {
    const m = new THREE.Mesh(keep(geo), mats);
    m.position.set(x, y, z);
    m.castShadow = true;
    group.add(m);
    return m;
  };

  // Page block. BoxGeometry face order: +x, -x, +y, -y, +z, -z.
  const edgeU = keep(tex(makePageEdge(paperHex, 'u'), renderer));
  const edgeV = keep(tex(makePageEdge(paperHex, 'v'), renderer));
  for (const t of [edgeU, edgeV]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const sheets = Math.max(1, T / 0.02);
  edgeU.repeat.set(sheets, 1);
  edgeV.repeat.set(1, sheets);
  const fore = keep(new THREE.MeshStandardMaterial({ map: edgeU, roughness: 0.95 }));
  const head = keep(new THREE.MeshStandardMaterial({ map: edgeV, roughness: 0.95 }));
  const hidden = plain(paperHex);
  add(new THREE.BoxGeometry(w, h, T), [fore, hidden, head, head, hidden, hidden], 0, 0, 0);

  // Front and back boards.
  const bw = w + o;
  const bh = h + o * 2;
  const bx = o / 2;
  // Case boards have softly rounded edges where the cover material wraps
  // over them; a paperback's cut card stays crisp.
  const board = () => (format === 'hardcover' ? new RoundedBoxGeometry(bw, bh, c, 3, c * 0.38) : new THREE.BoxGeometry(bw, bh, c));
  add(board(), [edge, edge, edge, edge, front, inside], bx, 0, T / 2 + c / 2);
  add(board(), [edge, edge, edge, edge, inside, back], bx, 0, -T / 2 - c / 2);
  // Spine.
  add(new THREE.BoxGeometry(c, bh, T + c * 2), [inside, spine, edge, edge, turn, turn], -w / 2 - c / 2, 0, 0);

  // Centre the whole object on its own bounding box.
  const shift = (c - o) / 2;
  for (const m of group.children) m.position.x += shift;

  group.userData = {
    dims: d,
    dispose() {
      for (const x of disposables) x.dispose();
    },
  };
  return group;
}
