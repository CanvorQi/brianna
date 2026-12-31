// The machine being built: parts on an integer grid, and how touching faces connect.
// Same axes as math.js: +X right, +Y up, +Z forward. One cell is CELL metres.
import { cross } from './math.js';
import { LEGO, LEGO_COLORS } from './lego.js';

export const CELL = 0.5;
export const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export const axisOf = (dir) => dir >> 1;

export const PARTS = {
  block: { name: 'Blok', mass: 1 },
  beam: { name: 'Kiriş', mass: 2.4, length: 4 },
  motor: { name: 'Motor', mass: 1.5 },
  axle: { name: 'Aks', mass: 0.4, symmetric: true },
  wheel: { name: 'Teker', mass: 1.6, symmetric: true },
  gear: { name: 'Dişli', mass: 0.4, symmetric: true, radius: 0.5 },
  bigGear: { name: 'Büyük dişli', mass: 1.6, symmetric: true, radius: 1.5 },
  lock: { name: 'Kilit', mass: 1 },
  servo: { name: 'Servo', mass: 1.5, up: true },
  piston: { name: 'Piston', mass: 2, length: 2, up: true },
  spring: { name: 'Yay', mass: 1, length: 2, up: true },
  ball: { name: 'Top', mass: 0.8 },
  // hang: points down when put on the side of something, ready to carry a wheel.
  // tube: round, so a wheel beside it can be steered without catching on a corner.
  steering: { name: 'Direksiyon', mass: 1.2, up: true, hang: true, tube: true, drive: 'servo' },
  shock: { name: 'Amortisör', mass: 1, length: 2, up: true, hang: true, tube: true, drive: 'spring' },
  // loose: plain blocks of the block mode, which never stick to anything.
  cube: { name: 'Küp', mass: 1, loose: true },
  longBlock: { name: 'Uzun blok', mass: 2, length: 2, loose: true },
  plank: { name: 'Tahta', mass: 4, length: 4, loose: true },
  cylinder: { name: 'Silindir', mass: 1.57, length: 2, up: true, loose: true },
  // yaw: always stands upright, `dir` is the way it faces along the ground. A ramp runs down that way.
  ramp: { name: 'Rampa', mass: 1, length: 2, yaw: true, loose: true },
  roof: { name: 'Çatı', mass: 1, length: 2, yaw: true, both: true, loose: true },
  arch: { name: 'Kemer', mass: 5.06, yaw: true, both: true, loose: true },
  domino: { name: 'Domino', mass: 0.45, yaw: true, both: true, loose: true },
  ...LEGO,
};
export const isLego = (part) => !!PARTS[part.type].lego;
// The mode a part belongs to: parts of different modes are never mixed.
export const modeOf = (part) => (isLego(part) ? 'lego' : PARTS[part.type].loose ? 'blocks' : 'classic');
// What a part does when running: motor, servo, piston, spring or nothing.
export const driveOf = (type) => PARTS[type].drive ?? (OUTPUTS.includes(type) ? type : undefined);
const OUTPUTS = ['motor', 'servo', 'piston', 'spring', 'steering', 'shock'];
export const WHEEL_RADIUS = 1.44 * CELL, AXLE_RADIUS = 0.17 * CELL, BALL_RADIUS = 0.47 * CELL;
export const CONTROLS = {
  left: 'Sol tekerler', right: 'Sağ tekerler', drive: 'İleri-geri', steer: 'A / D', keys: 'Q / E', rf: 'R / F', tg: 'T / G', always: 'Sürekli',
};
// Adjustable parts: sliders as [name, min, max, step, default], then who may control them and on/off switches.
const turnsPerMinute = (v) => `${Math.round(v * 60 / (Math.PI * 2))} dev/dk`;
export const SETTINGS = {
  motor: {
    sliders: { speed: ['Hız', 1, 30, 1, 11, turnsPerMinute], torque: ['Tork', 5, 120, 5, 45, (v) => `${v} N·m`] },
    controls: ['left', 'right', 'drive', 'steer', 'keys', 'rf', 'tg', 'always'], switches: { reverse: 'Ters dönsün' },
  },
  servo: {
    sliders: { angle: ['Açı', 10, 150, 5, 60, (v) => `±${v}°`], speed: ['Hız', 0.5, 20, 0.5, 2, turnsPerMinute], torque: ['Tork', 10, 300, 10, 100, (v) => `${v} N·m`] },
    controls: ['keys', 'rf', 'tg', 'steer', 'drive'], switches: { center: 'Bırakınca başa dönsün', reverse: 'Ters dönsün' },
  },
  piston: {
    sliders: { reach: ['Boy', 1, 4, 1, 3, (v) => `${v} kare`], speed: ['Hız', 0.1, 4, 0.1, 0.6, (v) => `${v.toFixed(1)} m/s`], force: ['Güç', 50, 3000, 50, 800, (v) => `${v} N`] },
    controls: ['keys', 'rf', 'tg', 'steer', 'drive'], switches: { center: 'Bırakınca geri çekilsin', reverse: 'Tuşlar ters olsun' },
  },
  spring: { sliders: { stiffness: ['Sertlik', 200, 8000, 200, 1600, (v) => `${v} N/m`] }, controls: [], switches: {} },
  steering: {
    sliders: { angle: ['Açı', 10, 45, 5, 30, (v) => `±${v}°`], speed: ['Hız', 0.5, 6, 0.5, 3, turnsPerMinute], torque: ['Tork', 50, 600, 50, 300, (v) => `${v} N·m`] },
    controls: ['steer', 'keys', 'rf', 'tg'], switches: { center: 'Bırakınca düzelsin', reverse: 'Ters dönsün' }, start: { center: true, control: 'steer' },
  },
  shock: {
    sliders: { stiffness: ['Sertlik', 400, 12000, 200, 1600, (v) => `${v} N/m`], damping: ['Sönüm', 20, 800, 20, 140, (v) => `${v} N·s/m`] },
    controls: [], switches: {},
  },
};
SETTINGS.t22169 = SETTINGS.motor;
SETTINGS.t99498 = { ...SETTINGS.servo, sliders: { ...SETTINGS.servo.sliders, angle: ['Açı', 10, 90, 5, 45, (v) => `±${v}°`] } }; // the real one stops at 90 too
// What plain blocks can be made of; wood is what a block without `material` is.
export const MATERIALS = {
  wood: { name: 'Ahşap', density: 1, friction: 0.6, bounce: 0 }, stone: { name: 'Taş', density: 3, friction: 0.75, bounce: 0 },
  ice: { name: 'Buz', density: 0.9, friction: 0.03, bounce: 0 }, rubber: { name: 'Lastik', density: 1.1, friction: 1.2, bounce: 0.75 },
};
export const SPRING_TRAVEL = [-0.7 * CELL, 0.4 * CELL];

