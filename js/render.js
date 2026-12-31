// Small instanced WebGL2 renderer: a port of the Ashley/CozyToonLit look
// (soft toon ramp, tinted shadows, white inked outline, exponential fog).
import { viewProjection, cross, norm, dot, mad } from './math.js';

const STRIDE = 22; // floats per instance: 12 matrix, 4 colour, 4 shadow+ramp, 2 smoothness+highlight
const MAX_LIGHTS = 4;
const SHADOW_EXTENT = 22;

const VERTEX_INPUTS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 c0; layout(location=3) in vec3 c1; layout(location=4) in vec3 c2; layout(location=5) in vec3 c3;
layout(location=6) in vec4 aColor; layout(location=7) in vec4 aShadow; layout(location=8) in vec2 aGloss;
uniform mat4 uVP;
vec3 worldPos() { return c0*aPos.x + c1*aPos.y + c2*aPos.z + c3; }
vec3 worldNormal() { return normalize(cross(c1,c2)*aNormal.x + cross(c2,c0)*aNormal.y + cross(c0,c1)*aNormal.z); }
`;
const TONEMAP = `
// Neutral response with a soft shoulder, so pastels stay bright and highlights never clip hard.
vec3 finish(vec3 c){ c *= 1.057; vec3 over = max(c - 0.7, 0.0); c = min(c, 0.7) + 0.3*over/(over + 0.3);
  float l = dot(c, vec3(0.2126,0.7152,0.0722)); c = max(mix(vec3(l), c, 1.06), 0.0); return pow(c, vec3(1.0/2.2)); }
`;

const LIT_VS = VERTEX_INPUTS + `
uniform mat4 uShadowVP;
out vec3 vW; out vec3 vN; out vec3 vS; flat out vec4 vColor; flat out vec4 vShadow; flat out vec2 vGloss;
void main(){
  vW = worldPos(); vN = worldNormal(); vColor = aColor; vShadow = aShadow; vGloss = aGloss;
  vS = (uShadowVP * vec4(vW + vN*0.05, 1.0)).xyz * 0.5 + 0.5;
  gl_Position = uVP * vec4(vW, 1.0);
}`;
const LIT_FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vW; in vec3 vN; in vec3 vS; flat in vec4 vColor; flat in vec4 vShadow; flat in vec2 vGloss;
uniform vec3 uEye, uSunDir, uSunColor, uSky, uGround; uniform vec4 uFog;
uniform sampler2DShadow uShadowMap; uniform float uTexel;
uniform vec4 uLightPos[${MAX_LIGHTS}]; uniform vec3 uLightColor[${MAX_LIGHTS}];
out vec4 outColor;
${TONEMAP}
float shadow(){
  vec2 edge = abs(vS.xy - 0.5);
  float fade = smoothstep(0.42, 0.5, max(edge.x, edge.y));
  if (fade >= 1.0 || vS.z >= 1.0) return 1.0;
  float s = 0.0;
  for (int y=-1; y<=1; y++) for (int x=-1; x<=1; x++) s += texture(uShadowMap, vec3(vS.xy + vec2(x,y)*uTexel*1.3, vS.z - 0.0006));
  return mix(mix(1.0, s/9.0, 0.85), 1.0, fade);
}
void main(){
  vec3 N = normalize(vN), toEye = uEye - vW; float d = length(toEye); vec3 V = toEye/d;
  vec3 albedo = vColor.rgb; float alpha = vColor.a;
  float ndl = dot(N, uSunDir), ramp = vShadow.a;
  float toon = smoothstep(-ramp, ramp, ndl) * shadow();
  vec3 tint = mix(vec3(1.0), uSunColor, 0.55);
  vec3 col = mix(albedo*vShadow.rgb, albedo*tint, toon);
  col += smoothstep(0.55, 1.0, ndl) * toon * vGloss.y * vec3(1.0,0.96,0.9);
  float ndh = max(dot(N, normalize(uSunDir + V)), 0.0);
  col += pow(ndh, exp2(vGloss.x*10.0+1.0)) * vGloss.x * toon * tint;
  col += mix(uGround, uSky, N.y*0.5+0.5) * albedo * 0.68;
  for (int i=0; i<${MAX_LIGHTS}; i++){
    vec3 L = uLightPos[i].xyz - vW; float q = dot(L,L), r = q*uLightPos[i].w; r = clamp(1.0-r*r, 0.0, 1.0);
    if (r <= 0.0) continue;
    float a = r*r/max(q, 0.12);
    col += albedo * mix(vec3(1.0), uLightColor[i], 0.55) * a * smoothstep(-ramp, ramp, max(dot(N, L/sqrt(q)), 0.0));
  }
  if (alpha < 1.0) { float f = pow(1.0 - abs(dot(N,V)), 3.0); col = mix(col, vec3(1.0), f*0.6); alpha = clamp(alpha + f*0.5, 0.0, 1.0); }
  col = mix(uFog.rgb, col, exp(-uFog.a*d));
  outColor = vec4(finish(col), alpha);
}`;
const OUTLINE_VS = VERTEX_INPUTS + `
uniform vec3 uEye; out float vD;
void main(){ vec3 w = worldPos() + worldNormal()*0.012; vD = distance(w, uEye); gl_Position = uVP * vec4(w, 1.0); }`;
const OUTLINE_FS = `#version 300 es
precision highp float; in float vD; uniform vec4 uFog; out vec4 outColor; ${TONEMAP}
void main(){ outColor = vec4(finish(mix(uFog.rgb, vec3(1.0), exp(-uFog.a*vD))), 1.0); }`;
const DEPTH_VS = VERTEX_INPUTS + `void main(){ gl_Position = uVP * vec4(worldPos(), 1.0); }`;
const DEPTH_FS = `#version 300 es
precision highp float; void main(){}`;
const SKY_VS = `#version 300 es
precision highp float; out vec2 vP;
void main(){ vP = vec2(gl_VertexID==1?3.0:-1.0, gl_VertexID==2?3.0:-1.0); gl_Position = vec4(vP, 1.0, 1.0); }`;
const SKY_FS = `#version 300 es
precision highp float; in vec2 vP; uniform vec3 uR, uU, uF, uSunDir, uZenith; uniform vec2 uLens; uniform vec4 uFog; out vec4 outColor; ${TONEMAP}
void main(){ vec3 d = normalize(uF + uR*vP.x*uLens.x + uU*vP.y*uLens.y);
  vec3 c = mix(uFog.rgb, uZenith, smoothstep(0.0, 0.5, d.y));
  c += vec3(1.0,0.75,0.6) * pow(max(dot(d,uSunDir),0.0), 24.0) * 0.25;
  outColor = vec4(finish(c), 1.0); }`;

