import test from 'node:test';
import assert from 'node:assert/strict';
import { Machine, CELL, mirrorParts } from '../js/machine.js';
import { Simulation, loadPhysics, STEP } from '../js/sim.js';
import { SAMPLES } from '../js/samples.js';
import { sceneryFor, PAD_SIZES } from '../js/stage.js';

await loadPhysics();
const run = (sim, seconds, input = {}) => { for (let t = 0; t < seconds; t += STEP) sim.update(STEP, input); };
const parts = () => SAMPLES.find((s) => s.name === 'Arazi arabası').parts();
const heading = (sim) => { const f = sim.forward(sim.main); return Math.atan2(f[0], f[2]) * 180 / Math.PI; };
const upright = (sim) => { const q = sim.main.quat; return 1 - 2 * (q[0] ** 2 + q[2] ** 2); };
const wheels = (sim) => sim.bodies.filter((b) => b.parts.some((p) => p.type === 'wheel'));

test('off-roader fits together without jammed or idle parts', () => {
  const m = new Machine(parts()), i = m.analyse();
  assert.equal(m.parts.length, parts().length); assert.equal(i.jammed.length + i.idle.length, 0);
  assert.equal(i.joints.filter((j) => j.kind === 'spring').length, 4); assert.equal(i.joints.filter((j) => j.kind === 'servo').length, 2);
  assert.equal(m.connected([m.parts[0]]).length, m.parts.length);
});

test('off-roader rests level and drives straight', () => {
  const sim = new Simulation(new Machine(parts())); run(sim, 2);
  const sag = [...sim.slides.values()].map((s) => s.value); console.log('sag', sag.map((v) => v.toFixed(3)).join(' '));
  assert.ok(sag.every((v) => v < 0 && v > -0.2)); assert.ok(upright(sim) > 0.998);
  const z = sim.main.pos[2]; run(sim, 3, { drive: 1 }); console.log('drove', (sim.main.pos[2] - z).toFixed(1), 'drift', (sim.main.pos[0] - sim.main.origin[0]).toFixed(2));
  assert.ok(sim.main.pos[2] - z > 8); assert.ok(Math.abs(sim.main.pos[0] - sim.main.origin[0]) < 0.5);
});

test('steering turns the car the right way, straightens on release and works mirrored', () => {
  for (const build of [parts, () => mirrorParts(new Machine(parts()).parts, 0)]) for (const steer of [1, -1]) {
    const sim = new Simulation(new Machine(build())); run(sim, 1, { drive: 1 }); run(sim, 1.5, { drive: 1, steer });
    const turned = heading(sim); console.log('steer', steer, turned.toFixed(0), 'upright', upright(sim).toFixed(3));
    assert.ok(turned * steer > 20); assert.ok(upright(sim) > 0.95);
    run(sim, 1.5); for (const d of sim.drives) if (d.kind === 'servo') assert.ok(Math.abs(d.turned) < 0.05, `left at ${d.turned}`);
  }
});

test('full lock at full speed does not tip the car over', () => {
  const sim = new Simulation(new Machine(parts())); let least = 1;
  run(sim, 3, { drive: 1 });
  for (let i = 0; i < 40; i++) { run(sim, 0.1, { drive: 1, steer: i < 20 ? 1 : -1 }); least = Math.min(least, upright(sim)); }
  console.log('least upright', least.toFixed(3)); assert.ok(least > 0.9);
});

test('suspension keeps the wheels down over a low bump', () => {
  // A long low ridge under the left wheels only.
  const highest = (rigid) => {
    const list = parts().map((p) => (rigid && p.type === 'shock' ? { ...p, stiffness: 12000, damping: 800 } : p));
    const sim = new Simulation(new Machine(list), { humps: [{ pos: [-2, 0, 6], size: [2, 0.35, 5] }], fixed: [], loose: [] });
    run(sim, 1); let gap = 0, over = false;
    for (let i = 0; i < 250; i++) {
      run(sim, 0.02, { drive: 0.4 });
      for (const w of wheels(sim)) if (w.origin[0] > 0) gap = Math.max(gap, w.pos[1] - w.origin[1]); // the side on flat ground
      over ||= sim.main.pos[2] > 10;
    }
    assert.ok(over); return gap;
  };
  const soft = highest(false), stiff = highest(true); console.log('lifted: soft', soft.toFixed(3), 'stiff', stiff.toFixed(3));
  assert.ok(soft < 0.1); assert.ok(soft < stiff / 3);
});