// Paint colours. Saves store the position in this list, so only ever add to the end.
export const COLORS = [
  { name: 'Pembe', rgb: [0.95, 0.62, 0.7] }, { name: 'Turuncu', rgb: [0.96, 0.62, 0.38] }, { name: 'Sarı', rgb: [0.98, 0.84, 0.45] },
  { name: 'Yeşil', rgb: [0.58, 0.8, 0.5] }, { name: 'Mavi', rgb: [0.5, 0.7, 0.92] }, { name: 'Mor', rgb: [0.72, 0.62, 0.9] },
  { name: 'Krem', rgb: [0.98, 0.95, 0.88] }, { name: 'Kömür', rgb: [0.4, 0.37, 0.42] },
  // The rest are LEGO's own, offered in Lego mode.
  ...[['Kırmızı', 4], ['Sarı', 14], ['Mavi', 1], ['Yeşil', 2], ['Turuncu', 25], ['Beyaz', 15], ['Açık gri', 71], ['Koyu gri', 72], ['Siyah', 0]].map(([name, code]) => ({ name, rgb: LEGO_COLORS[code], lego: true })),
];

const plus = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const keyOf = (c) => c.join(',');

// ---------- Lego parts: any of 24 orientations, joined by shafts running through holes ----------
// `dir` is where local +Y points, `spin` how many quarter turns the part makes around it.
const BASES = DIRS.flatMap((y, dir) => [0, 1, 2, 3].map((spin) => {
  let z = dir > 3 ? [0, 1, 0] : [0, 0, 1];
  for (let i = 0; i < spin; i++) z = cross(y, z).map((v) => v + 0);
  return [cross(y, z).map((v) => v + 0), y, z];
}));
export const basisOf = (part) => BASES[part.dir * 4 + (part.spin ?? 0)];
const turned = ([x, y, z], [a, b, c]) => [0, 1, 2].map((i) => x[i] * a + y[i] * b + z[i] * c);
// Brick heights and holes between studs fall between whole cells; every length is a multiple of 0.05.
const tidy = (v) => Math.round(v * 20) / 20 + 0;
const HALF = [0.5, 0.5, 0.5], SLIM = [0.4, 0.5, 0.4];
const placed = (part, basis, [x, y, z, kind = null, axis = 0, half]) => ({
  cell: plus(part.cell, turned(basis, [x, y, z])).map(tidy), kind, axis: basis[axis].findIndex((v) => v),
  half: half ? [0, 1, 2].map((i) => Math.abs(basis[0][i]) * half[0] + Math.abs(basis[1][i]) * half[1] + Math.abs(basis[2][i]) * half[2]) : HALF,
});
// Every box a Lego part covers, with what a shaft finds (or is) there and along which axis.
export function unitsOf(part) {
  const basis = basisOf(part), { units, shaft } = PARTS[part.type];
  return units.map((u) => placed(part, basis, shaft ? [...u, SLIM] : u));
}
export function holesOf(part) {
  const { holes } = PARTS[part.type], basis = basisOf(part);
  return holes ? holes.map((h) => placed(part, basis, h)) : unitsOf(part).filter((u) => u.kind);
}
const STUD = [0.3, 0.1, 0.3], DOT = [0.02, 0.02, 0.02];
// The middle of each stud; its foot is 0.1 lower.
export const studsOf = (part) => (PARTS[part.type].studs ?? []).map(([x, y, z]) => ({ cell: plus(plus(part.cell, turned(basisOf(part), [x, y, z])), [0, 0.1, 0]).map(tidy), half: STUD }));
// Lowest and highest corner of any part, in cells.
export function boundsOf(part) {
  const boxes = isLego(part) ? unitsOf(part) : cellsOf(part).map((cell) => ({ cell, half: HALF }));
  return [-1, 1].map((s) => [0, 1, 2].map((a) => s * Math.max(...boxes.map((b) => s * b.cell[a] + b.half[a]))));
}
const boundsOfAll = (parts) => { const all = parts.map(boundsOf); return [0, 1].map((i) => [0, 1, 2].map((a) => Math[i ? 'max' : 'min'](...all.map((b) => b[i][a])))); };
const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.02);
const accepts = (hole, shaft) => hole.axis === shaft.axis && (hole.kind === 'o' || hole.kind === '.' || shaft.kind === 'axle');
const holeFor = (part, unit) => holesOf(part).find((h) => same(h.cell, unit.cell) && accepts(h, unit));
// A stud goes into the underside of a brick, or into a round hole right above it.
function studJoins(stud, part) {
  const [x, y, z] = stud.cell;
  return !!PARTS[part.type].studs && Math.abs(part.cell[1] - 0.5 - (y - 0.1)) < 0.02 && studsOf(part).some((s) => Math.abs(s.cell[0] - x) + Math.abs(s.cell[2] - z) < 0.02);
}
const studClears = (stud, part) => studJoins(stud, part) || holesOf(part).some((h) => h.kind !== '+' && h.axis === 1 && Math.abs(h.cell[0] - stud.cell[0]) + Math.abs(h.cell[2] - stud.cell[2]) < 0.02);

