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
import { SCENES, PLACE_ORDER, SET_ORDER } from './scenes.js';
import { placeFile, placesManifest } from './places.js';
import { SHOTS, PHOTO_SCENES, ANGLE_LABELS, shotsOf, loadShot, composeShot, shotRig, shotsManifest, shotFile } from './shots.js';
import { EffectLayer } from './effects.js';
import { loadBackdrop, backdropRig, composeBackdrop, PLACE_DEFAULT } from './backdrop.js';
import { recordVideo } from './video.js';
import { musicManifest, musicUrl, loadTrack } from './music.js';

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

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  space: '3d', // 'photo': finished scenes; '3d': places and sets to turn
  motion: calm ? 'still' : 'falling',
  effect: 'petals',
  place: { ...PLACE_DEFAULT },
  amount: 1,
  wind: 0,
  music: 'calm',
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
stage.pullBack = 1.5; // the first screen shows the book smaller, with the place around it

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
  if (shotNow) paintShot();

  $('#spineMm').textContent = `${(d.spine * 1000).toFixed(1)} mm`;
  const ownSpine = Boolean(state.spine || state.wrap);
  $('#spineText').hidden = ownSpine;
  $('#thin').hidden = ownSpine || !tooThin;
  refreshSlots();
  paintThumb(front);
}

let rebuildTimer;
const rebuildSoon = () => {
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(rebuild, 120);
};

// The Cover button in the dock wears the current cover.
function paintThumb(front) {
  const c = $('#coverThumb');
  c.getContext('2d').drawImage(front, 0, 0, c.width, c.height);
}

function refreshSlots() {
  const set = (name, mine, label) => {
    const el = $(`[data-slot="${name}"]`);
    $('.state', el).textContent = label;
    $('[data-act="choose"]', el).textContent = t(mine ? 'replace' : 'choose');
    const clear = $('[data-act="clear"]', el);
    if (clear) clear.hidden = !mine;
  };
  const wrap = Boolean(state.wrap);
  set('front', !state.isSample, state.isSample ? t('sample') : t('added'));
  set('spine', Boolean(state.spine), state.spine || wrap ? t('added') : t('auto'));
  set('back', Boolean(state.back), state.back || wrap ? t('added') : t('auto'));
  set('wrap', wrap, wrap ? t('added') : '');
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
  enterTool();
  stage.controls.autoRotate = false;
  rebuild();
  stage.frame();
  if (matched) toast(t('matched'));
}

// ---------- controls ----------

