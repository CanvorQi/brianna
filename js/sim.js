// Runs a machine in Rapier. Every rigid group becomes one body, however many parts it has.
import RAPIER from '../vendor/rapier.mjs';
import { Machine, CELL, DIRS, PARTS, MATERIALS, WHEEL_RADIUS, AXLE_RADIUS, BALL_RADIUS, SPRING_TRAVEL, cellsOf, axisOf, isLego, basisOf } from './machine.js';
import { clamp, moveTowards, nlerp, lerp3, rotate, quatFromBasis, add, sub, scale, mad, dot, cross, qmul, len, norm, axisY, QID, RAD } from './math.js';

export const STEP = 1 / 120;
const GAP = 0.012;               // keeps neighbouring groups from scraping each other
const HOLD = 0.35;               // share of torque a motor uses to brake when no key is held
const RAMP = 5;                  // full throttle takes 1/RAMP seconds
const GEAR_INERTIA = 0.12;
const LEAD = 0.25;               // how far (rad or m) a servo or piston may aim ahead of where it is
const RETURN = 1.5;              // rad/s or m/s at most when springing back
const MOST_BALLS = 30, KNOCK = 0.7;   // KNOCK: a sudden change of speed (m/s) that can be heard
// Breakable machines: a contact pushing harder than BREAK m/s² times the machine's mass knocks parts off.
// The harder, the more: everything within SPREAD metres per unit of overload, at most REACH.
const BREAK = 70, SPREAD = 0.3, REACH = 1.5, SETTLE = 0.12; // SETTLE: seconds a new piece cannot break again
const AUTO = { drive: 1 };       // what a machine driving by itself holds down
// Balls to throw at loose blocks. Colours are positions in COLORS; without one it varies.
export const BALLS = {
  normal: { name: 'Normal', radius: BALL_RADIUS, mass: 3, speed: 24, bounce: 0.35 },
  small: { name: 'Küçük', radius: 0.14, mass: 0.8, speed: 32, bounce: 0.35, color: 2 },
  heavy: { name: 'Gülle', radius: 0.42, mass: 25, speed: 20, bounce: 0.05, color: 7 },
  bouncy: { name: 'Zıplayan', radius: 0.3, mass: 1.5, speed: 24, bounce: 0.92, color: 0 },
};
const h = Math.SQRT1_2;
// Rapier cylinders point along Y; turn them onto the part's axis.
export const AXIS_QUAT = [[0, 0, -h, h], QID, [h, 0, 0, h]];

const xyz = (v) => ({ x: v[0], y: v[1], z: v[2] });
const xyzw = (q) => ({ x: q[0], y: q[1], z: q[2], w: q[3] });
export const cellToWorld = (c) => [c[0] * CELL, (c[1] + 0.5) * CELL, c[2] * CELL];

export const loadPhysics = () => RAPIER.init();

export function throttle(motor, input) {
  const { drive = 0, steer = 0, keys = 0, rf = 0, tg = 0 } = input;
  const v = { left: drive + steer, right: drive - steer, drive, steer, keys, rf, tg, always: 1 }[motor.control] ?? 0;
  return clamp(v, -1, 1) * (motor.reverse ? -1 : 1);
}

