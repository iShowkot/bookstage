// Turning a finished photograph by dragging.
//
// A turnable view was rendered from a ring of camera positions round the book
// (see shots/scene.py, TURN). While the writer drags, the frames either side
// of the angle are shown, composed small with their own book, and the next one
// dissolves in over the middle of each step so the turn reads as continuous.
// When they let go, the view settles on the nearest frame, which is then
// drawn at full size like any other shot.
import { TURNS, TURN_SHOTS, loadShot, composeShot } from './shots.js';

const SMALL = 720; // the tall side of a frame shown while turning

export const turnBaseOf = (id) => (TURNS[id] ? id : TURN_SHOTS.find((x) => x.id === id)?.turnOf);
export const turnAngleOf = (id) => TURN_SHOTS.find((x) => x.id === id)?.turn ?? 0;
export const turnIdAt = (base, angle) => TURN_SHOTS.find((x) => x.turnOf === base && x.turn === angle)?.id;
export function turnAngles(base) {
  const s = TURNS[base];
  const out = [];
  for (let a = s.from; a <= s.to; a += s.step) out.push(a);
  return out;
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class Turner {
  constructor() {
    this.base = null;
    this.version = null;
    this.frames = new Map(); // angle -> canvas
    this.run = 0;
    this.busy = false;
    this.want = 0;
  }

  // Load and compose every frame, nearest `around` first. `onFrame` is called
  // as each one arrives. A new book or another view starts again.
  prepare(base, around, book, renderer, version, onFrame) {
    if (base !== this.base || version !== this.version) {
      this.base = base;
      this.version = version;
      this.frames.clear();
      this.run++;
      this.busy = false;
    }
    this.want = around;
    if (this.busy) return;
    this.busy = true;
    const run = this.run;
    (async () => {
      for (;;) {
        const left = turnAngles(base).filter((a) => !this.frames.has(a));
        if (!left.length || run !== this.run) break;
        left.sort((a, b) => Math.abs(a - this.want) - Math.abs(b - this.want));
        const a = left[0];
        try {
          const shot = await loadShot(turnIdAt(base, a));
          if (run !== this.run) break;
          const k = Math.min(1, SMALL / shot.plate.naturalHeight);
          this.frames.set(a, composeShot(shot, book, renderer, { scale: k }));
          // Composing regrades the shot's layers at this size; the full-size
          // picture regrades them again when it needs them.
        } catch {
          this.frames.set(a, null); // missing on this server: skip it
        }
        onFrame?.();
        await new Promise((r) => setTimeout(r, 0));
      }
      if (run === this.run) this.busy = false;
    })();
  }

  nearest(angle) {
    let best = null;
    let d = Infinity;
    for (const [a, c] of this.frames) {
      if (c && Math.abs(a - angle) < d) ((best = c), (d = Math.abs(a - angle)));
    }
    return best;
  }

  // Draw the view at `angle` onto `canvas`. False until a frame is ready.
  draw(canvas, angle) {
    const s = TURNS[this.base];
    const a0 = Math.max(s.from, Math.min(s.to - s.step, Math.floor((angle - s.from) / s.step) * s.step + s.from));
    const a1 = a0 + s.step;
    const f = (angle - a0) / s.step;
    let c0 = this.frames.get(a0);
    let c1 = this.frames.get(a1);
    if (!c0 && !c1) c0 = this.nearest(angle);
    if (!c0) ((c0 = c1), (c1 = null));
    if (!c0) return false;
    if (canvas.width !== c0.width || canvas.height !== c0.height) {
      canvas.width = c0.width;
      canvas.height = c0.height;
    }
    const ctx = canvas.getContext('2d');
    ctx.globalAlpha = 1;
    // Hold each frame, then dissolve to the next across the middle of the step.
    const mix = c1 ? smooth(0.38, 0.62, f) : 0;
    ctx.drawImage(mix > 0.999 ? c1 : c0, 0, 0, canvas.width, canvas.height);
    if (mix > 0.001 && mix < 0.999) {
      ctx.globalAlpha = mix;
      ctx.drawImage(c1, 0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1;
    }
    return true;
  }
}
