import { Stage } from './stage.js';
import { buildBook, bookDimensions } from './book.js';
import {
  loadImageFile,
  makeSampleCover,
  makeSpine,
  makeBack,
  sliceWrap,
  spineColourOf,
} from './textures.js';
import { setLanguage, t } from './i18n.js';
import { SCENES } from './scenes.js';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const params = new URLSearchParams(location.search);
const STILL = params.has('still'); // for automated checks: no render loop

// Trim sizes in millimetres (width, height).
const TRIMS = [
  ['5 × 8 in', 127, 203],
  ['5.25 × 8 in', 133, 203],
  ['5.5 × 8.5 in (Demy)', 140, 216],
  ['6 × 9 in', 152, 229],
  ['A5', 148, 210],
  ['B5', 176, 250],
  ['A4', 210, 297],
  ['Square 8.5 in', 216, 216],
];

const FRAMES = {
  free: { aspect: null, sizes: [1600, 2400, 3840] },
  square: { aspect: 1, sizes: [1080, 2000, 3000] },
  portrait: { aspect: 4 / 5, sizes: [1350, 2000, 3000] },
  story: { aspect: 9 / 16, sizes: [1920, 2560, 3840] },
  wide: { aspect: 16 / 9, sizes: [1920, 2560, 3840] },
};

const state = {
  format: 'paperback',
  trim: 2,
  widthMm: 140,
  heightMm: 216,
  pages: 280,
  paper: 'cream',
  finish: 'matte',
  title: 'The Long Monsoon',
  author: 'Your Name Here',
  front: makeSampleCover(),
  spine: null,
  back: null,
  wrap: null,
  isSample: true,
  pose: 'standing',
  frame: 'free',
  size: 1,
  type: 'png',
};

setLanguage('en');
const stage = new Stage($('#canvas'));

// ---------- the book ----------

const spec = () => ({
  format: state.format,
  width: state.widthMm / 1000,
  height: state.heightMm / 1000,
  pages: state.pages,
  paper: state.paper,
  finish: state.finish,
});

function rebuild() {
  const s = spec();
  const d = bookDimensions(s);
  let { front, spine, back } = state;
  if (state.wrap) {
    ({ front, spine, back } = sliceWrap(state.wrap, { widthM: d.coverW, spineM: d.spine }));
  }
  const spineColour = spineColourOf(front);
  const tooThin = d.spine < 0.006;
  spine ??= makeSpine({
    widthM: d.spine,
    heightM: d.coverH,
    colour: spineColour,
    title: state.title.trim(),
    author: state.author.trim(),
  });
  back ??= makeBack({ colour: spineColour, aspect: d.coverW / d.coverH });
  stage.setBook(buildBook(s, { front, spine, back, spineColour }, stage.renderer));

  $('#spineMm').textContent = `${(d.spine * 1000).toFixed(1)} mm`;
  const ownSpine = Boolean(state.spine || state.wrap);
  $('#spineText').hidden = ownSpine;
  $('#thin').hidden = ownSpine || !tooThin;
  refreshSlots();
}

let rebuildTimer;
const rebuildSoon = () => {
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(rebuild, 120);
};

function refreshSlots() {
  const set = (name, mine, label) => {
    const el = $(`[data-slot="${name}"]`);
    $('.state', el).textContent = label;
    $('[data-act="choose"]', el).textContent = t(mine ? 'replace' : 'choose');
    const clear = $('[data-act="clear"]', el);
    if (clear) clear.hidden = !mine;
  };
  const wrap = Boolean(state.wrap);
  set('front', !state.isSample, state.isSample ? 'Sample' : '✓');
  set('spine', Boolean(state.spine), state.spine || wrap ? '✓' : t('auto'));
  set('back', Boolean(state.back), state.back || wrap ? '✓' : t('auto'));
  set('wrap', wrap, wrap ? '✓' : '');
}

// Pick the trim size that fits the artwork, so nothing is ever stretched.
function matchTrim(aspect) {
  const current = state.widthMm / state.heightMm;
  if (Math.abs(current - aspect) / aspect < 0.015) return false;
  let best = -1;
  let bestErr = 0.02;
  TRIMS.forEach(([, w, h], i) => {
    const err = Math.abs(w / h - aspect) / aspect;
    if (err < bestErr) [best, bestErr] = [i, err];
  });
  if (best >= 0) {
    state.trim = best;
    [, state.widthMm, state.heightMm] = TRIMS[best];
  } else {
    state.trim = -1;
    state.widthMm = Math.round(state.heightMm * aspect);
  }
  syncSizeInputs();
  return true;
}

