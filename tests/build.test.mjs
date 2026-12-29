import test from 'node:test';
import assert from 'node:assert/strict';
import { Machine, sampleCar, rotateParts, mirrorParts, arrange, cellsOf } from '../js/machine.js';
import { Simulation, loadPhysics, STEP } from '../js/sim.js';
import { parseGarage, sameName } from '../js/garage.js';

await loadPhysics();
const full = () => new Machine(sampleCar()).parts;
const sorted = (parts) => new Machine(parts).parts.map(({ id, ...p }) => JSON.stringify(p)).sort();
const build = (parts) => { const m = new Machine(arrange(parts, [0, 0, 0], 2)); assert.equal(m.parts.length, parts.length); return new Simulation(m); };
const run = (sim, seconds, input) => { for (let t = 0; t < seconds; t += STEP) sim.update(STEP, input); };
const turnOf = (sim) => { const f = sim.forward(sim.main); return Math.atan2(f[0], f[2]) * 180 / Math.PI; };

test('four quarter turns and two mirrors change nothing', () => {
  let p = full(); for (let i = 0; i < 4; i++) p = rotateParts(p);
  // A beam may be described from either end, everything else must match exactly.
  assert.deepEqual(sorted(p), sorted(full()));
  for (const a of [0, 2]) assert.deepEqual(sorted(mirrorParts(mirrorParts(full(), a), a)), sorted(full()));
});

test('a turned car still drives nose first and steers the right way', () => {
  let parts = full(), nose = [0, 1];
  for (let i = 0; i < 4; i++) {
    const sim = build(parts), o = sim.main.origin; run(sim, 1.5, { drive: 1 });
    const d = [sim.main.pos[0] - o[0], sim.main.pos[2] - o[2]];
    assert.ok(d[0] * nose[0] + d[1] * nose[1] > 4, `turn ${i}: moved ${d}`);
    const steer = build(parts); run(steer, 0.6, { steer: 1 });
    assert.ok(turnOf(steer) > 10, `turn ${i}: steered ${turnOf(steer)}`);
    parts = rotateParts(parts); nose = [-nose[1], nose[0]];
  }
});

test('a mirrored car drives and steers like the original', () => {
  for (const [axis, way] of [[0, 1], [2, -1]]) {
    const parts = mirrorParts(full(), axis), sim = build(parts), z = sim.main.origin[2]; run(sim, 1.5, { drive: 1 });
    assert.ok((sim.main.pos[2] - z) * way > 4);
    const steer = build(parts); run(steer, 0.6, { steer: 1 });
    assert.ok(turnOf(steer) > 10);
  }
});

test('an assembly rests against the clicked face', () => {
  const side = full().filter((p) => p.cell[0] >= 2 && p.cell[2] === 1);
  assert.equal(side.length, 2);
  const cells = arrange(mirrorParts(side, 0), [-2, 1, 1], 1).flatMap(cellsOf);
  assert.equal(Math.max(...cells.map((c) => c[0])), -2);
  assert.deepEqual([Math.min(...cells.map((c) => c[1])), Math.max(...cells.map((c) => c[1]))], [0, 2]);
});

test('connected follows joints but not mere closeness', () => {
  const m = new Machine([...sampleCar(), { type: 'block', cell: [9, 0, 0], dir: 0 }]);
  assert.equal(m.connected([m.parts[0]]).length, sampleCar().length);
  assert.equal(m.connected([m.at([9, 0, 0])]).length, 1);
});

test('colours survive saving, unknown ones are dropped', () => {
  const m = new Machine([{ type: 'block', cell: [0, 0, 0], dir: 0, color: 3 }]);
  assert.equal(Machine.parse(m.serialize())[0].color, 3);
  for (const color of [99, -1, 'length', null]) assert.ok(!('color' in Machine.parse(JSON.stringify([{ type: 'block', cell: [0, 0, 0], dir: 0, color }]))[0]));
});

test('garage ignores damaged entries and compares names the Turkish way', () => {
  const good = { name: 'Araba', parts: sampleCar(), picture: 'javascript:x' };
  const list = parseGarage(JSON.stringify([good, null, { name: '' }, { name: 'x' }, { name: 'boş', parts: [] }]));
  assert.equal(list.length, 1); assert.equal(list[0].picture, '');
  assert.deepEqual(parseGarage('{'), []); assert.deepEqual(parseGarage(null), []);
  assert.ok(sameName('IŞIK ', 'ışık'));
});
