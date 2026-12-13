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
import { setLanguage, t, pickLanguage, chooseLanguage, LANGUAGES } from './i18n.js';
import { SCENES, PLACE_ORDER, SET_ORDER } from './scenes.js';
import { placeFile, placesManifest } from './places.js';
import { SHOTS, PHOTO_SCENES, ANGLE_LABELS, shotsOf, loadShot, composeShot, shotRig, shotsManifest, shotFile, TURNS, TURN_SHOTS, findShot } from './shots.js';
import { Turner, turnBaseOf, turnAngleOf, turnIdAt } from './turn.js';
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
  type: 'jpg', // the still file type; a video is its own button
};

setLanguage(pickLanguage());
// The language switch on the first screen: a choice is remembered, and the
// page reloads so every label, including the ones drawn later, follows.
{
  const sel = $('#lang');
  sel.replaceChildren(...LANGUAGES.map(([code, name]) => new Option(name, code)));
  sel.value = document.documentElement.lang;
  sel.addEventListener('change', () => {
    chooseLanguage(sel.value);
    location.reload();
  });
}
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
  coverVersion++;
  scheduleWarm();
  if (document.body.dataset.mode === 'gallery') refreshGallery();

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

// The cover chip on the gallery wears the current cover, and says whether
// it is still the sample.
function paintThumb(front) {
  for (const c of [$('#coverThumb'), $('#coverThumbPanel')]) c?.getContext('2d').drawImage(front, 0, 0, c.width, c.height);
  $('#coverName').textContent = state.title.trim() || t('yourCover');
  $('#coverState').textContent = t(state.isSample ? 'sampleCover' : 'yourCover');
  $$('.useCover').forEach((b) => (b.textContent = t(state.isSample ? 'useMyCover' : 'changeCover')));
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
  // The panel's tabs; Save; back to all places.
  // Save, pinned at the foot of the panel: what you get is on the button.
  $('#saveMain').addEventListener('click', () => download(!$('#videoBlock').hidden));
  // Every slider shows how far along it is (see paintRanges).
  document.addEventListener('input', (e) => e.target.matches?.('input[type="range"]') && paintRange(e.target));
  $('#saveBtn').addEventListener('click', () => openSave($('#saveBox').hidden));
  $('#scrim').addEventListener('click', () => openSave(false));
  addEventListener('keydown', (e) => e.key === 'Escape' && openSave(false));
  document.addEventListener('pointerdown', (e) => {
    if (!$('#saveBox').hidden && !$('#saveBox').contains(e.target) && !$('#saveBtn').contains(e.target) && e.target.id !== 'scrim') openSave(false);
  });
  $('#closeAll').addEventListener('click', () => openScene(currentPlace || sequence()[0]));
  $('#prevPlace').addEventListener('click', () => step(-1));
  $('#nextPlace').addEventListener('click', () => step(1));
  addEventListener('keydown', (e) => {
    if (document.body.dataset.mode !== 'scene' || e.target.closest('input, select, textarea, [role="tablist"]')) return;
    if (e.key === 'ArrowRight') step(1);
    if (e.key === 'ArrowLeft') step(-1);
  });
  // Swipe a finished photograph for the next place (a 3D place turns under
  // a drag, and on their own photo a drag moves the book).
  let sx = null;
  let sy = 0;
  $('#shotCanvas').addEventListener('pointerdown', (e) => {
    if (state.space === 'photo' && !turnable()) ((sx = e.clientX), (sy = e.clientY));
  });
  addEventListener('pointerup', (e) => {
    if (sx == null) return;
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    sx = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) step(dx < 0 ? 1 : -1);
  });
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
  $$('.useCover').forEach((b) => b.addEventListener('click', () => pick('front')));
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
  buildGallery();
  paintScene = paintWhere;
  group('pose', () => state.pose, (v) => ((state.pose = v), stage.setPose(v)));
  $('#light').addEventListener('input', (e) => stage.setLightAngle(e.target.valueAsNumber));
  for (const key of ['turn', 'blur', 'bright']) $(`#${key}`).addEventListener('input', (e) => stage.setLook(key, e.target.valueAsNumber));
  $('#shadow').addEventListener('change', (e) => stage.setShadow(e.target.checked));
  syncScene();

  paintAngle = group('angle', () => shotNow && findShot(shotNow.id)?.angle, (v) => {
    const shot = SHOTS.find((x) => x.scene === photoScene() && x.angle === v);
    if (shot) changeScene(shot.id);
  });
  paintEffect = group('effect', () => state.effect, (v) => {
    if (!v) return; // the tune button
    state.effect = v;
    // Choosing something to fall starts it falling.
    if (v !== 'none' && !calm) state.motion = 'falling';
    applyEffect();
  });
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
  $('#download').addEventListener('click', () => download(false));
  $('#saveVideo').addEventListener('click', () => download(true));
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
const turnsHere = new Set(); // views that can be turned, all their angles here
const turner = new Turner();
// The view under the picture can be turned by dragging.
const turnable = () => state.space === 'photo' && shotNow && turnsHere.has(turnBaseOf(shotNow.id));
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