// Finds boxes that overlap, whatever fraction of a cell they stand at.
class Space {
  constructor() { this.buckets = new Map(); }
  *keys({ cell, half }) {
    const lo = cell.map((c, a) => Math.floor(c - half[a] + 0.51)), hi = cell.map((c, a) => Math.floor(c + half[a] + 0.49));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) yield `${x},${y},${z}`;
  }
  add(part, box) {
    const entry = { part, ...box };
    for (const k of this.keys(box)) { if (!this.buckets.has(k)) this.buckets.set(k, []); this.buckets.get(k).push(entry); }
  }
  near(box) {
    const out = [];
    for (const k of this.keys(box)) for (const e of this.buckets.get(k) ?? []) {
      if (!out.includes(e) && e.cell.every((c, a) => Math.abs(c - box.cell[a]) < e.half[a] + box.half[a] - 0.02)) out.push(e);
    }
    return out;
  }
}
const isShaft = (part) => !!PARTS[part.type].shaft;
const isGear = (part) => !!PARTS[part.type].teeth;
// Distance between two parallel gears in the same plane, otherwise null.
function gearGap(a, b) {
  const axis = axisOf(a.dir), d = plus(a.cell, b.cell, -1);
  return isGear(a) && isGear(b) && axis === axisOf(b.dir) && !d[axis] ? Math.hypot(...d) : null;
}

export function cellsOf(part) {
  if (isLego(part)) return unitsOf(part).map((u) => u.cell);
  const { length, radius } = PARTS[part.type];
  if (part.type === 'domino') return [part.cell, plus(part.cell, DIRS[2])];
  if (part.type === 'arch') return [0, 1, 2, 3].flatMap((i) => [0, 1].filter((y) => y || i % 3 === 0).map((y) => plus(plus(part.cell, DIRS[part.dir], i), DIRS[2], y)));
  if (length) return Array.from({ length }, (_, i) => plus(part.cell, DIRS[part.dir], i));
  if (part.type === 'wheel' || radius > 1) {
    const a = axisOf(part.dir), out = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const c = [...part.cell]; c[(a + 1) % 3] += i; c[(a + 2) % 3] += j; out.push(c);
    }
    return out;
  }
  return [part.cell];
}

// solid: glued to its neighbour. hub: the turning end of an axle, wheel or gear. lock: solid that also
// grips a hub. output: the moving end of a motor, servo, piston or spring.
function faceKind(part, cell, dir) {
  if (part.type === 'ball' || PARTS[part.type].loose || isLego(part)) return 'none';
  if (part.type === 'lock') return 'lock';
  if (OUTPUTS.includes(part.type)) {
    const tip = keyOf(cell) === keyOf(plus(part.cell, DIRS[part.dir], (PARTS[part.type].length ?? 1) - 1));
    if (tip && dir === part.dir) return 'output';
    return driveOf(part.type) === 'spring' && tip ? 'none' : 'solid';
  }
  if (!PARTS[part.type].symmetric) return 'solid';
  return axisOf(dir) === axisOf(part.dir) && keyOf(cell) === keyOf(part.cell) ? 'hub' : 'none';
}
function linkKind(a, b) {
  if (a === 'none' || b === 'none') return null;
  if (a === 'output' || b === 'output') return 'output';
  return a === b || a === 'lock' || b === 'lock' ? 'weld' : 'bearing';
}

