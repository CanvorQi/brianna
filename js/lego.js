// The real LEGO Technic parts of Lego mode. One grid cell is one Technic unit (8 mm), so beams, pins
// and gears line up here exactly as they do on a table. Unlike the other parts these never stick
// together by touching: only a pin or an axle running through their holes connects them.
//
// `cells` are [x, y, z, hole, axis] in the part's own axes, whose +Y points along the part's direction.
//   Holes: o round, + axle, d a motor's turning output, . wide enough to touch nothing.
// Bricks and plates are `upright`: they only turn around the vertical axis. They are one box, 1.2 or 0.4
// units high, centred on the part's cell, whose bottom is level with that of any other part. A sixth
// entry in `cells` is half the size of a box that is not one whole unit. `studs` hold what is above.
// `shaft` is used instead by pins and axles: what each unit of their length is, along +Y.
//   axle turns in round holes and locks into axle holes; pin sits tight; smooth is a pin that turns.
// `ids` are the numbers on the real parts, `shop` those BrickLink uses where they differ.
// `model` is only read by tools/lego-meshes.mjs.
export const KINDS = { brick: 'Tuğlalar', plate: 'Plakalar', holed: 'Delikli tuğlalar', beam: 'Kirişler', pin: 'Pimler', axle: 'Akslar', gear: 'Dişliler', link: 'Bağlantılar', wheel: 'Tekerler', drive: 'Motorlar' };
const GREY = 71, DARK = 72, BLACK = 0, BLUE = 1, RED = 4, GREEN = 2, YELLOW = 14, TAN = 19, WHITE = 15, RUBBER = 256;

const FLAT = [-1, 3, 2], ALONG = [2, 1, -3];
const column = (n, hole, axis) => Array.from({ length: n }, (_, y) => [0, y, 0, hole, axis]);
const box = ([x0, x1], [y0, y1], [z0, z1], holes = {}) => {
  const out = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) out.push([x, y, z, ...(holes[[x, y, z]] ?? [])]);
  return out;
};
// Everything a round part covers; `hub` lists its layers as [y, hole].
const disc = (radius, hub) => hub.flatMap(([y, hole]) => box([-5, 5], [y, y], [-5, 5])
  .filter(([x, , z]) => Math.hypot(Math.max(0, Math.abs(x) - 0.5), Math.max(0, Math.abs(z) - 0.5)) < radius - 0.1)
  .map((c) => (c[0] || c[2] ? c : [0, y, 0, hole, 1])));

const beam = (id, n) => ({ kind: 'beam', name: `Kiriş ${n}`, real: `Liftarm 1 x ${n}`, ids: [id], mass: n * 0.4, color: GREY, cells: column(n, 'o', 2), model: [{ file: id, turn: FLAT, move: [0, (n - 1) / 2, 0] }] });
const angled = (id, name, real, color, cells, move) => ({ kind: 'beam', name, real, ids: [id], mass: cells.length * 0.4, color, cells, model: [{ file: id, turn: FLAT, move }] });
const pin = (id, name, real, color, shaft) => ({ kind: 'pin', name, real, ids: [id], mass: shaft.length * 0.05, color, shaft, model: [{ file: id, turn: ALONG, move: [0, (shaft.length - 1) / 2, 0] }] });
const axle = (id, n, color) => ({ kind: 'axle', name: `Aks ${n}`, real: `Axle ${n}L`, ids: [id], mass: n * 0.15, color, shaft: Array(n).fill('axle'), model: [{ file: id, turn: ALONG, move: [0, (n - 1) / 2, 0] }] });
const gear = (id, teeth, color, bevel, file = id) => ({
  kind: 'gear', name: `${bevel ? 'Konik' : 'Dişli'} ${teeth}`, real: `Gear ${teeth} Tooth${bevel ? ' Double Bevel' : ''}`, ids: [id], mass: 0.2 + (teeth / 16) ** 2 * 0.25, color,
  teeth, radius: teeth / 16, round: true, cells: disc(teeth / 16, [[0, '+']]), model: [{ file, turn: FLAT }],
});
const link = (id, name, real, cells, move, color = GREY) => ({ kind: 'link', name, real, ids: [id], mass: cells.length * 0.3, color, mirror: 0, cells, model: [{ file: id, turn: FLAT, move }] });
const wheel = (rim, tyre, name, real, radius, mass, hub, file = rim) => ({
  kind: 'wheel', name, real, ids: [rim, tyre], mass, color: WHITE, radius, round: true, cells: disc(radius, hub), model: [{ file, turn: FLAT }, { file: tyre, turn: FLAT, colour: `${RUBBER}` }],
});

