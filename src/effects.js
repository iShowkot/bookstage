// Effects in the air: petals, leaves, snow, rain, drifting motes of light.
//
// Every particle is a small 3D object placed in the scene's own space and
// seen through its own camera, lit by its own sky and sun and developed with
// its own film response (when the scene has them), with the depth of field
// of the lens the picture was taken with: a flake near the lens is a soft
// blob, one beside the book is sharp. Particles that pass behind the
// writer's book are hidden by it; petals and leaves come to rest on a book
// lying flat. Frozen they are part of a still; running they are the video.
import * as THREE from 'three';
import { GRADE_GLSL } from './grade.js';

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const hash = (text) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
const lin = (hex) => new THREE.Color(hex); // three converts sRGB hex to linear

// ---------- shapes ----------

// A blossom petal: a shallow cup, widest above the middle, about 10 x 14 mm.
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

// A leaf: pointed oval about 5 cm long, folded along its midrib and curled.
function leafGeometry() {
  const g = new THREE.PlaneGeometry(1, 1, 8, 12);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 2;
    const y = p.getY(i) * 2; // -1 stem .. 1 tip
    const width = Math.pow(Math.max(0, 1 - y * y), 0.75) * (0.9 - 0.25 * y);
    p.setXYZ(i, x * width * 0.017, y * 0.026, Math.abs(x) * width * 0.006 + y * y * 0.006);
  }
  g.computeVertexNormals();
  return g;
}

// ---------- the five effects ----------
// base: how many in a full frame at "amount" 1. size: scale range.
// fall: metres a second. sway: side to side, metres a second. wind: how far
// the wind control pushes it. land: rests on a book lying flat.
export const EFFECTS = {
  petals: {
    base: 26,
    geometry: petalGeometry,
    size: [0.8, 1.25],
    fall: [0.035, 0.08],
    sway: [0.01, 0.03],
    spin: [1.2, 4],
    wind: 0.15,
    land: true,
    colours: ['#ee9fb4', '#f6c8d2', '#f3b3c3', '#fbdbe2'],
    roughness: 0.6,
    glow: 0.06,
  },
  leaves: {
    base: 9,
    geometry: leafGeometry,
    size: [0.75, 1.2],
    fall: [0.16, 0.32],
    sway: [0.06, 0.14],
    spin: [1.5, 4.5],
    wind: 0.3,
    land: true,
    colours: ['#c98a2b', '#a4461f', '#8a5229', '#d9b44a', '#b0702a', '#9a9a3a'],
    roughness: 0.75,
    glow: 0.03,
  },
  snow: {
    base: 240,
    geometry: () => new THREE.IcosahedronGeometry(0.0018, 1),
    size: [0.6, 1.7],
    fall: [0.12, 0.28],
    sway: [0.008, 0.035],
    spin: [0, 0],
    wind: 0.25,
    colours: ['#ffffff', '#f4f7fb'],
    roughness: 1,
    glow: 0.14,
  },
  rain: {
    base: 300,
    geometry: () => new THREE.CylinderGeometry(0.0007, 0.0007, 1, 5, 1, true),
    size: [0.8, 1.3],
    fall: [3.5, 6],
    sway: [0, 0],
    spin: [0, 0],
    wind: 1.4,
    streak: 1 / 50, // the shutter: a drop is drawn as long as it falls in this time
    colours: ['#c9d3dc', '#dde5ec'],
    roughness: 0.15,
    glow: 0.5,
    alpha: 0.55,
  },
  air: {
    base: 150,
    geometry: () => new THREE.IcosahedronGeometry(0.0013, 1),
    size: [0.5, 1.6],
    fall: [-0.004, 0.01],
    sway: [0.004, 0.014],
    spin: [0, 0],
    wind: 0.03,
    drift: true, // fills the frame and wanders, rather than falling through it
    colours: ['#fff3d6', '#ffffff', '#ffe9c0'],
    roughness: 1,
    glow: 2.2,
    twinkle: true,
    alpha: 0.85,
  },
};
export const EFFECT_ORDER = ['petals', 'leaves', 'snow', 'rain', 'air'];

// ---------- passes ----------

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