const photoScene = () => findShot(shotWanted ?? shotNow?.id)?.scene;
const hasEffect = () => Boolean(shotNow && state.effect !== 'none');

let lastPhotoScene = null;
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
  const entry = findShot(id);
  // Each photo place opens with what falls there: petals on the grass,
  // leaves on the steps. Within a place the writer's choice stays.
  if (entry.scene !== lastPhotoScene) {
    lastPhotoScene = entry.scene;
    const fall = PHOTO_SCENES.find((x) => x.id === entry.scene)?.effect;
    if (fall && state.effect !== 'none') state.effect = fall;
  }
  lastAngle[entry.scene] = id;
  stage.controls.autoRotate = false;
  document.body.dataset.shot = id;
  setSpace('photo');
  if (turnable()) document.body.dataset.turn = '';
  else delete document.body.dataset.turn;
  showDragHint();
  showAngles();
  layout();
  paintShot();
  paintEffect?.();
  applyEffect();
}

// The angles of the current photo scene, as buttons on the picture.
function showAngles() {
  const box = $('#angles');
  const scene = photoScene();
  const here = shotsOf(scene).filter((x) => shotsHere.includes(x.id));
  box.replaceChildren(
    ...here.map((x) => {
      // Each angle shows a small preview of itself.
      const b = document.createElement('button');
      b.dataset.value = x.angle;
      const th = document.createElement('span');
      th.className = 'th';
      th.style.backgroundImage = `url("${shotFile(x.id, '-thumb.webp')}")`;
      b.append(th, t(ANGLE_LABELS[x.angle]));
      return b;
    })
  );
  box.hidden = state.space !== 'photo' || here.length < 2;
  paintAngle();
}

