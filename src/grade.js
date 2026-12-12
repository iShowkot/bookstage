// The look of the finished photo scenes: a grade on top of the film.
//
// The renders come out of a soft, honest film curve, which on grass reads as
// flat and olive. This lifts the mids, adds a gentle S-curve, turns olive
// toward fresh green (only where the grass is lit, so shadows don't go neon)
// and keeps blossom petals pink rather than lavender. It works on display
// (sRGB) values and is used twice: on the composed picture, and on the
// effects (which are developed separately), so both get the same look.
import * as THREE from 'three';

export const GRADE_GLSL = /* glsl */ `
  vec3 g_rgb2hsv(vec3 c) {
    vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
    vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
    vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
    float d = q.x - min(q.w, q.y);
    return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-6)), d / (q.x + 1e-6), q.x);
  }
  vec3 g_hsv2rgb(vec3 c) {
    vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
    return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
  }
  float g_bump(float h, float c, float w) {
    float d = abs(fract(h - c + 0.5) - 0.5);
    return clamp(1.0 - d / w, 0.0, 1.0);
  }
  // Brightness and contrast only: what the writer's book gets, so its cover
  // keeps its own colours while sitting in the same light.
  vec3 gradeTone(vec3 x) {
    x = pow(clamp((x - 0.02) / 0.98, 0.0, 1.0), vec3(0.8));
    return mix(x, x * x * (3.0 - 2.0 * x), 0.4);
  }
  vec3 grade(vec3 x) {
    x = gradeTone(x);
    vec3 hsv = g_rgb2hsv(x);
    float lit = smoothstep(0.15, 0.5, hsv.z);
    float green = g_bump(hsv.x, 70.0 / 360.0, 45.0 / 360.0);
    green *= green;
    hsv.x += green * 26.0 / 360.0;
    hsv.y *= 1.0 + green * 0.5 * lit;
    float pink = g_bump(hsv.x, 245.0 / 360.0, 70.0 / 360.0);
    hsv.x += pink * 105.0 / 360.0;
    hsv.y *= 1.0 + pink * 0.15;
    hsv.y = clamp(hsv.y * (1.0 + 0.1 * lit), 0.0, 1.0);
    return g_hsv2rgb(vec3(fract(hsv.x), hsv.y, hsv.z));
  }
`;

const pass = new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, tone: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D t; uniform float tone; varying vec2 vUv; ${GRADE_GLSL}
    void main() {
      vec4 c = texture2D(t, vUv);
      vec3 g = tone > 0.5 ? gradeTone(c.rgb) : grade(c.rgb);
      gl_FragColor = vec4(g * c.a, c.a); // the canvas is premultiplied
    }`,
  depthTest: false,
  depthWrite: false,
  blending: THREE.NoBlending,
  toneMapped: false,
});
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pass);
const scene = new THREE.Scene().add(quad);
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

// Grade a canvas in place, borrowing a renderer already sized to it.
// `tone`: brightness and contrast only.
export function gradeCanvas(canvas, renderer, { tone = false } = {}) {
  pass.uniforms.tone.value = tone ? 1 : 0;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = true;
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  pass.uniforms.t.value = tex;
  renderer.setRenderTarget(null);
  renderer.clear();
  renderer.render(scene, cam);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(renderer.domElement, 0, 0, canvas.width, canvas.height);
  tex.dispose();
}
