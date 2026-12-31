// The test field: build pad, a hump to climb, crates to knock over and a ring of trees.
import { trs, norm, axisY, QID, RAD } from './math.js';
import { prepareMaterial, writeInstance } from './render.js';
import { CELL } from './machine.js';

// Cells from the centre to the edge of the build pad: smallest, usual and largest.
export const PAD_SIZES = { min: 10, usual: 32, max: 60 };
const mat = (c, s) => prepareMaterial({ c, s, r: 0.6, g: 0.15, h: 0.12 });
const GRASS = mat([0.68, 0.83, 0.56], [0.46, 0.66, 0.5]), FLOOR = mat([0.98, 0.92, 0.82], [0.8, 0.68, 0.68]), LINE = mat([0.9, 0.78, 0.66], [0.74, 0.58, 0.58]);
const PINK = mat([0.95, 0.74, 0.76], [0.77, 0.52, 0.6]), TRUNK = mat([0.66, 0.47, 0.34], [0.46, 0.32, 0.3]);
const LEAVES = [mat([0.56, 0.76, 0.5], [0.36, 0.58, 0.46]), mat([0.96, 0.76, 0.8], [0.78, 0.54, 0.66]), mat([0.72, 0.84, 0.5], [0.5, 0.66, 0.42])];
const CONCRETE = mat([0.86, 0.84, 0.82], [0.66, 0.64, 0.68]);
const CRATES = [mat([0.95, 0.68, 0.5], [0.76, 0.46, 0.4]), mat([0.66, 0.79, 0.9], [0.46, 0.57, 0.76]), mat([0.96, 0.84, 0.56], [0.8, 0.62, 0.4])];

const HUMP_SIZE = [4.4, 1.35, 11.7];

// Fixed sequence, so the trees stand in the same place every time.
let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const TREES = Array.from({ length: 84 }, (_, i) => {
  const a = (i + random() * 0.8) / 84 * Math.PI * 2, r = 72 + random() * 40, s = 0.9 + random() * 0.8;
  return { x: Math.cos(a) * r, z: Math.sin(a) * r, s, leaf: LEAVES[Math.floor(random() * 3)], turn: random() * 360 };
});

// The hump and the crates always stand just outside the pad.
const edgeOf = (pad) => (pad + 0.5) * CELL;
// Crash mode adds a wall straight ahead and a row of pillars to the left, to drive into.
const barriersOf = (pad) => [
  { pos: [0, 1.25, edgeOf(pad) + 26], half: [7, 1.25, 0.75] },
  ...[-8, 0, 8].map((z) => ({ pos: [-edgeOf(pad) - 6, 2, z], half: [0.75, 2, 0.75] })),
];
export const sceneryFor = (pad, crash = false, barriers = crash ? barriersOf(pad) : []) => ({
  humps: [{ pos: [7.5, 0, edgeOf(pad) + 9.75], size: HUMP_SIZE }],
  barriers,
  fixed: [...TREES.map((t) => ({ pos: [t.x, 1.5 * t.s, t.z], half: [0.3 * t.s, 1.5 * t.s, 0.3 * t.s] })), ...barriers],
  loose: [[0, 0], [1, 0], [2, 0], [0.5, 1], [1.5, 1], [1, 2]].map(([x, y], i) => ({
    pos: [-8 + x * 0.95, 0.45 + y * 0.9, edgeOf(pad) + 5.75], half: [0.45, 0.45, 0.45], mass: 1.2, material: CRATES[i % 3],
  })),
});

export class Stage {
  constructor(renderer, pad = PAD_SIZES.usual) {
    this.renderer = renderer;
    this.sun = { dir: norm([-0.45, 0.8, -0.4]), c: [1, 0.93, 0.82] };
    this.fog = [0.93, 0.8, 0.76, 0.0045];
    this.zenith = [0.3, 0.52, 0.82];
    this.ambientSky = [0.42, 0.46, 0.54]; this.ambientGround = [0.26, 0.22, 0.22];
    this.lights = [];

    const trunks = [], crowns = [];
    for (const t of TREES) {
      trunks.push([trs([t.x, 1.1 * t.s, t.z], QID, [0.5 * t.s, 1.1 * t.s, 0.5 * t.s]), TRUNK]);
      for (const [x, y, z, d] of [[0, 3.3, 0, 3], [0.9, 2.7, 0.4, 2], [-0.8, 2.8, -0.5, 2.1]]) {
        const a = t.turn * RAD, c = Math.cos(a), s = Math.sin(a);
        crowns.push([trs([t.x + (x * c + z * s) * t.s, y * t.s, t.z + (z * c - x * s) * t.s], axisY(t.turn), [d * t.s, d * t.s * 0.9, d * t.s]), t.leaf]);
      }
    }
    this.chunks = [{ centre: [0, 2, 0], radius: 120, opaque: [null, this.batch('cylinder', trunks), this.batch('sphere', crowns)], glass: [] }];
    this.setPad(pad);
  }

  batch(mesh, items) {
    const b = this.renderer.batch(mesh, items.length);
    for (const [matrix, m] of items) writeInstance(b.data, b.count++, matrix, m);
    this.renderer.upload(b);
    return b;
  }
  setPad(pad, crash = this.crash ?? false) {
    if (pad === this.pad && crash === this.crash) return;
    this.pad = pad; this.crash = crash; this.scenery = sceneryFor(pad, crash);
    const { opaque } = this.chunks[0], [hump] = this.scenery.humps, edge = edgeOf(pad);
    for (const old of [this.groundBatch, opaque[0], opaque[3]]) if (old) this.renderer.discard(old);
    if (crash) opaque[3] = this.batch('cube', this.scenery.barriers.map((b) => [trs(b.pos, QID, b.half.map((v) => v * 2)), CONCRETE]));
    else opaque.length = 3;
    const slab = (x, z, w, d, top, m) => [trs([x, top - 0.5, z], QID, [w, 1, d]), m];
    const ground = [slab(0, 0, 700, 700, 0, GRASS), slab(0, 0, edge * 2 + 0.3, edge * 2 + 0.3, 0.012, FLOOR)];
    for (let i = -pad; i <= pad + 1; i++) {
      const p = (i - 0.5) * CELL;
      ground.push(slab(p, 0, 0.022, edge * 2, 0.02, LINE), slab(0, p, edge * 2, 0.022, 0.02, LINE));
    }
    this.groundBatch = this.batch('cube', ground);
    opaque[0] = this.batch('hump', [[trs(hump.pos, QID, hump.size), PINK]]);
  }

  drawLoose(renderer, items) {
    for (const { item, pos, quat } of items) renderer.push('block', trs(pos, quat, item.half.map((v) => v * 2)), item.material);
  }
}