function colliderFor(part) {
  if (part.type === 'wheel') return RAPIER.ColliderDesc.roundCylinder(CELL / 2 - GAP - 0.04, WHEEL_RADIUS - 0.04, 0.04).setFriction(1.1);
  if (part.type === 'axle') return RAPIER.ColliderDesc.cylinder(CELL / 2 - GAP, AXLE_RADIUS).setFriction(0.5);
  const { radius, length, tube } = PARTS[part.type];
  if (tube) return RAPIER.ColliderDesc.cylinder((length ?? 1) * CELL / 2 - GAP, CELL / 2 - GAP * 2).setFriction(0.6);
  if (radius) {
    // The solver sees motors and tooth contact in turn; a little flywheel inertia lets full torque through.
    const mass = PARTS[part.type].mass, r = radius * CELL, across = mass * r * r / 4 + 0.02;
    return RAPIER.ColliderDesc.cylinder(CELL / 2 - GAP, r - GAP * 1.5).setFriction(0.4)
      .setMassProperties(mass, xyz([0, 0, 0]), xyz([across, Math.max(GEAR_INERTIA, mass * r * r / 2), across]), xyzw(QID));
  }
  if (part.type === 'ball') return RAPIER.ColliderDesc.ball(BALL_RADIUS).setFriction(0.7).setRestitution(0.35);
  const half = [0, 1, 2].map(() => CELL / 2 - GAP);
  if (length) half[axisOf(part.dir)] = length * CELL / 2 - GAP;
  return RAPIER.ColliderDesc.cuboid(...half).setFriction(0.6);
}
// Local +Y is up and +Z the way the part faces.
export const yawQuat = (part) => axisY([90, -90, 0, 0, 0, 180][part.dir]);
// The underside of an arch, in cells from its centre: [along, up].
export const ARCH = Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (1 - i / 8); return [Math.cos(a), Math.sin(a) * 0.6]; });
// Plain blocks: a wider gap would make a tall stack visibly sink.
function looseColliders(part) {
  const { length, yaw } = PARTS[part.type], { density, friction, bounce } = MATERIALS[part.material ?? 'wood'], gap = 0.001, c = CELL / 2 - gap;
  // A solid one cell wide with the given outline of [along, up] corners.
  const prism = (outline) => RAPIER.ColliderDesc.convexHull(new Float32Array(outline.flatMap(([z, y]) => [-c, c].flatMap((x) => [x, y * CELL - Math.sign(y) * gap, z * CELL - Math.sign(z) * gap]))));
  let shapes;
  if (part.type === 'cylinder') shapes = [RAPIER.ColliderDesc.cylinder(CELL - gap, c).setRotation(xyzw(AXIS_QUAT[axisOf(part.dir)]))];
  else if (part.type === 'domino') shapes = [RAPIER.ColliderDesc.cuboid(CELL * 0.45, CELL - gap, CELL * 0.125)];
  else if (part.type === 'ramp') shapes = [prism([[-1, -0.5], [-1, 0.5], [1, -0.5]])];
  else if (part.type === 'roof') shapes = [prism([[-1, -0.5], [0, 0.5], [1, -0.5]])];
  else if (part.type === 'arch') shapes = [...[-1, 1].map((s) => prism([[s, -1], [s * 2, -1], [s * 2, 1], [s, 1]])), ...ARCH.slice(1).map((p, i) => prism([ARCH[i], p, [p[0], 1], [ARCH[i][0], 1]]))];
  else { const half = [c, c, c]; half[axisOf(part.dir)] = (length ?? 1) * CELL / 2 - gap; shapes = [RAPIER.ColliderDesc.cuboid(...half)]; }
  for (const s of shapes) {
    if (yaw) s.setRotation(xyzw(yawQuat(part)));
    s.setDensity(density / CELL ** 3).setFriction(friction).setRestitution(bounce);
    // Ice slips on anything, rubber grips and bounces off anything.
    if (part.material === 'ice') s.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
    if (part.material === 'rubber') s.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max);
  }
  return shapes;
}
export const legoQuat = (part) => quatFromBasis(...basisOf(part));
// The simple shapes a Lego part is made of, each with its place relative to the part's own cell.
function legoColliders(part) {
  const { solids, mass, radius } = PARTS[part.type], quat = legoQuat(part), size = (s) => (s.radius ? s.radius ** 2 * s.half : s.half[0] * s.half[1] * s.half[2]);
  const total = solids.reduce((sum, s) => sum + size(s), 0);
  return solids.map((s) => {
    const m = mass * size(s) / total, desc = s.radius
      ? RAPIER.ColliderDesc.cylinder(s.half * CELL - GAP, s.radius * CELL - GAP * 1.5)
      : RAPIER.ColliderDesc.cuboid(...s.half.map((v) => v * CELL - GAP));
    if (radius) {
      const r = radius * CELL, across = m * r * r / 4 + 0.02;
      desc.setMassProperties(m, xyz([0, 0, 0]), xyz([across, Math.max(GEAR_INERTIA, m * r * r / 2), across]), xyzw(QID));
    } else desc.setMass(m);
    return desc.setFriction(radius && !PARTS[part.type].teeth ? 1.1 : 0.5).setRotation(xyzw(quat)).setTranslation(...rotate(quat, scale(s.centre, CELL)));
  });
}
// Colliders of one part, placed relative to the body's origin.
function collidersOf(part, origin) {
  if (isLego(part)) return legoColliders(part).map((desc) => { const t = desc.translation; return desc.setTranslation(...add([t.x, t.y, t.z], sub(centreOf(part), origin))); });
  if (PARTS[part.type].loose) return looseColliders(part);
  const desc = colliderFor(part).setTranslation(...sub(centreOf(part), origin));
  if (!PARTS[part.type].radius) desc.setMass(PARTS[part.type].mass);
  if (PARTS[part.type].symmetric || PARTS[part.type].tube) desc.setRotation(xyzw(AXIS_QUAT[axisOf(part.dir)]));
  return [desc];
}
export function centreOf(part) {
  if (isLego(part)) return cellToWorld(part.cell);
  const cells = cellsOf(part);
  return cellToWorld([0, 1, 2].map((i) => (Math.min(...cells.map((c) => c[i])) + Math.max(...cells.map((c) => c[i]))) / 2));
}

