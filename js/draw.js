// What each part looks like. Shapes are modelled in cell units with +Y along the part's direction.
import { mmul, qmul, trs, quatUpForward, axisX, axisY, axisZ, sub, cross, norm, rotate, QID } from './math.js';
import { prepareMaterial } from './render.js';
import { CELL, COLORS, DIRS, PARTS, cellsOf, axisOf, isLego } from './machine.js';
import { AXIS_QUAT, centreOf, legoQuat, yawQuat } from './sim.js';
import { LEGO_COLORS, readMeshes } from './lego.js';

const mat = (c, s, extra) => prepareMaterial({ c, s, r: 0.5, g: 0.45, h: 0.2, ...extra });
const M = {
  block: mat([0.66, 0.79, 0.9], [0.46, 0.57, 0.76]), blockHole: mat([0.42, 0.55, 0.72], [0.3, 0.4, 0.58]),
  beam: mat([0.96, 0.8, 0.5], [0.82, 0.58, 0.38]), beamHole: mat([0.78, 0.56, 0.3], [0.6, 0.4, 0.26]),
  motor: mat([0.93, 0.63, 0.66], [0.75, 0.42, 0.52]), band: mat([0.76, 0.42, 0.48], [0.56, 0.3, 0.4]),
  metal: mat([0.86, 0.84, 0.82], [0.6, 0.58, 0.64], { g: 0.75 }), shaft: mat([0.94, 0.56, 0.3], [0.74, 0.38, 0.26]),
  servo: mat([0.55, 0.82, 0.74], [0.36, 0.6, 0.6]), servoBand: mat([0.36, 0.64, 0.58], [0.26, 0.46, 0.48]),
  piston: mat([0.72, 0.7, 0.88], [0.5, 0.46, 0.7]), pistonBand: mat([0.52, 0.48, 0.72], [0.38, 0.33, 0.55]),
  gear: mat([0.98, 0.72, 0.42], [0.8, 0.5, 0.36]), gearHole: mat([0.78, 0.5, 0.28], [0.58, 0.35, 0.24]),
  lock: mat([0.8, 0.74, 0.68], [0.6, 0.52, 0.54]), lockHole: mat([0.44, 0.36, 0.36], [0.3, 0.24, 0.27]),
  steering: mat([0.6, 0.74, 0.95], [0.4, 0.52, 0.78]), steeringBand: mat([0.4, 0.54, 0.8], [0.28, 0.38, 0.62]),
  shock: mat([0.98, 0.8, 0.36], [0.82, 0.58, 0.28], { g: 0.7 }),
  coil: mat([0.93, 0.45, 0.45], [0.7, 0.28, 0.36], { g: 0.7 }), ball: mat([0.97, 0.6, 0.42], [0.8, 0.4, 0.38], { g: 0.7 }), ballBand: mat([1, 0.95, 0.86], [0.8, 0.7, 0.68]),
  tyre: mat([0.36, 0.31, 0.34], [0.22, 0.18, 0.25], { g: 0.2 }), hub: mat([0.99, 0.94, 0.84], [0.78, 0.66, 0.62]),
};
// Which materials paint replaces: the main surface and its darker detail.
const TINTED = { block: [M.block, M.blockHole], servo: [M.servo, M.servoBand], piston: [M.piston, M.pistonBand], spring: [M.coil], steering: [M.steering, M.steeringBand], shock: [M.shock], ball: [M.ball, M.ballBand],
  gear: [M.gear, M.gearHole], bigGear: [M.gear, M.gearHole], lock: [M.lock, M.lockHole], beam: [M.beam, M.beamHole], motor: [M.motor, M.band], axle: [M.metal], wheel: [M.hub] };
