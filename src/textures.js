// Everything that turns the writer's images (or nothing at all) into the
// front, spine and back artwork of the book. All of it runs on canvases in
// the browser: no image ever leaves the device.

const FONT_STACK =
  '"Noto Serif Bengali", "Noto Serif Devanagari", "Hind Siliguri", "Kohinoor Bangla", "Kohinoor Devanagari", Georgia, "Times New Roman", serif';

export function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(toCanvas(img));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unreadable-image'));
    };
    img.src = url;
  });
}

// Normalise any image to a canvas, capped so a 100 MP scan cannot exhaust
// GPU memory on a budget phone.
export function toCanvas(img, maxSide = 4096) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}

function averageRegion(canvas, x0, y0, x1, y1) {
  const s = document.createElement('canvas');
  s.width = 8;
  s.height = 8;
  const ctx = s.getContext('2d', { willReadFrequently: true });
  const W = canvas.width;
  const H = canvas.height;
  ctx.drawImage(canvas, x0 * W, y0 * H, (x1 - x0) * W, (y1 - y0) * H, 0, 0, 8, 8);
  const d = ctx.getImageData(0, 0, 8, 8).data;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) {
    r += d[i];
    g += d[i + 1];
    b += d[i + 2];
  }
  const n = d.length / 4;
  return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
}

export const rgbToHex = ([r, g, b]) =>
  '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]) {
  const f = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export const inkFor = (hex) => (luminance(hexToRgb(hex)) > 0.42 ? '#16130f' : '#f6f1e7');

// The spine takes its colour from the strip of the cover that would wrap
// around onto it (the left edge), so the join looks printed, not pasted.
export function spineColourOf(front) {
  return rgbToHex(averageRegion(front, 0, 0, 0.06, 1));
}

function fitText(ctx, text, weight, startPx, maxWidth, minPx = 8) {
  let px = startPx;
  do {
    ctx.font = `${weight} ${px}px ${FONT_STACK}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    px -= 1;
  } while (px > minPx);
  return px;
}

// Spine artwork. Text reads top-to-bottom, the convention for English-,
// Bangla- and Hindi-language books.
export function makeSpine({ widthM, heightM, colour, title, author }) {
  const H = 2048;
  const W = Math.max(24, Math.round((H * widthM) / heightM));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, W, H);

  // A spine thinner than about 6 mm cannot carry legible text in print, so
  // we leave it blank exactly as a printer would.
  if (widthM >= 0.006 && (title || author)) {
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = inkFor(colour);
    ctx.textBaseline = 'middle';
    const margin = H * 0.07;
    const usable = H - margin * 2;
    if (title) {
      ctx.textAlign = author ? 'left' : 'center';
      fitText(ctx, title, '600', Math.round(W * 0.5), usable * (author ? 0.62 : 1));
      ctx.fillText(title, author ? -H / 2 + margin : 0, 0);
    }
    if (author) {
      ctx.textAlign = title ? 'right' : 'center';
      ctx.globalAlpha = 0.85;
      fitText(ctx, author, '400', Math.round(W * 0.36), usable * (title ? 0.32 : 1));
      ctx.fillText(author, title ? H / 2 - margin : 0, 0);
    }
    ctx.restore();
  }
  return c;
}

export function makeBack({ colour, aspect }) {
  const c = document.createElement('canvas');
  c.height = 1024;
  c.width = Math.round(1024 * aspect);
  const ctx = c.getContext('2d');
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

// Slice a full print wrap (back | spine | front, left to right) using the
// real proportions of the book. Bleed is trimmed off first when given.
export function sliceWrap(wrap, { widthM, spineM, bleedM = 0 }) {
  const total = widthM * 2 + spineM + bleedM * 2;
  const px = wrap.width / total;
  const bleedPx = bleedM * px;
  const bleedY = bleedPx; // same scale on both axes
  const cut = (x0, w) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(wrap.height - bleedY * 2));
    c.getContext('2d').drawImage(wrap, x0, bleedY, w, c.height, 0, 0, c.width, c.height);
    return c;
  };
  const wPx = widthM * px;
  const sPx = spineM * px;
  return {
    back: cut(bleedPx, wPx),
    spine: cut(bleedPx + wPx, sPx),
    front: cut(bleedPx + wPx + sPx, wPx),
  };
}

// The cover shown before the writer drops their own. Drawn in code so the
// repo ships no artwork of uncertain origin.
export function makeSampleCover() {
  const W = 1200;
  const H = 1800;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#12343b');
  g.addColorStop(0.62, '#1d4d4f');
  g.addColorStop(1, '#0d2529');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Low sun and its reflection on water.
  ctx.fillStyle = '#e8a04a';
  ctx.beginPath();
  ctx.arc(W / 2, H * 0.47, 250, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(232,160,74,0.55)';
  for (let i = 0; i < 9; i++) {
    const y = H * 0.47 + 26 + i * 44;
    const half = 240 - i * 24;
    ctx.fillRect(W / 2 - half, y, half * 2, 14);
  }

  ctx.fillStyle = '#f3ead8';
  ctx.textAlign = 'center';
  ctx.font = `600 124px Georgia, "Times New Roman", serif`;
  ctx.fillText('THE LONG', W / 2, 330);
  ctx.fillText('MONSOON', W / 2, 470);
  ctx.font = `400 44px Georgia, serif`;
  ctx.fillText('A   N O V E L', W / 2, 570);
  ctx.font = `400 58px Georgia, serif`;
  ctx.fillText('Your Name Here', W / 2, H - 150);
  return c;
}

// Fine grain for the three exposed edges of the page block. `axis` says
// which way the sheets stack across the texture.
export function makePageEdge(paperHex, axis) {
  const N = 512;
  const c = document.createElement('canvas');
  c.width = axis === 'u' ? N : 4;
  c.height = axis === 'u' ? 4 : N;
  const ctx = c.getContext('2d');
  const [r, g, b] = hexToRgb(paperHex);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N; i++) {
    const k = 0.8 + rnd() * 0.2;
    ctx.fillStyle = `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`;
    if (axis === 'u') ctx.fillRect(i, 0, 1, 4);
    else ctx.fillRect(0, i, 4, 1);
  }
  return c;
}
