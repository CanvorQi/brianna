// Unity conventions throughout: left-handed, +Y up, +Z forward, angles in degrees at the API edge.
// Vectors are [x,y,z], quaternions [x,y,z,w], transforms 12 floats (three basis columns + position).
export const RAD = Math.PI / 180;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const moveTowards = (a, b, d) => (Math.abs(b - a) <= d ? b : a + Math.sign(b - a) * d);
export const deltaAngle = (a, b) => ((((b - a) % 360) + 540) % 360) - 180;

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a, fallback = [0, 1, 0]) => { const l = len(a); return l > 1e-6 ? scale(a, 1 / l) : fallback; };
export const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export const QID = [0, 0, 0, 1];
export function axisX(deg) { const h = deg * RAD / 2; return [Math.sin(h), 0, 0, Math.cos(h)]; }
export function axisY(deg) { const h = deg * RAD / 2; return [0, Math.sin(h), 0, Math.cos(h)]; }
export function axisZ(deg) { const h = deg * RAD / 2; return [0, 0, Math.sin(h), Math.cos(h)]; }
export function qmul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
// Same order as Unity's Quaternion.Euler: Z, then X, then Y.
export const euler = (x, y, z) => qmul(axisY(y), qmul(axisX(x), axisZ(z)));
export function rotate(q, v) {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
export function nlerp(a, b, t) {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const q = [0, 1, 2, 3].map((i) => lerp(a[i], b[i] * s, t));
  const l = Math.hypot(...q) || 1;
  return q.map((v) => v / l);
}
export function quatFromBasis(r, u, f) {
  const tr = r[0] + u[1] + f[2];
  let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(u[2] - f[1]) / s, (f[0] - r[2]) / s, (r[1] - u[0]) / s, s / 4]; }
  else if (r[0] > u[1] && r[0] > f[2]) { const s = Math.sqrt(1 + r[0] - u[1] - f[2]) * 2; q = [s / 4, (u[0] + r[1]) / s, (f[0] + r[2]) / s, (u[2] - f[1]) / s]; }
  else if (u[1] > f[2]) { const s = Math.sqrt(1 + u[1] - r[0] - f[2]) * 2; q = [(u[0] + r[1]) / s, s / 4, (f[1] + u[2]) / s, (f[0] - r[2]) / s]; }
  else { const s = Math.sqrt(1 + f[2] - r[0] - u[1]) * 2; q = [(f[0] + r[2]) / s, (f[1] + u[2]) / s, s / 4, (r[1] - u[0]) / s]; }
  return q;
}
// Orientation whose +Y is exactly `up` and whose +Z leans toward `forwardHint`.
export function quatUpForward(up, forwardHint) {
  const u = norm(up);
  let r = cross(u, forwardHint);
  if (len(r) < 1e-4) r = cross(u, Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]);
  r = norm(r);
  return quatFromBasis(r, u, cross(r, u));
}

export function trs(p, q, s) {
  const [x, y, z, w] = q;
  return [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0],
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1],
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2],
    p[0], p[1], p[2],
  ];
}
export function mmul(a, b) {
  const r = new Array(12);
  for (let c = 0; c < 4; c++) for (let i = 0; i < 3; i++) {
    r[c * 3 + i] = a[i] * b[c * 3] + a[3 + i] * b[c * 3 + 1] + a[6 + i] * b[c * 3 + 2] + (c === 3 ? a[9 + i] : 0);
  }
  return r;
}
export const mpoint = (m, p) => [
  m[0] * p[0] + m[3] * p[1] + m[6] * p[2] + m[9],
  m[1] * p[0] + m[4] * p[1] + m[7] * p[2] + m[10],
  m[2] * p[0] + m[5] * p[1] + m[8] * p[2] + m[11],
];

// 4x4 column-major clip matrix from a camera basis. `lens` is {fov, aspect} or {ortho}.
export function viewProjection(pos, r, u, f, near, far, lens) {
  const t = [-dot(r, pos), -dot(u, pos), -dot(f, pos)];
  if (lens.ortho) {
    const s = 1 / lens.ortho, d = 2 / (far - near), o = -(far + near) / (far - near);
    return new Float32Array([
      r[0] * s, u[0] * s, f[0] * d, 0, r[1] * s, u[1] * s, f[1] * d, 0,
      r[2] * s, u[2] * s, f[2] * d, 0, t[0] * s, t[1] * s, t[2] * d + o, 1]);
  }
  const y = 1 / Math.tan(lens.fov * RAD / 2), x = y / lens.aspect;
  const a = (far + near) / (far - near), b = (-2 * far * near) / (far - near);
  return new Float32Array([
    r[0] * x, u[0] * y, f[0] * a, f[0], r[1] * x, u[1] * y, f[1] * a, f[1],
    r[2] * x, u[2] * y, f[2] * a, f[2], t[0] * x, t[1] * y, t[2] * a + b, t[2]]);
}
export function cameraBasis(yaw, pitch) {
  const q = euler(pitch, yaw, 0);
  return { r: rotate(q, [1, 0, 0]), u: rotate(q, [0, 1, 0]), f: rotate(q, [0, 0, 1]) };
}