function group(name, get, set) {
  const root = $(`[data-group="${name}"]`);
  const paint = () => $$('button[data-value]', root).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === get())));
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
  // The four steps in the dock each open one sheet.
  $$('.steps button').forEach((b) => b.addEventListener('click', () => openSheet(b.getAttribute('aria-expanded') === 'true' ? null : b.dataset.open)));
  $('#sheetClose').addEventListener('click', () => openSheet(null));
  addEventListener('keydown', (e) => e.key === 'Escape' && openSheet(null));
  $('#trySample').addEventListener('click', enterTool);

  // Artwork slots
  const input = $('#file');
  let target = 'front';
  const pick = (slot) => {
    target = slot;
    input.value = '';
    input.click();
  };
  input.addEventListener('change', () => (target === 'backdrop' ? takeBackdrop(input.files[0]) : takeFile(input.files[0], target)));
  pickBackdrop = () => pick('backdrop');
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
  buildRail();
  paintScene = group('scene', () => photoScene() ?? stage.wanted ?? stage.sceneId, (v) => {
    stage.controls.autoRotate = false;
    changeScene(v);
  });
  group('pose', () => state.pose, (v) => ((state.pose = v), stage.setPose(v)));
  $('#light').addEventListener('input', (e) => stage.setLightAngle(e.target.valueAsNumber));
  for (const key of ['turn', 'blur', 'bright']) $(`#${key}`).addEventListener('input', (e) => stage.setLook(key, e.target.valueAsNumber));
  $('#shadow').addEventListener('change', (e) => stage.setShadow(e.target.checked));
  syncScene();

  // Photo or 3D
  paintSpace = group('space', () => state.space, (v) => {
    if (v === 'yours') return backdrop ? enterYours() : pickBackdrop();
    if (v === state.space) return;
    changeScene(v === 'photo' ? lastShot || shotsHere[0] : last3d || PLACE_ORDER[0]).then(paintScene);
  });
  paintAngle = group('angle', () => shotNow && SHOTS.find((x) => x.id === shotNow.id)?.angle, (v) => {
    const shot = SHOTS.find((x) => x.scene === photoScene() && x.angle === v);
    if (shot) changeScene(shot.id);
  });
  paintEffect = group('effect', () => state.effect, (v) => {
    if (!v) return; // the tune button
    state.effect = v;
    applyEffect();
    $(`#fxbar [data-value="${v}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  });
  // Amount and wind: a small popover over the effect row, not a whole sheet.
  const tuneBtn = $('#fxTuneBtn');
  const tune = $('#fxTune');
  const showTune = (open) => {
    tune.hidden = !open;
    tuneBtn.setAttribute('aria-expanded', String(open));
  };
  tuneBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    showTune(tune.hidden);
  });
  document.addEventListener('pointerdown', (e) => {
    if (!tune.hidden && !tune.contains(e.target) && !tuneBtn.contains(e.target)) showTune(false);
  });
  addEventListener('keydown', (e) => e.key === 'Escape' && showTune(false));
  for (const key of ['size', 'turn', 'light', 'shadow']) {
    const el = $(`#place-${key}`);
    el.value = state.place[key];
    el.addEventListener('input', () => {
      state.place[key] = el.valueAsNumber;
      paintShot({ quick: true });
    });
    el.addEventListener('change', () => paintShot());
  }
  $('#changePhoto').addEventListener('click', () => pickBackdrop());
  initDrag();
  for (const key of ['amount', 'wind']) {
    $(`#${key}`).addEventListener('input', (e) => {
      state[key] = e.target.valueAsNumber;
      applyEffect();
    });
  }
  $('#motion').addEventListener('click', () => setMotion(state.motion === 'falling' ? 'still' : 'falling'));
  document.addEventListener('visibilitychange', () => setMotion(state.motion));

  // Views
  $$('.views button').forEach((b) =>
    b.addEventListener('click', () => {
      stage.controls.autoRotate = false;
      stage.frame(b.dataset.view);
    })
  );

  // Export
  group('frame', () => state.frame, (v) => ((state.frame = v), fillSizes(), layout(), stage.frame()));
  paintType = group('type', () => state.type, (v) => ((state.type = v), describeSize()));
  initMusic();
  $('#res').addEventListener('change', (e) => (state.size = Number(e.target.value)));
  $('#download').addEventListener('click', download);
  fillSizes();
}

// ---------- composed shots ----------
// A shot is a finished photograph with the writer's book drawn into it. The
// camera is fixed, so the stage's own canvas steps aside for a flat picture,
// with a second, transparent canvas on top for the petals in the air.
let shotNow = null; // the loaded shot on screen
let shotWanted = null; // its id, from the moment it is asked for
let shotBase = null; // the shot with the book in it, full size, no effects
let shotsHere = []; // shots whose pictures are on this server
let lastShot = null;
let last3d = null;
const lastAngle = {}; // per photo scene, the angle last looked at
let effects = null;
let effectPx = [2, 2]; // the effect canvas's size on screen, in device pixels
let paintSpace = () => {};
let paintAngle = () => {};
let paintEffect = () => {};
let pickBackdrop = () => {};
let backdrop = null; // the writer's own photo, once chosen
let quickTimer = 0;

const photoScene = () => SHOTS.find((x) => x.id === (shotWanted ?? shotNow?.id))?.scene;
const hasEffect = () => Boolean(shotNow && state.effect !== 'none');

async function enterShot(id) {
  shotWanted = id;
  let shot;
  try {
    shot = await loadShot(id);
  } catch {
    if (shotWanted === id) shotWanted = null;
    paintScene();
    return toast(t('shotMissing'));
  }
  if (shotWanted !== id) return; // moved on while it loaded
  shotNow = shot;
  lastShot = id;
  const entry = SHOTS.find((x) => x.id === id);
  lastAngle[entry.scene] = id;
  stage.controls.autoRotate = false;
  document.body.dataset.shot = id;
  setSpace('photo');
  showAngles();
  layout();
  paintShot();
}

// The angles of the current photo scene, as buttons on the picture.
function showAngles() {
  const box = $('#angles');
  const scene = photoScene();
  const here = shotsOf(scene).filter((x) => shotsHere.includes(x.id));
  box.replaceChildren(
    ...here.map((x) => {
      const b = document.createElement('button');
      b.dataset.value = x.angle;
      b.textContent = t(ANGLE_LABELS[x.angle]);
      return b;
    })
  );
  box.hidden = state.space !== 'photo' || here.length < 2;
  paintAngle();
}

async function takeBackdrop(file) {
  if (!file) return paintSpace();
  try {
    backdrop = await loadBackdrop(file);
  } catch {
    paintSpace();
    return toast(t('badImage'));
  }
  state.place = { ...PLACE_DEFAULT, light: state.place.light, shadow: state.place.shadow };
  for (const key of ['size', 'turn']) $(`#place-${key}`).value = state.place[key];
  enterTool();
  enterYours();
  toast(t('dragBook'));
}

function enterYours() {
  shotWanted = 'yours';
  shotNow = backdrop;
  stage.controls.autoRotate = false;
  document.body.dataset.shot = 'yours';
  $('#angles').hidden = true;
  setSpace('yours');
  paintScene();
  layout();
  paintShot();
}

// Drag the book about on the photo; the wheel or a pinch changes its size.
function initDrag() {
  const frame = $('#shotCanvas');
  const pointers = new Map();
  let pinch = 0;
  const at = (e) => {
    const r = frame.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  const resize = (k) => {
    state.place.size = Math.min(0.9, Math.max(0.12, state.place.size * k));
    $('#place-size').value = state.place.size;
    paintShot({ quick: true });
  };
  frame.addEventListener('pointerdown', (e) => {
    if (state.space !== 'yours') return;
    frame.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, at(e));
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a[0] - b[0], a[1] - b[1]);
    }
  });
  frame.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const p = at(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const now = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch > 0.01) resize(now / pinch);
      pinch = now;
      return;
    }
    // The pointer holds the book's foot, which stays inside the picture.
    state.place.x = Math.min(0.97, Math.max(0.03, p[0]));
    state.place.y = Math.min(0.99, Math.max(0.1, p[1] + state.place.size * 0.4));
    paintShot({ quick: true });
  });
  const end = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    pinch = 0;
    if (!pointers.size) paintShot();
  };
  frame.addEventListener('pointerup', end);
  frame.addEventListener('pointercancel', end);
  frame.addEventListener(
    'wheel',
    (e) => {
      if (state.space !== 'yours') return;
      e.preventDefault();
      resize(Math.exp(-e.deltaY * 0.0015));
      clearTimeout(quickTimer);
      quickTimer = setTimeout(() => paintShot(), 250);
    },
    { passive: false }
  );
}