test('recover stands a flipped car up in place, facing the same way, ready to drive', () => {
  const sim = new Simulation(new Machine(parts())); run(sim, 1, { drive: 1, steer: 1 });
  const yaw = 0.7, q = { x: Math.sin(yaw / 2), y: 0, z: Math.cos(yaw / 2), w: 0 }; // heading set by hand, wheels up
  for (const b of sim.bodies) {
    const o = b.origin.map((v, i) => v - sim.main.origin[i]), dot = 2 * (q.x * o[0] + q.z * o[2]);
    b.body.setTranslation({ x: 5 + dot * q.x - o[0], y: 3 - o[1], z: 4 + dot * q.z - o[2] }, true); b.body.setRotation(q, true);
  }
  run(sim, 2); assert.ok(upright(sim) < -0.5, 'the car should lie on its roof'); const [x, , z] = sim.main.pos, was = heading(sim);
  sim.recover(); assert.ok(upright(sim) > 0.999); assert.ok(Math.hypot(sim.main.pos[0] - x, sim.main.pos[2] - z) < 0.01); assert.ok(Math.abs(heading(sim) - was) < 1);
  run(sim, 1); assert.ok(upright(sim) > 0.99); assert.ok(Math.hypot(sim.main.pos[0] - x, sim.main.pos[2] - z) < 0.2);
  run(sim, 2, { drive: 1 }); assert.ok(Math.hypot(sim.main.pos[0] - x, sim.main.pos[2] - z) > 4);
});

test('recover on top of the hump does not leave the car inside it', () => {
  const scenery = sceneryFor(PAD_SIZES.usual), [hump] = scenery.humps, sim = new Simulation(new Machine(parts()), scenery);
  for (const b of sim.bodies) b.body.setTranslation({ x: hump.pos[0] + b.origin[0], y: b.origin[1] + 1.6, z: hump.pos[2] + b.origin[2] }, true);
  run(sim, STEP * 2); sim.recover(); assert.ok(sim.main.pos[1] - sim.main.origin[1] > 0.5, 'should be raised above the hump');
  run(sim, 2); assert.ok(upright(sim) > 0.8); assert.ok(sim.main.pos[1] < 5);
});

test('recover leaves separate machines alone and brings geared arms back to rest', () => {
  const m = new Machine([...SAMPLES.find((s) => s.name === 'Vinç').parts(), { type: 'ball', cell: [9, 0, 0], dir: 0 }]), sim = new Simulation(m);
  run(sim, 1, { keys: 1, rf: 1 }); const ball = sim.bodies.find((b) => b.parts[0].type === 'ball'), before = [...ball.pos];
  sim.recover(); assert.deepEqual(ball.pos, before); run(sim, 1);
  assert.ok(upright(sim) > 0.99); assert.ok(sim.drives.every((d) => Math.abs(d.turned) < 0.15));
});

test('steering and shock hang down from a side, stand on the ground, and set sensible defaults', () => {
  const m = new Machine([{ type: 'block', cell: [0, 3, 0], dir: 0 }]);
  for (const type of ['steering', 'shock']) {
    assert.equal(m.propose(type, [1, 3, 0], 0).part.dir, 3); assert.equal(m.propose(type, [0, 2, 0], 3).part.dir, 3); assert.equal(m.propose(type, [5, 0, 0], 2, 0, true).part.dir, 2);
  }
  const s = m.add({ type: 'steering', cell: [1, 3, 0], dir: 3 }); assert.equal(s.control, 'steer'); assert.equal(s.center, true);
  assert.equal(m.add({ type: 'motor', cell: [1, 2, 0], dir: 0 }).control, 'drive');
  s.center = false; assert.equal(Machine.parse(m.serialize())[1].center, false);
});