// `wide` runs along local X, `long` along local Z.
const brick = (id, wide, long, color, { height = 1.2, holes = [], kind = height < 1 ? 'plate' : 'brick', file = id } = {}) => {
  const middle = height / 2 - 0.5, centred = (n) => Array.from({ length: n }, (_, i) => i - (n - 1) / 2);
  return {
    kind, name: `${wide}x${long}`, real: `${kind === 'holed' ? 'Technic Brick' : kind === 'plate' ? 'Plate' : 'Brick'} ${wide} x ${long}`, ids: [id], mass: wide * long * height * 0.2, color, upright: true, mirror: 0,
    cells: [[0, middle, 0, null, 0, [wide / 2, height / 2, long / 2]]], holes: holes.map((z) => [0, 0.2, z, 'o', 0]),
    studs: centred(wide).flatMap((x) => centred(long).map((z) => [x, height - 0.5, z])), solids: [{ centre: [0, middle, 0], half: [wide / 2, height / 2, long / 2] }],
    model: [{ file, turn: [-3, 2, 1], move: [0, height - 0.5, 0] }],
  };
};
const plate = (id, wide, long, color, file) => brick(id, wide, long, color, { height: 0.4, file });
// A row of studs with the holes between them, as on the real ones.
const holed = (id, long, color) => brick(id, 1, long, color, { kind: 'holed', holes: long === 1 ? [0] : Array.from({ length: long - 1 }, (_, i) => i - (long - 2) / 2) });

const L_MOTOR = { '0,0,0': ['d', 1], '1,0,0': ['o', 1], '-1,0,0': ['o', 1], '0,0,1': ['o', 1], '0,0,-1': ['o', 1], '1,-7,0': ['o', 1], '-1,-7,0': ['o', 1] };
for (const x of [1, -1]) for (const z of [1, -1]) for (const y of [0, -7]) L_MOTOR[[x, y, z]] = ['o', 0];
const SERVO = { '0,0,0': ['d', 1], '1,0,1': ['o', 1], '-1,0,1': ['o', 1] };
for (const z of [-1, 1, 2, 3]) SERVO[[0, 0, z]] = ['o', 1];
for (const x of [1, -1]) for (const [y, z] of [[0, 0], [0, 2], [-4, 0], [-6, 0]]) SERVO[[x, y, z]] = ['o', 0];
const FRAME = {};
for (const s of [1, -1]) {
  for (const t of [1, -1]) { FRAME[[2 * s, 3 * t, 0]] = FRAME[[2 * s, t, 0]] = ['o', 2]; FRAME[[2 * s, 2 * t, 0]] = ['o', 0]; }
  FRAME[[2 * s, 0, 0]] = ['o', 0];
  for (const x of [-1, 0, 1]) FRAME[[x, 3 * s, 0]] = ['o', 1];
}

