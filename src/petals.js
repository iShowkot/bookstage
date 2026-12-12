// Blossom petals drifting through a composed shot, drawn live.
//
// The photograph itself holds only the petals at rest (on the grass, on the
// sample book). Everything in the air is drawn here, with the shot's own
// camera, sky, sun and film response, and with the depth of field of the lens
// it was "taken" with, so a petal near the lens is a soft blob and one beside
// the book is sharp. Petals that pass behind the writer's book are hidden by
// it; some come to rest on a book lying flat. Frozen, they are part of a
// still; running, they are the video.
import * as THREE from 'three';
import { shotRig } from './shots.js';

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const hash = (text) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

// The same petal shape as the offline scene (shots/scene.py): a shallow cup,
// widest just above the middle, about 10 x 14 mm.
function petalGeometry() {
  const g = new THREE.PlaneGeometry(1, 1, 6, 8);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 2;
    const y = p.getY(i) * 2;
    const width = Math.sqrt(Math.max(0, 1 - y * y)) * (0.75 + 0.2 * y);
    p.setXYZ(i, x * width * 0.0048, y * 0.007, x * x * 0.0014 + y * y * 0.0008);
  }
  g.computeVertexNormals();
  return g;
}

const PINK_DEEP = new THREE.Color().setRGB(0.86, 0.36, 0.5, THREE.LinearSRGBColorSpace);
const PINK_PALE = new THREE.Color().setRGB(0.98, 0.72, 0.78, THREE.LinearSRGBColorSpace);

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// Separable gaussian blur of a premultiplied, linear image.
const blur = new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, dir: { value: new THREE.Vector2() }, sigma: { value: 1 }, stepPx: { value: 1 } },
  vertexShader: VERT,
  fragmentShader: `
    uniform sampler2D t; uniform vec2 dir; uniform float sigma; uniform float stepPx; varying vec2 vUv;
    void main() {
      vec4 sum = vec4(0.0); float wsum = 0.0;
      for (int i = -12; i <= 12; i++) {
        float x = float(i) * stepPx;
        float w = exp(-x * x / (2.0 * sigma * sigma));
        sum += texture2D(t, vUv + dir * x) * w; wsum += w;
      }
      gl_FragColor = sum / wsum;
    }`,
  depthTest: false,
  depthWrite: false,
  blending: THREE.NoBlending,
});

// Lay one premultiplied image over another.
const over = new THREE.ShaderMaterial({
  uniforms: { t: { value: null } },
  vertexShader: VERT,
  fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main() { gl_FragColor = texture2D(t, vUv); }',
  depthTest: false,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
});