const quatOf = (body) => { const q = body.rotation(); return [q.x, q.y, q.z, q.w]; };
// Rotation of `b` relative to `a` about their shared axis, in -PI..PI.
function twist(a, b, axis) {
  const [x, y, z, w] = quatOf(a), q = qmul([-x, -y, -z, w], quatOf(b));
  return wrap(2 * Math.atan2(dot(q, axis), q[3]));
}
const wrap = (v) => v - Math.PI * 2 * Math.round(v / (Math.PI * 2));
const follow = (total, angle) => total + wrap(angle - total); // counts whole turns
// How far `b` has slid out of `a`.
const slideOf = ({ a, b, axis }) => dot(rotate([-a.quat[0], -a.quat[1], -a.quat[2], a.quat[3]], sub(b.pos, a.pos)), axis) - dot(sub(b.origin, a.origin), axis);

const biggest = (entries) => entries.reduce((m, b) => (!m || b.parts.length > m.parts.length ? b : m), null);
// Radius a body rolls on, if it is a wheel.
function rollOf(entry) {
  for (const p of entry.parts) {
    if (p.type === 'wheel') return WHEEL_RADIUS;
    if (isLego(p) && PARTS[p.type].radius && !PARTS[p.type].teeth) return PARTS[p.type].radius * CELL;
  }
  return 0;
}
// Which way the machine goes at full throttle, found by a short trial run on its own.
function headingOf(parts) {
  const trial = new Simulation(new Machine(parts)), from = trial.main.pos;
  for (let t = 0; t < 0.5; t += STEP) trial.update(STEP, AUTO);
  const moved = sub(trial.main.pos, from); moved[1] = 0;
  trial.dispose();
  return len(moved) > 0.05 ? norm(moved) : null;
}

