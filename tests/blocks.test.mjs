import test from 'node:test';
import assert from 'node:assert/strict';
import { Machine, CELL, MATERIALS, PARTS, cellsOf, modeOf, rotateParts, mirrorParts } from '../js/machine.js';
import { Simulation, loadPhysics, STEP, BALLS } from '../js/sim.js';
import { BLOCK_SAMPLES } from '../js/samples.js';
import { loudest } from '../js/knock.js';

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
    if (name === 'Domino') continue; // starts by itself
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
  for (let i = 0; i < 40; i++) { sim.throwBall([(i % 5 - 2) / 4, 1.5, -8], [0, 0, 1], { color: i % 6 }); run(sim, 0.1); }
  assert.equal(sim.balls.length, 30); assert.equal(sim.bodies.length, blocks.length + 30); assert.equal(sim.world.bodies.len(), blocks.length + 31);
  const fell = blocks.filter((b) => moved(b) > 0.5).length; console.log('displaced', fell, 'of', blocks.length); assert.ok(fell > blocks.length / 2);
});

const SHAPES = Object.keys(PARTS).filter((type) => PARTS[type].loose);
test('every shape stands still in every material, whichever way it faces', () => {
  for (const material of Object.keys(MATERIALS)) for (const type of SHAPES) for (const dir of PARTS[type].yaw ? [0, 1, 4, 5] : [2]) {
    const sim = new Simulation(new Machine([{ type, cell: [0, 0, 0], dir, material }])); run(sim, 1.5);
    assert.ok(moved(sim.bodies[0]) < 0.02, `${material} ${type} ${dir}: moved ${moved(sim.bodies[0])}`);
    const mass = sim.bodies[0].body.mass(); assert.ok(Math.abs(mass / sim.bodies[0].mass - 1) < 0.03, `${material} ${type}: ${mass} kg, listed ${sim.bodies[0].mass}`);
  }
});

test('the ramp runs down the way it faces, also when turned or mirrored', () => {
  const start = [at('ramp', [0, 0, 0], 4), at('cylinder', [0, 1, 0], 0)];
  // A cylinder lying across the upper end rolls toward `dir`.
  for (const [parts, axis, sign] of [[start, 2, 1], [rotateParts(start), 0, -1], [mirrorParts(start, 2), 2, -1]]) {
    const m = new Machine(parts); assert.equal(m.parts.length, 2); const sim = new Simulation(m); run(sim, 1.5);
    assert.ok((sim.bodies[1].pos[axis] - sim.bodies[1].origin[axis]) * sign > 1, `rolled to ${sim.bodies[1].pos}`);
  }
});

test('the opening of an arch is free and a cube fits through it', () => {
  const m = new Machine([at('arch', [0, 0, 0], 0), at('cube', [1, 0, 0]), at('cube', [2, 0, 0])]);
  assert.equal(m.parts.length, 3); assert.equal(m.add(at('cube', [1, 1, 0])), null); assert.equal(cellsOf(m.parts[0]).length, 6);
  const sim = new Simulation(m); run(sim, 1); assert.ok(sim.bodies.every((b) => moved(b) < 0.02));
});

test('ice slips, wood stays, rubber bounces and stone is heavy', () => {
  // The same push on a cube of each material.
  const slide = {}; for (const material of ['wood', 'ice']) { const sim = new Simulation(new Machine([{ ...at('cube', [0, 0, 0]), material }])); run(sim, 0.2); sim.bodies[0].body.setLinvel({ x: 3, y: 0, z: 0 }, true); run(sim, 1.5); slide[material] = moved(sim.bodies[0]); }
  console.log('slid', slide); assert.ok(slide.ice > slide.wood * 3);
  const high = (material) => { const sim = new Simulation(new Machine([{ ...at('cube', [0, 5, 0]), material }])); let low = false, top = 0; for (let i = 0; i < 200; i++) { sim.update(STEP, {}); const y = sim.bodies[0].pos[1]; if (y < 0.4) low = true; if (low) top = Math.max(top, y); } return top; };
  assert.ok(high('rubber') > 1); assert.ok(high('wood') < 0.5);
  assert.ok(new Simulation(new Machine([{ ...at('cube', [0, 0, 0]), material: 'stone' }])).bodies[0].body.mass() > 2.9);
});

