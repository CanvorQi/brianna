// Ready-made machines from the menu.
import { sampleCar, rotateParts } from './machine.js';

const block = (x, y, z, color) => ({ type: 'block', cell: [x, y, z], dir: 0, ...(color !== undefined && { color }) });
const beam = (x, y, z, dir, color) => ({ type: 'beam', cell: [x, y, z], dir, ...(color !== undefined && { color }) });

const crane = () => [
  ...[-2, -1, 0, 1, 2].flatMap((x) => [beam(x, 0, -4, 4), beam(x, 0, 0, 4)]),
  { type: 'servo', cell: [0, 1, 0], dir: 2, angle: 150, speed: 1, torque: 200, control: 'rf' },
  { type: 'motor', cell: [0, 2, 0], dir: 0, speed: 3, torque: 120, control: 'keys' },
  block(0, 3, 0, 1), block(0, 4, 0, 1), block(0, 5, 0, 1),
  { type: 'gear', cell: [1, 2, 0], dir: 0 }, { type: 'bigGear', cell: [1, 4, 0], dir: 0 }, { type: 'lock', cell: [2, 4, 0], dir: 0 },
  beam(2, 4, 1, 4), block(2, 4, 5, 0), block(2, 4, 6, 0), block(2, 4, -1, 7), block(2, 4, -2, 7), block(2, 5, -2, 7),
];
const catapult = () => [
  ...[-1, 0, 1].flatMap((x) => [beam(x, 0, -2, 4), beam(x, 0, 2, 4)]),
  block(0, 1, 0, 4), block(0, 2, 0, 4),
  { type: 'servo', cell: [0, 3, 0], dir: 0, angle: 100, speed: 9, torque: 300, center: true, control: 'keys' },
  beam(1, 3, 0, 5), block(1, 3, -4), block(1, 3, -5), block(1, 4, -5), block(1, 4, -3), block(0, 4, -3), block(0, 4, -4), block(2, 4, -3), block(2, 4, -4),
  { type: 'ball', cell: [1, 4, -4], dir: 0, color: 1 },
];
const elevator = () => [
  ...[-1, 0, 1].map((x) => beam(x, 0, -2, 4)),
  { type: 'piston', cell: [0, 1, 0], dir: 2, reach: 4, speed: 0.8, force: 800, control: 'keys' },
  ...[-1, 0, 1].map((x) => beam(x, 3, -2, 4, 3)),
  ...[[-1, -2], [1, -2], [-1, 1], [1, 1]].map(([x, z]) => block(x, 4, z, 6)),
  { type: 'ball', cell: [0, 4, 0], dir: 0, color: 0 },
];

// Steered in front, sprung on all four corners. The shocks hang from a cross beam at each end.
const offroader = () => [
  ...[-1, 0, 1].flatMap((x) => [beam(x, 2, -4, 4, 1), beam(x, 2, 0, 4, 1)]),
  ...[-1, 0, 1].map((x) => block(x, 3, 3, 1)), beam(-2, 4, 3, 0, 7), block(2, 4, 3, 7), beam(-2, 3, -3, 0, 7), block(2, 3, -3, 7),
  ...[3, -3].flatMap((x) => [
    { type: 'shock', cell: [x, 4, 3], dir: 3 }, { type: 'steering', cell: [x, 2, 3], dir: 3 }, { type: 'shock', cell: [x, 3, -3], dir: 3 },
    ...[3, -3].flatMap((z) => [{ type: 'motor', cell: [x, 1, z], dir: x > 0 ? 0 : 1, control: 'drive' }, { type: 'wheel', cell: [x + Math.sign(x), 1, z], dir: 0 }]),
  ]),
  ...[-1, 0, 1].flatMap((x) => [block(x, 3, 0, 6), block(x, 3, -1, 6)]), block(-1, 4, -1, 6), block(0, 4, -1, 6), block(1, 4, -1, 6),
];