const PAINT = COLORS.map(({ rgb }) => [1, 0.72].map((k) => mat(rgb.map((v) => v * k), rgb.map((v, i) => v * k * [0.76, 0.7, 0.82][i]))));
// Plain blocks: own colours when made of wood, and how each material changes a colour.
const PLAIN = { cube: [0.66, 0.79, 0.9], longBlock: [0.95, 0.72, 0.6], plank: [0.96, 0.8, 0.5], cylinder: [0.72, 0.82, 0.6], ramp: [0.93, 0.65, 0.68], roof: [0.94, 0.56, 0.44], arch: [0.8, 0.74, 0.9], domino: [0.45, 0.76, 0.76] };
const LOOKS = {
  wood: { extra: {} }, stone: { rgb: [0.62, 0.6, 0.6], mix: 0.55, extra: { r: 0.95, g: 0.05, h: 0.05 } },
  ice: { rgb: [0.72, 0.9, 0.99], mix: 0.45, alpha: 0.62, extra: { r: 0.35, g: 0.95, h: 0.45 } }, rubber: { rgb: [0.27, 0.25, 0.3], mix: 0.4, extra: { r: 0.95, g: 0.12, h: 0.06 } },
};
function plainMaterial({ type, color, material = 'wood' }) {
  const { rgb, mix, alpha = 1, extra } = LOOKS[material], own = COLORS[color]?.rgb;
  const c = !rgb ? own ?? PLAIN[type] : own ? own.map((v, i) => v + (rgb[i] - v) * mix) : rgb;
  return mat([...c, alpha], c.map((v, i) => v * [0.76, 0.7, 0.82][i]), extra);
}
export const GHOST = {
  ok: mat([0.55, 0.85, 0.5, 0.55], [0.4, 0.68, 0.42]), bad: mat([0.95, 0.35, 0.3, 0.55], [0.75, 0.25, 0.25]),
  select: mat([1, 0.85, 0.35, 0.35], [0.95, 0.7, 0.3]),
};

const at = (mesh, material, size, pos = [0, 0, 0], quat = QID) => ({ mesh, material, matrix: trs(pos, quat, size) });
const SIDE = [axisZ(90), axisX(90)];
const hole = (material, y, quat) => at('cylinder', material, [0.44, 0.5, 0.44], [0, y, 0], quat);
const around = (n, fn) => Array.from({ length: n }, (_, i) => fn(i / n * 360, i / n * Math.PI * 2));

