// Turns LDraw part files into assets/lego.bin, the meshes of Lego mode.
// Usage: node tools/lego-meshes.mjs <ldraw folder with parts/ and p/> [--holes]
// Only needed when a part is added: put it in js/lego.js, run this, commit the new lego.bin.
import fs from 'node:fs';
import path from 'node:path';
import { LEGO } from '../js/lego.js';

const root = process.argv[2], showHoles = process.argv.includes('--holes');
const LDU = 20;             // LDraw units per grid cell (8 mm)
const CREASE = Math.cos(40 * Math.PI / 180);
const cache = new Map(), authors = new Set();

// The LEGO logo relief is a trademark: a flat square takes its place.
const FLAT = { 's/12787s02.dat': '4 16 -15 0 -15 15 0 -15 15 0 15 -15 0 15' };
function load(name) {
  const key = name.toLowerCase().replaceAll('\\', '/');
  if (FLAT[key]) return [['0', 'BFC', 'CERTIFY', 'CCW'], FLAT[key].split(' ')];
  if (!cache.has(key)) {
    const file = ['parts', 'p'].map((d) => path.join(root, d, key)).find((f) => fs.existsSync(f));
    if (!file) throw new Error(`LDraw file missing: ${key}`);
    const text = fs.readFileSync(file, 'utf8');
    authors.add(text.match(/^0 Author: (.+?)\s*(\[|$)/m)?.[1].trim());
    cache.set(key, text.split(/\r?\n/).map((l) => l.trim().split(/\s+/)));
  }
  return cache.get(key);
}
const apply = (m, p) => [0, 1, 2].map((i) => m[i * 3] * p[0] + m[i * 3 + 1] * p[1] + m[i * 3 + 2] * p[2] + m[9 + i]);
const compose = (a, b) => {
  const r = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]);
  return [...r, ...apply(a, b.slice(9))];
};
const det = (m) => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);

// Collects triangles per colour. `flip` tracks whether the winding is currently inside out.
function walk(name, m, colour, flip, out) {
  let cw = false, invert = false;
  for (const t of load(name)) {
    if (t[0] === '0' && t[1] === 'BFC') {
      if (t.includes('CW')) cw = true; else if (t.includes('CCW')) cw = false;
      if (t.includes('INVERTNEXT')) invert = true;
      continue;
    }
    const own = t[1] === '16' ? colour : t[1];
    if (t[0] === '1') {
      const n = t.slice(2, 14).map(Number), sub = compose(m, [...n.slice(3), ...n.slice(0, 3)]), file = t.slice(14).join(' ');
      if (/hole|axl.*hol|axlehol/i.test(file)) out.holes.push([file, sub]);
      walk(file, sub, own, flip !== invert !== (det([...n.slice(3), 0, 0, 0]) < 0), out);
      invert = false;
    } else if (t[0] === '3' || t[0] === '4') {
      const n = t.slice(2).map(Number), p = [];
      for (let i = 0; i + 2 < n.length; i += 3) p.push(apply(m, n.slice(i, i + 3)));
      if (cw !== flip) p.reverse();
      const list = out.colours[own] ??= [];
      list.push([p[0], p[1], p[2]]); if (p[3]) list.push([p[0], p[2], p[3]]);
    }
  }
}
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };

// Shared vertices with normals smoothed across everything flatter than CREASE.
function weld(triangles) {
  const near = new Map(), faces = [];
  const spot = (p) => p.map((v) => Math.round(v * 500)).join();
  for (const t of triangles) {
    const c = cross(sub(t[1], t[0]), sub(t[2], t[0])), area = Math.hypot(...c);
    if (area < 1e-7) continue;
    const f = { t, c, n: unit(c) }; faces.push(f);
    for (const p of t) { const k = spot(p); if (!near.has(k)) near.set(k, []); near.get(k).push(f); }
  }
  const v = [], idx = [], known = new Map();
  for (const f of faces) for (const p of f.t) {
    const n = unit([...new Set(near.get(spot(p)))].filter((g) => dot(g.n, f.n) > CREASE).reduce((s, g) => s.map((x, i) => x + g.c[i]), [0, 0, 0]));
    const q = [...p.map((x) => Math.round(x * 2000)), ...n.map((x) => Math.round(x * 127))], k = q.join();
    if (!known.has(k)) { known.set(k, v.length); v.push(q); }
    idx.push(known.get(k));
  }
  if (v.length > 65535) throw new Error('too many vertices');
  return { v, idx };
}