// A motor pointing right (seen from behind, driving toward +Z) belongs to the right-hand side.
export function defaultControl(dir) { return axisOf(dir) === 1 ? 'keys' : dir % 2 ? 'left' : 'right'; }
// Fills in and clamps the adjustable values of a part; returns only those values.
export function settingsOf(p) {
  const s = SETTINGS[p.type], out = {};
  if (!s) return out;
  for (const [k, [, lo, hi, , start]] of Object.entries(s.sliders)) out[k] = Number.isFinite(p[k]) ? Math.min(hi, Math.max(lo, p[k])) : start;
  for (const k in s.switches) out[k] = !!(p[k] ?? s.start?.[k]);
  if (s.controls.length) out.control = s.controls.includes(p.control) ? p.control : s.start?.control ?? (driveOf(p.type) === 'motor' ? defaultControl(p.dir) : 'keys');
  return out;
}

// ---------- copying: turning and mirroring whole assemblies ----------
const dirOf = (v) => DIRS.findIndex((d) => d.every((c, i) => c === v[i] + 0));
function mapParts(parts, map, mirrored) {
  return parts.map(({ id, ...p }) => {
    const dir = dirOf(map(DIRS[p.dir])), out = { ...p, cell: map(p.cell).map((v) => v + 0), dir: PARTS[p.type].symmetric ? axisOf(dir) * 2 : dir };
    if (isLego(p)) {
      // No real part can be turned inside out, but each looks the same with one of its own axes flipped.
      const basis = basisOf(p).map(map), flip = PARTS[p.type].mirror ?? 2;
      if (mirrored) basis[flip] = basis[flip].map((v) => -v);
      out.spin = [0, 1, 2, 3].find((spin) => dirOf(basisOf({ dir, spin })[2]) === dirOf(basis[2]));
    }
    if (['motor', 'servo'].includes(driveOf(p.type))) {
      // Both spin about the positive axis. Keep the physical spin when that axis now points the
      // other way; a mirror image additionally spins the opposite way and swaps left with right.
      const negative = dirOf(map(DIRS[axisOf(p.dir) * 2])) % 2 === 1, swapped = mirrored && p.control === 'steer';
      if ((negative !== mirrored) !== swapped) out.reverse = !p.reverse;
      if (mirrored) out.control = { left: 'right', right: 'left' }[p.control] ?? p.control;
    }
    return out;
  });
}
export const rotateParts = (parts) => mapParts(parts, ([x, y, z]) => [-z, y, x], false);
export const mirrorParts = (parts, axis) => mapParts(parts, (v) => v.map((c, i) => (i === axis ? -c : c)), true);

// Moves an assembly so it rests against the clicked face: `cell` is the free cell in front of it.
export function arrange(parts, cell, normal) {
  const all = parts.flatMap(cellsOf), shift = [0, 1, 2].map((a) => {
    const lo = Math.min(...all.map((c) => c[a])), hi = Math.max(...all.map((c) => c[a]));
    return cell[a] - (a !== axisOf(normal) ? Math.floor((lo + hi) / 2) : normal % 2 ? hi : lo);
  });
  return parts.map((p) => ({ ...p, cell: plus(p.cell, shift) }));
}

export class Machine {
  constructor(parts = []) { this.load(parts); }

  load(parts) {
    this.parts = []; this.nextId = 1; this.rebuild();
    for (const p of parts) this.add(p);
  }
  // Rejects anything malformed, so an old or damaged save can never break the game.
  static parse(text) {
    let list;
    try { list = JSON.parse(text); } catch { return null; }
    if (!Array.isArray(list)) return null;
    return list.filter((p) => p && Object.hasOwn(PARTS, p.type) && Array.isArray(p.cell) && p.cell.length === 3 && p.cell.every(PARTS[p.type].lego ? Number.isFinite : Number.isInteger) && Number.isInteger(p.dir) && DIRS[p.dir])
      .map((p) => ({
        type: p.type, cell: PARTS[p.type].lego ? p.cell.map(tidy) : [...p.cell], dir: PARTS[p.type].upright ? 2 : PARTS[p.type].yaw && axisOf(p.dir) === 1 ? 4 : p.dir,
        ...(PARTS[p.type].loose && Object.hasOwn(MATERIALS, p.material) && p.material !== 'wood' && { material: p.material }),
        ...(Number.isInteger(p.color) && COLORS[p.color] && { color: p.color }),
        ...(PARTS[p.type].lego && [1, 2, 3].includes(p.spin) && { spin: p.spin }),
        ...settingsOf(p),
      }));
  }
  serialize() { return JSON.stringify(this.parts.map((p) => ({ type: p.type, cell: p.cell, dir: p.dir, ...(p.spin && { spin: p.spin }), ...(p.material && { material: p.material }), ...(p.color !== undefined && { color: p.color }), ...settingsOf(p) }))); }