// Develop scene light through the photograph's own film response (see
// shots.js), keeping the result premultiplied for the page to lay over the shot.
const develop = new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, tFilm: { value: null }, film: { value: new THREE.Vector3(32, -10, 16) } },
  vertexShader: VERT,
  fragmentShader: `
    precision highp sampler3D;
    uniform sampler2D t; uniform sampler3D tFilm; uniform vec3 film; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(t, vUv);
      if (c.a <= 0.0005) { gl_FragColor = vec4(0.0); return; }
      vec3 light = c.rgb / c.a;
      vec3 u = clamp((log2(max(light, 1e-7) / 0.18) - film.y) / film.z, 0.0, 1.0);
      vec3 developed = texture(tFilm, (u * (film.x - 1.0) + 0.5) / film.x).rgb;
      gl_FragColor = vec4(developed * c.a, c.a);
    }`,
  depthTest: false,
  depthWrite: false,
  blending: THREE.NoBlending,
  toneMapped: false,
});

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
const quadScene = new THREE.Scene().add(quad);
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class PetalLayer {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'petals';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
    this.renderer.setClearColor(0x000000, 0);
    // Bands of petals are laid over one another, so nothing clears unasked.
    this.renderer.autoClear = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.geometry = petalGeometry();
    this.occluderMat = new THREE.MeshBasicMaterial({ colorWrite: false });
    this.petals = [];
    this.targets = null;
    this.size = [0, 0];
  }

  // A new shot, or the same shot with a different book.
  setShot(shot, book) {
    const sameShot = this.shot === shot;
    this.shot = shot;
    if (this.rig) this.rig.scene.remove(this.occluder, this.group);
    this.rig = shotRig(shot, book);
    const { scene, copy } = this.rig;

    // The book writes depth only, so petals behind it are hidden.
    this.occluder = copy;
    copy.traverse((o) => {
      if (o.isMesh) {
        o.material = this.occluderMat;
        o.renderOrder = -1;
      }
    });
    copy.matrixWorldNeedsUpdate = true;
    scene.add(copy);

    // A lying book's top face, in its own frame, for petals to land on.
    const box = new THREE.Box3().setFromObject(book, false);
    this.top = this.rig.standing ? null : { box, inverse: copy.matrix.clone().invert(), matrix: copy.matrix.clone() };

    this.group ??= new THREE.Group();
    scene.add(this.group);
    if (!sameShot || this.petals.length !== this.rig.petals) this.reset();
  }

  // Start again from the same scattering, so a still is always the same picture.
  reset(seed = hash(this.shot?.id || 'petals')) {
    for (const p of this.petals) this.group.remove(p.mesh), p.mesh.material.dispose();
    this.petals = [];
    this.rand = rng(seed);
    const { camera } = this.rig;
    this.frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (let i = 0; i < this.rig.petals; i++) {
      const r = this.rand();
      const colour = PINK_DEEP.clone().lerp(PINK_PALE, r);
      const mat = new THREE.MeshStandardMaterial({
        color: colour,
        roughness: 0.6,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        // Thin petals glow when the sun is behind them.
        emissive: colour.clone().multiplyScalar(0.06),
      });
      const mesh = new THREE.Mesh(this.geometry, mat);
      const s = 0.8 + this.rand() * 0.45;
      mesh.scale.setScalar(s);
      this.group.add(mesh);
      const p = { mesh, alpha: 1 };
      this.spawn(p, true);
      this.petals.push(p);
    }
    // Let them settle into a natural spread before anyone sees them.
    for (let t = 0; t < 4; t += 1 / 30) this.step(1 / 30);
  }

  // Somewhere in view, above the grass. A fresh petal enters from the top of
  // the frame; at the start they are scattered through it.
  spawn(p, anywhere) {
    const { camera, dof, grassTop } = this.rig;
    const rand = this.rand;
    const F = dof.focus;
    const at = new THREE.Vector3();
    for (let tries = 0; tries < 60; tries++) {
      const ndcY = anywhere || tries > 30 ? -0.95 + rand() * 2.1 : 1.04 + rand() * 0.25;
      const ndc = new THREE.Vector3(-1.15 + rand() * 2.3, ndcY, 0.5).unproject(camera);
      const origin = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
      const dir = ndc.sub(origin).normalize();
      const forward = new THREE.Vector3(0, 0, -1).transformDirection(camera.matrixWorld);
      const dist = F * (0.5 + rand() * 1.3);
      at.copy(origin).addScaledVector(dir, dist / dir.dot(forward));
      if (at.y > grassTop + 0.025) break;
    }
    p.mesh.position.copy(at);
    p.mesh.rotation.set(rand() * 6.3, rand() * 6.3, rand() * 6.3);
    p.fall = 0.035 + rand() * 0.045; // metres a second
    p.sway = 0.01 + rand() * 0.02;
    p.swayRate = 1.1 + rand() * 1.4;
    p.phase = rand() * 6.3;
    p.spin = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    p.spinRate = 1.2 + rand() * 2.8;
    p.age = anywhere ? 9 : 0;
    p.landed = false;
    p.rest = 0;
  }

  step(dt) {
    if (!this.rig) return;
    const { grassTop } = this.rig;
    const q = new THREE.Quaternion();
    const local = new THREE.Vector3();
    const landedNow = this.petals.filter((p) => p.landed).length;
    for (const p of this.petals) {
      p.age += dt;
      const m = p.mesh;
      if (p.landed) {
        p.rest += dt;
        // A few seconds on the cover, then another takes its place.
        if (p.rest > 9 + landedNow * 2) p.alpha = Math.max(0, p.alpha - dt * 0.5);
        if (p.alpha <= 0) this.spawn(p, false);
        continue;
      }
      const before = m.position.clone();
      const t = p.age * p.swayRate + p.phase;
      m.position.x += (0.012 + p.sway * Math.cos(t)) * dt;
      m.position.z += p.sway * 0.6 * Math.sin(t * 0.8) * dt;
      m.position.y -= p.fall * (0.75 + 0.25 * Math.sin(t * 1.3)) * dt;
      q.setFromAxisAngle(p.spin, p.spinRate * dt);
      m.quaternion.premultiply(q);

      // Coming to rest on a book lying flat.
      if (this.top) {
        local.copy(m.position).applyMatrix4(this.top.inverse);
        const prev = before.applyMatrix4(this.top.inverse);
        const b = this.top.box;
        if (prev.z > b.max.z && local.z <= b.max.z + 0.0008 && local.x > b.min.x && local.x < b.max.x && local.y > b.min.y && local.y < b.max.y) {
          local.z = b.max.z + 0.0008;
          m.position.copy(local).applyMatrix4(this.top.matrix);
          const lie = new THREE.Quaternion().setFromRotationMatrix(this.top.matrix);
          m.quaternion.copy(lie).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((this.rand() - 0.5) * 0.25, (this.rand() - 0.5) * 0.25, this.rand() * 6.3)));
          p.landed = true;
          continue;
        }
      }
      // Sinking into the grass, fading as it goes.
      p.alpha = smooth(grassTop - 0.035, grassTop + 0.01, m.position.y) * smooth(0, 0.8, p.age);
      if (m.position.y < grassTop - 0.035 || (p.age > 3 && !this.inView(m.position))) this.spawn(p, false);
    }
  }

  inView(v) {
    // Generous: a petal just outside the frame may still be blurred into it.
    const s = new THREE.Sphere(v, 0.06);
    return this.frustum.intersectsSphere(s);
  }

  ensureTargets(w, h) {
    if (this.size[0] === w && this.size[1] === h && this.targets) return;
    this.targets?.forEach((t) => t.dispose());
    Object.values(this.blurAt || {}).flat().forEach((t) => t.dispose());
    const opts = { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace };
    const at = (k) => [new THREE.WebGLRenderTarget(Math.ceil(w / k), Math.ceil(h / k), opts), new THREE.WebGLRenderTarget(Math.ceil(w / k), Math.ceil(h / k), opts)];
    this.targets = [
      new THREE.WebGLRenderTarget(w, h, { ...opts, samples: 4 }), // a band of petals
      new THREE.WebGLRenderTarget(w, h, opts), // all bands together
    ];
    // Blurring at a fraction of full size: a soft image loses nothing by it,
    // and it is most of the work.
    this.blurAt = { 1: at(1), 2: at(2), 4: at(4) };
    this.size = [w, h];
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
  }

  // Draw the petals as they are now into this.canvas, at w x h.
  render(w, h) {
    if (!this.rig) return;
    w = Math.max(2, Math.round(w));
    h = Math.max(2, Math.round(h));
    this.ensureTargets(w, h);
    const r = this.renderer;
    const { scene, camera, dof } = this.rig;
    const [band, acc] = this.targets;

    // How out of focus each petal is: the radius of its blur, in pixels.
    const view = new THREE.Vector3();
    const live = [];
    for (const p of this.petals) {
      p.mesh.material.opacity = p.alpha;
      p.mesh.visible = false;
      if (p.alpha <= 0.002) continue;
      view.copy(p.mesh.position).applyMatrix4(camera.matrixWorldInverse);
      const d = -view.z;
      if (d <= 0.02) continue;
      const f = dof.lens / 1000;
      const coc = ((f * f) / (dof.fstop * (dof.focus - f))) * (Math.abs(d - dof.focus) / d); // metres on the sensor
      p.depth = d;
      // Very large blurs are capped: they cost the most and add the least.
      p.radius = Math.min((coc / (dof.sensor / 1000)) * Math.max(w, h) * 0.5, Math.max(w, h) * 0.022);
      live.push(p);
    }
    live.sort((a, b) => b.depth - a.depth);

    // Petals with about the same blur are drawn and blurred together, far to near.
    const bands = [];
    for (const p of live) {
      const last = bands[bands.length - 1];
      if (last && Math.abs(p.radius - last.radius) <= Math.max(1.5, last.radius * 0.45)) last.petals.push(p);
      else bands.push({ radius: p.radius, petals: [p] });
    }

    r.setRenderTarget(acc);
    r.clear();
    for (const b of bands) {
      for (const p of b.petals) p.mesh.visible = true;
      r.setRenderTarget(band);
      r.clear();
      r.render(scene, camera);
      for (const p of b.petals) p.mesh.visible = false;
      let src = band;
      const radius = b.petals.reduce((s, p) => s + p.radius, 0) / b.petals.length;
      if (radius > 0.7) {
        const sigma = radius * 0.55;
        const [half, blurred] = this.blurAt[radius > 14 ? 4 : radius > 4 ? 2 : 1];
        blur.uniforms.sigma.value = sigma;
        blur.uniforms.stepPx.value = Math.max(1, (sigma * 2.5) / 12);
        quad.material = blur;
        blur.uniforms.t.value = band.texture;
        blur.uniforms.dir.value.set(1 / w, 0);
        r.setRenderTarget(half);
        r.render(quadScene, quadCam);
        blur.uniforms.t.value = half.texture;
        blur.uniforms.dir.value.set(0, 1 / h);
        r.setRenderTarget(blurred);
        r.render(quadScene, quadCam);
        src = blurred;
      }
      quad.material = over;
      over.uniforms.t.value = src.texture;
      r.setRenderTarget(acc);
      r.render(quadScene, quadCam);
    }

    quad.material = develop;
    develop.uniforms.t.value = acc.texture;
    develop.uniforms.tFilm.value = this.shot.film;
    develop.uniforms.film.value.set(this.shot.meta.film.size, this.shot.meta.film.low, this.shot.meta.film.stops);
    r.setRenderTarget(null);
    r.clear();
    r.render(quadScene, quadCam);
  }
}