async function takeFile(file, slot) {
  if (!file) return;
  let canvas;
  try {
    canvas = await loadImageFile(file);
  } catch {
    return toast(t('badImage'));
  }
  let matched = false;
  if (slot === 'wrap') {
    state.wrap = canvas;
    state.spine = state.back = null;
    state.isSample = false;
    // A wrap is two covers plus the spine wide; solve for the cover width.
    const d = bookDimensions(spec());
    const coverW = ((canvas.width / canvas.height) * d.coverH - d.spine) / 2;
    if (coverW > 0.03) matched = matchTrim(coverW / d.coverH);
  } else if (slot === 'front') {
    state.front = canvas;
    state.wrap = null;
    if (state.isSample) state.title = state.author = '';
    state.isSample = false;
    $('#title').value = state.title;
    $('#author').value = state.author;
    matched = matchTrim(canvas.width / canvas.height);
  } else {
    state[slot] = canvas;
  }
  $('#invite').hidden = true;
  stage.controls.autoRotate = false;
  rebuild();
  stage.frame();
  if (matched) toast(t('matched'));
}

// ---------- controls ----------

function group(name, get, set) {
  const root = $(`[data-group="${name}"]`);
  const paint = () => $$('button', root).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === get())));
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    set(b.dataset.value);
    paint();
  });
  paint();
  return paint;
}

function syncSizeInputs() {
  $('#trim').value = String(state.trim);
  $('#customSize').hidden = state.trim !== -1;
  $('#w').value = state.widthMm;
  $('#h').value = state.heightMm;
}

const clamp = (v, lo, hi, fallback) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);

function initControls() {
  // Tabs
  $$('.tabs button').forEach((tab) =>
    tab.addEventListener('click', () => {
      $$('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b === tab)));
      $$('.pane').forEach((p) => (p.hidden = p.dataset.pane !== tab.dataset.tab));
    })
  );

  // Artwork slots
  const input = $('#file');
  let target = 'front';
  const pick = (slot) => {
    target = slot;
    input.value = '';
    input.click();
  };
  input.addEventListener('change', () => takeFile(input.files[0], target));
  $('#pick').addEventListener('click', () => pick('front'));
  $$('.slot').forEach((el) => {
    $('[data-act="choose"]', el).addEventListener('click', () => pick(el.dataset.slot));
    $('[data-act="clear"]', el)?.addEventListener('click', () => {
      state[el.dataset.slot] = null;
      rebuild();
    });
  });

  // Book
  $('#title').value = state.title;
  $('#author').value = state.author;
  $('#title').addEventListener('input', (e) => ((state.title = e.target.value), rebuildSoon()));
  $('#author').addEventListener('input', (e) => ((state.author = e.target.value), rebuildSoon()));
  group('format', () => state.format, (v) => ((state.format = v), rebuild(), stage.frame()));
  group('paper', () => state.paper, (v) => ((state.paper = v), rebuild()));
  group('finish', () => state.finish, (v) => ((state.finish = v), rebuild()));

  const trim = $('#trim');
  TRIMS.forEach(([name], i) => trim.add(new Option(name, i)));
  trim.add(new Option(t('custom'), -1));
  trim.addEventListener('change', () => {
    state.trim = Number(trim.value);
    if (state.trim >= 0) [, state.widthMm, state.heightMm] = TRIMS[state.trim];
    syncSizeInputs();
    rebuild();
    stage.frame();
  });
  for (const [id, key, lo, hi] of [['#w', 'widthMm', 60, 400], ['#h', 'heightMm', 60, 500]]) {
    $(id).addEventListener('change', (e) => {
      state[key] = clamp(e.target.valueAsNumber, lo, hi, state[key]);
      e.target.value = state[key];
      rebuild();
      stage.frame();
    });
  }
  $('#pages').value = state.pages;
  $('#pages').addEventListener('input', (e) => {
    state.pages = clamp(e.target.valueAsNumber, 24, 1500, state.pages);
    rebuildSoon();
  });
  $('#pages').addEventListener('change', (e) => (e.target.value = state.pages));
  syncSizeInputs();

  // Scene
  group('scene', () => stage.sceneId, (v) => {
    stage.controls.autoRotate = false;
    stage.setScene(v);
    syncScene();
  });
  group('pose', () => state.pose, (v) => ((state.pose = v), stage.setPose(v)));
  $('#light').addEventListener('input', (e) => stage.setLightAngle(e.target.valueAsNumber));
  $('#shadow').addEventListener('change', (e) => stage.setShadow(e.target.checked));
  syncScene();

  // Views
  $$('.views button').forEach((b) =>
    b.addEventListener('click', () => {
      stage.controls.autoRotate = false;
      stage.frame(b.dataset.view);
    })
  );

  // Export
  group('frame', () => state.frame, (v) => ((state.frame = v), fillSizes(), layout(), stage.frame()));
  group('type', () => state.type, (v) => (state.type = v));
  $('#res').addEventListener('change', (e) => (state.size = Number(e.target.value)));
  $('#download').addEventListener('click', download);
  fillSizes();
}

// Show only the controls the current scene can honour.
function syncScene() {
  const def = SCENES[stage.sceneId];
  $('#views').hidden = !def.views;
  $('#poseBlock').hidden = !def.poses;
  $('#light').value = stage.lightAngle;
  const box = $('#sceneOptions');
  box.replaceChildren();
  for (const opt of def.options) {
    const h = document.createElement('h2');
    h.textContent = t(opt.label);
    box.append(h);
    if (opt.type === 'choice') {
      const seg = document.createElement('div');
      seg.className = 'seg';
      for (const [value, label] of opt.values) {
        const b = document.createElement('button');
        b.textContent = t(label);
        b.setAttribute('aria-pressed', String(stage.opts[opt.id] === value));
        b.addEventListener('click', () => {
          stage.setOption(opt.id, value);
          [...seg.children].forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        });
        seg.append(b);
      }
      box.append(seg);
      continue;
    }
    const row = document.createElement('div');
    row.className = 'swatches';
    const paint = () => [...row.querySelectorAll('button')].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.c === stage.opts[opt.id])));
    for (const c of opt.values) {
      const b = document.createElement('button');
      b.dataset.c = c;
      b.style.background = c;
      b.setAttribute('aria-label', `${t(opt.label)} ${c}`);
      b.addEventListener('click', () => (stage.setOption(opt.id, c), paint()));
      row.append(b);
    }
    if (opt.custom) {
      const custom = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'color';
      input.value = stage.opts[opt.id];
      input.setAttribute('aria-label', t('custom'));
      input.addEventListener('input', () => (stage.setOption(opt.id, input.value), paint()));
      custom.append(input);
      row.append(custom);
    }
    paint();
    box.append(row);
  }
}