// ---------- geometry ----------
function lathe(profile, segments) {
  // profile: [radius, y, normalRadial, normalY] from top to bottom.
  const v = [], idx = [];
  for (const [r, y, nr, ny] of profile) for (let s = 0; s <= segments; s++) {
    const a = (s / segments) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a);
    v.push(r * c, y, r * n, nr * c, ny, nr * n);
  }
  const w = segments + 1;
  for (let i = 0; i < profile.length - 1; i++) for (let s = 0; s < segments; s++) {
    const a = i * w + s, b = a + 1, c = a + w, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  return { v, idx };
}
function sphereProfile(rings, stretch) {
  const p = [];
  for (let i = 0; i <= rings; i++) {
    const a = (i / rings) * Math.PI, r = Math.sin(a), y = Math.cos(a);
    if (stretch && i === rings / 2) { p.push([0.5, stretch, 1, 0], [0.5, -stretch, 1, 0]); continue; }
    p.push([r * 0.5, y * 0.5 + (stretch ? Math.sign(y) * stretch : 0), r, y]);
  }
  return p;
}
function cube() {
  const v = [], idx = [];
  for (let axis = 0; axis < 3; axis++) for (const s of [1, -1]) {
    const n = [0, 0, 0], a = [0, 0, 0]; n[axis] = s; a[(axis + 1) % 3] = 1;
    const b = cross(n, a), base = v.length / 6;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = mad(mad(n, a, i), b, j);
      v.push(p[0] / 2, p[1] / 2, p[2] / 2, ...n);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { v, idx };
}
// Box with rounded edges and smooth normals, so the inked outline has no gaps at the corners.
function roundedBox(size, radius) {
  const v = [], idx = [], half = size.map((s) => s / 2);
  const stops = (h) => [-h, -h + radius * 0.4, -h + radius, h - radius, h - radius * 0.4, h];
  for (let axis = 0; axis < 3; axis++) for (const s of [1, -1]) {
    const n = [0, 0, 0], a = [0, 0, 0]; n[axis] = s; a[(axis + 1) % 3] = 1;
    const b = cross(n, a), base = v.length / 6;
    const us = stops(half[(axis + 1) % 3]), vs = stops(half[(axis + 2) % 3]);
    for (const j of vs) for (const i of us) {
      const p = mad(mad([n[0] * half[0], n[1] * half[1], n[2] * half[2]], a, i), b, j);
      const inner = p.map((c, k) => Math.max(-(half[k] - radius), Math.min(half[k] - radius, c)));
      const nn = norm([p[0] - inner[0], p[1] - inner[1], p[2] - inner[2]]);
      v.push(...mad(inner, nn, radius), ...nn);
    }
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
      const q = base + j * 6 + i;
      idx.push(q, q + 1, q + 7, q, q + 7, q + 6);
    }
  }
  return { v, idx };
}
// Solid hump: one unit wide, long and high, with its ridge along X.
function hump() {
  const v = [], idx = [], p = (x, y, z) => [x / 2, y, z / 2];
  const faces = [
    [p(-1, 0, -1), p(-1, 1, 0), p(1, 1, 0), p(1, 0, -1)], [p(-1, 1, 0), p(-1, 0, 1), p(1, 0, 1), p(1, 1, 0)],
    [p(1, 0, -1), p(1, 1, 0), p(1, 0, 1)], [p(-1, 0, 1), p(-1, 1, 0), p(-1, 0, -1)],
  ];
  for (const f of faces) {
    const n = norm(cross(mad(f[1], f[0], -1), mad(f[2], f[0], -1))), base = v.length / 6;
    for (const q of f) v.push(...q, ...n);
    for (let i = 2; i < f.length; i++) idx.push(base, base + i - 1, base + i);
  }
  return { v, idx };
}
// Flat faces from corner points; each triangle is wound to match the normal it is given.
function facets() {
  const v = [], idx = [];
  return {
    v, idx,
    add(points, normals) {
      const base = v.length / 6;
      points.forEach((p, i) => v.push(...p, ...(normals[i] ?? normals[0])));
      for (let i = 2; i < points.length; i++) {
        const out = dot(cross(mad(points[i - 1], points[0], -1), mad(points[i], points[0], -1)), normals[0]) > 0;
        idx.push(base, base + (out ? i - 1 : i), base + (out ? i : i - 1));
      }
    },
  };
}
// Outline of [along, up] corners, going round, made one unit wide. `faces` splits the sides into convex pieces.
function prism(outline, faces = [outline]) {
  const f = facets(), area = outline.reduce((s, [z, y], i) => { const [z2, y2] = outline[(i + 1) % outline.length]; return s + z * y2 - z2 * y; }, 0);
  for (const s of [1, -1]) for (const p of faces) f.add(p.map(([z, y]) => [s / 2, y, z]), [[s, 0, 0]]);
  outline.forEach(([z, y], i) => {
    const [z2, y2] = outline[(i + 1) % outline.length], n = norm([0, (z - z2) * Math.sign(area), (y2 - y) * Math.sign(area)]);
    f.add([[-0.5, y, z], [0.5, y, z], [0.5, y2, z2], [-0.5, y2, z2]], [n]);
  });
  return f;
}
// Two cells high and four long, with a rounded opening two cells wide.
function arch() {
  const under = Array.from({ length: 17 }, (_, i) => { const a = Math.PI * (1 - i / 16); return [Math.cos(a), Math.sin(a) * 0.6]; });
  return prism([[-2, -1], [-1, -1], ...under, [1, -1], [2, -1], [2, 1], [-2, 1]],
    [...[-1, 1].map((s) => [[s, -1], [s * 2, -1], [s * 2, 1], [s, 1]]), ...under.slice(1).map((p, i) => [under[i], p, [p[0], 1], [under[i][0], 1]])]);
}
// Spur gear, one unit thick, with a tooth centred on +X.
function gear(teeth, radius) {
  const f = facets(), rim = [], step = Math.PI * 2 / teeth, tip = radius + 0.075, root = radius - 0.1;
  for (let i = 0; i < teeth; i++) for (const [a, r] of [[-0.31, root], [-0.15, tip], [0.15, tip], [0.31, root]]) rim.push([Math.cos((i + a) * step) * r, Math.sin((i + a) * step) * r]);
  rim.forEach(([x, z], i) => {
    const [x2, z2] = rim[(i + 1) % rim.length], n = norm([z2 - z, 0, x - x2]);
    f.add([[x, -0.5, z], [x, 0.5, z], [x2, 0.5, z2], [x2, -0.5, z2]], [n]);
    for (const s of [1, -1]) f.add([[0, s / 2, 0], [x, s / 2, z], [x2, s / 2, z2]], [[0, s, 0]]);
  });
  return f;
}
// Coil spring, one unit tall.
function coil(turns, radius, wire) {
  const f = facets(), around = 6, along = turns * 14;
  const at = (i, j) => {
    const a = i / 14 * Math.PI * 2, b = j / around * Math.PI * 2, out = Math.cos(b), n = [Math.cos(a) * out, Math.sin(b), Math.sin(a) * out];
    return [mad([Math.cos(a) * radius, i / along - 0.5, Math.sin(a) * radius], n, wire), n];
  };
  for (let i = 0; i < along; i++) for (let j = 0; j < around; j++) {
    const quad = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
    f.add(quad.map((q) => q[0]), quad.map((q) => q[1]));
  }
  return f;
}
const GEOMETRY = {
  gear: () => gear(8, 0.5),
  bigGear: () => gear(24, 1.5),
  coil: () => coil(5, 0.32, 0.055),
  hump, arch,
  ramp: () => prism([[-1, -0.5], [-1, 0.5], [1, -0.5]]),
  roof: () => prism([[-1, -0.5], [0, 0.5], [1, -0.5]]),
  block: () => roundedBox([1, 1, 1], 0.09),
  beam: () => roundedBox([1, 4, 1], 0.09),
  tyre: () => lathe([[0, 0.5, 0, 1], [0.42, 0.5, 0, 1], [0.47, 0.46, 0.5, 0.87], [0.495, 0.36, 0.87, 0.5], [0.5, 0.25, 1, 0],
    [0.5, -0.25, 1, 0], [0.495, -0.36, 0.87, -0.5], [0.47, -0.46, 0.5, -0.87], [0.42, -0.5, 0, -1], [0, -0.5, 0, -1]], 40),
  cube,
  sphere: () => lathe(sphereProfile(14), 20),
  cylinder: () => lathe([[0, 1, 0, 1], [0.5, 1, 0, 1], [0.5, 1, 1, 0], [0.5, -1, 1, 0], [0.5, -1, 0, -1], [0, -1, 0, -1]], 20),
};

