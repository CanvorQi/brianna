import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Machine, rotateParts, mirrorParts, arrange, cellsOf, unitsOf } from '../js/machine.js';
import { Simulation, loadPhysics, STEP } from '../js/sim.js';
import { LEGO, readMeshes } from '../js/lego.js';
import { LEGO_SAMPLES } from '../js/samples.js';

await loadPhysics();
const run = (sim, seconds, input = {}) => { for (let t = 0; t < seconds; t += STEP) sim.update(STEP, input); };
const at = (id, cell, dir, extra) => ({ type: `t${id}`, cell, dir, ...extra });
const build = (parts) => { const m = new Machine(); for (const p of parts) assert.ok(m.add(p), `does not fit: ${JSON.stringify(p)}`); return m; };
const sample = (name) => LEGO_SAMPLES.find((s) => s.name === name).parts();
// Beams standing on edge along +Z have their holes along X.
const side = { spin: 1 };
const hit = (cell, normal) => ({ cell, normal });

test('every part has a mesh and stays the same part when turned and mirrored', () => {
  const file = readFileSync(new URL('../assets/lego.bin', import.meta.url)), meshes = readMeshes(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
  const look = (p) => unitsOf(p).map((u) => `${u.cell} ${u.kind} ${u.kind && u.axis}`).sort();
  for (const type in LEGO) {
    assert.ok(meshes[type]?.every((m) => m.idx.length && m.idx.every((i) => i < m.v.length / 6)), type);
    for (let dir = 0; dir < 6; dir++) for (let spin = 0; spin < 4; spin++) {
      const part = { type, cell: [1, 2, 3], dir, spin };
      let p = [part]; for (let i = 0; i < 4; i++) p = rotateParts(p);
      assert.deepEqual(look(p[0]), look(part), type);
      for (const axis of [0, 1, 2]) {
        const flat = unitsOf(part).map((u) => `${u.cell.map((v, i) => (i === axis ? -v : v))} ${u.kind} ${u.kind && u.axis}`).sort();
        assert.deepEqual(look(mirrorParts([part], axis)[0]), flat, `${type} ${dir} ${spin}`);
      }
    }
  }
});

test('touching is not enough: only a pin joins two beams', () => {
  const beams = [at('32524', [0, 0, 0], 4, side), at('32524', [1, 0, 0], 4, side)];
  assert.equal(build(beams).analyse().groups.length, 2);
  assert.equal(build([...beams, at('2780', [0, 0, 2], 0)]).analyse().groups.length, 1);
});

test('a smooth pin is a hinge, two of them are rigid', () => {
  const beams = [at('32524', [0, 0, 0], 4, side), at('32524', [1, 0, 0], 4, side), at('3673', [0, 0, 2], 0)];
  const one = build(beams).analyse();
  assert.equal(one.groups.length, 2); assert.deepEqual(one.joints.map((j) => j.kind), ['bearing']);
  assert.equal(build([...beams, at('3673', [0, 0, 4], 0)]).analyse().groups.length, 1);
});

test('an axle turns in round holes and locks into axle holes', () => {
  const m = build([at('32524', [0, 0, 0], 4, side), at('32524', [2, 0, 0], 4, side), at('3705', [0, 0, 1], 0), at('3713', [1, 0, 1], 0)]), a = m.analyse();
  assert.equal(a.groups.length, 3); assert.equal(a.joints.length, 2);
  assert.ok(a.groups.some((g) => g.parts.length === 2));
});

test('holes refuse what would not go in', () => {
  const m = build([at('32524', [0, 0, 0], 4, side), at('3713', [4, 0, 0], 0)]);
  assert.equal(m.add(at('2780', [0, 0, 0], 2)), null, 'across the hole');
  assert.equal(m.add(at('2780', [4, 0, 0], 0)), null, 'pin in an axle hole');
  assert.ok(m.add(at('43093', [3, 0, 0], 0)), 'the axle end does fit');
});

test('gears mesh at their real distances and never overlap', () => {
  for (const [a, b, offset] of [['10928', '3648', [0, 2]], ['94925', '94925', [2, 0]], ['32270', '32269', [2, 0]], ['32269', '46372', [0, 3]], ['3648', '3649', [4, 0]], ['3649', '3649', [3, 4]]]) {
    const m = build([at(a, [0, 5, 5], 0), at(b, [0, 5 + offset[0], 5 + offset[1]], 0)]);
    assert.equal([...m.meshes()].length, 1, `${a} ${b}`); assert.notEqual(!!m.parts[0].half, !!m.parts[1].half);
  }
  const m = build([at('3648', [0, 5, 5], 0)]);
  assert.equal(m.add(at('3648', [0, 5, 7], 0)), null);
  m.add(at('3649', [0, 9, 5], 0)); m.remove(m.parts[0]);
  assert.equal(m.at([0, 9, 5]).type, 't3649');
});

test('clicking a hole pushes a pin through as many beams as possible', () => {
  const m = build([at('32524', [0, 0, 0], 4, side), at('32524', [1, 0, 0], 4, side)]);
  const near = m.proposeLego('t2780', hit([1, 0, 3], 0)); assert.ok(near.ok);
  assert.deepEqual(cellsOf(near.part).map((c) => c[0]).sort(), [0, 1]);
  const out = m.proposeLego('t2780', hit([1, 0, 3], 0), 1); assert.deepEqual(cellsOf(out.part).map((c) => c[0]).sort(), [1, 2]);
  m.add(near.part);
  const inside = m.raycast([5, 0, 3], [-1, 0, 0]), beam = m.raycast([5, 0.45, 3], [-1, 0, 0]);
  assert.equal(inside.part.type, 't2780'); assert.equal(beam.part.type, 't32524');
});

test('clicking a pin threads a part onto it, through any hole and either way round', () => {
  const m = build([at('32524', [0, 0, 0], 4, side), at('2780', [0, 0, 3], 0)]), places = new Set();
  for (let turn = 0; turn < 2; turn++) for (let slide = 0; slide < 5; slide++) {
    const { part, ok } = m.proposeLego('t32316', hit([1, 0, 3], 0), turn, slide); assert.ok(ok);
    assert.equal(new Machine([...m.parts, part]).analyse().groups.length, 1); places.add(cellsOf(part).map(String).sort().join(' '));
  }
  assert.equal(places.size, 10);
  assert.equal(m.proposeLego('t3648', hit([1, 0, 3], 0)).ok, false, 'a gear needs an axle');
});

test('parts put on the ground rest on it', () => {
  for (const type in LEGO) for (const turn of [0, 1, 2]) {
    const m = new Machine(), { part, ok } = m.proposeLego(type, { cell: [0, 0, 0], normal: 2, ground: true }, turn);
    assert.ok(ok, type); m.add(part); assert.equal(m.lowest(), 0, `${type} ${turn}`);
  }
});

test('samples fit together, survive saving and have nothing loose', () => {
  for (const s of LEGO_SAMPLES) {
    const m = build(s.parts()), a = m.analyse();
    assert.equal(new Machine(Machine.parse(m.serialize())).serialize(), m.serialize());
    assert.equal(a.jammed.length + a.idle.length + a.looseGears.length, 0); assert.equal(m.connected([m.parts[0]]).length, m.parts.length);
  }
});

test('the Lego car drives and steers, also when turned or mirrored', () => {
  const turnedCar = rotateParts(sample('Technic araba')), mirrored = mirrorParts(sample('Technic araba'), 0);
  for (const [parts, nose] of [[sample('Technic araba'), [0, 0, 1]], [turnedCar, [-1, 0, 0]], [mirrored, [0, 0, 1]]]) {
    const m = build(arrange(parts, [0, 0, 0], 2)); m.liftAboveGround();
    const sim = new Simulation(m), spot = sim.main.origin; run(sim, 2, { drive: 1 });
    const d = sim.main.pos.map((v, i) => v - spot[i]), ahead = d[0] * nose[0] + d[2] * nose[2];
    assert.ok(ahead > 4, `went ${d}`); assert.ok(Math.abs(d[0] * nose[2] + d[2] * nose[0]) < 0.6, `drifted ${d}`);
    const steer = new Simulation(m); run(steer, 1, { steer: 1 });
    const f = steer.forward(steer.main); assert.ok(Math.atan2(f[0], f[2]) > 0.2, `turned ${Math.atan2(f[0], f[2])}`);
  }
});

test('the geared arm lifts, holds and comes down', () => {
  const sim = new Simulation(build(sample('Dişli kol'))), arm = sim.bodies.find((b) => b.parts.some((p) => p.type === 't40490')), high = () => sim.forward(arm)[1];
  run(sim, 1); assert.ok(Math.abs(high()) < 0.1); run(sim, 1, { keys: 1 }); const up = high(); assert.ok(up > 0.5, `${up}`);
  run(sim, 1); assert.ok(high() > 0.5); run(sim, 0.8, { keys: -1 }); assert.ok(high() < up - 0.3);
  const q = sim.main.quat; assert.ok(1 - 2 * (q[0] ** 2 + q[2] ** 2) > 0.99);
});

test('a servo motor stops at its angle', () => {
  const m = build([at('99498', [0, 6, 0], 2, { angle: 45, control: 'keys' }), at('4519', [0, 6, 0], 2), at('32140', [0, 8, 0], 4)]);
  const sim = new Simulation(m); run(sim, 2, { keys: 1 }); assert.ok(Math.abs(sim.drives[0].turned - Math.PI / 4) < 0.06, `${sim.drives[0].turned}`);
});

test('bricks and plates join through their studs, at their real heights', () => {
  const m = build([at('3001', [0.5, 0, 0.5], 2), at('3001', [0.5, 1.2, 2.5], 2), at('3020', [0.5, 2.4, 2.5], 2)]);
  assert.equal(m.analyse().groups.length, 1); assert.equal(m.add(at('3001', [0.5, 1, 6.5], 2))?.cell[1], 1);
  assert.equal(m.add(at('3005', [0, 0.8, -1], 2)), null, 'overlaps the studs');
  assert.equal(build([at('3001', [0.5, 0, 0.5], 2), at('3001', [2.5, 0, 0.5], 2)]).analyse().groups.length, 2, 'side by side is not joined');
  assert.equal(new Machine([at('3001', [0.5, 0, 0.5], 2)]).add(at('3001', [1, 1.2, 0.5], 2)), null, 'half a stud off');
});

test('one brick and two plates between holes match two cells, as with real Technic bricks', () => {
  const m = build([at('3701', [0, 0, 0], 2), at('3710', [0, 1.2, 0], 2), at('3710', [0, 1.6, 0], 2), at('3701', [0, 2, 0], 2), at('32523', [1, 0.2, 0], 2, side), at('2780', [0, 0.2, 0], 0), at('2780', [0, 2.2, 0], 0)]);
  assert.equal(m.analyse().groups.length, 1);
});

test('a clicked brick stacks on studs under the pointer, a clicked hole takes a pin', () => {
  const m = build([at('3001', [0.5, 0, 0.5], 2)]), top = m.raycast([1.1, 9, 1.9], [0, -1, 0]);
  assert.ok(Math.abs(top.point[1] - 0.7) < 1e-9);
  for (const type of ['t3001', 't3004', 't3022', 't3701']) for (const turn of [0, 1]) {
    const { part, ok } = m.proposeLego(type, top, turn); assert.ok(ok);
    assert.equal(part.cell[1], 1.2); assert.equal(new Machine([...m.parts, part]).analyse().groups.length, 1, type);
  }
  const row = build([at('3701', [0, 0, 0], 2)]), near = row.raycast([5, 0.2, 0.8], [-1, 0, 0]), { part, ok } = row.proposeLego('t2780', near);
  assert.ok(ok); assert.deepEqual(part.cell.slice(1), [0.2, 1]);
  row.add(part); assert.ok(row.proposeLego('t32524', row.raycast([5, 0.2, 1], [-1, 0, 0])).ok);
});

test('fractions survive saving, damaged ones are tidied', () => {
  const [p] = Machine.parse(JSON.stringify([at('3001', [0.5, 1.2000000001, 2.5], 4)]));
  assert.deepEqual([p.cell, p.dir], [[0.5, 1.2, 2.5], 2]);
  assert.deepEqual(Machine.parse('[{"type":"block","cell":[0.5,0,0],"dir":0},{"type":"t3001","cell":[null,0,0],"dir":2}]'), []);
});

test('a tall stack of bricks stands and the brick truck drives', () => {
  const tower = new Simulation(build(Array.from({ length: 12 }, (_, i) => at('3001', [0.5, +(i * 1.2).toFixed(1), 0.5], 2, { spin: 0 })))); run(tower, 1);
  assert.equal(tower.bodies.length, 1); assert.ok(Math.abs(tower.main.pos[1] - tower.main.origin[1]) < 0.05);
  const sim = new Simulation(build(sample('Tuğla kamyon'))), z = sim.main.origin[2]; run(sim, 2.5, { drive: 1 });
  assert.ok(sim.main.pos[2] - z > 4, `went ${sim.main.pos[2] - z}`); const q = sim.main.quat; assert.ok(1 - 2 * (q[0] ** 2 + q[2] ** 2) > 0.95);
  const steer = new Simulation(build(sample('Tuğla kamyon'))); run(steer, 1.2, { steer: 1 }); const f = steer.forward(steer.main); assert.ok(Math.atan2(f[0], f[2]) > 0.15, `turned ${Math.atan2(f[0], f[2])}`);
});