export const SAMPLES = [
  { name: 'Araba', parts: sampleCar, hint: 'WASD ile sür' },
  { name: 'Arazi arabası', parts: offroader, hint: 'WASD ile sür, devrilirse Z ile düzelt' },
  { name: 'Vinç', parts: crane, hint: 'Q / E kolu kaldırır, R / F döndürür' },
  { name: 'Mancınık', parts: catapult, hint: 'Q tuşuna basılı tut, topu fırlat' },
  { name: 'Asansör', parts: elevator, hint: 'Q yukarı, E aşağı' },
];

// ---------- block mode: nothing holds these together but their weight ----------
const cube = (x, y, z, color) => ({ type: 'cube', cell: [x, y, z], dir: 0, color });
const plank = (x, y, z, dir, color) => ({ type: 'plank', cell: [x, y, z], dir, color });
// Pairs of planks laid crosswise, layer on layer.
const tower = () => [...Array.from({ length: 6 }, (_, y) => [0, 3].map((s) => (y % 2 ? plank(s - 2, y, -2, 4, 2) : plank(-2, y, s - 2, 0, 1)))).flat(), cube(-1, 6, -2, 0), cube(0, 6, -2, 4), cube(-1, 6, 1, 4), cube(0, 6, 1, 0)];
const gate = () => [
  ...[-3, 2].flatMap((x) => [0, 1, 2, 3].flatMap((y) => [cube(x, y, 0, y % 2 ? 4 : 6), cube(x + 1, y, 0, y % 2 ? 6 : 4)])),
  plank(-3, 4, 0, 0, 1), plank(1, 4, 0, 0, 1), { type: 'longBlock', cell: [-1, 5, 0], dir: 0, color: 0 }, cube(-3, 5, 0, 3), cube(3, 5, 0, 3),
];
// A cylinder rolls down two ramps as soon as the machine runs and starts the row.
const dominoes = () => [
  ...[0, 1].flatMap((x) => [cube(x, 0, -6, 4), cube(x, 0, -5, 4), { type: 'ramp', cell: [x, 1, -6], dir: 4, color: 1 }, { type: 'ramp', cell: [x, 0, -4], dir: 4, color: 1 }]),
  { type: 'cylinder', cell: [0, 2, -6], dir: 0, material: 'stone' },
  ...Array.from({ length: 10 }, (_, i) => [0, 1].map((x) => ({ type: 'domino', cell: [x, 0, i - 1], dir: 4, color: i % 5 }))).flat(),
];
const pavilion = () => [
  { type: 'arch', cell: [-2, 0, 0], dir: 0, material: 'stone' }, { type: 'arch', cell: [-2, 0, 3], dir: 0, material: 'stone' },
  ...[-3, 2].flatMap((x) => [0, 3].flatMap((z) => [{ type: 'cylinder', cell: [x, 0, z], dir: 2 }, { type: 'cube', cell: [x, 2, z], dir: 0, material: 'ice' }])),
  ...[-2, -1, 0, 1].map((x) => plank(x, 2, 0, 4, 1)), ...[0, 1, 2, 3].flatMap((z) => [{ type: 'roof', cell: [-1, 3, z], dir: 0, color: 0 }]),
  { type: 'cube', cell: [-1, 0, 1], dir: 0, material: 'rubber', color: 2 },
];
export const BLOCK_SAMPLES = [
  { name: 'Kule', parts: tower, hint: 'Çalıştır, sonra top fırlatıp yık' },
  { name: 'Domino', parts: dominoes, hint: 'Çalıştır ve silindirin yuvarlanmasını izle' },
  { name: 'Köşk', parts: pavilion, hint: 'taş, ahşap, buz ve lastik bir arada' },
  { name: 'Kapı', parts: gate, hint: 'Yalnızca ağırlığıyla ayakta durur' },
];