function leaveShot() {
  if (!shotNow && !shotWanted) return;
  shotNow = shotWanted = shotBase = null;
  delete document.body.dataset.shot;
  $('#angles').hidden = true;
  setMotion(state.motion);
  layout();
}

// Everything that changes with the kind of picture: which scenes, which
// buttons, which file types.
function setSpace(space) {
  state.space = space;
  document.body.dataset.space = space;
  paintSpace();
  const photo = space !== '3d'; // a finished photo or the writer's own
  $('#views').hidden = photo || !SCENES[stage.sceneId]?.views;
  $('#angles').hidden = space !== 'photo' || $('#angles').children.length < 2;
  $('#frameBlock').hidden = photo;
  $('#shotSize').hidden = !photo;
  syncEffectUi();
  const open = $('.steps [aria-expanded="true"]')?.dataset.open;
  if ((photo && open === 'scene') || (space !== 'yours' && open === 'place')) openSheet(null);
  if (!photo) $('#fxTune').hidden = true;
}

// The effect controls, the play button and the Video file type follow
// whether there is an effect to move.
function syncEffectUi() {
  const photo = state.space !== '3d';
  $('#motion').hidden = !photo || !hasEffect();
  $('#fxTuneBtn').hidden = state.effect === 'none';
  if (state.effect === 'none') $('#fxTune').hidden = true;
  $('[data-group="type"] [data-value="png-clear"]').hidden = photo;
  $('[data-group="type"] [data-value="video"]').hidden = !photo || !hasEffect();
  if ((photo && state.type === 'png-clear') || (!photo && state.type === 'video') || (state.type === 'video' && !hasEffect())) state.type = 'png';
  paintType();
  describeSize();
  setMotion(state.motion);
}