  at(cell) { return this.grid.get(keyOf(cell)) ?? this.bodies.near({ cell, half: DOT })[0]?.part; }
  // Classic parts fill whole cells of `grid`. Lego parts have a space each for bodies, for the shafts
  // running through them and for studs.
  rebuild() { this.grid = new Map(); this.bodies = new Space(); this.shafts = new Space(); this.studs = new Space(); for (const p of this.parts) this.occupy(p); this.alignTeeth(); }
  occupy(part) {
    if (!isLego(part)) { for (const c of cellsOf(part)) this.grid.set(keyOf(c), part); return; }
    for (const u of unitsOf(part)) this[isShaft(part) ? 'shafts' : 'bodies'].add(part, u);
    for (const s of studsOf(part)) this.studs.add(part, s);
  }
  fits(part) {
    if (!isLego(part)) return cellsOf(part).every((c) => !this.grid.has(keyOf(c)));
    const units = unitsOf(part);
    if (isShaft(part)) return units.every((u) => !this.shafts.near(u).length && !this.studs.near(u).length && this.bodies.near(u).every((b) => holeFor(b.part, u)));
    if (isGear(part) && this.parts.some((q) => { const gap = gearGap(part, q); return gap !== null && gap < PARTS[part.type].radius + PARTS[q.type].radius - 0.01; })) return false;
    // The square cells of two round gears may overlap; their distance was checked above.
    return units.every((u) => this.bodies.near(u).every((b) => gearGap(part, b.part) !== null) && this.shafts.near(u).every((s) => holeFor(part, s)) && this.studs.near(u).every((s) => studClears(s, part)))
      && studsOf(part).every((s) => this.bodies.near(s).every((b) => studClears(s, b.part)) && !this.shafts.near(s).length);
  }
  // Turns gears by half a tooth where needed, so that teeth meet gaps. Only for looks.
  alignTeeth() {
    const gears = this.parts.filter(isGear), known = new Set(), near = new Map(gears.map((g) => [g, []]));
    for (const { a, b } of this.legoMeshes(gears)) { near.get(a).push(b); near.get(b).push(a); }
    for (const start of gears) {
      if (known.has(start)) continue;
      start.half = false; known.add(start);
      const line = [start];
      for (const g of line) for (const n of near.get(g)) if (!known.has(n)) { known.add(n); n.half = !g.half; line.push(n); }
    }
  }

  add({ id, ...source }) {
    const part = { ...source, cell: [...source.cell], id: this.nextId };
    if (!this.fits(part)) return null;
    // With steered wheels, A and D should not also slow down one side.
    if (part.type === 'motor' && !part.control && axisOf(part.dir) !== 1 && this.parts.some((p) => p.type === 'steering')) part.control = 'drive';
    Object.assign(part, settingsOf(part));
    this.nextId++;
    this.parts.push(part);
    this.occupy(part);
    if (isGear(part)) this.alignTeeth();
    return part;
  }
  remove(part) {
    this.parts = this.parts.filter((p) => p !== part);
    if (isLego(part)) return this.rebuild(); // gears may have shared some of these cells
    for (const c of cellsOf(part)) this.grid.delete(keyOf(c));
  }
  // An upright Lego wheel stands on its tyre, not on the corners of its square cells.
  lowest(parts = this.parts) {
    return Math.min(...parts.flatMap((p) => (PARTS[p.type].lego && PARTS[p.type].radius && axisOf(p.dir) !== 1 ? [p.cell[1] - Math.floor(PARTS[p.type].radius - 0.5)] : isLego(p) ? [tidy(boundsOf(p)[0][1] + 0.5)] : cellsOf(p).map((c) => c[1]))));
  }
  // Parts may be hung below the ground (a wheel beside a low frame); raise everything back up.
  liftAboveGround() {
    if (!this.parts.length) return 0;
    const lift = Math.max(0, -this.lowest());
    if (lift) {
      for (const p of this.parts) p.cell[1] = isLego(p) ? tidy(p.cell[1] + lift) : p.cell[1] + lift;
      this.rebuild();
    }
    return lift;
  }

  // Works out where a new part goes when `normal` (a DIRS index) of `cell` was clicked.
  propose(type, cell, normal, turn = 0, onGround = false) {
    const beside = onGround ? null : this.at(plus(cell, DIRS[normal], -1)), { symmetric, radius, up, hang, yaw, both } = PARTS[type];
    // A gear put against another gear's rim snaps to where their teeth meet.
    if (radius && PARTS[beside?.type]?.radius && axisOf(normal) !== axisOf(beside.dir) && !turn) {
      const part = { type, cell: plus(beside.cell, DIRS[normal], radius + PARTS[beside.type].radius), dir: beside.dir };
      return { part, ok: this.fits(part) };
    }
    let options;
    if (yaw) {
      const first = onGround || axisOf(normal) === 1 ? 4 : normal;
      options = [first, first ^ 4, first ^ 1, first ^ 5].slice(0, both ? 2 : 4);
    } else if (symmetric) {
      const first = onGround ? 0 : axisOf(normal);
      options = [first, (first + 1) % 3, (first + 2) % 3].map((a) => a * 2);
    } else {
      const first = onGround ? (type === 'beam' || type === 'plank' || type === 'longBlock' ? 4 : up ? 2 : 0) : hang && axisOf(normal) !== 1 ? 3 : normal;
      options = [first, ...[0, 4, 1, 5, 2, 3].filter((d) => d !== first)];
    }
    const part = { type, cell: [...cell], dir: options[turn % options.length] };
    if (onGround) part.cell[1] += Math.max(0, -this.lowest([part]));
    for (let i = 0; i < 3 && !this.fits(part); i++) part.cell = plus(part.cell, DIRS[normal]);
    return { part, ok: this.fits(part) };
  }