// `ghost` is how many of the leading shapes are enough for a preview.
const SHAPES = {
  cube: { ghost: 1, items: [at('block', null, [0.99, 0.99, 0.99])] },
  longBlock: { ghost: 1, items: [at('block', null, [0.99, 1.99, 0.99])] },
  plank: { ghost: 1, items: [at('beam', null, [0.99, 0.998, 0.99])] },
  cylinder: { ghost: 1, items: [at('cylinder', null, [0.99, 0.996, 0.99])] },
  ramp: { ghost: 1, items: [at('ramp', null, [0.99, 0.996, 0.996])] },
  roof: { ghost: 1, items: [at('roof', null, [0.99, 0.996, 0.996])] },
  arch: { ghost: 1, items: [at('arch', null, [0.99, 0.996, 0.998])] },
  domino: { ghost: 1, items: [at('block', null, [0.9, 1.99, 0.25])] },
  block: { ghost: 1, items: [at('block', M.block, [0.985, 0.985, 0.985]), ...[QID, ...SIDE].map((q) => hole(M.blockHole, 0, q))] },
  beam: {
    ghost: 1, items: [at('beam', M.beam, [0.985, 0.996, 0.985]), at('cylinder', M.beamHole, [0.44, 2, 0.44]),
      ...[-1.5, -0.5, 0.5, 1.5].flatMap((y) => SIDE.map((q) => hole(M.beamHole, y, q)))],
  },
  motor: {
    ghost: 2, items: [at('block', M.motor, [0.985, 0.84, 0.985], [0, -0.075, 0]), at('cylinder', M.shaft, [0.34, 0.12, 0.34], [0, 0.38, 0]),
      at('cylinder', M.metal, [0.72, 0.04, 0.72], [0, 0.36, 0]), ...[-0.28, -0.08, 0.12].map((y) => at('cube', M.band, [1, 0.07, 1], [0, y, 0]))],
  },
  servo: {
    ghost: 1, items: [at('block', M.servo, [0.985, 0.88, 0.985], [0, -0.055, 0]), at('cube', M.servoBand, [1, 0.16, 1], [0, -0.05, 0]),
      at('cylinder', M.metal, [0.8, 0.03, 0.8], [0, 0.4, 0]), at('cube', M.shaft, [0.62, 0.11, 0.2], [0, 0.44, 0]), at('cylinder', M.shaft, [0.3, 0.06, 0.3], [0, 0.44, 0])],
  },
  // slide: the share of a piston's travel this shape follows; stretch: it spans the gap instead.
  piston: {
    ghost: 1, items: [at('block', M.piston, [0.985, 1.76, 0.985], [0, -0.11, 0]), ...[-0.75, 0.55].map((y) => at('cube', M.pistonBand, [1.01, 0.14, 1.01], [0, y, 0])),
      ...[0.62, 0.48, 0.34].map((d, i) => ({ ...at('cylinder', M.metal, [d, 0.82, d], [0, -0.04, 0]), slide: (i + 1) / 3 })),
      { ...at('block', M.pistonBand, [0.9, 0.18, 0.9], [0, 0.9, 0]), slide: 1 }],
  },
  spring: {
    ghost: 3, items: [at('block', M.metal, [0.985, 0.22, 0.985], [0, -0.88, 0]), { ...at('block', M.metal, [0.985, 0.18, 0.985], [0, 0.9, 0]), slide: 1 },
      { ...at('coil', M.coil, [1, 1.6, 1], [0, 0.01, 0]), stretch: true }],
  },
  steering: {
    ghost: 1, items: [at('cylinder', M.steering, [0.96, 0.35, 0.96], [0, -0.145, 0]), at('cylinder', M.steeringBand, [0.99, 0.06, 0.99], [0, -0.16, 0]),
      at('cylinder', M.metal, [0.9, 0.05, 0.9], [0, 0.25, 0]), at('cylinder', M.shaft, [0.6, 0.1, 0.6], [0, 0.4, 0]), at('cube', M.shaft, [0.94, 0.1, 0.22], [0, 0.44, 0])],
  },
  shock: {
    ghost: 3, items: [at('cylinder', M.metal, [0.96, 0.15, 0.96], [0, -0.84, 0]), { ...at('cylinder', M.metal, [0.96, 0.09, 0.96], [0, 0.9, 0]), slide: 1 },
      { ...at('coil', M.shock, [0.92, 1.5, 0.92], [0, 0.05, 0]), stretch: true },
      at('cylinder', M.tyre, [0.44, 0.45, 0.44], [0, -0.3, 0]), { ...at('cylinder', M.metal, [0.24, 0.6, 0.24], [0, 0.3, 0]), slide: 1 }],
  },
  lock: {
    ghost: 1, items: [at('block', M.lock, [0.985, 0.985, 0.985]),
      ...[QID, ...SIDE].flatMap((q) => [[0.42, 1.0, 0.14], [0.14, 1.0, 0.42]].map((s) => at('cube', M.lockHole, s, [0, 0, 0], q)))],
  },
  ball: { ghost: 1, items: [at('sphere', M.ball, [0.94, 0.94, 0.94]), at('cylinder', M.ballBand, [0.95, 0.06, 0.95])] },
  gear: { ghost: 1, items: [at('gear', M.gear, [1, 0.8, 1]), at('cylinder', M.shaft, [0.36, 0.49, 0.36])] },
  bigGear: {
    ghost: 1, items: [at('bigGear', M.gear, [1, 0.7, 1]), at('cylinder', M.gear, [0.8, 0.44, 0.8]), at('cylinder', M.shaft, [0.36, 0.49, 0.36]),
      ...around(6, (_, a) => at('cylinder', M.gearHole, [0.5, 0.36, 0.5], [Math.cos(a) * 0.86, 0, Math.sin(a) * 0.86]))],
  },
  axle: { ghost: 2, items: [at('cube', M.metal, [0.32, 1, 0.12]), at('cube', M.metal, [0.12, 1, 0.32]), at('cylinder', M.shaft, [0.42, 0.06, 0.42])] },
  wheel: {
    ghost: 1, items: [at('tyre', M.tyre, [2.84, 0.86, 2.84]), at('cylinder', M.hub, [1.75, 0.45, 1.75]), at('cylinder', M.shaft, [0.46, 0.49, 0.46]),
      ...around(5, (_, a) => at('cylinder', M.tyre, [0.34, 0.46, 0.34], [Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55])),
      ...around(16, (deg, a) => at('cube', M.tyre, [0.1, 0.7, 0.26], [Math.cos(a) * 1.4, 0, Math.sin(a) * 1.4], axisY(-deg)))],
  },
};

