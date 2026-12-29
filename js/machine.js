// The machine being built: parts on an integer grid, and how touching faces connect.
// Same axes as math.js: +X right, +Y up, +Z forward. One cell is CELL metres.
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
};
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
};
export const SPRING_TRAVEL = [-0.7 * CELL, 0.4 * CELL];

// Paint colours. Saves store the position in this list, so only ever add to the end.
export const COLORS = [
  { name: 'Pembe', rgb: [0.95, 0.62, 0.7] }, { name: 'Turuncu', rgb: [0.96, 0.62, 0.38] }, { name: 'Sarı', rgb: [0.98, 0.84, 0.45] },
  { name: 'Yeşil', rgb: [0.58, 0.8, 0.5] }, { name: 'Mavi', rgb: [0.5, 0.7, 0.92] }, { name: 'Mor', rgb: [0.72, 0.62, 0.9] },
  { name: 'Krem', rgb: [0.98, 0.95, 0.88] }, { name: 'Kömür', rgb: [0.4, 0.37, 0.42] },
];

const plus = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const keyOf = (c) => c.join(',');

export function cellsOf(part) {
  const { length, radius } = PARTS[part.type];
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
const OUTPUTS = ['motor', 'servo', 'piston', 'spring'];
function faceKind(part, cell, dir) {
  if (part.type === 'ball') return 'none';
  if (part.type === 'lock') return 'lock';
  if (OUTPUTS.includes(part.type)) {
    const tip = keyOf(cell) === keyOf(plus(part.cell, DIRS[part.dir], (PARTS[part.type].length ?? 1) - 1));
    if (tip && dir === part.dir) return 'output';
    return part.type === 'spring' && tip ? 'none' : 'solid';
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
  for (const k in s.switches) out[k] = !!p[k];
  if (s.controls.length) out.control = s.controls.includes(p.control) ? p.control : p.type === 'motor' ? defaultControl(p.dir) : 'keys';
  return out;
}

// ---------- copying: turning and mirroring whole assemblies ----------
const dirOf = (v) => DIRS.findIndex((d) => d.every((c, i) => c === v[i] + 0));
function mapParts(parts, map, mirrored) {
  return parts.map(({ id, ...p }) => {
    const dir = dirOf(map(DIRS[p.dir])), out = { ...p, cell: map(p.cell).map((v) => v + 0), dir: PARTS[p.type].symmetric ? axisOf(dir) * 2 : dir };
    if (p.type === 'motor' || p.type === 'servo') {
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
    this.parts = []; this.grid = new Map(); this.nextId = 1;
    for (const p of parts) this.add(p);
  }
  // Rejects anything malformed, so an old or damaged save can never break the game.
  static parse(text) {
    let list;
    try { list = JSON.parse(text); } catch { return null; }
    if (!Array.isArray(list)) return null;
    return list.filter((p) => p && Object.hasOwn(PARTS, p.type) && Array.isArray(p.cell) && p.cell.length === 3 && p.cell.every(Number.isInteger) && Number.isInteger(p.dir) && DIRS[p.dir])
      .map((p) => ({
        type: p.type, cell: [...p.cell], dir: p.dir,
        ...(Number.isInteger(p.color) && COLORS[p.color] && { color: p.color }),
        ...settingsOf(p),
      }));
  }
  serialize() { return JSON.stringify(this.parts.map((p) => ({ type: p.type, cell: p.cell, dir: p.dir, ...(p.color !== undefined && { color: p.color }), ...settingsOf(p) }))); }

  at(cell) { return this.grid.get(keyOf(cell)); }
  fits(part) { return cellsOf(part).every((c) => !this.grid.has(keyOf(c))); }

  add({ id, ...source }) {
    const part = { ...source, cell: [...source.cell], id: this.nextId };
    if (!this.fits(part)) return null;
    Object.assign(part, settingsOf(part));
    this.nextId++;
    this.parts.push(part);
    for (const c of cellsOf(part)) this.grid.set(keyOf(c), part);
    return part;
  }
  remove(part) {
    this.parts = this.parts.filter((p) => p !== part);
    for (const c of cellsOf(part)) this.grid.delete(keyOf(c));
  }
  lowest(parts = this.parts) { return Math.min(...parts.flatMap((p) => cellsOf(p).map((c) => c[1]))); }
  // Parts may be hung below the ground (a wheel beside a low frame); raise everything back up.
  liftAboveGround() {
    if (!this.parts.length) return 0;
    const lift = Math.max(0, -this.lowest());
    if (lift) {
      for (const p of this.parts) p.cell[1] += lift;
      this.grid = new Map(this.parts.flatMap((p) => cellsOf(p).map((c) => [keyOf(c), p])));
    }
    return lift;
  }

  // Works out where a new part goes when `normal` (a DIRS index) of `cell` was clicked.
  propose(type, cell, normal, turn = 0, onGround = false) {
    const beside = onGround ? null : this.at(plus(cell, DIRS[normal], -1)), { symmetric, radius, up } = PARTS[type];
    // A gear put against another gear's rim snaps to where their teeth meet.
    if (radius && PARTS[beside?.type]?.radius && axisOf(normal) !== axisOf(beside.dir) && !turn) {
      const part = { type, cell: plus(beside.cell, DIRS[normal], radius + PARTS[beside.type].radius), dir: beside.dir };
      return { part, ok: this.fits(part) };
    }
    let options;
    if (symmetric) {
      const first = onGround ? 0 : axisOf(normal);
      options = [first, (first + 1) % 3, (first + 2) % 3].map((a) => a * 2);
    } else {
      const first = onGround ? (type === 'beam' ? 4 : up ? 2 : 0) : normal;
      options = [first, ...[0, 4, 1, 5, 2, 3].filter((d) => d !== first)];
    }
    const part = { type, cell: [...cell], dir: options[turn % options.length] };
    if (onGround) part.cell[1] += Math.max(0, -this.lowest([part]));
    for (let i = 0; i < 3 && !this.fits(part); i++) part.cell = plus(part.cell, DIRS[normal]);
    return { part, ok: this.fits(part) };
  }

  // Nearest part under a ray given in grid units (cell c spans c-0.5 .. c+0.5).
  raycast(origin, dir, limit = Infinity) {
    let best = null;
    for (const part of this.parts) for (const cell of cellsOf(part)) {
      let near = 0, far = limit, normal = -1;
      for (let a = 0; a < 3 && near <= far; a++) {
        const lo = cell[a] - 0.5 - origin[a], hi = cell[a] + 0.5 - origin[a];
        if (Math.abs(dir[a]) < 1e-9) { if (lo > 0 || hi < 0) far = -1; continue; }
        const t0 = Math.min(lo / dir[a], hi / dir[a]), t1 = Math.max(lo / dir[a], hi / dir[a]);
        if (t0 > near) { near = t0; normal = a * 2 + (dir[a] > 0 ? 1 : 0); }
        far = Math.min(far, t1);
      }
      if (near <= far && normal >= 0 && (!best || near < best.t)) best = { part, cell, normal, t: near };
    }
    return best;
  }

  // Every pair of touching faces that actually connects.
  *links() {
    for (const a of this.parts) for (const cell of cellsOf(a)) for (let d = 0; d < 6; d += 2) {
      const next = plus(cell, DIRS[d]), b = this.at(next);
      if (!b || b === a) continue;
      const fa = faceKind(a, cell, d), fb = faceKind(b, next, d + 1), kind = linkKind(fa, fb);
      if (kind) yield { kind, a, b, axis: axisOf(d), at: plus(cell, DIRS[d], 0.5), driver: fa === 'output' ? a : fb === 'output' ? b : null };
    }
  }
  // Pairs of gears whose teeth meet: same plane, centres exactly one pair of radii apart.
  *meshes() {
    for (const a of this.parts) {
      const ra = PARTS[a.type].radius;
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
      joints.push({ kind: l.driver ? l.driver.type : 'bearing', from: ga, to: gb, axis: l.axis, at: l.at, driver: l.driver });
    }
    const busy = new Set(joints.map((j) => j.driver));
    const idle = this.parts.filter((p) => OUTPUTS.includes(p.type) && !busy.has(p) && !jammed.has(p));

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