// The t keeps JavaScript from sorting the numbers, and saves rely on these names: never rename one.
export const LEGO = {
  t3001: brick('3001', 2, 4, RED), t3002: brick('3002', 2, 3, BLUE), t3003: brick('3003', 2, 2, YELLOW), t2456: brick('2456', 2, 6, RED), t3007: brick('3007', 2, 8, BLUE),
  t3005: brick('3005', 1, 1, YELLOW), t3004: brick('3004', 1, 2, RED), t3622: brick('3622', 1, 3, GREEN), t3010: brick('3010', 1, 4, BLUE), t3009: brick('3009', 1, 6, YELLOW), t3008: brick('3008', 1, 8, WHITE),

  t3024: plate('3024', 1, 1, YELLOW), t3023: plate('3023', 1, 2, GREY, '3023b'), t3710: plate('3710', 1, 4, GREY), t3666: plate('3666', 1, 6, GREY), t3460: plate('3460', 1, 8, GREY),
  t3022: plate('3022', 2, 2, RED), t3021: plate('3021', 2, 3, GREY), t3020: plate('3020', 2, 4, BLUE), t3795: plate('3795', 2, 6, GREY), t3034: plate('3034', 2, 8, GREY),
  t3031: plate('3031', 4, 4, GREEN), t3032: plate('3032', 4, 6, GREEN), t3035: plate('3035', 4, 8, GREEN),

  t6541: holed('6541', 1, GREY), t3700: holed('3700', 2, RED), t32000: { ...brick('32000', 1, 2, GREY, { kind: 'holed', holes: [-0.5, 0.5] }), name: '1x2 çift', real: 'Technic Brick 1 x 2 with 2 Holes' },
  t3701: holed('3701', 4, YELLOW), t3894: holed('3894', 6, GREY), t3702: holed('3702', 8, GREY), t2730: holed('2730', 10, GREY), t3895: holed('3895', 12, GREY), t3703: holed('3703', 16, GREY),

  t43857: beam('43857', 2), t32523: beam('32523', 3), t32316: beam('32316', 5), t32524: beam('32524', 7),
  t40490: beam('40490', 9), t32525: beam('32525', 11), t41239: beam('41239', 13), t32278: beam('32278', 15),
  t32140: angled('32140', 'L 2x4', 'Liftarm L-Shape 2 x 4', YELLOW, [[0, 0, 0, '+', 2], ...column(4, 'o', 2).slice(1), [-1, 3, 0, 'o', 2]]),
  t32526: angled('32526', 'L 3x5', 'Liftarm L-Shape 3 x 5', YELLOW, [...column(5, 'o', 2), [-1, 4, 0, 'o', 2], [-2, 4, 0, 'o', 2]]),
  t60484: angled('60484', 'T 3x3', 'Liftarm T-Shape 3 x 3', YELLOW, [...column(3, 'o', 2), [-1, 2, 0, 'o', 2], [1, 2, 0, 'o', 2]]),
  t64179: angled('64179', 'Çerçeve', 'Liftarm Frame 5 x 7', GREY, box([-2, 2], [-3, 3], [0, 0], FRAME).filter((c) => c[3])),

  t2780: pin('2780', 'Pim', 'Pin with Friction', BLACK, ['pin', 'pin']),
  t6558: pin('6558', 'Uzun pim', 'Pin 3L with Friction', BLUE, ['pin', 'pin', 'pin']),
  t43093: pin('43093', 'Akslı pim', 'Axle Pin with Friction', BLUE, ['pin', 'axle']),
  t3673: pin('3673', 'Döner pim', 'Pin without Friction', GREY, ['smooth', 'smooth']),
  t32556: pin('32556', 'Uzun döner', 'Pin 3L without Friction', TAN, ['smooth', 'smooth', 'smooth']),

  t32062: axle('32062', 2, RED), t4519: axle('4519', 3, GREY), t3705: axle('3705', 4, BLACK), t32073: axle('32073', 5, GREY), t3706: axle('3706', 6, BLACK),
  t44294: axle('44294', 7, GREY), t3707: axle('3707', 8, BLACK), t3737: axle('3737', 10, BLACK), t3708: axle('3708', 12, BLACK),

  t10928: gear('10928', 8, DARK), t94925: gear('94925', 16, GREY), t3648: gear('3648', 24, DARK, false, '3648b'), t3649: gear('3649', 40, GREY),
  t32270: gear('32270', 12, BLACK, true), t32269: gear('32269', 20, TAN, true), t46372: gear('46372', 28, DARK, true), t32498: gear('32498', 36, BLACK, true),

  t3713: { ...link('3713', 'Burç', 'Bush', [[0, 0, 0, '+', 1]], undefined, RED), round: true },
  t59443: { ...link('59443', 'Aks eki', 'Axle Joiner Inline', column(2, '+', 1), [0, 0.5, 0], RED), shop: ['6538c'] },
  t6536: link('6536', 'Çapraz 2', 'Axle and Pin Connector Perpendicular', [[0, 0, 0, '+', 0], [0, 0, -1, 'o', 1]]),
  t42003: link('42003', 'Çapraz 3', 'Axle and Pin Connector 3L, 2 Pin Holes', [[0, 0, -1, 'o', 1], [0, 0, 0, 'o', 1], [0, 0, 1, '+', 0]]),
  t32184: link('32184', 'Çift çapraz', 'Axle and Pin Connector 3L, Center Pin Hole', [[0, 0, -1, '+', 0], [0, 0, 0, 'o', 1], [0, 0, 1, '+', 0]]),

  t4185: wheel('4185', '2815', 'Küçük teker', 'Wedge Belt Wheel + Tire', 1.9, 0.8, [[0, '+']], '4185a'),
  t56145: wheel('56145', '44309', 'Orta teker', 'Wheel 30.4 x 20 + Tire 43.2 x 22', 2.7, 2, [[-1, '+'], [0, '+'], [1, '.']]),
  t32020: wheel('32020', '32019', 'Büyük teker', 'Wheel 43.2 x 18 + Tire 62.4 x 20', 3.91, 3, [[-2, '.'], [-1, '+'], [0, '+'], [1, '.']]),

  t22169: { kind: 'drive', drive: 'motor', name: 'L motor', real: 'Powered Up Large Motor (88013)', ids: ['22169'], shop: ['bb0959c01'], mass: 4, color: WHITE,
    cells: [...box([-1, 1], [-7, 0], [-1, 1], L_MOTOR), ...box([-1, 1], [-6, -2], [2, 2]), ...box([-1, 1], [-6, -2], [-2, -2])], model: [{ file: '22169', turn: [1, -3, 2] }] },
  t99498: { kind: 'drive', drive: 'servo', name: 'Servo motor', real: 'Power Functions Servo Motor (88004)', ids: ['99498'], shop: ['99498c01'], mass: 4, color: GREY, mirror: 0,
    cells: box([-1, 1], [-6, 0], [-1, 3], SERVO), model: [{ file: '99498', turn: [1, -3, 2], move: [0, 0.5, 0] }] },
};
for (const part of Object.values(LEGO)) { part.lego = true; part.units = part.shaft ? part.shaft.map((s, y) => [0, y, 0, s, 1]) : part.cells; part.solids ??= solids(part); }