// Neighbouring gears sit half a tooth apart so that teeth meet gaps, wherever on the grid they are.
function halfTooth(part) {
  const radius = PARTS[part.type].radius;
  if (!radius) return 0;
  const a = axisOf(part.dir), odd = (part.cell[(a + 1) % 3] + part.cell[(a + 2) % 3]) & 1;
  return odd !== (radius > 1 ? 1 : 0) ? 180 / (radius * 16) : 0;
}
// ---------- Lego parts: real shapes, loaded the first time Lego mode opens ----------
const PLASTIC = Object.fromEntries(Object.entries(LEGO_COLORS).map(([k, rgb]) => [k, mat(rgb, rgb.map((v, i) => v * [0.62, 0.58, 0.72][i]), { g: 0.7 })]));
let legoMeshes = null;
export async function loadLego(renderer) {
  if (legoMeshes) return;
  const answer = await fetch('assets/lego.bin');
  if (!answer.ok) throw new Error(`lego.bin: ${answer.status}`);
  const meshes = readMeshes(await answer.arrayBuffer());
  for (const type in meshes) meshes[type].forEach((m, i) => renderer.addMesh(`${type}/${i}`, m.v, m.idx));
  legoMeshes = meshes;
}
const pictures = new Map();
// Small picture of a part, painted straight from its triangles, farthest first.
export function legoPicture(type) {
  if (pictures.has(type)) return pictures.get(type);
  const size = 96, canvas = document.createElement('canvas'), g = canvas.getContext('2d'), faces = [];
  canvas.width = canvas.height = size;
  const view = qmul(axisX(-28), qmul(axisY(38), PARTS[type].drive || PARTS[type].upright ? QID : axisZ(-58)));
  for (const m of legoMeshes[type]) {
    const rgb = LEGO_COLORS[m.colour === 16 ? PARTS[type].color : m.colour], p = [];
    for (let i = 0; i < m.v.length; i += 6) p.push(rotate(view, [m.v[i], m.v[i + 1], m.v[i + 2]]));
    for (let i = 0; i < m.idx.length; i += 3) {
      const [a, b, c] = [p[m.idx[i]], p[m.idx[i + 1]], p[m.idx[i + 2]]], n = norm(cross(sub(b, a), sub(c, a)));
      if (n[2] < 0) faces.push({ a, b, c, z: a[2] + b[2] + c[2], rgb: rgb.map((v) => Math.round(255 * Math.min(1, 0.06 + v * (0.62 + 0.5 * Math.max(0, n[1] * 0.75 - n[2] * 0.55 - n[0] * 0.35))))) });
    }
  }
  const span = [0, 1].map((k) => { const all = faces.flatMap((f) => [f.a[k], f.b[k], f.c[k]]); return [all.reduce((x, y) => Math.min(x, y)), all.reduce((x, y) => Math.max(x, y))]; });
  const zoom = (size - 6) / Math.max(2, ...span.map(([lo, hi]) => hi - lo)), at = (p) => [size / 2 + (p[0] - (span[0][0] + span[0][1]) / 2) * zoom, size / 2 - (p[1] - (span[1][0] + span[1][1]) / 2) * zoom];
  g.lineWidth = 0.7; g.lineJoin = 'round';
  for (const f of faces.sort((a, b) => b.z - a.z)) {
    g.fillStyle = g.strokeStyle = `rgb(${f.rgb})`; g.beginPath();
    g.moveTo(...at(f.a)); g.lineTo(...at(f.b)); g.lineTo(...at(f.c)); g.closePath(); g.fill(); g.stroke();
  }
  pictures.set(type, canvas.toDataURL());
  return pictures.get(type);
}
function legoShapes(part) {
  const { teeth, color } = PARTS[part.type], matrix = trs([0, 0, 0], qmul(legoQuat(part), axisY(part.half ? 180 / teeth : 0)), [CELL, CELL, CELL]);
  return legoMeshes[part.type].map((m, i) => ({ mesh: `${part.type}/${i}`, matrix, material: m.colour === 16 ? PAINT[part.color]?.[0] ?? PLASTIC[color] : PLASTIC[m.colour] }));
}