export class Simulation {
  // scenery: {humps: [{pos, size}], fixed: [{pos, half}], loose: [{pos, half, mass}]}
  // breakable: hard knocks tear parts and joints off. auto: parts whose machines drive by themselves, at full
  // throttle, or with launch (m/s) set off rolling at that speed with free wheels.
  constructor(machine, scenery = { humps: [], fixed: [], loose: [] }, { breakable = false, auto = [], launch = 0 } = {}) {
    this.world = new RAPIER.World(xyz([0, -9.81, 0]));
    this.world.timestep = STEP;
    // Loose blocks have no joints to hold together, and there may be hundreds of them.
    this.world.numSolverIterations = PARTS[machine.parts[0]?.type]?.loose ? 4 : 8;
    this.debt = 0;
    this.loud = !!PARTS[machine.parts[0]?.type]?.loose; this.impacts = []; // {strength, pos, material}, for whoever plays the sounds
    this.bodies = []; this.balls = []; this.pairs = []; this.drives = []; this.gears = []; this.slides = new Map();

    const ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(400, 1, 400).setTranslation(0, -1, 0).setFriction(1), ground);
    for (const f of scenery.fixed) {
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(...f.half).setTranslation(...f.pos).setFriction(1), ground);
    }
    for (const { pos, size: [w, top, l] } of scenery.humps) {
      const points = new Float32Array([-1, 1].flatMap((s) => [s * w / 2, 0, -l / 2, s * w / 2, top, 0, s * w / 2, 0, l / 2]));
      this.world.createCollider(RAPIER.ColliderDesc.convexHull(points).setTranslation(...pos).setFriction(1), ground);
    }
    this.loose = scenery.loose.map((l) => {
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...l.pos));
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(...l.half).setMass(l.mass).setFriction(0.6), body);
      return this.track(body, l.pos, { item: l });
    });

    const info = machine.analyse();
    this.jammed = info.jammed; this.idle = info.idle; this.looseGears = info.looseGears;
    const byRoot = new Map(), strength = new Map(), chosen = new Set(auto);
    // Groups joined together are one machine: it drives as one, and only its whole mass says how hard a knock was.
    const joined = new Map(info.groups.map(({ root }) => [root, [root]])), partsOf = new Map(info.groups.map(({ root, parts }) => [root, parts]));
    for (const j of info.joints) {
      const a = joined.get(j.from), b = joined.get(j.to);
      if (a !== b) for (const r of b) { a.push(r); joined.set(r, a); }
    }
    this.machines = [...new Set(joined.values())].map((roots) => {
      const parts = roots.flatMap((r) => partsOf.get(r));
      return { roots, parts, auto: parts.some((p) => chosen.has(p)) };
    });
    const machineOf = new Map(this.machines.flatMap((m) => m.roots.map((r) => [r, m])));
    if (breakable) {
      this.events = new RAPIER.EventQueue(true); this.time = 0; this.struck = new Map(); this.bonds = new Map(); this.links = [];
      this.damage = 0; this.crashes = []; // crashes: {pos, overload, points}, for whoever shows them
      const groupOf = new Map();
      for (const { root, parts } of info.groups) for (const p of parts) groupOf.set(p, root);
      for (const p of machine.parts) this.bonds.set(p, []);
      for (const { a, b } of machine.links()) if (groupOf.get(a) === groupOf.get(b)) { this.bonds.get(a).push(b); this.bonds.get(b).push(a); }
      for (const m of this.machines) for (const r of m.roots) strength.set(r, m.parts.reduce((sum, p) => sum + PARTS[p.type].mass, 0) * BREAK);
    }
    // Lego wheels are not whole cells high, so the machine starts with its lowest tyre on the ground.
    const lift = Math.max(0, ...machine.parts.filter((p) => isLego(p) && PARTS[p.type].radius && axisOf(p.dir) !== 1).map((p) => (PARTS[p.type].radius - p.cell[1] - 0.5) * CELL + 0.01));
    for (const { root, parts } of info.groups) {
      const origin = centreOf(root), at = add(origin, [0, lift, 0]);
      byRoot.set(root, this.addBody(parts, origin, RAPIER.RigidBodyDesc.dynamic().setTranslation(...at).setCanSleep(!!PARTS[root.type].loose).setAngularDamping(0.05), { lift, strength: strength.get(root), machine: machineOf.get(root) }));
    }
    for (const j of info.joints) {
      const a = byRoot.get(j.from), b = byRoot.get(j.to), axis = [0, 0, 0];
      const part = j.driver, slides = j.kind === 'piston' || j.kind === 'spring';
      // Turning joints always use the positive axis, so opposite motors with equal settings drive the
      // same way. Sliding ones point outward, so growing is always positive.
      axis[j.axis] = slides ? DIRS[part.dir][j.axis] : 1;
      const link = { kind: j.kind, part, a, b, at: cellToWorld(j.at), axis, slides };
      this.join(link);
      this.pairs.push(link.pair = [a, b]);
      this.links?.push(link);
      if (slides) this.slides.set(part, { a, b, axis, value: 0 });
      if (part && j.kind !== 'spring') this.drives.push(link.drive = { kind: j.kind, part, joint: link.joint, a, b, axis, power: 0, target: 0, turned: 0, hold: 0, auto: a.machine.auto });
    }
    // Launched machines roll freely: their motors would only brake them down to motor speed.
    for (const m of launch ? this.machines.filter((m) => m.auto) : []) {
      const heading = headingOf(m.parts);
      if (!heading) continue;
      const v = scale(heading, launch);
      for (const e of this.bodies) if (e.machine === m) {
        const r = rollOf(e);
        e.body.setLinvel(xyz(v), true);
        if (r) e.body.setAngvel(xyz(scale(cross([0, 1, 0], v), 1 / r)), true);
      }
      for (const d of this.drives) if (d.a.machine === m && d.kind === 'motor') { d.coast = true; d.joint.setMotorMaxForce(0); }
    }
    this.gears = info.gears.map((g) => {
      const axis = [0, 0, 0]; axis[g.axis] = 1;
      return { a: byRoot.get(g.a), b: byRoot.get(g.b), frame: byRoot.get(g.frame), ra: g.ra, rb: g.rb, axis, i: g.axis, angleA: 0, angleB: 0 };
    });
    // The camera follows the largest rigid group: normally the chassis. Of a machine the player drives, if
    // others drive themselves; when all do, it watches them all.
    const steered = new Set(this.drives.filter((d) => !d.auto).map((d) => d.a.machine)), driven = this.bodies.filter((b) => steered.has(b.machine));
    this.watching = this.machines.some((m) => m.auto) && !driven.length;
    this.main = biggest(this.machines.some((m) => m.auto) && driven.length ? driven : this.bodies);
  }

  track(body, origin, extra) { return { body, origin, p0: origin, p1: origin, q0: QID, q1: QID, pos: origin, quat: QID, ...extra }; }

  // A rigid group as one body. Its colliders sit where they were built, relative to origin.
  addBody(parts, origin, desc, extra) {
    const body = this.world.createRigidBody(desc), t = body.translation(), r = body.rotation();
    const mass = parts.reduce((m, p) => m + PARTS[p.type].mass * MATERIALS[p.material ?? 'wood'].density, 0);
    const entry = this.track(body, origin, { parts, mass, ...extra });
    for (const part of parts) for (const c of collidersOf(part, origin)) {
      if (this.events) c.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(entry.strength);
      const collider = this.world.createCollider(c, body);
      this.struck?.set(collider.handle, { entry, part });
    }
    entry.p0 = entry.p1 = entry.pos = [t.x, t.y, t.z]; entry.q0 = entry.q1 = entry.quat = [r.x, r.y, r.z, r.w];
    this.bodies.push(entry);
    return entry;
  }

  // Creates the physics joint of a link between two bodies, or again after one of them broke apart.
  join(link) {
    const { kind, part, a, b, at, axis, slides } = link;
    const data = RAPIER.JointData[slides ? 'prismatic' : 'revolute'](xyz(sub(at, a.origin)), xyz(sub(at, b.origin)), xyz(axis));
    const joint = link.joint = this.world.createImpulseJoint(data, a.body, b.body, true);
    joint.setContactsEnabled(false);
    if (!part) return;
    joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
    if (slides) joint.setLimits(...(kind === 'spring' ? SPRING_TRAVEL : [0, part.reach * CELL]));
    if (kind === 'spring') joint.configureMotorPosition(0, part.stiffness, part.damping ?? part.stiffness * 0.04);
  }

  step(input) {
    for (const d of this.drives) if (!d.coast) this.drive(d, throttle(d.part, d.auto ? AUTO : input));
    this.world.step(this.events);
    if (this.events) this.crunch();
    if (this.gears.length) this.turnGears();
    if (this.loud) this.listen();
  }

  // The hardest knock each body took in the last step, each breaking it once.
  crunch() {
    this.time += STEP;
    const hits = new Map();
    this.events.drainContactForceEvents((e) => {
      const force = e.totalForceMagnitude();
      for (const handle of [e.collider1(), e.collider2()]) {
        const hit = this.struck.get(handle);
        if (!hit || this.time < hit.entry.calm) continue;
        const overload = force / hit.entry.strength;
        if (overload > 1 && !(hits.get(hit.entry)?.overload >= overload)) hits.set(hit.entry, { part: hit.part, overload });
      }
    });
    for (const [entry, { part, overload }] of hits) this.shatter(entry, part, overload);
  }

  // Knocks off the struck part and everything near it, tears nearby joints and lets the rest fall apart
  // into whatever still holds together. Every piece keeps the old body's frame, so joints stay put.
  shatter(entry, struck, overload) {
    const reach = Math.min(REACH, (overload - 1) * SPREAD), centre = centreOf(struck), near = (at) => len(sub(at, centre)) <= reach;
    const pos = add(entry.p1, rotate(entry.q1, sub(centre, entry.origin)));
    const torn = new Set(this.links.filter((l) => (l.a === entry || l.b === entry) && near(l.at)));
    const off = entry.parts.length > 1 ? entry.parts.filter((p) => p === struck || near(centreOf(p))) : [];
    for (const l of torn) this.world.removeImpulseJoint(l.joint, true);
    this.links = this.links.filter((l) => !torn.has(l));
    this.pairs = this.pairs.filter((p) => [...torn].every((l) => l.pair !== p));
    this.drives = this.drives.filter((d) => [...torn].every((l) => l.drive !== d));
    for (const l of torn) if (l.slides) this.slides.delete(l.part);
    if (!off.length) { if (torn.size) { entry.calm = this.time + SETTLE; this.hurt(pos, overload, 0, torn.size); } return; }

    // What is left falls into pieces that still hold together; each knocked-off part flies alone.
    const rest = new Set(entry.parts.filter((p) => !off.includes(p))), pieces = off.map((p) => [p]);
    for (const p of rest) {
      const piece = [p]; rest.delete(p);
      for (const q of piece) for (const n of this.bonds.get(q)) if (rest.delete(n)) piece.push(n);
      pieces.push(piece);
    }
    const old = entry.body, t = old.translation(), r = old.rotation(), w = old.angvel();
    for (const c of Array.from({ length: old.numColliders() }, (_, i) => old.collider(i))) this.struck.delete(c.handle);
    const made = pieces.map((parts) => {
      const e = this.addBody(parts, entry.origin, RAPIER.RigidBodyDesc.dynamic().setTranslation(t.x, t.y, t.z).setRotation(r).setAngularDamping(0.05).setCanSleep(false),
        { lift: entry.lift, strength: entry.strength, calm: this.time + SETTLE, machine: entry.machine });
      e.body.recomputeMassPropertiesFromColliders();
      e.body.setLinvel(old.velocityAtPoint(e.body.worldCom()), true); e.body.setAngvel(w, true);
      Object.assign(e, { p0: entry.p0, q0: entry.q0 });
      return e;
    });
    // Each remaining joint moves to the piece holding the part nearest to it.
    const holder = (at) => { let best = null, gap = Infinity; for (const e of made) for (const p of e.parts) { const d = len(sub(centreOf(p), at)); if (d < gap) { gap = d; best = e; } } return best; };
    this.world.removeRigidBody(old);
    this.bodies.splice(this.bodies.indexOf(entry), 1);
    for (const l of this.links) {
      if (l.a !== entry && l.b !== entry) continue;
      if (l.a === entry) l.a = holder(l.at); else l.b = holder(l.at);
      this.join(l);
      l.pair[0] = l.a; l.pair[1] = l.b;
      if (l.drive) Object.assign(l.drive, { joint: l.joint, a: l.a, b: l.b });
      if (l.slides) Object.assign(this.slides.get(l.part), { a: l.a, b: l.b });
    }
    this.gears = this.gears.filter((g) => g.a !== entry && g.b !== entry && g.frame !== entry);
    if (this.main === entry) this.main = made.reduce((m, e) => (e.parts.length > m.parts.length ? e : m));
    this.broken = (this.broken ?? 0) + off.length;
    this.hurt(pos, overload, off.length, torn.size);
  }

  // Scores what broke, the harder the knock the more, and notes where it happened.
  hurt(pos, overload, parts, joints) {
    const points = Math.round((parts * 100 + joints * 50) * Math.min(overload, 5));
    this.damage += points;
    if (this.crashes.length < 50) this.crashes.push({ pos, overload, points });
    if (this.impacts.length < 200) this.impacts.push({ strength: 2 + overload * 2, pos, material: 'stone' });
  }

  // Notes every body whose speed changed at once: it hit something.
  listen() {
    for (const b of this.bodies) {
      if (b.body.isSleeping()) { b.speed = null; continue; }
      const { x, y, z } = b.body.linvel(), was = b.speed ?? [x, y, z], jump = Math.hypot(x - was[0], y - was[1] + 9.81 * STEP, z - was[2]);
      b.speed = [x, y, z];
      if (jump > KNOCK && this.impacts.length < 200) this.impacts.push({ strength: jump * Math.sqrt(b.mass), pos: b.p1, material: b.parts[0].material ?? 'wood' });
    }
  }

  drive(d, wanted) {
    const { part, joint } = d;
    if (d.kind === 'motor') {
      d.power = moveTowards(d.power, wanted, RAMP * STEP);
      const working = Math.abs(d.power) > 0.01;
      joint.setMotorMaxForce(part.torque * (working ? 1 : HOLD));
      const before = d.turned;
      d.turned = follow(before, twist(d.a.body, d.b.body, d.axis));
      let speed = d.power * part.speed;
      // At rest a motor remembers its angle, otherwise a loaded arm would slowly creep down.
      if (working || Math.abs(d.turned - before) > STEP) d.hold = d.turned;
      else {
        d.hold = clamp(d.hold, d.turned - 0.2, d.turned + 0.2); // overloaded: slip
        speed = (d.hold - d.turned) * 15;
      }
      joint.configureMotorVelocity(speed, part.torque * 0.8);
      return;
    }
    // Servos and pistons chase a moving target, then hold it.
    const piston = d.kind === 'piston', hi = piston ? part.reach * CELL : part.angle * RAD, lo = piston ? 0 : -hi;
    const now = piston ? slideOf(d) : (d.turned = follow(d.turned, twist(d.a.body, d.b.body, d.axis)));
    const goal = part.center ? Math.max(lo, wanted * hi) : wanted ? (wanted > 0 ? hi : lo) : d.target;
    if (goal !== d.target) {
      // Returning by itself is unhurried: a heavy arm flung back would tip the machine over.
      const speed = !part.center ? part.speed * Math.abs(wanted) : wanted ? part.speed : Math.min(part.speed, RETURN);
      const next = moveTowards(d.target, goal, speed * STEP);
      // A stalled drive must not wind up and then snap free.
      d.target = clamp(next, Math.max(lo, now - LEAD), Math.min(hi, now + LEAD));
    }
    const strength = piston ? part.force : part.torque;
    joint.setMotorMaxForce(strength);
    joint.configureMotorPosition(d.target, strength * 30, strength * (piston ? 3 : 1.5));
  }

  // Meshed gears: ra*angleA + rb*angleB must stay 0, measured against the body that carries both shafts.
  // Torques are shared as real teeth would, including the reaction on the carrier.
  turnGears() {
    const spin = new Map(), push = new Map();
    const load = (e) => { if (!spin.has(e)) { const w = e.body.angvel(); spin.set(e, [w.x, w.y, w.z]); push.set(e, [0, 0, 0]); } };
    for (const g of this.gears) {
      for (const e of [g.a, g.b, g.frame]) load(e);
      g.angleA = follow(g.angleA, twist(g.frame.body, g.a.body, g.axis));
      g.angleB = follow(g.angleB, twist(g.frame.body, g.b.body, g.axis));
      const q = g.frame.body.rotation();
      g.world = rotate([q.x, q.y, q.z, q.w], g.axis);
      g.inv = [g.a, g.b, g.frame].map((e) => {
        const m = e.body.effectiveWorldInvInertia(), [x, y, z] = g.world;
        return x * x * m.m11 + y * y * m.m22 + z * z * m.m33 + 2 * (x * y * m.m12 + x * z * m.m13 + y * z * m.m23);
      });
      g.bias = 0.2 / STEP * (g.ra * g.angleA + g.rb * g.angleB);
    }
    for (let n = 0; n < 12; n++) for (const g of this.gears) {
      const arms = [g.ra, g.rb, -(g.ra + g.rb)], bodies = [g.a, g.b, g.frame];
      let error = g.bias, give = 0;
      bodies.forEach((e, i) => { error += arms[i] * dot(spin.get(e), g.world); give += arms[i] ** 2 * g.inv[i]; });
      const impulse = -error / give;
      bodies.forEach((e, i) => {
        spin.set(e, mad(spin.get(e), g.world, impulse * arms[i] * g.inv[i]));
        push.set(e, mad(push.get(e), g.world, impulse * arms[i]));
      });
    }
    for (const [e, p] of push) e.body.applyTorqueImpulse(xyz(p), true);
  }

  update(dt, input) {
    this.debt = Math.min(this.debt + dt, 0.1);
    while (this.debt >= STEP) {
      this.debt -= STEP;
      this.step(input);
      for (const b of [...this.bodies, ...this.loose]) {
        const p = b.body.translation(), q = b.body.rotation();
        b.p0 = b.p1; b.q0 = b.q1; b.p1 = [p.x, p.y, p.z]; b.q1 = [q.x, q.y, q.z, q.w];
      }
    }
    const t = this.debt / STEP;
    for (const b of [...this.bodies, ...this.loose]) { b.pos = lerp3(b.p0, b.p1, t); b.quat = nlerp(b.q0, b.q1, t); }
    for (const s of this.slides.values()) s.value = slideOf(s);
  }

  // Throws a ball along a view ray, arcing just enough to land on what the ray points at.
  throwBall(from, dir, { kind = 'normal', power = 1, color = 0 } = {}) {
    const type = BALLS[kind], fast = type.speed * power;
    const hit = this.world.castRay(new RAPIER.Ray(xyz(from), xyz(dir)), 80, true), time = (hit?.timeOfImpact ?? 20) / fast;
    const part = { type: 'ball', cell: [0, 0, 0], dir: 0, color: type.color ?? color, ...(kind === 'bouncy' && { material: 'rubber' }), ...(kind === 'heavy' && { material: 'stone' }) }, velocity = mad(scale(dir, fast), [0, 1, 0], 9.81 * time / 2);
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...from).setLinvel(...velocity).setCcdEnabled(true).setAngularDamping(0.4));
    const shape = RAPIER.ColliderDesc.ball(type.radius).setMass(type.mass).setFriction(0.7).setRestitution(type.bounce);
    if (kind === 'bouncy') shape.setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max);
    this.world.createCollider(shape, body);
    const ball = this.track(body, centreOf(part), { parts: [part], mass: type.mass, size: type.radius / BALL_RADIUS });
    ball.p0 = ball.p1 = ball.pos = from;
    this.bodies.push(ball); this.balls.push(ball);
    if (this.balls.length > MOST_BALLS) {
      const old = this.balls.shift();
      this.bodies.splice(this.bodies.indexOf(old), 1); this.world.removeRigidBody(old.body);
    }
    return ball;
  }

  // Puts the main machine back on its wheels where it is, facing the same way, as it was built.
  recover() {
    if (!this.main) return;
    const { main } = this, [x, , z] = main.p1, moved = new Set([main]);
    for (const e of moved) for (const [a, b] of this.pairs) { if (a === e) moved.add(b); if (b === e) moved.add(a); }
    const nose = rotate(main.q1, [0, 0, 1]), turn = axisY(Math.atan2(nose[0], nose[2]) / RAD), handles = new Set([...moved].map((e) => e.body.handle));
    const blocked = () => {
      this.world.propagateModifiedBodyPositionsToColliders();
      return [...moved].some(({ body }) => Array.from({ length: body.numColliders() }, (_, i) => body.collider(i)).some((c) =>
        this.world.intersectionWithShape(c.translation(), c.rotation(), c.shape, undefined, undefined, undefined, undefined, (o) => !handles.has(o.parent()?.handle))));
    };
    // Higher and higher until nothing is in the way, such as the hump or a crate.
    for (let raise = 0.02; raise < 12; raise += 0.2) {
      for (const e of moved) {
        const off = rotate(turn, sub(e.origin, main.origin));
        e.p0 = e.p1 = e.pos = [x + off[0], e.origin[1] + e.lift + raise, z + off[2]];
        e.q0 = e.q1 = e.quat = turn;
        e.body.setTranslation(xyz(e.p1), true); e.body.setRotation(xyzw(turn), true);
        e.body.setLinvel(xyz([0, 0, 0]), true); e.body.setAngvel(xyz([0, 0, 0]), true);
      }
      if (!blocked()) break;
    }
    for (const d of this.drives) d.power = d.target = d.turned = d.hold = 0;
    for (const g of this.gears) g.angleA = g.angleB = 0;
  }

  // Where the camera looks: the main machine, or the middle of all machines driving themselves.
  focus() {
    if (!this.watching) return this.main.pos;
    const leads = this.machines.filter((m) => m.auto).map((m) => biggest(this.bodies.filter((b) => b.machine === m)));
    return scale(leads.reduce((sum, b) => add(sum, b.pos), [0, 0, 0]), 1 / leads.length);
  }

  velocity(entry) { const v = entry.body.linvel(); return [v.x, v.y, v.z]; }
  forward(entry) { return rotate(entry.quat, [0, 0, 1]); }
  dispose() { this.world.free(); }
}