function exportSize(index = state.size) {
  const f = FRAMES[state.frame];
  const aspect = f.aspect ?? stage.camera.aspect;
  const long = f.sizes[index];
  return aspect >= 1 ? [long, Math.round(long / aspect)] : [Math.round(long * aspect), long];
}

function fillSizes() {
  const res = $('#res');
  res.replaceChildren();
  FRAMES[state.frame].sizes.forEach((_, i) => {
    const [w, h] = exportSize(i);
    res.add(new Option(`${w} × ${h} px`, i));
  });
  res.value = String(state.size);
}

async function download() {
  const btn = $('#download');
  const label = $('span', btn);
  btn.disabled = true;
  label.textContent = t('rendering');
  await new Promise((r) => setTimeout(r, 30)); // let the label paint first
  try {
    const [width, height] = exportSize();
    const jpg = state.type === 'jpg';
    const out = await stage.exportImage({
      width,
      height,
      type: jpg ? 'image/jpeg' : 'image/png',
      transparent: state.type === 'png-clear',
    });
    const slug = (state.title || 'book').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'book';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(out.blob);
    a.download = `bookstage-${slug}-${out.width}x${out.height}.${jpg ? 'jpg' : 'png'}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    const lostClear = state.type === 'png-clear' && !SCENES[stage.sceneId].transparent;
    toast(lostClear ? t('noClear') : t('saved', { w: out.width, h: out.height }));
  } finally {
    btn.disabled = false;
    label.textContent = t('download');
  }
}

// ---------- layout, drop, feedback ----------

function layout() {
  const el = $('#box');
  const availW = el.clientWidth;
  const availH = el.clientHeight;
  if (availW <= 0 || availH <= 0) return;
  const aspect = FRAMES[state.frame].aspect ?? availW / availH;
  let w = availW;
  let h = w / aspect;
  if (h > availH) [w, h] = [availH * aspect, availH];
  const frame = $('#frame');
  frame.style.width = `${Math.floor(w)}px`;
  frame.style.height = `${Math.floor(h)}px`;
  stage.resize(Math.floor(w), Math.floor(h));
  if (state.frame === 'free') fillSizes();
  if (STILL) stage.render();
}

let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3200);
}

function initDrop() {
  const overlay = $('#overlay');
  let depth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    depth++;
    overlay.hidden = false;
  });
  addEventListener('dragleave', () => {
    if (--depth <= 0) ((depth = 0), (overlay.hidden = true));
  });
  addEventListener('dragover', (e) => hasFiles(e) && e.preventDefault());
  addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    overlay.hidden = true;
    takeFile(e.dataTransfer.files[0], 'front');
  });
  addEventListener('paste', (e) => {
    const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith('image/'));
    if (file) takeFile(file, 'front');
  });
}

// ---------- go ----------

initControls();
initDrop();
rebuild();
new ResizeObserver(layout).observe($('#box'));
layout();
stage.frame();

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
stage.controls.autoRotate = !STILL && !calm;
$('#canvas').addEventListener('pointerdown', () => (stage.controls.autoRotate = false), { once: true });
if (STILL) stage.render();
else stage.start();

window.bookstage = { stage, state, takeFile, rebuild };
