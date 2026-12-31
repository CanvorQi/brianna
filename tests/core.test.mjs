import test from 'node:test';
import assert from 'node:assert/strict';
import { Machine, sampleCar, CELL } from '../js/machine.js';
import { Simulation, loadPhysics, STEP } from '../js/sim.js';
import { sceneryFor, PAD_SIZES } from '../js/stage.js';

await loadPhysics();
const run = (sim, seconds, input = {}) => { for (let t = 0; t < seconds; t += STEP) sim.update(STEP, input); };
const car = () => new Simulation(new Machine(sampleCar()));
const heading = (sim) => { const f = sim.forward(sim.main); return Math.atan2(f[0], f[2]) * 180 / Math.PI; };
const upright = (sim) => { const q = sim.main.quat; return 1 - 2 * (q[0] ** 2 + q[2] ** 2); };

test('sample car is a chassis plus four driven wheels', () => {
  const m = new Machine(sampleCar()), a = m.analyse();
  assert.equal(m.parts.length, sampleCar().length);
  assert.equal(a.groups.length, 5);
  assert.equal(a.joints.filter((j) => j.kind === 'motor').length, 4);
  assert.equal(a.joints.length, 4);
});

test('car rests still without input', () => {
  const sim = car(); run(sim, 3);
  const [x, y, z] = sim.main.pos, o = sim.main.origin;
  assert.ok(Math.hypot(x - o[0], z - o[2]) < 0.05, `drifted to ${x}, ${z}`);
  assert.ok(Math.abs(y - o[1]) < 0.1);
});

test('drives forward and backward in a straight line', () => {
  for (const drive of [1, -1]) {
    const sim = car(); run(sim, 3, { drive });
    const d = sim.main.pos.map((v, i) => v - sim.main.origin[i]);
    console.log('drive', drive, d.map((v) => v.toFixed(2)).join(' '), 'speed', Math.hypot(...sim.velocity(sim.main)).toFixed(2));
    assert.ok(d[2] * drive > 8); assert.ok(Math.abs(d[0]) < 0.5); assert.ok(upright(sim) > 0.95);
  }
});

test('climbs the hump on the test field and lands upright', () => {
  const parts = sampleCar().map((p) => ({ ...p, cell: [p.cell[0] + 15, p.cell[1], p.cell[2] + 32] }));
  const sim = new Simulation(new Machine(parts), sceneryFor(PAD_SIZES.usual));
  let top = 0;
  for (let i = 0; i < 50; i++) { run(sim, 0.1, { drive: 1 }); top = Math.max(top, sim.main.pos[1]); }
  assert.ok(top > sim.main.origin[1] + 1, `only reached ${top}`);
  assert.ok(sim.main.pos[2] > 33); assert.ok(upright(sim) > 0.9);
});

test('steers right with positive steer, left with negative', () => {
  for (const steer of [1, -1]) {
    const sim = car(); run(sim, 0.7, { steer });
    console.log('steer', steer, heading(sim).toFixed(1));
    assert.ok(heading(sim) * steer > 15); assert.ok(upright(sim) > 0.95);
  }
});

test('wheels stay attached at full throttle and hard reversals', () => {
  const sim = car();
  for (let i = 0; i < 6; i++) run(sim, 1, { drive: i % 2 ? -1 : 1, steer: i % 3 - 1 });
  for (const b of sim.bodies) {
    const want = Math.hypot(...b.origin.map((v, i) => v - sim.main.origin[i])), got = Math.hypot(...b.pos.map((v, i) => v - sim.main.pos[i]));
    assert.ok(Math.abs(want - got) < 0.05, `joint stretched by ${want - got}`);
  }
});

test('axle joins a wheel to a motor and turns freely in a block', () => {
  const m = new Machine([
    { type: 'motor', cell: [0, 1, 0], dir: 0 }, { type: 'axle', cell: [1, 1, 0], dir: 0 }, { type: 'wheel', cell: [2, 1, 0], dir: 0 },
    { type: 'block', cell: [3, 1, 0], dir: 0 }]);
  const a = m.analyse();
  assert.equal(a.groups.length, 3);
  assert.deepEqual(a.joints.map((j) => j.kind).sort(), ['bearing', 'motor']);
});

test('a shaft held at both ends of one frame is a single hinge', () => {
  const m = new Machine([
    { type: 'beam', cell: [0, 0, 0], dir: 0 }, { type: 'block', cell: [0, 1, 0], dir: 0 }, { type: 'axle', cell: [1, 1, 0], dir: 0 }, { type: 'block', cell: [2, 1, 0], dir: 0 }]);
  assert.equal(m.analyse().joints.length, 1);
});

test('reports jammed and unconnected motors', () => {
  const jam = new Machine([{ type: 'motor', cell: [0, 1, 0], dir: 0 }, { type: 'block', cell: [1, 1, 0], dir: 0 }, { type: 'block', cell: [0, 0, 0], dir: 0 }, { type: 'block', cell: [1, 0, 0], dir: 0 }]).analyse();
  assert.equal(jam.jammed.length, 1); assert.equal(jam.joints.length, 0);
  assert.equal(new Machine([{ type: 'motor', cell: [0, 0, 0], dir: 0 }]).analyse().idle.length, 1);
});

test('placing: overlap refused, low wheels lift the machine, saves round-trip', () => {
  const m = new Machine([{ type: 'block', cell: [0, 0, 0], dir: 0 }]);
  assert.equal(m.add({ type: 'block', cell: [0, 0, 0], dir: 0 }), null);
  const { part, ok } = m.propose('wheel', [1, 0, 0], 0);
  assert.ok(ok); assert.equal(part.dir, 0);
  m.add(part);
  assert.equal(m.liftAboveGround(), 1); assert.equal(m.lowest(), 0); assert.ok(m.at([0, 1, 0]));
  assert.equal(m.propose('wheel', [6, 0, 0], 2, 0, true).part.cell[1], 1);
  assert.equal(new Machine(Machine.parse(m.serialize())).serialize(), m.serialize());
  assert.equal(Machine.parse('nope'), null);
  assert.deepEqual(Machine.parse('[{"type":"toString","cell":[0,0,0],"dir":0},{"type":"block","cell":[0,0],"dir":0},null]'), []);
});

test('raycast returns the face that was hit', () => {
  const m = new Machine([{ type: 'block', cell: [0, 0, 0], dir: 0 }]);
  const hit = m.raycast([5, 0, 0], [-1, 0, 0]);
  assert.equal(hit.normal, 0); assert.equal(hit.t, 4.5);
  assert.equal(m.raycast([5, 2, 0], [-1, 0, 0]), null);
});

test('scenery stays off the build pad at every size', () => {
  for (let pad = PAD_SIZES.min; pad <= PAD_SIZES.max; pad++) {
    const edge = (pad + 0.5) * CELL, { humps, loose, fixed } = sceneryFor(pad);
    assert.ok(humps.every((h) => h.pos[2] - h.size[2] / 2 > edge + 2)); assert.ok(loose.every((l) => l.pos[2] - l.half[2] > edge + 2));
    assert.ok(fixed.every((f) => Math.hypot(f.pos[0], f.pos[2]) > edge * Math.SQRT2 + 5));
    assert.ok(fixed.every((f) => Math.hypot(f.pos[0] - humps[0].pos[0], f.pos[2] - humps[0].pos[2]) > 7));
  }
});