const header = {}, chunks = []; let offset = 0;
for (const [id, part] of Object.entries(LEGO)) {
  const out = { colours: {}, holes: [] };
  for (const { file, turn, move = [0, 0, 0], colour = '16' } of part.model) {
    // LDraw is right-handed with Y down; flipping Y gives this game's axes. `turn` lists, for the
    // part's local X, Y and Z, which of those axes it is taken from (negative: reversed).
    const rows = turn.flatMap((a) => [0, 1, 2].map((i) => (Math.abs(a) - 1 === i ? Math.sign(a) * (i === 1 ? -1 : 1) / LDU : 0)));
    const m = [...rows, ...move];
    if (det(m) > 0) throw new Error(`${id}: turn would mirror the part`);
    walk(`${file}.dat`, m, colour, true, out);
  }
  const all = Object.values(out.colours).flat(2), size = [0, 1, 2].map((i) => [Math.min(...all.map((p) => p[i])), Math.max(...all.map((p) => p[i]))]);
  console.log(id.padEnd(8), part.name.padEnd(30), size.map((s) => s.map((v) => v.toFixed(2)).join('..')).join('  '), Object.entries(out.colours).map(([c, t]) => `${c}:${t.length}`).join(' '));
  if (showHoles) {
    const seen = new Set(out.holes.map(([f, m]) => { const a = unit([m[1], m[4], m[7]]).map((v) => Math.abs(Math.round(v))); return `${/axl/i.test(f) ? '+' : 'o'}${'xyz'[a.indexOf(1)]}(${m.slice(9).map((v) => +v.toFixed(2))})`; }));
    console.log('   ', [...seen].join(' '));
  }
  header[id] = Object.entries(out.colours).map(([colour, triangles]) => {
    const { v, idx } = weld(triangles), data = Buffer.alloc(v.length * 10 + (v.length % 2 ? 2 : 0) + idx.length * 2 + (idx.length % 2 ? 2 : 0));
    v.forEach((q, i) => { for (let k = 0; k < 3; k++) { data.writeInt16LE(q[k], i * 6 + k * 2); data.writeInt8(q[3 + k], v.length * 6 + i * 4 + k); } });
    const at = v.length * 10 + (v.length % 2 ? 2 : 0);
    idx.forEach((n, i) => data.writeUInt16LE(n, at + i * 2));
    const entry = { colour: +colour, vertices: v.length, indices: idx.length, offset };
    chunks.push(data); offset += data.length;
    return entry;
  });
}
let head = JSON.stringify(header); head += ' '.repeat((4 - (Buffer.byteLength(head) % 4)) % 4);
const size = Buffer.alloc(4); size.writeUInt32LE(Buffer.byteLength(head));
const target = new URL('../assets/lego.bin', import.meta.url);
fs.writeFileSync(target, Buffer.concat([size, Buffer.from(head), ...chunks]));
fs.writeFileSync(new URL('../assets/lego-authors.txt', import.meta.url), `The 3D shapes in lego.bin come from the LDraw Parts Library (https://www.ldraw.org),
licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). They were converted to a
compact mesh format, leaving out the logo relief on the motors. Authors:

${[...authors].filter((a) => a && !a.startsWith('[')).sort().join('\n')}
`);
console.log(`lego.bin ${(fs.statSync(target).size / 1024).toFixed(0)} KB`);