  // Moves Lego parts against the face that was hit, nearest to the pointer, in step with the part there.
  arrangeLego(parts, hit) {
    const [lo, hi] = boundsOfAll(parts), a = axisOf(hit.normal), point = hit.point ?? plus(hit.cell, DIRS[hit.normal], 0.5);
    const anchor = (p) => studsOf(p)[0]?.cell.map((v, i) => (i === 1 ? p.cell[1] : v)) ?? p.cell, own = anchor(parts[0]), there = hit.part ? anchor(hit.part) : [0, 0, 0];
    const shift = [0, 1, 2].map((i) => {
      if (i === a) return hit.ground ? -this.lowest(parts) : point[i] - (hit.normal % 2 ? hi[i] : lo[i]);
      const off = there[i] - own[i];
      return off + Math.round(point[i] - (lo[i] + hi[i]) / 2 - off);
    });
    return parts.map((p) => ({ ...p, cell: plus(p.cell, shift).map(tidy) }));
  }

  // The same for Lego parts. `turn` picks the orientation, `slide` which hole or how deep.
  // `hit` is what raycast returns, or {cell, normal: 2, ground: true, point} for the ground.
  proposeLego(type, hit, turn = 0, slide = 0) {
    const pick = (list, i) => list[((i % list.length) + list.length) % list.length], n = DIRS[hit.normal], point = hit.point ?? plus(hit.cell, n, 0.5);
    const inner = { cell: plus(point, n, -0.1), half: DOT }, body = hit.ground ? null : this.bodies.near(inner)[0]?.part, bare = hit.ground || body ? null : this.shafts.near(inner)[0];
    const unit = isShaft({ type }), { upright, round } = PARTS[type];
    const joins = (part) => (unit ? unitsOf(part).filter((u) => this.bodies.near(u).some((b) => holeFor(b.part, u)?.kind !== '.'))
      : holesOf(part).filter((h) => h.kind !== '.' && this.shafts.near({ cell: h.cell, half: DOT }).length)).length;
    const spins = round || unit ? [0] : [0, 1, 2, 3], dirs = upright ? [2] : round || unit ? [0, 4, 2] : [4, 0, 2, 5, 1, 3];
    // Orientations that merely shift the same shape along are one and the same to the player.
    const describe = (base) => {
      const units = unitsOf(base), low = [0, 1, 2].map((a) => Math.min(...units.map((v) => v.cell[a])));
      return { low, shape: [...units, ...holesOf(base)].map((v) => `${plus(v.cell, low, -1).map(tidy)} ${v.half} ${v.kind ? v.kind + v.axis : ''}`).sort().join(';') };
    };

    if (unit && body) {
      const away = (h) => Math.hypot(...[0, 1, 2].map((a) => (a === axisOf(hit.normal) ? 0 : h.cell[a] - point[a])));
      const [hole] = holesOf(body).filter((h) => h.axis === axisOf(hit.normal) && away(h) < 0.72 && Math.abs(h.cell[h.axis] - point[h.axis]) < 0.52).sort((a, b) => away(a) - away(b));
      if (hole) {
        // Pushed into the hole that was clicked, through as many parts as possible.
        const { length } = PARTS[type].shaft, options = [];
        for (const back of [false, true]) for (let depth = 0; depth < length; depth++) {
          const part = { type, cell: plus(hole.cell, n, back ? length - 1 - depth : -depth).map(tidy), dir: back ? hit.normal ^ 1 : hit.normal };
          if (back && new Set(PARTS[type].shaft).size === 1) continue; // same from both ends
          if (this.fits(part)) options.push({ part, joins: joins(part) });
        }
        options.sort((a, b) => b.joins - a.joins);
        if (options.length) return { part: pick(options, turn + slide).part, ok: true };
        return { part: { type, cell: hole.cell, dir: hit.normal }, ok: false };
      }
    }
    if (!unit && bare) {
      // Threaded onto the shaft that was clicked.
      const ways = new Map();
      let fallback = { type, cell: [...bare.cell], dir: upright ? 2 : bare.part.dir, spin: 0 };
      for (const dir of upright ? [2] : [0, 1, 2, 3, 4, 5]) for (const spin of spins) {
        const base = { type, cell: [0, 0, 0], dir, spin }, { low, shape } = describe(base);
        holesOf(base).forEach((h, i) => {
          if (!accepts(h, bare) || h.kind === '.') return;
          const part = { ...base, cell: plus(bare.cell, h.cell, -1).map(tidy) }, place = keyOf(plus(part.cell, low).map(tidy));
          if (!ways.has(shape)) ways.set(shape, new Map());
          if (!ways.get(shape).has(place) && this.fits(part)) ways.get(shape).set(place, { part, joins: joins(part), i, first: h.kind === 'd' });
          fallback = part;
        });
      }
      const lists = [...ways.values()].map((w) => [...w.values()].sort((a, b) => b.joins - a.joins || b.first - a.first || a.i - b.i)).filter((l) => l.length)
        .sort((a, b) => b[0].joins - a[0].joins || b[0].first - a[0].first);
      return lists.length ? { part: pick(pick(lists, turn), slide).part, ok: true } : { part: fallback, ok: false };
    }
    // Loose, against the face or on the ground. Beams start on edge with their holes sideways.
    const seen = new Set(), options = [];
    for (const dir of dirs) for (const spin of spins) {
      const base = { type, cell: [0, 0, 0], dir, spin }, { shape } = describe(base);
      if (!seen.has(shape)) { seen.add(shape); options.push(base); }
    }
    const facing = hit.ground || upright ? 0 : Math.max(0, options.findIndex((p) => holesOf(p).some((h) => h.axis === axisOf(hit.normal))));
    const [part] = this.arrangeLego([pick(options, turn + facing)], hit), way = upright ? basisOf(part)[2] : DIRS[part.dir];
    part.cell = plus(part.cell, way.some((v, i) => v && i === axisOf(hit.normal)) ? DIRS[(hit.normal + 2) % 6 & 6] : way, slide % 2 ? (slide + 1) / 2 : -slide / 2).map(tidy);
    // Rest on top of whatever is in the way: bricks on studs, other parts just above them.
    if (hit.normal === 2) for (let i = 0; i < 20 && !this.fits(part); i++) part.cell = plus(part.cell, [0, 0.2, 0]).map(tidy);
    return { part, ok: this.fits(part) };
  }