async function takeBackdrop(file) {
  if (!file) return;
  try {
    backdrop = await loadBackdrop(file);
  } catch {
    return toast(t('badImage'));
  }
  state.place = { ...PLACE_DEFAULT, light: state.place.light, shadow: state.place.shadow };
  for (const key of ['size', 'turn']) $(`#place-${key}`).value = state.place[key];
  enterTool();
  const tile = tiles.get('yours');
  if (tile) (tile.el.classList.remove('add'), (tile.done = -1));
  buildStrip();
  openScene('yours');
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
  // Drag a turnable photograph to walk round the book.
  let turn = null;
  const drawTurn = () => turn && turner.draw($('#shotCanvas'), turn.angle);
  frame.addEventListener('pointerdown', (e) => {
    if (!turnable() || e.button > 0) return;
    turn = { x: e.clientX, y: e.clientY, from: turnAngleOf(shotNow.id), angle: turnAngleOf(shotNow.id), base: turnBaseOf(shotNow.id), on: false, id: e.pointerId };
  });
  frame.addEventListener('pointermove', (e) => {
    if (!turn || e.pointerId !== turn.id) return;
    const dx = e.clientX - turn.x;
    if (!turn.on) {
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - turn.y)) return;
      turn.on = true;
      frame.setPointerCapture(e.pointerId);
      try {
        localStorage.setItem(DRAG_SEEN, '1');
      } catch {}
      $('#dragHint').hidden = true;
      $('#petalSlot').style.visibility = 'hidden';
    }
    const s = TURNS[turn.base];
    // Dragging left walks the camera left round the book.
    turn.angle = Math.max(s.from, Math.min(s.to, turn.from - (dx / frame.clientWidth) * s.sens));
    turner.prepare(turn.base, turn.angle, stage.master, stage.renderer, coverVersion, drawTurn);
    drawTurn();
  });
  const endTurn = async (e) => {
    if (!turn || e.pointerId !== turn.id) return;
    const done = turn;
    if (!done.on) return void (turn = null);
    const s = TURNS[done.base];
    const target = Math.round(done.angle / s.step) * s.step;
    // Settle on the nearest angle, briefly.
    const start = performance.now();
    const from = done.angle;
    await new Promise((resolve) => {
      const go = (now) => {
        const k = Math.min(1, (now - start) / 160);
        done.angle = from + (target - from) * (1 - (1 - k) * (1 - k));
        drawTurn();
        if (k < 1) requestAnimationFrame(go);
        else resolve();
      };
      requestAnimationFrame(go);
    });
    turn = null;
    const id = turnIdAt(done.base, target);
    if (id && id !== shotNow?.id && !(target === 0 && done.from === 0 && shotNow?.id === done.base)) await enterShot(id);
    else paintShot();
    $('#petalSlot').style.visibility = '';
  };
  frame.addEventListener('pointerup', endTurn);
  frame.addEventListener('pointercancel', endTurn);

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
  delete document.body.dataset.turn;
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
  // Keep the open tab if this kind of scene has it; otherwise its first.
  const open = $('#tabs [aria-selected="true"]')?.dataset.tab;
  openTab(open && tabsFor(space).includes(open) ? open : tabsFor(space)[0]);
  paintWhere();
}

// The effect controls, the play button and the Video file type follow
// whether there is an effect to move.
function syncEffectUi() {
  const photo = state.space !== '3d';
  $('#motion').hidden = !photo || !hasEffect();
  $('#effectControls').hidden = state.effect === 'none';
  $('[data-group="type"] [data-value="png-clear"]').hidden = photo;
  $('#videoBlock').hidden = !photo || !hasEffect();
  if (photo && state.type === 'png-clear') state.type = 'png';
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
  const video = !$('#videoBlock').hidden;
  $('#musicBlock').hidden = !video || !musicTracks.length;
  if (!video) preview(null);
  $('#saveVideo span').textContent = t('saveVideo');
  $('#saveMain span').textContent = t(video ? 'saveVideo' : 'savePicture');
  $('#download span').textContent = t('savePicture');
  // With a video on offer it leads; the picture is the second choice.
  $('#download').classList.toggle('second', video);
  if (video) $('#videoNote').textContent = t('videoSize', { s: VIDEO.seconds, ...videoSize() });
  if (!shotNow) return;
  el.textContent = t('shotSize', { w: shotNow.plate.naturalWidth, h: shotNow.plate.naturalHeight });
}

// The picture on screen is composed at about the screen's size; a saved
// picture or video is composed again at full size (fullBase).
function screenScale(fullH) {
  const px = Math.max(900, ($('#box').clientHeight || 800) * Math.min(devicePixelRatio || 1, 2));
  return Math.min(1, px / fullH);
}
function fullBase() {
  if (!shotNow) return shotBase;
  if (shotBase && shotBase.height >= (shotNow.yours ? shotNow.plate.height : shotNow.plate.naturalHeight)) return shotBase;
  return shotNow.yours
    ? composeBackdrop(shotNow, stage.master, stage.renderer, state.place)
    : composeShot(shotNow, stage.master, stage.renderer);
}

