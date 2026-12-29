import test from 'node:test';
import assert from 'node:assert/strict';
import { Machine, CELL, mirrorParts, SETTINGS } from '../js/machine.js';
import { Simulation, loadPhysics, STEP } from '../js/sim.js';
import { SAMPLES } from '../js/samples.js';

await loadPhysics();
const run = (sim, seconds, input = {}) => { for (let t = 0; t < seconds; t += STEP) sim.update(STEP, input); };
const sample = (name) => { const parts = SAMPLES.find((s) => s.name === name).parts(), m = new Machine(parts); assert.equal(m.parts.length, parts.length); return m; };
const bodyOf = (sim, type) => sim.bodies.find((b) => b.parts.some((p) => p.type === type));
const at = (type, cell, dir, extra) => ({ type, cell, dir, ...extra });
// A heavy slab with a motor and gears standing on it.
const slab = () => [-2, -1, 0, 1].flatMap((x) => [at('beam', [x, 0, -4], 4), at('beam', [x, 0, 0], 4)]);
const train = (load = [], motor = {}) => new Machine([...slab(), at('block', [0, 1, 0], 0), at('motor', [0, 2, 0], 0, { speed: 9, control: 'keys', ...motor }),
  at('block', [0, 3, 0], 0), at('block', [0, 4, 0], 0), at('gear', [1, 2, 0], 0), at('bigGear', [1, 4, 0], 0), ...load]);

test('meshed gears turn 3:1 in opposite directions and stay in step', () => {
  const m = train(), info = m.analyse(); assert.equal(info.gears.length, 1); assert.equal(info.looseGears.length, 0);
  const sim = new Simulation(m); run(sim, 4, { keys: 1 });
  const g = sim.gears[0], small = g.ra < g.rb ? g.angleA : g.angleB, big = g.ra < g.rb ? g.angleB : g.angleA;
  console.log('small', small.toFixed(2), 'big', big.toFixed(2));
  assert.ok(small > 25); assert.ok(Math.abs(small + 3 * big) < 0.1);
});

test('gearing down multiplies torque', () => {
  // Arm of 4 cells plus blocks on the big gear: far too heavy for the bare motor, fine through 3:1.
  const arm = [at('lock', [2, 4, 0], 0), at('beam', [2, 4, 1], 4), at('block', [2, 4, 5], 0), at('block', [2, 4, 6], 0)];
  const need = (1 * 0 + 2.4 * 1.25 + 2.5 + 3) * 9.81;
  for (const [factor, lifts] of [[1.35, true], [0.7, false]]) {
    const sim = new Simulation(train(arm, { torque: need * factor / 3, speed: 3 })), body = bodyOf(sim, 'lock'); run(sim, 1.2, { keys: 1 });
    const pitch = Math.asin(sim.forward(body)[1]);
    console.log('torque x' + factor, 'arm pitch', pitch.toFixed(2));
    assert.equal(pitch > 0.3, lifts);
  }
});

test('gears without a shared frame are reported, not simulated', () => {
  const m = new Machine([at('gear', [0, 1, 0], 0), at('gear', [0, 1, 1], 0)]), i = m.analyse();
  assert.equal(i.gears.length, 0); assert.equal(i.looseGears.length, 2);
});

test('gears snap to the rim of another gear', () => {
  const m = new Machine([at('bigGear', [0, 3, 0], 0)]);
  const { part, ok } = m.propose('gear', [0, 4, 2], 4); // clicked the upper rim cell
  assert.ok(ok); assert.deepEqual([part.cell, part.dir], [[0, 3, 2], 0]); m.add(part);
  assert.equal([...m.meshes()].length, 1);
});

test('servo turns to its angle, holds it, and can spring back', () => {
  for (const center of [false, true]) {
    const sim = new Simulation(new Machine([...slab(), at('servo', [0, 1, 0], 2, { angle: 60, center }), at('beam', [0, 2, 0], 4)]));
    run(sim, 1.5, { keys: 1 }); const d = sim.drives[0]; assert.ok(Math.abs(d.turned - Math.PI / 3) < 0.05, `reached ${d.turned}`);
    run(sim, 1.5); assert.ok(Math.abs(d.turned - (center ? 0 : Math.PI / 3)) < 0.05, `rested at ${d.turned}`);
  }
});

