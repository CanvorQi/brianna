// The test field: build pad, a hump to climb, crates to knock over and a ring of trees.
import { trs, norm, axisY, QID, RAD } from './math.js';
import { prepareMaterial, writeInstance } from './render.js';
import { CELL } from './machine.js';

export const PAD = 10; // cells from the centre to the edge of the build pad
const mat = (c, s) => prepareMaterial({ c, s, r: 0.6, g: 0.15, h: 0.12 });
const GRASS = mat([0.68, 0.83, 0.56], [0.46, 0.66, 0.5]), FLOOR = mat([0.98, 0.92, 0.82], [0.8, 0.68, 0.68]), LINE = mat([0.9, 0.78, 0.66], [0.74, 0.58, 0.58]);
const PINK = mat([0.95, 0.74, 0.76], [0.77, 0.52, 0.6]), TRUNK = mat([0.66, 0.47, 0.34], [0.46, 0.32, 0.3]);
const LEAVES = [mat([0.56, 0.76, 0.5], [0.36, 0.58, 0.46]), mat([0.96, 0.76, 0.8], [0.78, 0.54, 0.66]), mat([0.72, 0.84, 0.5], [0.5, 0.66, 0.42])];
const CRATES = [mat([0.95, 0.68, 0.5], [0.76, 0.46, 0.4]), mat([0.66, 0.79, 0.9], [0.46, 0.57, 0.76]), mat([0.96, 0.84, 0.56], [0.8, 0.62, 0.4])];

const HUMP = { pos: [7.5, 0, 14], size: [4.4, 1.35, 11.7] };

// Fixed sequence, so the trees stand in the same place every time.
let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const TREES = Array.from({ length: 54 }, (_, i) => {
  const a = (i + random() * 0.8) / 54 * Math.PI * 2, r = 42 + random() * 34, s = 0.9 + random() * 0.8;
  return { x: Math.cos(a) * r, z: Math.sin(a) * r, s, leaf: LEAVES[Math.floor(random() * 3)], turn: random() * 360 };
});

export const SCENERY = {
  humps: [HUMP],
  fixed: [...TREES.map((t) => ({ pos: [t.x, 1.5 * t.s, t.z], half: [0.3 * t.s, 1.5 * t.s, 0.3 * t.s] }))],
  loose: [[0, 0], [1, 0], [2, 0], [0.5, 1], [1.5, 1], [1, 2]].map(([x, y], i) => ({
    pos: [-8 + x * 0.95, 0.45 + y * 0.9, 13], half: [0.45, 0.45, 0.45], mass: 1.2, material: CRATES[i % 3],
  })),
};

export class Stage {
  constructor(renderer) {
    this.sun = { dir: norm([-0.45, 0.8, -0.4]), c: [1, 0.93, 0.82] };
    this.fog = [0.93, 0.8, 0.76, 0.007];
    this.zenith = [0.3, 0.52, 0.82];
    this.ambientSky = [0.42, 0.46, 0.54]; this.ambientGround = [0.26, 0.22, 0.22];
    this.lights = [];

    const batch = (mesh, items) => {
      const b = renderer.batch(mesh, items.length);
      for (const [matrix, m] of items) writeInstance(b.data, b.count++, matrix, m);
      renderer.upload(b);
      return b;
    };
    const slab = (x, z, w, d, top, m) => [trs([x, top - 0.5, z], QID, [w, 1, d]), m];
    const edge = (PAD + 0.5) * CELL, ground = [slab(0, 0, 700, 700, 0, GRASS), slab(0, 0, edge * 2 + 0.3, edge * 2 + 0.3, 0.012, FLOOR)];
    for (let i = -PAD; i <= PAD + 1; i++) {
      const p = (i - 0.5) * CELL;
      ground.push(slab(p, 0, 0.022, edge * 2, 0.02, LINE), slab(0, p, edge * 2, 0.022, 0.02, LINE));
    }
    this.groundBatch = batch('cube', ground);

    const trunks = [], crowns = [];
    for (const t of TREES) {
      trunks.push([trs([t.x, 1.1 * t.s, t.z], QID, [0.5 * t.s, 1.1 * t.s, 0.5 * t.s]), TRUNK]);
      for (const [x, y, z, d] of [[0, 3.3, 0, 3], [0.9, 2.7, 0.4, 2], [-0.8, 2.8, -0.5, 2.1]]) {
        const a = t.turn * RAD, c = Math.cos(a), s = Math.sin(a);
        crowns.push([trs([t.x + (x * c + z * s) * t.s, y * t.s, t.z + (z * c - x * s) * t.s], axisY(t.turn), [d * t.s, d * t.s * 0.9, d * t.s]), t.leaf]);
      }
    }
    this.chunks = [{ centre: [0, 2, 0], radius: 85, opaque: [batch('hump', [[trs(HUMP.pos, QID, HUMP.size), PINK]]), batch('cylinder', trunks), batch('sphere', crowns)], glass: [] }];
  }

  drawLoose(renderer, items) {
    for (const { item, pos, quat } of items) renderer.push('block', trs(pos, quat, item.half.map((v) => v * 2)), item.material);
  }
}