// ---------- Lego mode ----------
const lego = (id, cell, dir, more = {}) => ({ type: `t${id}`, cell, dir, ...more });
// Two motors side by side, each driving one rear wheel through an 8 to 24 tooth gear pair.
const legoCar = () => [1, -1].flatMap((s) => {
  const out = s > 0 ? 0 : 1, y = 2, at = (x, z) => [x * s, y, z * s], own = (x, z) => [x * s, y, z];
  return [
    lego('22169', at(4, 2), out, { spin: 1, speed: 14, torque: 60, reverse: true }),
    lego('41239', [5 * s, y, -4], 4, { spin: 1, color: 10 }),
    lego('2780', at(4, 1), out), lego('2780', at(4, 3), out),
    lego('6558', at(3, -1), out), lego('6558', at(3, -3), out),
    lego('4519', at(4, 2), out), lego('10928', at(6, 2), 0),
    lego('3706', own(4, 0), out), lego('3648', own(6, 0), 0), lego('56145', own(8, 0), out),
    lego('32073', own(5, 7), out), lego('3713', own(6, 7), 0), lego('56145', own(8, 7), out),
  ];
});
// One motor lifting an arm through an 8 to 40 tooth gear pair: slow, but five times as strong.
const legoArm = () => [
  lego('22169', [4, 1, 0], 0, { speed: 6, torque: 80, control: 'keys' }),
  lego('32525', [5, 0, 0], 2, { spin: 1 }), lego('6558', [4, 0, 0], 0), lego('2780', [4, 2, 0], 0),
  lego('32278', [6, 0, -7], 4, { spin: 1 }), lego('32278', [-4, 0, -7], 4, { spin: 1 }), lego('2780', [-3, 0, 0], 1),
  lego('4519', [4, 1, 0], 0), lego('10928', [6, 1, 0], 0),
  lego('3706', [4, 4, 0], 0), lego('3649', [6, 4, 0], 0),
  lego('32140', [7, 4, 0], 4, { spin: 1 }), lego('40490', [8, 4, 1], 4, { spin: 1, color: 9 }), lego('2780', [7, 4, 1], 0), lego('2780', [7, 4, 3], 0),
];
// Technic bricks as a chassis, ordinary bricks on top. Their holes sit between the studs, so all
// studs stand half a cell off along the car.
const upright = (id, x, y, z, more) => lego(id, [x, y, z], 2, more), across = { spin: 1 };
const brickTruck = () => [
  ...[1, -1].flatMap((s) => {
    const out = s > 0 ? 0 : 1, at = (x, z) => [x * s, 2, z * s], own = (x, z) => [x * s, 2, z], x = 5 * s;
    return [
      lego('22169', at(4, 2), out, { spin: 1, speed: 14, torque: 120, reverse: true }), upright('3703', x, 1.8, 4, { color: 14 }),
      lego('2780', at(4, 1), out), lego('2780', at(4, 3), out), lego('6558', at(3, -1), out), lego('6558', at(3, -3), out),
      lego('4519', at(4, 2), out), lego('10928', at(6, 2), 0),
      lego('3706', own(4, 0), out), lego('3648', own(6, 0), 0), lego('56145', own(8, 0), out),
      lego('32073', own(5, 8), out), lego('3713', own(6, 8), 0), lego('56145', own(8, 8), out),
      upright('3008', x, 3, 0, { color: 8 }), upright('3008', x, 3, 8, { color: 8 }),
      upright('3010', x, 4.2, -2, { color: 8 }), upright('3008', x, 4.2, 4, { color: 8 }), upright('3010', x, 4.2, 10, { color: 8 }),
    ];
  }),
  // Two bridges tie the sides together: 8 and 3 studs long, joined by a brick over the seam.
  ...[-3, 11].flatMap((z) => [upright('3034', -1.5, 5.4, z, { ...across, color: 9 }), upright('3021', 4, 5.4, z, { ...across, color: 9 }), upright('3001', 2.5, 5.8, z, { ...across, color: 10 })]),
  upright('3001', -2.5, 5.8, 11, { ...across, color: 10 }), upright('3003', -3.5, 5.8, -3, { color: 10 }),
  upright('3007', -0.5, 7, 11, { ...across, color: 13 }),
];
export const LEGO_SAMPLES = [
  { name: 'Tuğla kamyon', parts: brickTruck, hint: 'WASD ile sür. Delikli tuğlalar motorlarla klasik tuğlaları birleştirir' },
  { name: 'Technic araba', parts: legoCar, hint: 'WASD ile sür. Arka tekerleri 8 ve 24 dişli çiftleri çevirir' },
  { name: 'Dişli kol', parts: legoArm, hint: 'Q / E kolu kaldırır, indirir. 8 ve 40 dişli gücü beş katına çıkarır' },
];