// Few simple shapes standing in for a part: boxes as {centre, half}, drums along Y as {centre, radius, half}.
function solids({ shaft, round, radius, cells }) {
  if (shaft) return [{ centre: [0, (shaft.length - 1) / 2, 0], radius: 0.3, half: shaft.length / 2 }];
  if (round) { const ys = cells.map((c) => c[1]), lo = Math.min(...ys), hi = Math.max(...ys); return [{ centre: [0, (lo + hi) / 2, 0], radius: radius ?? 0.45, half: (hi - lo + 1) / 2 }]; }
  const left = new Set(cells.map((c) => c.slice(0, 3).join())), out = [];
  for (const cell of cells) {
    const lo = cell.slice(0, 3), hi = [...lo];
    if (!left.has(lo.join())) continue;
    const inside = () => box(...[0, 1, 2].map((a) => [lo[a], hi[a]])).map((c) => c.join());
    for (const a of [1, 0, 2]) for (const [end, way] of [[hi, 1], [lo, -1]]) {
      do end[a] += way; while (inside().every((k) => left.has(k)));
      end[a] -= way;
    }
    for (const k of inside()) left.delete(k);
    out.push({ centre: lo.map((v, a) => (v + hi[a]) / 2), half: lo.map((v, a) => (hi[a] - v + 1) / 2) });
  }
  return out;
}

// LEGO's own colours by LDraw number, as printed in the LDraw palette.
export const LEGO_COLORS = {
  [BLACK]: [0.106, 0.165, 0.204], [BLUE]: [0.118, 0.353, 0.659], [GREEN]: [0, 0.522, 0.169], [RED]: [0.706, 0, 0], [YELLOW]: [0.98, 0.784, 0.039], [WHITE]: [0.957, 0.957, 0.957],
  [TAN]: [0.843, 0.729, 0.549], 25: [0.839, 0.475, 0.137], [GREY]: [0.588, 0.588, 0.588], [DARK]: [0.392, 0.392, 0.392], [RUBBER]: [0.13, 0.14, 0.16],
};

// Where to see (and buy) the real thing.
export const partLinks = ({ ids, shop = ids }) => shop.map((id) => ({ id, url: `https://www.bricklink.com/v2/catalog/catalogitem.page?P=${id}` }));
export const officialLink = ({ ids }) => `https://www.lego.com/pick-and-build/pick-a-brick?query=${ids[0]}`;

// ---------- meshes ----------
// assets/lego.bin: header length, header {type: [{colour, vertices, indices, offset}]}, then per mesh
// positions (int16, 1/2000 cell), normals (int8, padded to 4) and triangles (uint16).
export function readMeshes(buffer) {
  const size = new DataView(buffer).getUint32(0, true), header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))), out = {};
  for (const [type, list] of Object.entries(header)) out[type] = list.map(({ colour, vertices, indices, offset }) => {
    const at = 4 + size + offset, p = new Int16Array(buffer, at, vertices * 3), n = new Int8Array(buffer, at + vertices * 6, vertices * 4), v = new Float32Array(vertices * 6);
    for (let i = 0; i < vertices; i++) for (let k = 0; k < 3; k++) { v[i * 6 + k] = p[i * 3 + k] / 2000; v[i * 6 + 3 + k] = n[i * 4 + k] / 127; }
    const tail = at + vertices * 10 + (vertices % 2 ? 2 : 0);
    return { colour, v, idx: new Uint16Array(buffer, tail, indices) };
  });
  return out;
}
