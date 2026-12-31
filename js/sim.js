// Runs a machine in Rapier. Every rigid group becomes one body, however many parts it has.
import RAPIER from '../vendor/rapier.mjs';
import { CELL, DIRS, PARTS, WHEEL_RADIUS, AXLE_RADIUS, BALL_RADIUS, SPRING_TRAVEL, cellsOf, axisOf, isLego, basisOf } from './machine.js';
import { clamp, moveTowards, nlerp, lerp3, rotate, quatFromBasis, add, sub, scale, mad, dot, qmul, len, axisY, QID, RAD } from './math.js';

export const STEP = 1 / 120;
const GAP = 0.012;               // keeps neighbouring groups from scraping each other
const HOLD = 0.35;               // share of torque a motor uses to brake when no key is held
const RAMP = 5;                  // full throttle takes 1/RAMP seconds
const GEAR_INERTIA = 0.12;
const LEAD = 0.25;               // how far (rad or m) a servo or piston may aim ahead of where it is
const RETURN = 1.5;              // rad/s or m/s at most when springing back
const THROW = { speed: 24, mass: 3, most: 30 }; // balls thrown at loose blocks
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
  const gap = PARTS[part.type].loose ? 0.001 : GAP; // stacked blocks would visibly sink by a wider gap
  const half = [0, 1, 2].map(() => CELL / 2 - gap);
  if (length) half[axisOf(part.dir)] = length * CELL / 2 - gap;
  return RAPIER.ColliderDesc.cuboid(...half).setFriction(0.6);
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
export function centreOf(part) {
  if (isLego(part)) return cellToWorld(part.cell);
  const cells = cellsOf(part), sum = [0, 0, 0];
  for (const c of cells) for (let i = 0; i < 3; i++) sum[i] += c[i] / cells.length;
  return cellToWorld(sum);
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

export class Simulation {
  // scenery: {humps: [{pos, size}], fixed: [{pos, half}], loose: [{pos, half, mass}]}
  constructor(machine, scenery = { humps: [], fixed: [], loose: [] }) {
    this.world = new RAPIER.World(xyz([0, -9.81, 0]));
    this.world.timestep = STEP;
    // Loose blocks have no joints to hold together, and there may be hundreds of them.
    this.world.numSolverIterations = PARTS[machine.parts[0]?.type]?.loose ? 4 : 8;
    this.debt = 0;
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
    const byRoot = new Map();
    // Lego wheels are not whole cells high, so the machine starts with its lowest tyre on the ground.
    const lift = Math.max(0, ...machine.parts.filter((p) => isLego(p) && PARTS[p.type].radius && axisOf(p.dir) !== 1).map((p) => (PARTS[p.type].radius - p.cell[1] - 0.5) * CELL + 0.01));
    for (const { root, parts } of info.groups) {
      const origin = centreOf(root);
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...add(origin, [0, lift, 0])).setCanSleep(!!PARTS[root.type].loose).setAngularDamping(0.05));
      for (const part of parts) {
        if (isLego(part)) {
          for (const desc of legoColliders(part)) { const t = desc.translation; this.world.createCollider(desc.setTranslation(...add([t.x, t.y, t.z], sub(centreOf(part), origin))), body); }
          continue;
        }
        const desc = colliderFor(part).setTranslation(...sub(centreOf(part), origin));
        if (!PARTS[part.type].radius) desc.setMass(PARTS[part.type].mass);
        if (PARTS[part.type].symmetric || PARTS[part.type].tube) desc.setRotation(xyzw(AXIS_QUAT[axisOf(part.dir)]));
        this.world.createCollider(desc, body);
      }
      const mass = parts.reduce((m, p) => m + PARTS[p.type].mass, 0);
      const entry = this.track(body, origin, { parts, mass, lift });
      entry.p0 = entry.p1 = entry.pos = add(origin, [0, lift, 0]);
      this.bodies.push(entry); byRoot.set(root, entry);
    }
    for (const j of info.joints) {
      const a = byRoot.get(j.from), b = byRoot.get(j.to), at = cellToWorld(j.at), axis = [0, 0, 0];
      const part = j.driver, slides = j.kind === 'piston' || j.kind === 'spring';
      // Turning joints always use the positive axis, so opposite motors with equal settings drive the
      // same way. Sliding ones point outward, so growing is always positive.
      axis[j.axis] = slides ? DIRS[part.dir][j.axis] : 1;
      const data = RAPIER.JointData[slides ? 'prismatic' : 'revolute'](xyz(sub(at, a.origin)), xyz(sub(at, b.origin)), xyz(axis));
      const joint = this.world.createImpulseJoint(data, a.body, b.body, true);
      joint.setContactsEnabled(false);
      this.pairs.push([a, b]);
      if (!part) continue;
      joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
      if (slides) {
        joint.setLimits(...(j.kind === 'spring' ? SPRING_TRAVEL : [0, part.reach * CELL]));
        this.slides.set(part, { a, b, axis, value: 0 });
      }
      if (j.kind === 'spring') joint.configureMotorPosition(0, part.stiffness, part.damping ?? part.stiffness * 0.04);
      else this.drives.push({ kind: j.kind, part, joint, a, b, axis, power: 0, target: 0, turned: 0, hold: 0 });
    }
    this.gears = info.gears.map((g) => {
      const axis = [0, 0, 0]; axis[g.axis] = 1;
      return { a: byRoot.get(g.a), b: byRoot.get(g.b), frame: byRoot.get(g.frame), ra: g.ra, rb: g.rb, axis, i: g.axis, angleA: 0, angleB: 0 };
    });
    // The camera follows the largest rigid group: normally the chassis.
    this.main = this.bodies.reduce((m, b) => (!m || b.parts.length > m.parts.length ? b : m), null);
  }

  track(body, origin, extra) { return { body, origin, p0: origin, p1: origin, q0: QID, q1: QID, pos: origin, quat: QID, ...extra }; }

  step(input) {
    for (const d of this.drives) this.drive(d, throttle(d.part, input));
    this.world.step();
    if (this.gears.length) this.turnGears();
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
  throwBall(from, dir, color = 0) {
    const hit = this.world.castRay(new RAPIER.Ray(xyz(from), xyz(dir)), 80, true), time = (hit?.timeOfImpact ?? 20) / THROW.speed;
    const part = { type: 'ball', cell: [0, 0, 0], dir: 0, color }, velocity = mad(scale(dir, THROW.speed), [0, 1, 0], 9.81 * time / 2);
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...from).setLinvel(...velocity).setCcdEnabled(true).setAngularDamping(0.4));
    this.world.createCollider(colliderFor(part).setMass(THROW.mass), body);
    const ball = this.track(body, centreOf(part), { parts: [part], mass: THROW.mass });
    ball.p0 = ball.p1 = ball.pos = from;
    this.bodies.push(ball); this.balls.push(ball);
    if (this.balls.length > THROW.most) {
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

  velocity(entry) { const v = entry.body.linvel(); return [v.x, v.y, v.z]; }
  forward(entry) { return rotate(entry.quat, [0, 0, 1]); }
  dispose() { this.world.free(); }
}