test('spring carries a load and settles', () => {
  const sim = new Simulation(new Machine([...slab(), at('spring', [0, 1, 0], 2), at('block', [0, 3, 0], 0), at('block', [0, 4, 0], 0)]));
  run(sim, 3); const v = [...sim.slides.values()][0].value;
  assert.ok(Math.abs(v + 2 * 9.81 / SETTINGS.spring.sliders.stiffness[4]) < 0.005, `sagged ${v}`);
});

test('elevator lifts its ball, holds, and comes back down', () => {
  const sim = new Simulation(sample('Asansör')), ball = bodyOf(sim, 'ball'), y = ball.pos[1]; run(sim, 0.5);
  run(sim, 3.5, { keys: 1 }); const up = ball.pos[1] - y; run(sim, 1); assert.ok(Math.abs(up - 4 * CELL) < 0.1, `rose ${up}`);
  assert.ok(Math.abs(ball.pos[1] - y - up) < 0.03); run(sim, 3.5, { keys: -1 }); assert.ok(Math.abs(ball.pos[1] - y) < 0.1);
});

test('catapult throws the ball forward and stays standing', () => {
  const sim = new Simulation(sample('Mancınık')), ball = bodyOf(sim, 'ball'); run(sim, 0.5); let top = 0;
  for (let i = 0; i < 30; i++) { run(sim, 0.1, { keys: 1 }); top = Math.max(top, ball.pos[1]); }
  const q = sim.main.quat; console.log('thrown to', ball.pos.map((v) => v.toFixed(1)).join(' '), 'top', top.toFixed(1), 'base', sim.main.pos.map((v) => v.toFixed(2)).join(' '));
  assert.ok(ball.pos[2] > 6); assert.ok(1 - 2 * (q[0] ** 2 + q[2] ** 2) > 0.95);
  let lowest = 9, tilt = 1;
  for (let i = 0; i < 40; i++) { run(sim, 0.1); const p = sim.main.quat; lowest = Math.min(lowest, sim.drives[0].turned); tilt = Math.min(tilt, 1 - 2 * (p[0] ** 2 + p[2] ** 2)); }
  console.log('arm back at', sim.drives[0].turned.toFixed(2), 'lowest', lowest.toFixed(2), 'upright', tilt.toFixed(3));
  assert.ok(Math.abs(sim.drives[0].turned) < 0.1); assert.ok(lowest > -0.3); assert.ok(tilt > 0.97);
});

test('crane raises and swings its boom without tipping', () => {
  const m = sample('Vinç'), i = m.analyse(); assert.equal(i.gears.length, 1); assert.equal(i.jammed.length + i.idle.length + i.looseGears.length, 0);
  const sim = new Simulation(m), boom = bodyOf(sim, 'lock'); run(sim, 1);
  const rest = sim.forward(boom)[1]; run(sim, 0.8, { keys: 1 }); const up = sim.forward(boom)[1]; run(sim, 1); const held = sim.forward(boom)[1];
  run(sim, 1.2, { rf: 1 }); const f = sim.forward(boom), q = sim.main.quat;
  console.log('boom', rest.toFixed(2), up.toFixed(2), held.toFixed(2), 'heading', Math.atan2(f[0], f[2]).toFixed(2));
  assert.ok(Math.abs(rest) < 0.1); assert.ok(up > 0.4); assert.ok(held > 0.4); assert.ok(Math.abs(Math.atan2(f[0], f[2])) > 0.8);
  assert.ok(1 - 2 * (q[0] ** 2 + q[2] ** 2) > 0.99);
});

test('all samples survive saving and settings are clamped', () => {
  for (const s of SAMPLES) { const m = new Machine(s.parts()); assert.equal(new Machine(Machine.parse(m.serialize())).serialize(), m.serialize()); }
  const [p] = Machine.parse(JSON.stringify([{ type: 'piston', cell: [0, 0, 0], dir: 2, reach: 99, force: 'x', control: 'left' }]));
  assert.deepEqual([p.reach, p.force, p.control], [4, 800, 'keys']);
});

test('mirrored steering servo still steers the same way', () => {
  const s = [at('servo', [0, 1, 0], 2, { control: 'steer', reverse: false }), at('servo', [0, 5, 0], 2, { control: 'keys', reverse: false })];
  assert.deepEqual(mirrorParts(s, 0).map((p) => p.reverse), [false, true]);
});