function paintShot({ quick = false } = {}) {
  if (!shotNow || !stage.master) return;
  if (shotNow.yours) {
    // While dragging, a smaller picture still keeps up with the finger.
    const full = Math.max(shotNow.plate.width, shotNow.plate.height);
    const k = quick ? Math.min(1, 700 / full) : screenScale(shotNow.plate.height);
    shotBase = composeBackdrop(shotNow, stage.master, stage.renderer, state.place, { scale: k });
  } else shotBase = composeShot(shotNow, stage.master, stage.renderer, { scale: screenScale(shotNow.plate.naturalHeight) });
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
  // A turnable view framed differently from its still opens on its own front.
  if (TURNS[id]?.open && turnsHere.has(id)) id = turnIdAt(id, 0) || id;
  if (findShot(id)) return enterShot(id).finally(() => chip?.removeAttribute('aria-busy'));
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

async function download(video = false) {
  // Started from the pinned button, it shows the progress itself.
  const btn = $('#saveBox').hidden ? $('#saveMain') : video ? $('#saveVideo') : $('#download');
  const label = $('span', btn);
  btn.disabled = true;
  label.textContent = t('rendering');
  await new Promise((r) => setTimeout(r, 30)); // let the label paint first
  try {
    const [width, height] = exportSize();
    const jpg = state.type === 'jpg';
    let out;
    if (shotNow && video) {
      out = await makeVideo((p) => (label.textContent = t('recording', { p: Math.round(p * 100) })));
      if (!out) return;
    } else if (shotNow) {
      // A shot is saved exactly as it was photographed, at its own size,
      // with the petals where they are at this moment.
      const base = fullBase();
      const picture = document.createElement('canvas');
      picture.width = base.width;
      picture.height = base.height;
      const ctx = picture.getContext('2d');
      ctx.drawImage(base, 0, 0);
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
    const name = `bookstage-${slug}-${out.width}x${out.height}.${out.ext || (jpg ? 'jpg' : 'png')}`;
    // On a phone, the share sheet: Save to Photos, or straight to Facebook,
    // WhatsApp, Messenger. Elsewhere (or if the phone says no), a download.
    if (!(await shareFile(out.blob, name))) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(out.blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
    const lostClear = state.type === 'png-clear' && !SCENES[stage.sceneId].transparent;
    toast(out.ext ? t('videoSaved') : lostClear ? t('noClear') : t('saved', { w: out.width, h: out.height }));
  } finally {
    btn.disabled = false;
    describeSize();
    openSave(false);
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
  const base = fullBase();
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
        ctx.drawImage(base, 0, 0, VW, VH);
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

// ---------- the gallery: the writer's book in every place ----------
// One list of places, whatever makes them: finished photographs, live 3D
// places and sets, and the writer's own photo. Every tile shows *their* book
// there, so they choose by looking, not by reading labels. Photographs are
// composed at once; 3D places are rendered one at a time as their tiles come
// into view (each place is a download), on the stage's own renderer while
// the gallery covers it.
const SET_LABELS = { studio: 'sceneStudio', floating: 'sceneFloating', desk: 'sceneDesk', shelf: 'sceneShelf', store: 'sceneStore', nook: 'sceneNook' };
const SET_TONES = { studio: '#e7e3dc', floating: '#24343f', desk: '#b3936b', shelf: '#6b4530', store: '#e9e5dc', nook: '#d9cdb8' };
const TILE = [400, 500]; // 4:5, like the photographs
let coverVersion = 0;
let placesHere = [];
const tiles = new Map(); // id -> { el, kind, done (cover version), visible }
let tileQueue = Promise.resolve();
let tileRun = 0; // bumped to cancel queued 3D renders
let tileObserver = null;

function labelFor(id) {
  if (id === 'yours') return t('spaceYours');
  const ps = PHOTO_SCENES.find((x) => x.id === id);
  if (ps) return t(ps.label);
  const def = SCENES[id];
  return t(def?.label || SET_LABELS[id] || id);
}

function buildGallery() {
  const grid = $('#ggrid');
  tileObserver = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const tile = tiles.get(e.target.dataset.id);
        if (tile) tile.visible = e.isIntersecting;
      }
      refreshGallery();
    },
    { rootMargin: '200px 0px' }
  );
  const add = (id, kind, { tone, badge, sub } = {}) => {
    const el = document.createElement('button');
    el.className = 'tile';
    el.dataset.id = id;
    el.dataset.kind = kind;
    el.setAttribute('role', 'listitem');
    if (tone) el.style.backgroundColor = tone;
    const img = document.createElement('canvas');
    img.width = TILE[0];
    img.height = TILE[1];
    img.className = 'shot';
    el.append(img);
    if (badge) {
      const b = document.createElement('span');
      b.className = 'badge';
      b.textContent = t(badge);
      el.append(b);
    }
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = labelFor(id);
    if (sub) {
      const small = document.createElement('small');
      small.textContent = t(sub);
      name.append(small);
    }
    el.append(name);
    el.addEventListener('click', () => (id === 'yours' && !backdrop ? pickBackdrop() : openScene(id)));
    grid.append(el);
    tiles.set(id, { el, kind, done: -1, visible: false });
    tileObserver.observe(el);
    return el;
  };
  // Finished photographs first: they are the strongest pictures.
  for (const scene of PHOTO_SCENES) add(scene.id, 'photo', { tone: scene.tone, badge: 'badgeMoves' }).hidden = true;
  add('yours', 'yours', { sub: 'yourPhotoSub' }).classList.add('add');
  for (const id of PLACE_ORDER) add(id, '3d', { tone: SCENES[id].tone, badge: 'badge3d' });
  for (const id of SET_ORDER) add(id, '3d', { tone: SET_TONES[id], badge: 'badge3d' });

  shotsReady = shotsManifest().then(({ shots }) => {
    shotsHere = SHOTS.map((x) => x.id).filter((id) => shots.includes(id));
    // A view turns only when every one of its angles is on this server.
    for (const base of Object.keys(TURNS)) {
      if (TURN_SHOTS.filter((x) => x.turnOf === base).every((x) => shots.includes(x.id))) turnsHere.add(base);
    }
    buildStrip();
    for (const scene of PHOTO_SCENES) {
      const first = shotsOf(scene.id).find((x) => shotsHere.includes(x.id));
      const tile = tiles.get(scene.id);
      if (!first || !tile) continue;
      tile.el.hidden = false;
      tile.el.style.backgroundImage = `url("${shotFile(first.id, '-thumb.webp')}")`;
    }
    countPlaces();
    refreshGallery();
  });
  // Until a 3D place is rendered with their book, its tile shows the place.
  placesManifest().then(({ places }) => {
    placesHere = places;
    buildStrip();
    for (const id of places) {
      const tile = tiles.get(id);
      if (tile) tile.el.style.backgroundImage = `url("${placeFile(id, 'thumb.webp')}")`;
    }
  });
  countPlaces();
}

function countPlaces() {
  const n = [...tiles.values()].filter((x) => !x.el.hidden && x.kind !== 'yours').length;
  $('#galleryTitle').textContent = t('galleryTitle');
  $('#gallery .ghead .sub').textContent = t('gallerySub', { n });
}

// Draw whatever tiles are on screen and out of date, one at a time.
function refreshGallery() {
  if (document.body.dataset.mode !== 'gallery' || !stage.master) return;
  const run = tileRun;
  for (const [id, tile] of tiles) {
    if (!tile.visible || tile.el.hidden || tile.done === coverVersion || tile.queued === coverVersion) continue;
    tile.queued = coverVersion;
    const version = coverVersion;
    tileQueue = tileQueue
      .then(async () => {
        if (run !== tileRun || document.body.dataset.mode !== 'gallery') return (tile.queued = -1);
        tile.el.setAttribute('aria-busy', 'true');
        const pic = await renderTile(id, tile.kind);
        if (run !== tileRun) return (tile.queued = -1);
        if (pic) {
          const c = $('canvas.shot', tile.el);
          const ctx = c.getContext('2d');
          // Cover-fit into the 4:5 tile.
          const k = Math.max(c.width / pic.width, c.height / pic.height);
          const w = pic.width * k;
          const h = pic.height * k;
          ctx.drawImage(pic, (c.width - w) / 2, (c.height - h) / 2, w, h);
          tile.el.classList.add('drawn');
          tile.done = version;
          setStripThumb(id, c);
        }
      })
      .catch(() => {})
      .finally(() => tile.el.removeAttribute('aria-busy'));
  }
}

async function renderTile(id, kind) {
  if (kind === 'photo') {
    const first = shotsOf(id).find((x) => shotsHere.includes(x.id));
    const shot = await loadShot(first.id);
    return composeShot(shot, stage.master, stage.renderer);
  }
  if (kind === 'yours') {
    if (!backdrop) return null;
    return composeBackdrop(backdrop, stage.master, stage.renderer, state.place, { scale: 0.3 });
  }
  // A 3D place: load it on the stage (hidden behind the gallery), frame the
  // book for a 4:5 tile and render a small picture.
  if (SCENES[id]?.place && !placesHere.includes(id)) return null; // only its stand-in here
  await stage.setScene(id);
  if (stage.sceneId !== id || document.body.dataset.mode !== 'gallery') return null;
  stage.resize(TILE[0], TILE[1], 1 / Math.min(devicePixelRatio || 1, 2));
  stage.frame();
  const { blob } = await stage.exportImage({ width: TILE[0], height: TILE[1], type: 'image/jpeg', quality: 0.85 });
  return createImageBitmap(blob);
}

// ---------- one place at a time ----------
// After the cover the writer lands in one place and flips to the next, like
// photos. The strongest and most different places come first, so a few
// flips show the range. Their own photo is the last stop, once they have one.
const ORDER = ['grass', 'steps', 'cafe', 'shelf', 'desk', 'pier', 'nook', 'lakeside', 'reading', 'studio', 'garden', 'restaurant', 'lounge', 'park', 'waterfront', 'floating', 'store'];
let currentPlace = null;
let shotsReady = null;
const sequence = () => {
  const known = [...PLACE_ORDER, ...SET_ORDER];
  const list = [...ORDER, ...known.filter((id) => !ORDER.includes(id))].filter((id) => {
    const ps = PHOTO_SCENES.find((x) => x.id === id);
    return ps ? shotsOf(id).some((x) => shotsHere.includes(x.id)) : Boolean(SCENES[id]);
  });
  if (backdrop) list.push('yours');
  return list;
};

function buildStrip() {
  const strip = $('#strip');
  strip.replaceChildren();
  for (const id of [...sequence().filter((x) => x !== 'yours'), 'yours']) {
    const b = document.createElement('button');
    b.dataset.id = id;
    b.title = labelFor(id);
    b.setAttribute('aria-label', labelFor(id));
    const ps = PHOTO_SCENES.find((x) => x.id === id);
    if (ps) b.style.backgroundImage = `url("${shotFile(shotsOf(id).find((x) => shotsHere.includes(x.id)).id, '-thumb.webp')}")`;
    else if (id === 'yours') b.classList.add('add');
    else {
      b.style.backgroundColor = SCENES[id]?.tone || SET_TONES[id] || '#333';
      if (placesHere.includes(id)) b.style.backgroundImage = `url("${placeFile(id, 'thumb.webp')}")`;
    }
    if (stripThumbs[id]) b.style.backgroundImage = `url("${stripThumbs[id]}")`;
    b.addEventListener('click', () => (id === 'yours' && !backdrop ? pickBackdrop() : openScene(id)));
    strip.append(b);
  }
  paintStrip();
}
const stripThumbs = {};
function setStripThumb(id, canvas) {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const k = Math.max(96 / canvas.width, 96 / canvas.height);
  c.getContext('2d').drawImage(canvas, (96 - canvas.width * k) / 2, (96 - canvas.height * k) / 2.6, canvas.width * k, canvas.height * k);
  stripThumbs[id] = c.toDataURL('image/jpeg', 0.8);
  const b = $(`#strip [data-id="${id}"]`);
  if (b) b.style.backgroundImage = `url("${stripThumbs[id]}")`;
}
// The studio sets have no photograph to show in the Place grid, so their
// thumbnails are drawn here, with the writer's book, one at a time, while a
// photo scene is on screen (the 3D stage is idle then). They download nothing.
let warming = false;
let warmedFor = -1;
function scheduleWarm() {
  if (warming || warmedFor === coverVersion) return;
  setTimeout(warmSetThumbs, 1500);
}
async function warmSetThumbs() {
  const idle = () => document.body.dataset.mode === 'scene' && state.space !== '3d' && !document.hidden && !recording;
  if (warming || !idle() || !stage.master) return;
  warming = true;
  const version = coverVersion;
  try {
    for (const id of SET_ORDER) {
      if (!idle() || version !== coverVersion) return;
      if (stripThumbs[id] && stripThumbs[id + ':v'] === version) continue;
      await stage.setScene(id);
      if (!idle() || stage.sceneId !== id) return;
      stage.resize(120, 150, 1 / Math.min(devicePixelRatio || 1, 2));
      stage.frame();
      const { blob } = await stage.exportImage({ width: 120, height: 150, type: 'image/jpeg', quality: 0.8 });
      if (!idle()) return;
      setStripThumb(id, await createImageBitmap(blob));
      stripThumbs[id + ':v'] = version;
      await new Promise((r) => setTimeout(r, 120)); // let the page breathe between sets
    }
    warmedFor = version;
  } finally {
    warming = false;
  }
}

function paintStrip() {
  const seq = sequence();
  const i = seq.indexOf(currentPlace);
  $$('#strip [data-id]').forEach((b) => b.setAttribute('aria-current', String(b.dataset.id === currentPlace)));
  $(`#strip [data-id="${currentPlace}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  $('#prevPlace').disabled = i <= 0;
  $('#nextPlace').disabled = i < 0 || i >= seq.length - 1;
  $('#whereCount').textContent = i >= 0 ? t('placeCount', { i: i + 1, n: seq.length }) : '';
  $('#placeName').textContent = currentPlace ? labelFor(currentPlace) : '';
}
function step(d) {
  const seq = sequence();
  const i = seq.indexOf(currentPlace);
  const next = seq[i + d];
  if (!next) return;
  flipped();
  openScene(next, d);
}
// The first time: a hint that there is more, gone after the first flip.
const COACH = 'bookstage-flipped';
function flipped() {
  $('#coach').hidden = true;
  try {
    localStorage.setItem(COACH, '1');
  } catch {}
}
function maybeCoach() {
  let seen = false;
  try {
    seen = Boolean(localStorage.getItem(COACH));
  } catch {}
  const c = $('#coach');
  c.textContent = t(matchMedia('(pointer: coarse)').matches ? 'coachSwipe' : 'coachNext');
  c.hidden = seen || sequence().indexOf(currentPlace) !== 0;
}

// ---------- screens ----------

function showGallery() {
  tileRun++;
  openSave(false);
  leaveShot();
  document.body.dataset.mode = 'gallery';
  document.body.dataset.space = state.space = 'gallery';
  $('#gallery').hidden = false;
  $('#panel').hidden = true;
  setMotion(state.motion);
  countPlaces();
  paintThumb(state.front);
  refreshGallery();
}

// Open one place: its picture large, its own options in the panel.
function openScene(id, dir = 0) {
  tileRun++; // stop rendering tiles; the stage is needed
  currentPlace = id;
  paintStrip();
  const frame = $('#frame');
  if (dir) {
    frame.classList.remove('slide-l', 'slide-r');
    void frame.offsetWidth;
    frame.classList.add(dir > 0 ? 'slide-l' : 'slide-r');
  }
  document.body.dataset.mode = 'scene';
  $('#gallery').hidden = true;
  $('#panel').hidden = false;
  stage.controls.autoRotate = false;
  window.scrollTo(0, 0);
  if (id === 'yours') return enterYours(), maybeCoach();
  return changeScene(id).then(async () => {
    if (currentPlace !== id) return;
    layout();
    if (!shotNow) stage.frame();
    paintWhere();
    maybeCoach();
    scheduleWarm();
    // A 3D place wears its own small picture in the strip once visited.
    if (!shotNow && !stripThumbs[id] && stage.sceneId === id) {
      const { blob } = await stage.exportImage({ width: 120, height: 150, type: 'image/jpeg', quality: 0.8 });
      setStripThumb(id, await createImageBitmap(blob));
    }
  });
}

// The name of the open place, in the top bar.
function paintWhere() {
  const where = $('#where');
  if (state.space === 'yours') where.textContent = t('spaceYours');
  else if (state.space === 'photo') where.textContent = labelFor(photoScene());
  else where.textContent = labelFor(stage.wanted ?? stage.sceneId);
  paintStrip();
}

// The panel's tabs: each kind of scene has the ones that apply to it, in the
// same order, so a tab is always in the same place.
const tabsFor = (space) => (space === '3d' ? ['scene', 'cover', 'book'] : space === 'yours' ? ['falling', 'place', 'cover', 'book'] : ['falling', 'cover', 'book']);

// The panel's sections: every one that applies to this place is open, in the
// same order, always. (Kept as openTab for the callers.)
function openTab() {
  const allowed = tabsFor(state.space);
  $$('#panel .pane[data-pane]').forEach((p) => (p.hidden = !allowed.includes(p.dataset.pane)));
  // A 3D place turns by dragging the picture itself, so it needs no view buttons.
  $('#panel .sec-view').hidden = state.space === '3d' || !$$('#panel .views').some((v) => !v.hidden);
  showDragHint();
  paintRanges();
}

// On a 3D place: a hint on the picture that it turns, until the first drag.
const DRAG_SEEN = 'bookstage-dragged';
function showDragHint() {
  let seen = false;
  try {
    seen = Boolean(localStorage.getItem(DRAG_SEEN));
  } catch {}
  $('#dragHint span').textContent = t(matchMedia('(pointer: coarse)').matches ? 'dragHintTouch' : 'dragHint');
  $('#dragHint').hidden = seen || !(state.space === '3d' || turnable()) || document.body.dataset.mode !== 'scene';
}
$('#canvas').addEventListener('pointerdown', () => {
  try {
    localStorage.setItem(DRAG_SEEN, '1');
  } catch {}
  $('#dragHint').hidden = true;
});
// Double-click (or double-tap) puts the view back.
$('#canvas').addEventListener('dblclick', () => stage.frame());

// A slider fills up to its value; the fill is drawn from --p.
function paintRange(el) {
  const min = +el.min || 0;
  const max = +el.max || 100;
  el.style.setProperty('--p', `${((+el.value - min) / (max - min || 1)) * 100}%`);
}
function paintRanges() {
  $$('input[type="range"]').forEach(paintRange);
}

function openSave(open) {
  const box = $('#saveBox');
  box.hidden = !open;
  $('#scrim').hidden = !open;
  $('#saveBtn').setAttribute('aria-expanded', String(open));
  if (open) {
    syncEffectUi();
    (box.querySelector('.cta:not([hidden]):not(.second)') || box.querySelector('.cta'))?.focus({ preventScroll: true });
  } else preview(null);
}

// Hand a saved file to the phone's share sheet. True if it went there (or the
// person closed the sheet); false to fall back to a plain download.
async function shareFile(blob, name) {
  if (!matchMedia('(pointer: coarse)').matches || !navigator.canShare) return false;
  const file = new File([blob], name, { type: blob.type || (name.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg') });
  if (!navigator.canShare({ files: [file] })) return false;
  try {
    await navigator.share({ files: [file] });
    return true;
  } catch (e) {
    return e?.name === 'AbortError'; // closed the sheet: nothing more to do
  }
}

// Works offline for anything opened before (public/sw.js). Not in development.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

// Leave the first screen: the writer's book in every place.
async function enterTool() {
  if (document.body.dataset.mode !== 'hero') return;
  stage.pullBack = 1;
  document.body.dataset.mode = 'scene';
  await shotsReady;
  openScene(sequence()[0]);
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
  paintRanges();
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
// A shelf cover that arrives after the scene is built asks for a redraw.
addEventListener('bookstage-dirty', () => (stage.dirty = true));
// If the list of shelf covers arrives after the shelf is built, lay it out again.
addEventListener('bookstage-shelf', () => stage.sceneId === 'shelf' && stage.arrange());
// On phones the picture keeps clear of the panel below it.
new ResizeObserver(() => document.documentElement.style.setProperty('--panel-h', `${$('#panel').offsetHeight}px`)).observe($('#panel'));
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
    if ((stage.wanted ?? stage.sceneId) !== 'studio' || document.body.dataset.mode !== 'hero') return;
    // A finished photograph where there is one; otherwise the first place.
    const { shots } = await shotsManifest();
    const first = SHOTS.map((x) => x.id).find((id) => shots.includes(id));
    if ((stage.wanted ?? stage.sceneId) !== 'studio' || document.body.dataset.mode !== 'hero') return;
    changeScene(first || START).then(paintScene);
  };
  if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 1200 });
  else setTimeout(go, 300);
}

window.bookstage = { VIDEO, takeBackdrop, get backdrop() { return backdrop; }, stage, state, takeFile, rebuild, enterTool, openTab, openScene, showGallery, openSave, loadShot, composeShot, changeScene, setMotion, get effects() { return effects; } };