function applyEffect() {
  if (effects && shotNow) {
    effects.configure({ kind: state.effect === 'none' ? null : state.effect, amount: state.amount, wind: state.wind });
    effects.render(...effectPx);
  }
  syncEffectUi();
}

function describeSize() {
  const el = $('#shotSize');
  $('#musicBlock').hidden = state.type !== 'video' || !musicTracks.length;
  if (state.type !== 'video') preview(null);
  $('#download span').textContent = t(state.type === 'video' ? 'downloadVideo' : 'download');
  if (!shotNow) return;
  el.textContent =
    state.type === 'video'
      ? t('videoSize', { s: VIDEO.seconds, ...videoSize() })
      : t('shotSize', { w: shotNow.plate.naturalWidth, h: shotNow.plate.naturalHeight });
}

function paintShot({ quick = false } = {}) {
  if (!shotNow || !stage.master) return;
  if (shotNow.yours) {
    // While dragging, a smaller picture keeps up with the finger.
    const k = quick ? Math.min(1, 900 / Math.max(shotNow.plate.width, shotNow.plate.height)) : 1;
    shotBase = composeBackdrop(shotNow, stage.master, stage.renderer, state.place, { scale: k });
  } else shotBase = composeShot(shotNow, stage.master, stage.renderer);
  const view = $('#shotCanvas');
  view.width = shotBase.width;
  view.height = shotBase.height;
  view.getContext('2d').drawImage(shotBase, 0, 0);
  stage.render();
  if (!effects) {
    effects = new EffectLayer();
    $('#petalSlot').append(effects.canvas);
  }
  effects.setRig(shotNow.yours ? backdropRig(shotNow, stage.master, state.place, stage.renderer) : shotRig(shotNow, stage.master));
  applyEffect();
}

// The effect still, or moving. It only moves while the picture is on screen.
let raf = 0;
let lastTick = 0;
function setMotion(motion) {
  state.motion = motion;
  // One button: pressed while the effect moves. Its name says what a press will do.
  const btn = $('#motion');
  btn.setAttribute('aria-pressed', String(motion === 'falling'));
  btn.setAttribute('aria-label', t(motion === 'falling' ? 'pausePetals' : 'playPetals'));
  btn.title = btn.getAttribute('aria-label');
  const run = motion === 'falling' && hasEffect() && !STILL && !document.hidden && !recording;
  if (run && !raf) {
    lastTick = 0;
    raf = requestAnimationFrame(tick);
  } else if (!run && raf) {
    cancelAnimationFrame(raf);
    raf = 0;
  }
}
function tick(now) {
  raf = 0;
  if (!hasEffect() || state.motion !== 'falling' || document.hidden || recording) return;
  const dt = lastTick ? Math.min(0.05, (now - lastTick) / 1000) : 0;
  lastTick = now;
  effects.step(dt);
  effects.render(...effectPx);
  raf = requestAnimationFrame(tick);
}

// Switch scene. A place may take a while to arrive on a slow connection; its
// chip shows that it is on the way and the stage changes once it is whole.
function changeScene(id) {
  const chip = $(`.rail [data-value="${id}"]`);
  chip?.setAttribute('aria-busy', 'true');
  // A photo scene opens on the angle last looked at, or its first.
  const scene = PHOTO_SCENES.find((x) => x.id === id);
  if (scene) id = lastAngle[id] || shotsOf(id).find((x) => shotsHere.includes(x.id))?.id || id;
  if (SHOTS.some((x) => x.id === id)) return enterShot(id).finally(() => chip?.removeAttribute('aria-busy'));
  leaveShot();
  last3d = id;
  setSpace('3d');
  return stage.setScene(id).then(() => {
    chip?.removeAttribute('aria-busy');
    if (stage.sceneId === id) syncScene();
  });
}