const toLinear = (c) => c.map((v, i) => (i < 3 ? Math.pow(v, 2.2) : v));
export function prepareMaterial(m) {
  const s = toLinear(m.s), c = toLinear(m.c);
  return { data: [c[0], c[1], c[2], m.c[3] ?? 1, s[0], s[1], s[2], m.r ?? 0.6, m.g ?? 0.35, m.h ?? 0.18], glass: (m.c[3] ?? 1) < 1 };
}
export function writeInstance(out, index, matrix, material) {
  const o = index * STRIDE;
  for (let i = 0; i < 12; i++) out[o + i] = matrix[i];
  for (let i = 0; i < 10; i++) out[o + 12 + i] = material.data[i];
}

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    this.gl = gl; this.canvas = canvas; this.resolution = 1;
    this.lit = this.program(LIT_VS, LIT_FS);
    this.outline = this.program(OUTLINE_VS, OUTLINE_FS);
    this.depth = this.program(DEPTH_VS, DEPTH_FS);
    this.sky = this.program(SKY_VS, SKY_FS);
    this.emptyVao = gl.createVertexArray();
    this.meshes = {};
    for (const k in GEOMETRY) { const g = GEOMETRY[k](); this.meshes[k] = this.mesh(g.v, g.idx); }
    this.dynamic = {}; this.dynamicGlass = {};
    for (const k in GEOMETRY) { this.dynamic[k] = this.batch(k, 256, true); this.dynamicGlass[k] = this.batch(k, 64, true); }

    this.shadowSize = Math.min(matchMedia('(pointer: coarse)').matches ? 1024 : 2048, gl.getParameter(gl.MAX_TEXTURE_SIZE));
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, this.shadowSize, this.shadowSize);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
    gl.frontFace(gl.CW); // left-handed world: outward faces wind clockwise on screen
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  // Makes a mesh available to push() after start-up.
  addMesh(name, vertices, indices) {
    this.meshes[name] = this.mesh(vertices, indices);
    this.dynamic[name] = this.batch(name, 16, true); this.dynamicGlass[name] = this.batch(name, 4, true);
  }

  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const n = gl.getActiveUniform(p, i).name.replace('[0]', '');
      u[n] = gl.getUniformLocation(p, n);
    }
    return { p, u };
  }

  mesh(vertices, indices) {
    const gl = this.gl, vb = gl.createBuffer(), ib = gl.createBuffer();
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    return { vb, ib, count: indices.length };
  }

  batch(mesh, capacity, dynamic = false) {
    const gl = this.gl, m = typeof mesh === 'string' ? this.meshes[mesh] : mesh;
    const b = { mesh: m, data: new Float32Array(capacity * STRIDE), count: 0, capacity, dynamic, vao: gl.createVertexArray(), buffer: gl.createBuffer() };
    gl.bindVertexArray(b.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vb);
    for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); }
    gl.bindBuffer(gl.ARRAY_BUFFER, b.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, b.data.byteLength, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    let offset = 0;
    [3, 3, 3, 3, 4, 4, 2].forEach((n, i) => {
      gl.enableVertexAttribArray(2 + i);
      gl.vertexAttribPointer(2 + i, n, gl.FLOAT, false, STRIDE * 4, offset);
      gl.vertexAttribDivisor(2 + i, 1);
      offset += n * 4;
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
    gl.bindVertexArray(null);
    return b;
  }
  discard(b) { this.gl.deleteBuffer(b.buffer); this.gl.deleteVertexArray(b.vao); }
  upload(b) {
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, b.buffer);
    this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, b.data, 0, b.count * STRIDE);
  }
  uploadOne(b, index) {
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, b.buffer);
    this.gl.bufferSubData(this.gl.ARRAY_BUFFER, index * STRIDE * 4, b.data, index * STRIDE, STRIDE);
  }

  beginDynamic() { for (const k in this.dynamic) { this.dynamic[k].count = 0; this.dynamicGlass[k].count = 0; } }
  push(mesh, matrix, material) {
    const b = (material.glass ? this.dynamicGlass : this.dynamic)[mesh];
    if (b.count < b.capacity) { writeInstance(b.data, b.count++, matrix, material); return; }
    const set = material.glass ? this.dynamicGlass : this.dynamic;
    const bigger = this.batch(mesh, b.capacity * 2, true);
    bigger.data.set(b.data); bigger.count = b.count;
    this.discard(b);
    set[mesh] = bigger;
    writeInstance(bigger.data, bigger.count++, matrix, material);
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2) * this.resolution;
    const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr)), h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
  }

  drawBatch(b) {
    if (!b.count) return;
    this.gl.bindVertexArray(b.vao);
    this.gl.drawElementsInstanced(this.gl.TRIANGLES, b.mesh.count, this.gl.UNSIGNED_SHORT, 0, b.count);
  }

  // camera: {pos, r, u, f, fov}; focus: point the shadow map is centred on.
  render(world, camera, focus) {
    const gl = this.gl;
    this.resize();
    const aspect = this.canvas.width / this.canvas.height;
    const vp = viewProjection(camera.pos, camera.r, camera.u, camera.f, 0.08, 340, { fov: camera.fov, aspect });
    const dyn = Object.values(this.dynamic), dynGlass = Object.values(this.dynamicGlass);
    [...dyn, ...dynGlass].forEach((b) => b.count && this.upload(b));

    // --- shadow map, snapped to whole texels so edges do not shimmer while walking
    const sun = world.sun.dir, sr = norm(cross([0, 1, 0], sun)), su = cross(sun, sr);
    const texel = (2 * SHADOW_EXTENT) / this.shadowSize;
    const snap = (axis) => { const v = dot(axis, focus); return Math.round(v / texel) * texel - v; };
    const centre = mad(mad(focus, sr, snap(sr)), su, snap(su));
    const sf = [-sun[0], -sun[1], -sun[2]], srr = cross(su, sf);
    const shadowVP = viewProjection(mad(centre, sun, 70), srr, su, sf, 1, 160, { ortho: SHADOW_EXTENT });
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.depth.p);
    gl.uniformMatrix4fv(this.depth.u.uVP, false, shadowVP);
    for (const c of world.chunks) {
      if (Math.hypot(c.centre[0] - focus[0], c.centre[2] - focus[2]) < SHADOW_EXTENT * 1.5 + c.radius) c.opaque.forEach((b) => this.drawBatch(b));
    }
    dyn.forEach((b) => this.drawBatch(b));

    // --- main pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    const visible = world.chunks.filter((c) => inFrustum(vp, c.centre, c.radius));

    gl.useProgram(this.lit.p);
    const u = this.lit.u;
    gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniformMatrix4fv(u.uShadowVP, false, shadowVP);
    gl.uniform3fv(u.uEye, camera.pos); gl.uniform3fv(u.uSunDir, sun); gl.uniform3fv(u.uSunColor, world.sun.c);
    gl.uniform3fv(u.uSky, world.ambientSky); gl.uniform3fv(u.uGround, world.ambientGround);
    gl.uniform4fv(u.uFog, world.fog); gl.uniform1f(u.uTexel, 1 / this.shadowSize);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex); gl.uniform1i(u.uShadowMap, 0);
    const near = world.lights.map((l) => [Math.hypot(l[0] - focus[0], l[1] - focus[1], l[2] - focus[2]), l]).sort((a, b) => a[0] - b[0]).slice(0, MAX_LIGHTS);
    const lp = new Float32Array(MAX_LIGHTS * 4), lc = new Float32Array(MAX_LIGHTS * 3);
    near.forEach(([, l], i) => { lp.set([l[0], l[1], l[2], 1 / (l[3] * l[3])], i * 4); lc.set(l.slice(4, 7), i * 3); });
    for (let i = near.length; i < MAX_LIGHTS; i++) lp.set([0, -1000, 0, 1], i * 4);
    gl.uniform4fv(u.uLightPos, lp); gl.uniform3fv(u.uLightColor, lc);
    this.drawBatch(world.groundBatch);
    visible.forEach((c) => c.opaque.forEach((b) => this.drawBatch(b)));
    dyn.forEach((b) => this.drawBatch(b));

    // --- inked outline (inverted hull); skipped far away where it is thinner than a pixel
    gl.useProgram(this.outline.p);
    gl.uniformMatrix4fv(this.outline.u.uVP, false, vp);
    gl.uniform3fv(this.outline.u.uEye, camera.pos); gl.uniform4fv(this.outline.u.uFog, world.fog);
    gl.cullFace(gl.FRONT);
    visible.forEach((c) => { if (Math.hypot(c.centre[0] - camera.pos[0], c.centre[2] - camera.pos[2]) < 45 + c.radius) c.opaque.forEach((b) => this.drawBatch(b)); });
    dyn.forEach((b) => this.drawBatch(b));
    gl.cullFace(gl.BACK);

    // --- sky behind everything
    gl.useProgram(this.sky.p);
    const s = this.sky.u, ty = Math.tan(camera.fov * Math.PI / 360);
    gl.uniform3fv(s.uR, camera.r); gl.uniform3fv(s.uU, camera.u); gl.uniform3fv(s.uF, camera.f);
    gl.uniform3fv(s.uSunDir, sun); gl.uniform3fv(s.uZenith, world.zenith); gl.uniform4fv(s.uFog, world.fog);
    gl.uniform2f(s.uLens, ty * aspect, ty);
    gl.depthFunc(gl.LEQUAL);
    gl.bindVertexArray(this.emptyVao);
    gl.disable(gl.CULL_FACE); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.CULL_FACE);
    gl.depthFunc(gl.LESS);

    // --- glass and liquids
    gl.useProgram(this.lit.p);
    gl.enable(gl.BLEND); gl.depthMask(false);
    visible.forEach((c) => c.glass.forEach((b) => this.drawBatch(b)));
    dynGlass.forEach((b) => this.drawBatch(b));
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
}

function inFrustum(m, c, r) {
  for (let i = 0; i < 6; i++) {
    const a = i >> 1, s = i & 1 ? -1 : 1;
    const x = m[3] + s * m[a], y = m[7] + s * m[4 + a], z = m[11] + s * m[8 + a], w = m[15] + s * m[12 + a];
    if (x * c[0] + y * c[1] + z * c[2] + w < -r * Math.hypot(x, y, z)) return false;
  }
  return true;
}
