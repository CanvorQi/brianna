import test from 'node:test';
import assert from 'node:assert/strict';
import { Machine, CELL, modeOf } from '../js/machine.js';
import { Simulation, loadPhysics, STEP } from '../js/sim.js';
import { BLOCK_SAMPLES } from '../js/samples.js';

await loadPhysics();
const run = (sim, seconds) => { for (let t = 0; t < seconds; t += STEP) sim.update(STEP, {}); };
const at = (type, cell, dir = 0) => ({ type, cell, dir });
const moved = (b) => Math.hypot(...b.pos.map((v, i) => v - b.origin[i]));

test('touching blocks never connect', () => {
  const m = new Machine([at('cube', [0, 0, 0]), at('cube', [0, 1, 0]), at('longBlock', [1, 0, 0]), at('plank', [0, 2, 0])]), a = m.analyse();
  assert.equal(m.parts.length, 4); assert.equal(a.groups.length, 4); assert.equal(a.joints.length, 0);
  assert.equal(m.connected([m.parts[0]]).length, 1); assert.ok(m.parts.every((p) => modeOf(p) === 'blocks'));
});

test('sample structures fit and stand on their own', () => {
  for (const { name, parts } of BLOCK_SAMPLES) {
    const m = new Machine(parts()); assert.equal(m.parts.length, parts().length, name);
    const sim = new Simulation(m); run(sim, 6);
    const most = Math.max(...sim.bodies.map(moved)); console.log(name, 'moved', most.toFixed(3)); assert.ok(most < 0.06, `${name}: ${most}`);
  }
});

test('a block without support falls, one hanging over the edge tips off', () => {
  const sim = new Simulation(new Machine([at('cube', [0, 4, 0]), at('cube', [5, 0, 0]), at('plank', [5, 1, 0])])); run(sim, 2);
  assert.ok(sim.bodies[0].pos[1] < CELL * 0.6); const [, , plank] = sim.bodies;
  assert.ok(Math.abs(plank.quat[2]) > 0.05, `tilted by ${plank.quat}`);
});

test('a big wall stays standing and soon costs nothing', () => {
  const m = new Machine(Array.from({ length: 300 }, (_, i) => at('cube', [i % 30 - 15, Math.floor(i / 30), 0]))), sim = new Simulation(m);
  run(sim, 3);
  assert.ok(Math.max(...sim.bodies.map(moved)) < 0.1); assert.ok(sim.bodies.every((b) => b.body.isSleeping()));
});

test('a thrown ball hits what it was aimed at, near or far, and knocks it over', () => {
  for (const far of [4, 9, 20]) {
    const sim = new Simulation(new Machine([0, 1, 2, 3].map((y) => at('cube', [0, y, 0])))), top = sim.bodies[3]; run(sim, 0.5);
    const from = [0, 3, -far], to = top.pos.map((v, i) => v - from[i]), l = Math.hypot(...to), ball = sim.throwBall(from, to.map((v) => v / l));
    let near = 9; for (let i = 0; i < 300; i++) { sim.update(STEP, {}); near = Math.min(near, Math.hypot(...ball.pos.map((v, k) => v - top.pos[k]))); }
    assert.ok(near < 0.62, `${far} m: passed at ${near}`); assert.ok(top.pos[1] < 1 || moved(top) > 1, `${far} m: still standing`);
  }
});

test('thrown balls wreck the sample tower and never pile up without end', () => {
  const sim = new Simulation(new Machine(BLOCK_SAMPLES[0].parts())), blocks = [...sim.bodies];
  for (let i = 0; i < 40; i++) { sim.throwBall([(i % 5 - 2) / 4, 1.5, -8], [0, 0, 1], i % 6); run(sim, 0.1); }
  assert.equal(sim.balls.length, 30); assert.equal(sim.bodies.length, blocks.length + 30); assert.equal(sim.world.bodies.len(), blocks.length + 31);
  const fell = blocks.filter((b) => moved(b) > 0.5).length; console.log('displaced', fell, 'of', blocks.length); assert.ok(fell > blocks.length / 2);
});