function syncScene() {
  const def = SCENES[stage.sceneId];
  $('#views').hidden = !def.views || state.space === 'photo';
  $('#poseBlock').hidden = !def.poses;
  $('#light').value = stage.lightAngle;
  $('#lightField').hidden = Boolean(def.place);
  $('#placeLook').hidden = !def.place;
  if (def.place) {
    for (const key of ['turn', 'blur', 'bright']) $(`#${key}`).value = stage.look[key];
    const id = stage.sceneId;
    $('#standInNote').hidden = true;
    stage.ready.then(() => stage.sceneId === id && ($('#standInNote').hidden = stage.place?.real !== false));
  }
  $('.rail [aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  const box = $('#sceneOptions');
  box.replaceChildren();
  for (const opt of def.options) {
    const h = document.createElement('h3');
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
    let out;
    if (shotNow && state.type === 'video') {
      out = await makeVideo((p) => (label.textContent = t('recording', { p: Math.round(p * 100) })));
      if (!out) return;
    } else if (shotNow) {
      // A shot is saved exactly as it was photographed, at its own size,
      // with the petals where they are at this moment.
      const picture = document.createElement('canvas');
      picture.width = shotBase.width;
      picture.height = shotBase.height;
      const ctx = picture.getContext('2d');
      ctx.drawImage(shotBase, 0, 0);
      if (hasEffect()) {
        effects.render(picture.width, picture.height);
        ctx.drawImage(effects.canvas, 0, 0);
        effects.render(...effectPx);
      }
      const blob = await new Promise((res) => picture.toBlob(res, jpg ? 'image/jpeg' : 'image/png', 0.94));
      out = { blob, width: picture.width, height: picture.height };
    } else {
      out = await stage.exportImage({
        width,
        height,
        type: jpg ? 'image/jpeg' : 'image/png',
        transparent: state.type === 'png-clear',
      });
    }
    const slug = (state.title || 'book').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'book';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(out.blob);
    a.download = `bookstage-${slug}-${out.width}x${out.height}.${out.ext || (jpg ? 'jpg' : 'png')}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    const lostClear = state.type === 'png-clear' && !SCENES[stage.sceneId].transparent;
    toast(out.ext ? t('videoSaved') : lostClear ? t('noClear') : t('saved', { w: out.width, h: out.height }));
  } finally {
    btn.disabled = false;
    describeSize();
  }
}

// ---------- music for videos ----------
let musicTracks = [];
let paintMusic = () => {};
const player = new Audio();
player.preload = 'none';

function initMusic() {
  paintMusic = group('music', () => state.music, (v) => {
    const again = v === state.music && !player.paused;
    state.music = v;
    creditMusic();
    // Choosing a track plays it once; choosing it again stops it.
    preview(again || v === 'none' ? null : v);
  });
  musicManifest().then(({ tracks }) => {
    musicTracks = tracks;
    const chips = $('#musicChips');
    for (const tr of tracks) {
      const b = document.createElement('button');
      b.dataset.value = tr.id;
      b.textContent = t(`music_${tr.id}`);
      chips.insertBefore(b, chips.lastElementChild);
    }
    if (!tracks.some((tr) => tr.id === state.music)) state.music = tracks[0]?.id || 'none';
    paintMusic();
    creditMusic();
    describeSize();
  });
}

function creditMusic() {
  const tr = musicTracks.find((x) => x.id === state.music);
  $('#musicCredit').textContent = tr ? t('musicCredit', { work: tr.work, license: tr.license }) : t('musicSilent');
}

function preview(id) {
  player.pause();
  if (!id) return;
  player.src = musicUrl(id);
  player.currentTime = 0;
  player.play().catch(() => {});
}

// A short clip of the effect moving over the shot, Instagram's portrait size.
const VIDEO = { short: 1080, long: 1920, fps: 30, seconds: 6 };
let recording = false;
// The clip keeps the picture's shape: its short side 1080, its long side at
// most 1920 (so a 4:5 shot is 1080 x 1350, Instagram's portrait size).
function videoSize() {
  const w0 = shotBase?.width || 4;
  const h0 = shotBase?.height || 5;
  const even = (v) => Math.round(v / 2) * 2;
  const short = Math.min(w0, h0);
  const long = Math.max(w0, h0);
  let S = VIDEO.short;
  let L = (S * long) / short;
  if (L > VIDEO.long) [L, S] = [VIDEO.long, (VIDEO.long * short) / long];
  return w0 <= h0 ? { w: even(S), h: even(L) } : { w: even(L), h: even(S) };
}

async function makeVideo(onProgress) {
  const { w: VW, h: VH } = videoSize();
  const canvas = document.createElement('canvas');
  canvas.width = VW;
  canvas.height = VH;
  const ctx = canvas.getContext('2d');
  recording = true;
  setMotion(state.motion);
  preview(null);
  let audio;
  if (state.music !== 'none' && musicTracks.some((x) => x.id === state.music)) {
    audio = await loadTrack(state.music).catch(() => undefined);
  }
  effects.reset();
  let previous = 0;
  try {
    const out = await recordVideo({
      canvas,
      fps: VIDEO.fps,
      seconds: VIDEO.seconds,
      audio,
      onProgress,
      draw: (i, seconds) => {
        effects.step(Math.max(0, seconds - previous));
        previous = seconds;
        effects.render(VW, VH);
        ctx.drawImage(shotBase, 0, 0, VW, VH);
        ctx.drawImage(effects.canvas, 0, 0, VW, VH);
      },
    });
    return { ...out, width: VW, height: VH };
  } catch {
    toast(t('noVideo'));
    return null;
  } finally {
    recording = false;
    effects.render(...effectPx);
    setMotion(state.motion);
  }
}

// ---------- first screen, dock, sheet ----------

let paintScene = () => {};
let paintType = () => {};

// Places first, then the built studio sets. Each chip wears a thumbnail of
// the place once its files are known to be on this server.
function buildRail() {
  const rail = $('#rail');
  const add = (label, ids) => {
    const g = document.createElement('span');
    g.className = 'group';
    g.dataset.kind = '3d';
    g.textContent = t(label);
    rail.append(g);
    for (const id of ids) {
      const def = SCENES[id];
      const b = document.createElement('button');
      b.dataset.value = id;
      b.dataset.kind = '3d';
      const th = document.createElement('span');
      th.className = 'th';
      th.style.backgroundColor = def.tone || SET_TONES[id];
      b.append(th, t(def.label || SET_LABELS[id]));
      rail.append(b);
    }
  };
  const shotGroup = document.createElement('span');
  shotGroup.className = 'group';
  shotGroup.dataset.kind = 'photo';
  shotGroup.textContent = t('groupShots');
  shotGroup.hidden = true;
  rail.append(shotGroup);
  for (const scene of PHOTO_SCENES) {
    const b = document.createElement('button');
    b.dataset.value = scene.id;
    b.dataset.kind = 'photo';
    b.hidden = true;
    const th = document.createElement('span');
    th.className = 'th';
    th.style.backgroundColor = scene.tone;
    b.append(th, t(scene.label));
    rail.append(b);
  }
  // Photo scenes appear only where their pictures are on this server.
  shotsManifest().then(({ shots }) => {
    shotsHere = SHOTS.map((x) => x.id).filter((id) => shots.includes(id));
    $('#space [data-value="photo"]').hidden = !shotsHere.length;
    for (const scene of PHOTO_SCENES) {
      const first = shotsOf(scene.id).find((x) => shotsHere.includes(x.id));
      const b = $(`.rail [data-value="${scene.id}"]`);
      if (!first || !b) continue;
      b.hidden = shotGroup.hidden = false;
      $('.th', b).style.backgroundImage = `url("${shotFile(first.id, '-thumb.webp')}")`;
    }
  });
  add('groupPlaces', PLACE_ORDER);
  add('groupSets', SET_ORDER);
  placesManifest().then(({ places }) => {
    for (const id of places) {
      const th = $(`.rail [data-value="${id}"] .th`);
      if (th) th.style.backgroundImage = `url("${placeFile(id, 'thumb.webp')}")`;
    }
  });
}
const SET_LABELS = { studio: 'sceneStudio', floating: 'sceneFloating', desk: 'sceneDesk', shelf: 'sceneShelf', store: 'sceneStore', nook: 'sceneNook' };
const SET_TONES = { studio: '#e7e3dc', floating: '#24343f', desk: '#b3936b', shelf: '#6b4530', store: '#e9e5dc', nook: '#d9cdb8' };

function openSheet(name) {
  const sheet = $('#sheet');
  const was = !sheet.hidden;
  sheet.hidden = !name;
  document.body.toggleAttribute('data-sheet', Boolean(name));
  let opener;
  $$('.steps button').forEach((b) => {
    const on = b.dataset.open === name;
    if (b.getAttribute('aria-expanded') === 'true') opener = b;
    b.setAttribute('aria-expanded', String(on));
    if (on) $('#sheetTitle').textContent = $('span', b).textContent;
  });
  $$('.pane').forEach((p) => (p.hidden = p.dataset.pane !== name));
  if (name && !was) $('#sheetClose').focus({ preventScroll: true });
  if (!name && was) opener?.focus({ preventScroll: true });
}

// Leave the first screen for the tool.
function enterTool() {
  if (document.body.dataset.mode === 'tool') return;
  document.body.dataset.mode = 'tool';
  stage.pullBack = 1;
  layout();
  stage.frame();
}

// ---------- layout, drop, feedback ----------

function layout() {
  const el = $('#box');
  const availW = el.clientWidth;
  const availH = el.clientHeight;
  if (availW <= 0 || availH <= 0) return;
  const aspect = shotNow ? shotNow.plate.naturalWidth / shotNow.plate.naturalHeight : (FRAMES[state.frame].aspect ?? availW / availH);
  let w = availW;
  let h = w / aspect;
  if (h > availH) [w, h] = [availH * aspect, availH];
  const frame = $('#frame');
  frame.style.width = `${Math.floor(w)}px`;
  frame.style.height = `${Math.floor(h)}px`;
  stage.resize(Math.floor(w), Math.floor(h));
  // Effects are drawn at screen resolution, not the photograph's, and
  // never larger than needed, so they move smoothly on modest phones.
  const k = Math.min(devicePixelRatio || 1, 2, 1100 / Math.max(w, h));
  effectPx = [Math.round(w * k), Math.round(h * k)];
  if (effects && hasEffect()) effects.render(...effectPx);
  // On the first screen the words sit over the lower part of the picture, so
  // the book is lifted clear of them.
  if (document.body.dataset.mode === 'hero' && !shotNow) stage.camera.setViewOffset(w, h, 0, h * (w < 520 ? 0.16 : 0.15), w, h);
  else stage.camera.clearViewOffset();
  if (document.body.dataset.mode === 'hero' && shotNow) frame.style.borderRadius = '';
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
// The stage keeps clear of the dock and, on small screens, of the open sheet.
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--dock-h', `${$('#dock').offsetHeight}px`);
  document.documentElement.style.setProperty('--sheet-h', `${$('#sheet').offsetHeight}px`);
}).observe($('#dock'));
new ResizeObserver(() => document.documentElement.style.setProperty('--sheet-h', `${$('#sheet').offsetHeight}px`)).observe($('#sheet'));
layout();
stage.frame();

stage.controls.autoRotate = !STILL && !calm;
$('#canvas').addEventListener('pointerdown', () => (stage.controls.autoRotate = false), { once: true });
if (STILL) stage.render();
else stage.start();

// The first screen opens in a real place, the strongest picture the tool can
// make. It is skipped for visitors who have asked their browser to save data,
// and never delays the first paint.
const START = PLACE_ORDER[0];
document.body.dataset.space = state.space;
if (!navigator.connection?.saveData && !params.has('studio')) {
  const go = async () => {
    if ((stage.wanted ?? stage.sceneId) !== 'studio') return;
    // A finished photograph where there is one; otherwise the first place.
    const { shots } = await shotsManifest();
    const first = SHOTS.map((x) => x.id).find((id) => shots.includes(id));
    if ((stage.wanted ?? stage.sceneId) !== 'studio') return;
    changeScene(first || START).then(paintScene);
  };
  if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 1200 });
  else setTimeout(go, 300);
}

window.bookstage = { VIDEO, takeBackdrop, get backdrop() { return backdrop; }, stage, state, takeFile, rebuild, enterTool, openSheet, loadShot, composeShot, changeScene, setMotion, get effects() { return effects; } };