// ---------- crash mode: cars built to be wrecked, set up in scenes ----------
const place = (parts, dx, dz, turns = 0) => {
  let out = parts;
  for (let i = 0; i < turns; i++) out = rotateParts(out);
  return out.map((p) => ({ ...p, cell: [p.cell[0] + dx, p.cell[1], p.cell[2] + dz] }));
};
// A chassis of beams `rows` long, 3 wide, with a driven wheel pair at each of `axles`; nose towards +z.
const chassis = (rows, axles, motor, color) => [
  ...[-1, 0, 1].flatMap((x) => Array.from({ length: rows }, (_, i) => beam(x, 1, -2 + i * 4, 4, color))),
  ...axles.flatMap((z) => [1, -1].flatMap((s) => [{ type: 'motor', cell: [2 * s, 1, z], dir: s > 0 ? 0 : 1, ...motor }, { type: 'wheel', cell: [3 * s, 1, z], dir: 0 }])),
];
const row = (y, z, color, xs = [-1, 0, 1]) => xs.map((x) => block(x, y, z, color));
// Small and quick, with a bumper all round.
const bumperCar = (color = 0) => [
  ...chassis(1, [-2, 1], { speed: 18, torque: 50 }, color), ...row(1, 2, 7), ...row(1, -3, 7),
  ...row(2, -1, color), ...row(2, 0, color), ...row(3, -1, color),
];
// Heavy: three axles, a tall cab and a load of blocks.
const truck = () => [
  ...chassis(2, [-2, 1, 5], { speed: 9, torque: 120 }, 4), ...row(1, 6, 7),
  ...[2, 3, 4].flatMap((y) => [...row(y, 5, 3), ...row(y, 4, 3)]),
  ...[-2, -1, 0, 1, 2].flatMap((z) => [...row(2, z, 1), ...(z < 2 ? row(3, z, 1) : [])]),
];
// Long and low, very fast, with a rear wing on two posts.
const racer = () => [
  ...chassis(2, [-1, 4], { speed: 28, torque: 40 }, 0), ...row(1, 6, 0),
  ...row(2, 3, 0), ...row(2, 2, 0), ...row(2, 1, 0),
  block(-1, 2, -2, 7), block(1, 2, -2, 7), ...row(3, -2, 7),
];
// Twelve cells long and hollow: lots to break.
const bus = () => [
  ...chassis(3, [-1, 7], { speed: 12, torque: 120 }, 6),
  ...[2, 3].flatMap((y) => Array.from({ length: 12 }, (_, i) => i - 2).flatMap((z) => (z === -2 || z === 9 ? row(y, z, 6) : [block(-1, y, z, y === 3 ? 5 : 6), block(1, y, z, y === 3 ? 5 : 6)]))),
  ...Array.from({ length: 12 }, (_, i) => i - 2).flatMap((z) => row(4, z, 6)),
];

export const CRASH_SAMPLES = [
  { name: 'Kafa kafaya', parts: () => [...place(bumperCar(0), 0, -12), ...place(bumperCar(5), 0, 12, 2)], hint: 'İkisini de seç (V, Shift ile), hızı ayarla ve çalıştır' },
  { name: 'Kamyon ve araba', parts: () => [...place(truck(), 0, -16), ...place(bumperCar(2), 0, 12, 2)], hint: 'İkisini seç ya da birini seçip ötekini kendin sür' },
  { name: 'Yandan çarpma', parts: () => [...place(bus(), 4, 2, 1), ...place(racer(), 0, -24)], hint: 'Yarış arabasını seç, 90 km/sa ile otobüse yolla' },
  { name: 'Zincirleme', parts: () => [...place(bumperCar(1), 0, 12), ...place(bumperCar(4), 0, 4), ...place(truck(), 0, -16)], hint: 'Kamyonu seç ve öndekilere çarptır' },
  { name: 'Duvara', parts: () => place(racer(), 0, 0), hint: 'Tam gaz sür ya da seçip 90 km/sa ile duvara yolla' },
];
