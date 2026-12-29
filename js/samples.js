// Ready-made machines from the menu.
import { sampleCar } from './machine.js';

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

export const SAMPLES = [
  { name: 'Araba', parts: sampleCar, hint: 'WASD ile sür' },
  { name: 'Vinç', parts: crane, hint: 'Q / E kolu kaldırır, R / F döndürür' },
  { name: 'Mancınık', parts: catapult, hint: 'Q tuşuna basılı tut, topu fırlat' },
  { name: 'Asansör', parts: elevator, hint: 'Q yukarı, E aşağı' },
];