  // Nearest part under a ray given in grid units (cell c spans c-0.5 .. c+0.5).
  raycast(origin, dir, limit = Infinity) {
    let best = null;
    for (const part of this.parts) for (const { cell, half } of isLego(part) ? unitsOf(part) : cellsOf(part).map((cell) => ({ cell, half: HALF }))) {
      let near = 0, far = limit, normal = -1;
      for (let a = 0; a < 3 && near <= far; a++) {
        const lo = cell[a] - half[a] - origin[a], hi = cell[a] + half[a] - origin[a];
        if (Math.abs(dir[a]) < 1e-9) { if (lo > 0 || hi < 0) far = -1; continue; }
        const t0 = Math.min(lo / dir[a], hi / dir[a]), t1 = Math.max(lo / dir[a], hi / dir[a]);
        if (t0 > near) { near = t0; normal = a * 2 + (dir[a] > 0 ? 1 : 0); }
        far = Math.min(far, t1);
      }
      if (near > far || normal < 0 || (best && near >= best.t) || (isLego(part) && isShaft(part) && this.bodies.near({ cell, half: DOT }).length)) continue;
      best = { part, cell, normal, t: near };
    }
    if (!best) return null;
    best.point = plus(origin, dir, best.t);
    // Looking straight into a hole with something in it means the pin, not the beam around it.
    const axis = axisOf(best.normal), inner = { cell: plus(best.point, DIRS[best.normal], -0.1), half: DOT };
    const inside = isLego(best.part) && !isShaft(best.part) && this.shafts.near(inner).find((s) => s.axis === axis && Math.hypot(...[0, 1, 2].map((a) => (a === axis ? 0 : s.cell[a] - best.point[a]))) < 0.32);
    if (inside) best.part = inside.part;
    return best;
  }

  // Every pair of touching faces that actually connects.
  *links() {
    for (const a of this.parts) for (const cell of cellsOf(a)) for (let d = 0; d < 6; d += 2) {
      if (isLego(a)) break;
      const next = plus(cell, DIRS[d]), b = this.grid.get(keyOf(next));
      if (!b || b === a) continue;
      const fa = faceKind(a, cell, d), fb = faceKind(b, next, d + 1), kind = linkKind(fa, fb);
      if (kind) yield { kind, a, b, axis: axisOf(d), at: plus(cell, DIRS[d], 0.5), driver: fa === 'output' ? a : fb === 'output' ? b : null };
    }
    for (const a of this.parts) {
      if (!isShaft(a)) continue;
      let first = null; // a smooth pin stays with one of its beams, the others turn on it
      for (const u of unitsOf(a)) {
        const b = this.bodies.near({ cell: u.cell, half: DOT }).find((e) => holeFor(e.part, u))?.part, hole = b && holeFor(b, u);
        if (!b || hole.kind === '.') continue;
        first ??= b;
        const tight = u.kind === 'axle' ? hole.kind === '+' : u.kind === 'pin' || b === first;
        yield { kind: hole.kind === 'd' ? 'output' : tight ? 'weld' : 'bearing', a, b, axis: u.axis, at: u.cell, driver: hole.kind === 'd' ? b : null };
      }
    }
    for (const a of this.parts) for (const stud of isLego(a) ? studsOf(a) : []) {
      const b = this.bodies.near(stud).find((e) => studJoins(stud, e.part))?.part;
      if (b) yield { kind: 'weld', a, b, axis: 1, at: stud.cell, driver: null };
    }
  }
  *legoMeshes(gears) {
    for (let i = 0; i < gears.length; i++) for (let j = 0; j < i; j++) {
      const a = gears[i], b = gears[j], ra = PARTS[a.type].radius, rb = PARTS[b.type].radius, gap = gearGap(a, b);
      if (gap !== null && Math.abs(gap - ra - rb) < 0.01) yield { a, b, ra, rb, axis: axisOf(a.dir) };
    }
  }
  // Pairs of gears whose teeth meet: same plane, centres exactly one pair of radii apart.
  *meshes() {
    yield* this.legoMeshes(this.parts.filter(isGear));
    for (const a of this.parts) {
      const ra = isLego(a) ? 0 : PARTS[a.type].radius;
      if (ra) for (let d = 0; d < 6; d += 2) {
        if (d >> 1 === axisOf(a.dir)) continue;
        const b = this.at(plus(a.cell, DIRS[d], ra + 0.5)), rb = PARTS[b?.type]?.radius;
        if (rb && axisOf(b.dir) === axisOf(a.dir) && keyOf(b.cell) === keyOf(plus(a.cell, DIRS[d], ra + rb))) yield { a, b, ra, rb, axis: axisOf(a.dir) };
      }
    }
  }
  // All parts of the machine(s) that the given parts belong to, across joints too.
  connected(parts) {
    const near = new Map(this.parts.map((p) => [p, []])), found = new Set(parts);
    for (const { a, b } of this.links()) { near.get(a).push(b); near.get(b).push(a); }
    for (const p of found) for (const q of near.get(p)) found.add(q); // a Set visits what is added while looping
    return [...found];
  }