// Develop scene light: through the photograph's own film response where
// there is one (see shots.js), otherwise a plain filmic curve. Premultiplied.
const develop = new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, tFilm: { value: null }, film: { value: new THREE.Vector3(32, -10, 16) }, useFilm: { value: 1 }, natural: { value: 0 }, exposure: { value: 1 } },
  vertexShader: VERT,
  fragmentShader: `
    precision highp sampler3D;
    uniform sampler2D t; uniform sampler3D tFilm; uniform vec3 film; uniform float useFilm; uniform float natural; uniform float exposure; varying vec2 vUv;
    ${GRADE_GLSL}
    void main() {
      vec4 c = texture2D(t, vUv);
      if (c.a <= 0.0005) { gl_FragColor = vec4(0.0); return; }
      vec3 light = c.rgb / c.a;
      vec3 developed;
      if (useFilm > 0.5) {
        vec3 u = clamp((log2(max(light, 1e-7) / 0.18) - film.y) / film.z, 0.0, 1.0);
        developed = texture(tFilm, (u * (film.x - 1.0) + 0.5) / film.x).rgb;
        developed = natural > 0.5 ? gradeTone(developed) : grade(developed); // the scene's look, as on the picture
      } else {
        vec3 x = light * exposure;
        // Straight up to 0.8, then a soft shoulder to white.
        x = mix(x, 0.8 + 0.2 * (1.0 - exp(-(x - 0.8) / 0.2)), step(0.8, x));
        developed = mix(12.92 * x, 1.055 * pow(x, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, x));
      }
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

// A standard material that also takes a per-instance opacity and glow.
function particleMaterial(kind) {
  const m = new THREE.MeshStandardMaterial({ roughness: kind.roughness, metalness: 0, side: THREE.DoubleSide, transparent: true, depthWrite: false });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aAlpha; attribute float aGlow; varying float vAlpha; varying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha; vGlow = aGlow;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAlpha; varying float vGlow;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vAlpha;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow;');
  };
  return m;
}

// ---------- the layer ----------

export class EffectLayer {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'effects';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
    this.renderer.setClearColor(0x000000, 0);
    // Bands of particles are laid over one another, so nothing clears unasked.
    this.renderer.autoClear = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.occluderMat = new THREE.MeshBasicMaterial({ colorWrite: false });
    this.parts = [];
    this.kindId = null;
    this.amount = 1;
    this.wind = 0;
    this.size = [0, 0];
    this.meshes = {};
  }

  // rig: { id, scene, camera, dof, density, grassTop, standing, film?, book? }
  // (see shotRig in shots.js, or a plain rig for the writer's own photo).
  setRig(rig) {
    const same = this.rig?.id === rig.id;
    if (this.rig) this.rig.scene.remove(this.group, ...(this.occluder ? [this.occluder] : []));
    this.rig = rig;
    this.group ??= new THREE.Group();
    rig.scene.add(this.group);

    // The book writes depth only, so particles behind it are hidden.
    this.occluder = rig.copy || null;
    this.top = null;
    if (this.occluder) {
      this.occluder.traverse((o) => {
        if (o.isMesh) {
          o.material = this.occluderMat;
          o.renderOrder = -1;
        }
      });
      rig.scene.add(this.occluder);
      // A lying book's top face, in its own frame, for things to land on.
      if (!rig.standing && rig.book) {
        const box = new THREE.Box3().setFromObject(rig.book, false);
        this.top = { box, inverse: this.occluder.matrix.clone().invert(), matrix: this.occluder.matrix.clone() };
      }
    }
    const camera = rig.camera;
    this.frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (!same) this.reset();
  }

  // Which effect, how much of it, and the wind (-1 .. 1).
  configure({ kind, amount = this.amount, wind = this.wind }) {
    const changed = kind !== this.kindId || Math.abs(amount - this.amount) > 1e-3;
    this.wind = wind;
    this.amount = amount;
    this.kindId = kind;
    if (changed && this.rig) this.reset();
  }

  get kind() {
    return EFFECTS[this.kindId];
  }

  meshFor(id) {
    if (this.meshes[id]) return this.meshes[id];
    const kind = EFFECTS[id];
    const max = Math.ceil(kind.base * 2.2);
    const mesh = new THREE.InstancedMesh(kind.geometry(), particleMaterial(kind), max);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    mesh.geometry.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage));
    mesh.geometry.setAttribute('aGlow', new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage));
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.meshes[id] = mesh;
    return mesh;
  }

  // Start again from the same scattering, so a still is always the same picture.
  reset() {
    this.group.clear();
    this.parts = [];
    if (!this.rig || !this.kindId) return;
    const kind = this.kind;
    this.mesh = this.meshFor(this.kindId);
    this.group.add(this.mesh);
    this.rand = rng(hash(`${this.rig.id}|${this.kindId}`));
    const n = Math.max(1, Math.round(kind.base * (this.rig.density ?? 1) * this.amount));
    const colours = kind.colours.map(lin);
    for (let i = 0; i < Math.min(n, this.mesh.instanceMatrix.count); i++) {
      const r = this.rand;
      const p = {
        pos: new THREE.Vector3(),
        quat: new THREE.Quaternion(),
        scale: kind.size[0] + r() * (kind.size[1] - kind.size[0]),
        colour: colours[Math.floor(r() * colours.length)].clone().lerp(colours[Math.floor(r() * colours.length)], r()),
        alpha: 1,
        glow: kind.glow,
      };
      this.spawn(p, true);
      this.parts.push(p);
    }
    // Let them settle into a natural spread before anyone sees them.
    for (let t = 0; t < 4; t += 1 / 30) this.step(1 / 30);
  }

  // Somewhere in view, above the ground. A fresh one enters from the top of
  // the frame (or anywhere, for drifting motes); at the start they are
  // scattered through it.
  spawn(p, anywhere) {
    const { camera, dof, grassTop } = this.rig;
    const kind = this.kind;
    const rand = this.rand;
    const F = dof.focus;
    const origin = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const forward = new THREE.Vector3(0, 0, -1).transformDirection(camera.matrixWorld);
    for (let tries = 0; tries < 60; tries++) {
      const top = !anywhere && !kind.drift && tries < 30;
      const ndc = new THREE.Vector3(-1.15 + rand() * 2.3, top ? 1.04 + rand() * 0.25 : -0.95 + rand() * 2.1, 0.5).unproject(camera);
      const dir = ndc.sub(origin).normalize();
      const dist = F * (0.5 + rand() * 1.3);
      p.pos.copy(origin).addScaledVector(dir, dist / dir.dot(forward));
      if (p.pos.y > grassTop + 0.025) break;
    }
    p.quat.setFromEuler(new THREE.Euler(rand() * 6.3, rand() * 6.3, rand() * 6.3));
    const lerp = (r) => r[0] + rand() * (r[1] - r[0]);
    p.fall = lerp(kind.fall);
    p.sway = lerp(kind.sway);
    p.swayRate = 1.1 + rand() * 1.4;
    p.phase = rand() * 6.3;
    p.spin = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    p.spinRate = lerp(kind.spin);
    p.twinkle = 0.6 + rand() * 2.2;
    p.age = anywhere ? 9 : 0;
    p.landed = false;
    p.rest = 0;
    p.alpha = kind.alpha ?? 1;
  }

  step(dt) {
    if (!this.rig || !this.kindId) return;
    const kind = this.kind;
    const { grassTop } = this.rig;
    const q = new THREE.Quaternion();
    const local = new THREE.Vector3();
    const before = new THREE.Vector3();
    const wind = this.wind * kind.wind;
    const landedNow = this.parts.filter((p) => p.landed).length;
    const base = kind.alpha ?? 1;
    for (const p of this.parts) {
      p.age += dt;
      if (p.landed) {
        p.rest += dt;
        // A few seconds at rest, then another takes its place.
        if (p.rest > 9 + landedNow * 2) p.alpha = Math.max(0, p.alpha - dt * 0.5);
        if (p.alpha <= 0) this.spawn(p, false);
        continue;
      }
      before.copy(p.pos);
      const t = p.age * p.swayRate + p.phase;
      p.vx = 0.012 * Math.sign(kind.fall[1]) + wind + p.sway * Math.cos(t);
      p.vz = p.sway * 0.6 * Math.sin(t * 0.8);
      p.vy = -p.fall * (kind.drift ? 1 : 0.75 + 0.25 * Math.sin(t * 1.3)) + (kind.drift ? p.sway * Math.sin(t * 0.7) : 0);
      p.pos.x += p.vx * dt;
      p.pos.y += p.vy * dt;
      p.pos.z += p.vz * dt;
      if (p.spinRate) {
        q.setFromAxisAngle(p.spin, p.spinRate * dt);
        p.quat.premultiply(q);
      }
      if (kind.twinkle) p.glow = kind.glow * (0.35 + 0.65 * Math.max(0, Math.sin(p.age * p.twinkle + p.phase)) ** 3);

      // Coming to rest on a book lying flat.
      if (kind.land && this.top) {
        local.copy(p.pos).applyMatrix4(this.top.inverse);
        const prev = before.applyMatrix4(this.top.inverse);
        const b = this.top.box;
        if (prev.z > b.max.z && local.z <= b.max.z + 0.0008 && local.x > b.min.x && local.x < b.max.x && local.y > b.min.y && local.y < b.max.y) {
          local.z = b.max.z + 0.0008;
          p.pos.copy(local).applyMatrix4(this.top.matrix);
          const lie = new THREE.Quaternion().setFromRotationMatrix(this.top.matrix);
          p.quat.copy(lie).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((this.rand() - 0.5) * 0.25, (this.rand() - 0.5) * 0.25, this.rand() * 6.3)));
          p.landed = true;
          continue;
        }
      }
      // Sinking into the grass (or the ground), fading as it goes.
      p.alpha = base * smooth(grassTop - 0.035, grassTop + 0.01, p.pos.y) * smooth(0, 0.8, p.age);
      if (p.pos.y < grassTop - 0.035 || (p.age > 3 && !this.frustum.intersectsSphere(new THREE.Sphere(p.pos, 0.06)))) this.spawn(p, false);
    }
  }

  ensureTargets(w, h) {
    if (this.size[0] === w && this.size[1] === h && this.targets) return;
    this.targets?.forEach((t) => t.dispose());
    Object.values(this.blurAt || {}).flat().forEach((t) => t.dispose());
    const opts = { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace };
    const at = (k) => [new THREE.WebGLRenderTarget(Math.ceil(w / k), Math.ceil(h / k), opts), new THREE.WebGLRenderTarget(Math.ceil(w / k), Math.ceil(h / k), opts)];
    this.targets = [
      new THREE.WebGLRenderTarget(w, h, { ...opts, samples: 4 }), // a band of particles
      new THREE.WebGLRenderTarget(w, h, opts), // all bands together
    ];
    // Blurring at a fraction of full size: a soft image loses nothing by it,
    // and it is most of the work.
    this.blurAt = { 1: at(1), 2: at(2), 4: at(4) };
    this.size = [w, h];
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
  }

  // Write one band of particles into the instanced mesh.
  fill(list) {
    const m = this.mesh;
    const mat = new THREE.Matrix4();
    const s = new THREE.Vector3();
    const kind = this.kind;
    const up = new THREE.Vector3(0, 1, 0);
    const vel = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const alpha = m.geometry.getAttribute('aAlpha');
    const glow = m.geometry.getAttribute('aGlow');
    list.forEach((p, i) => {
      if (kind.streak) {
        // A raindrop is drawn as the streak it makes in one exposure.
        vel.set(p.vx || 0, p.vy || -p.fall, p.vz || 0);
        const speed = vel.length();
        q.setFromUnitVectors(up, vel.normalize());
        s.set(p.scale, Math.max(0.004, speed * kind.streak), p.scale);
        mat.compose(p.pos, q, s);
      } else {
        s.setScalar(p.scale);
        mat.compose(p.pos, p.quat, s);
      }
      m.setMatrixAt(i, mat);
      m.setColorAt(i, p.colour);
      alpha.setX(i, p.alpha);
      glow.setX(i, p.glow);
    });
    m.count = list.length;
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
    alpha.needsUpdate = true;
    glow.needsUpdate = true;
  }

  // Draw the particles as they are now into this.canvas, at w x h.
  render(w, h) {
    w = Math.max(2, Math.round(w));
    h = Math.max(2, Math.round(h));
    this.ensureTargets(w, h);
    const r = this.renderer;
    if (!this.rig || !this.kindId || !this.parts.length) {
      r.setRenderTarget(null);
      r.clear();
      return;
    }
    const { scene, camera, dof } = this.rig;
    const [band, acc] = this.targets;

    // How out of focus each particle is: the radius of its blur, in pixels.
    const view = new THREE.Vector3();
    const live = [];
    const f = dof.lens / 1000;
    for (const p of this.parts) {
      if (p.alpha <= 0.002) continue;
      view.copy(p.pos).applyMatrix4(camera.matrixWorldInverse);
      const d = -view.z;
      if (d <= 0.02) continue;
      const coc = ((f * f) / (dof.fstop * (dof.focus - f))) * (Math.abs(d - dof.focus) / d); // metres on the sensor
      p.depth = d;
      // Very large blurs are capped: they cost the most and add the least.
      p.radius = Math.min((coc / (dof.sensor / 1000)) * Math.max(w, h) * 0.5, Math.max(w, h) * 0.022);
      live.push(p);
    }
    live.sort((a, b) => b.depth - a.depth);

    // Particles with about the same blur are drawn and blurred together,
    // far to near.
    const bands = [];
    for (const p of live) {
      const last = bands[bands.length - 1];
      if (last && Math.abs(p.radius - last.radius) <= Math.max(1.5, last.radius * 0.45)) last.parts.push(p);
      else bands.push({ radius: p.radius, parts: [p] });
    }

    r.setRenderTarget(acc);
    r.clear();
    for (const b of bands) {
      this.fill(b.parts);
      r.setRenderTarget(band);
      r.clear();
      r.render(scene, camera);
      let src = band;
      const radius = b.parts.reduce((s, p) => s + p.radius, 0) / b.parts.length;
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
    this.mesh.count = 0;

    quad.material = develop;
    develop.uniforms.t.value = acc.texture;
    const film = this.rig.film;
    develop.uniforms.useFilm.value = film ? 1 : 0;
    develop.uniforms.natural.value = this.rig?.natural ? 1 : 0;
    if (film) {
      develop.uniforms.tFilm.value = film.cube;
      develop.uniforms.film.value.set(film.size, film.low, film.stops);
    }
    develop.uniforms.exposure.value = this.rig.exposure ?? 1;
    r.setRenderTarget(null);
    r.clear();
    r.render(quadScene, quadCam);
  }
}