const cache = new Map();
function shapes(part) {
  if (isLego(part)) {
    const key = [part.type, part.dir, part.spin, part.color, part.half].join();
    if (!cache.has(key)) cache.set(key, legoShapes(part));
    return cache.get(key);
  }
  const tooth = halfTooth(part), key = [part.type, part.dir, part.color, part.material, tooth].join(), { loose, yaw } = PARTS[part.type];
  if (!cache.has(key)) {
    const d = DIRS[part.dir], plain = loose && plainMaterial(part), face = yaw ? yawQuat(part) : quatUpForward(d, d[2] ? [0, 1, 0] : [0, 0, 1]), turn = trs([0, 0, 0], qmul(face, axisY(tooth)), [CELL, CELL, CELL]);
    cache.set(key, SHAPES[part.type].items.map((i) => ({
      ...i, matrix: mmul(turn, i.matrix), up: d, material: plain || (PAINT[part.color]?.[TINTED[part.type].indexOf(i.material)] ?? i.material),
    })));
  }
  return cache.get(key);
}
function slid(shape, value) {
  if (!value || !(shape.slide || shape.stretch)) return shape.matrix;
  const m = [...shape.matrix], share = shape.stretch ? 0.5 : shape.slide;
  if (shape.stretch) { const grow = 1 + value / Math.hypot(m[3], m[4], m[5]); for (const i of [3, 4, 5]) m[i] *= grow; }
  for (let i = 0; i < 3; i++) m[9 + i] += shape.up[i] * value * share;
  return m;
}

const ONE = [1, 1, 1];
export function drawPart(renderer, part, body = null, slide = 0) {
  const c = centreOf(part);
  const base = body ? mmul(trs(body.pos, body.quat, ONE), trs(sub(c, body.origin), QID, body.size ? [body.size, body.size, body.size] : ONE)) : trs(c, QID, ONE);
  for (const s of shapes(part)) renderer.push(s.mesh, mmul(base, slid(s, slide)), s.material);
}
export function drawGhost(renderer, part, material) {
  const base = trs(centreOf(part), QID, ONE);
  for (const s of shapes(part).slice(0, SHAPES[part.type]?.ghost)) renderer.push(s.mesh, mmul(base, s.matrix), material);
}
export function drawHighlight(renderer, part, material) {
  if (isLego(part)) {
    const base = trs(centreOf(part), legoQuat(part), [CELL, CELL, CELL]);
    for (const { centre, half, radius } of PARTS[part.type].solids) {
      if (radius) renderer.push('cylinder', mmul(base, trs(centre, QID, [radius * 2 + 0.24, half + 0.06, radius * 2 + 0.24])), material);
      else renderer.push('cube', mmul(base, trs(centre, QID, half.map((v) => v * 2 + 0.12))), material);
    }
    return;
  }
  const cells = cellsOf(part), size = [0, 1, 2].map((i) => (Math.max(...cells.map((c) => c[i])) - Math.min(...cells.map((c) => c[i])) + 1.12) * CELL);
  if (part.type === 'wheel' || part.type === 'bigGear') renderer.push('tyre', trs(centreOf(part), AXIS_QUAT[part.dir >> 1], [3.1 * CELL, 1.12 * CELL, 3.1 * CELL]), material);
  else renderer.push('cube', trs(centreOf(part), QID, size), material);
}