  // Rigid groups plus the turning joints between them: exactly what the physics needs.
  analyse() {
    const parent = new Map(this.parts.map((p) => [p, p]));
    const find = (p) => { while (parent.get(p) !== p) { parent.set(p, parent.get(parent.get(p))); p = parent.get(p); } return p; };
    const links = [];
    for (const l of this.links()) if (l.kind === 'weld') parent.set(find(l.a), find(l.b)); else links.push(l);
    // Beams that turn on two different pins cannot turn at all: one rigid piece.
    for (let changed = true; changed;) {
      const hinges = new Map(); changed = false;
      for (const l of links) {
        const ga = find(l.a), gb = find(l.b);
        if (!isLego(l.a) || ga === gb) continue;
        const pair = [ga.id, gb.id].sort((x, y) => x - y).join(), line = [l.axis, ...l.at.filter((_, i) => i !== l.axis)].join();
        if (!hinges.has(pair)) hinges.set(pair, line);
        else if (hinges.get(pair) !== line) { parent.set(ga, gb); changed = true; }
      }
    }
    const groups = new Map();
    for (const p of this.parts) { const r = find(p); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(p); }

    const joints = [], jammed = new Set(), lines = new Set();
    links.sort((x, y) => !!y.driver - !!x.driver);
    for (const l of links) {
      const from = l.driver && l.driver === l.b ? l.b : l.a, to = from === l.a ? l.b : l.a;
      const ga = find(from), gb = find(to);
      if (ga === gb) { if (l.driver) jammed.add(l.driver); continue; }
      // Two supports on one shaft are one hinge; duplicating it would only fight the solver.
      const pair = [ga.id, gb.id].sort((x, y) => x - y), line = l.at.filter((_, i) => i !== l.axis);
      const key = [...pair, l.axis, ...line].join('|');
      if (l.kind === 'bearing' && lines.has(key)) continue;
      lines.add(key);
      joints.push({ kind: l.driver ? driveOf(l.driver.type) : 'bearing', from: ga, to: gb, axis: l.axis, at: l.at, driver: l.driver });
    }
    const busy = new Set(joints.map((j) => j.driver));
    const idle = this.parts.filter((p) => driveOf(p.type) && !busy.has(p) && !jammed.has(p));

    // Gears push on each other only when one common body carries both of their shafts.
    const gears = [], looseGears = new Set();
    const carriers = (gear) => {
      const g = find(gear), out = new Set();
      for (const j of joints) {
        if (j.kind === 'piston' || j.kind === 'spring' || j.axis !== axisOf(gear.dir) || (j.from !== g && j.to !== g)) continue;
        if (j.at.every((v, i) => i === j.axis || v === gear.cell[i])) out.add(j.from === g ? j.to : j.from);
      }
      return out;
    };
    for (const { a, b, ra, rb, axis } of this.meshes()) {
      const others = carriers(b), frame = [...carriers(a)].find((c) => others.has(c));
      if (frame && find(a) !== find(b)) gears.push({ a: find(a), b: find(b), frame, ra, rb, axis });
      else looseGears.add(a).add(b);
    }
    return { groups: [...groups].map(([root, parts]) => ({ root, parts })), joints, gears, jammed: [...jammed], idle, looseGears: [...looseGears] };
  }
}

export function sampleCar() {
  const parts = [];
  for (const x of [-1, 0, 1]) parts.push({ type: 'beam', cell: [x, 1, -2], dir: 4 });
  for (const z of [-2, 1]) for (const s of [1, -1]) {
    parts.push({ type: 'motor', cell: [2 * s, 1, z], dir: s > 0 ? 0 : 1 }, { type: 'wheel', cell: [3 * s, 1, z], dir: 0 });
  }
  for (const x of [-1, 0, 1]) parts.push({ type: 'block', cell: [x, 2, -1], dir: 0 });
  parts.push({ type: 'block', cell: [0, 2, 1], dir: 0 });
  return parts;
}