test('materials survive saving, unknown ones and odd directions are repaired', () => {
  const m = new Machine([{ ...at('cube', [0, 0, 0]), material: 'ice' }, at('ramp', [2, 0, 0], 5)]); assert.deepEqual(Machine.parse(m.serialize()), JSON.parse(m.serialize()));
  const [a, b, c] = Machine.parse(JSON.stringify([{ ...at('cube', [0, 0, 0]), material: 'toString' }, at('arch', [0, 0, 0], 2), { type: 'block', cell: [0, 0, 0], dir: 0, material: 'ice' }]));
  assert.ok(!('material' in a)); assert.equal(b.dir, 4); assert.ok(!('material' in c));
});

test('turning a new shape offers only ways that differ', () => {
  const m = new Machine(), ways = (type) => new Set([0, 1, 2, 3].map((turn) => m.propose(type, [0, 0, 0], 2, turn, true).part.dir)).size;
  assert.deepEqual(['ramp', 'roof', 'arch', 'domino'].map(ways), [4, 2, 2, 2]);
  assert.equal(new Machine([at('cube', [0, 0, 0])]).propose('ramp', [1, 0, 0], 0).part.dir, 0); // high end against the cube
});

test('the domino sample runs to the end', () => {
  const sample = BLOCK_SAMPLES.find((s) => s.name === 'Domino').parts(), m = new Machine(sample); assert.equal(m.parts.length, sample.length);
  const sim = new Simulation(m); run(sim, 0.3); const row = sim.bodies.filter((b) => b.parts[0].type === 'domino'); assert.ok(row.every((b) => moved(b) < 0.02));
  run(sim, 8); const down = row.filter((b) => b.pos[1] < b.origin[1] - 0.1).length; console.log('dominoes down', down, 'of', row.length); assert.equal(down, row.length);
});

test('each ball hits its mark at every strength; heavier ones push harder', () => {
  const pushed = {};
  for (const kind in BALLS) for (const power of [1, 2]) {
    const sim = new Simulation(new Machine([0, 1, 2].map((y) => ({ ...at('cube', [0, y, 0]), material: 'stone' })))), top = sim.bodies[2]; run(sim, 0.3);
    const from = [0, 2.5, -10], to = top.pos.map((v, i) => v - from[i]), l = Math.hypot(...to), ball = sim.throwBall(from, to.map((v) => v / l), { kind, power });
    let near = 9; for (let i = 0; i < 90; i++) { sim.update(STEP, {}); near = Math.min(near, Math.hypot(...ball.pos.map((v, k) => v - top.pos[k]))); }
    assert.ok(near < 0.8, `${kind} x${power}: passed at ${near}`); pushed[kind + power] = moved(top);
  }
  console.log('pushed', pushed); assert.ok(pushed.heavy1 > pushed.small1 * 1.5);
});

test('impacts are heard once, resting blocks are silent', () => {
  const still = new Simulation(new Machine([0, 1, 2, 3].map((y) => at('cube', [0, y, 0])))); run(still, 2); assert.equal(still.impacts.length, 0);
  const drop = new Simulation(new Machine([{ ...at('cube', [0, 4, 0]), material: 'stone' }])); run(drop, 0.5); assert.equal(drop.impacts.length, 0); run(drop, 1);
  assert.ok(drop.impacts.length >= 1 && drop.impacts.length < 12, `${drop.impacts.length} impacts`); assert.equal(drop.impacts[0].material, 'stone');
  const heard = loudest([...drop.impacts, ...Array.from({ length: 50 }, () => ({ strength: 0.01, pos: [0, 0, 0], material: 'wood' }))], [0, 0, 0]);
  assert.ok(heard.length <= 3 && heard.every((k) => k.volume <= 0.32));
});

test('every part can be drawn, in every material and colour', async () => {
  const { drawPart, drawGhost, drawHighlight, GHOST } = await import('../js/draw.js');
  let drawn = 0; const renderer = { push(mesh, matrix, material) { drawn++; assert.ok(mesh && matrix.every(Number.isFinite) && material.data.every(Number.isFinite), mesh); } };
  for (const type of Object.keys(PARTS).filter((t) => !PARTS[t].lego)) for (const material of PARTS[type].loose ? Object.keys(MATERIALS) : [undefined]) for (const color of [undefined, 3]) {
    const part = { ...at(type, [0, 1, 0], 4), ...(material && { material }), ...(color && { color }) };
    drawPart(renderer, part); drawGhost(renderer, part, GHOST.ok); drawHighlight(renderer, part, GHOST.select);
  }
  assert.ok(drawn > 100);
});
