import { clamp, lerp, add, sub, scale, mad, len, lerp3, cameraBasis, deltaAngle, RAD } from './math.js';
import { Renderer } from './render.js';
import { Machine, PARTS, SETTINGS, CELL, COLORS, DIRS, CONTROLS, cellsOf, sampleCar, rotateParts, mirrorParts, arrange } from './machine.js';
import { Simulation, loadPhysics } from './sim.js';
import { Stage, SCENERY, PAD } from './stage.js';
import { drawPart, drawGhost, drawHighlight, GHOST } from './draw.js';
import { SAMPLES } from './samples.js';
import { readGarage, writeGarage, sameName } from './garage.js';
import { playSplash, bell, sound } from './splash.js';

const $ = (s) => document.querySelector(s);
const body = document.body, canvas = $('#view');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SAVE_KEY = 'brianna.machine', REACH = PAD + 6, MAX_HEIGHT = 30, CLICK_SLOP = 7;

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
if (matchMedia('(pointer: coarse)').matches) body.classList.add('touch');

let renderer, stage, sim = null, tool = 'block', turn = 0, selection = [], hover = null, history = [], future = [], warmed = false;
const machine = new Machine();
const keys = new Set(), stick = { x: 0, y: 0 }, pointers = new Map(), pointer = { x: 0, y: 0, inside: false };
// Key pairs for motors, servos and pistons: [forward, backward].
const CHANNELS = { keys: ['KeyQ', 'KeyE'], rf: ['KeyR', 'KeyF'], tg: ['KeyT', 'KeyG'] };
const pads = { keys: 0, rf: 0, tg: 0 }; // the same pairs as on-screen buttons
let gesture = null;
let stamp = null;          // {parts, moving}: an assembly waiting to be put down
let paint = 0;             // index into COLORS, or null for a part's own colour
let adding = false;        // touch: taps add to the selection
let openName = '';         // name of the saved machine being worked on
const camera = { target: [0, 0.8, 0], yaw: 40, pitch: 24, distance: 8, fov: 50 };
let buildView = null;
const screenName = () => body.dataset.screen;

function fail(message) { const e = $('#error'); e.textContent = message; e.hidden = false; }

// ---------- start-up ----------
async function boot() {
  [...'Brianna'].forEach((ch, i) => { const b = document.createElement('b'); b.textContent = ch; b.style.setProperty('--i', i); $('h1').append(b); });
  try { renderer = new Renderer(canvas); } catch (e) {
    console.error(e);
    return fail('Oyunu açmak için tarayıcının WebGL 2 desteklemesi gerekiyor. Tarayıcını güncelleyip tekrar dene.');
  }
  stage = new Stage(renderer);
  machine.load(Machine.parse(readSave()) ?? sampleCar());
  history = [machine.serialize()];
  buildTools(); buildSamples(); refreshKeys();
  const ready = loadPhysics();
  ready.catch((e) => { console.error(e); fail('Fizik motoru yüklenemedi. Bağlantını kontrol edip sayfayı yenile.'); });

  let last = performance.now(), slow = 0;
  requestAnimationFrame(function frame(now) {
    requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 0, 0.1); last = now;
    if (document.hidden) return;
    // Trade sharpness for smoothness on weak GPUs.
    slow = dt > 0.026 ? slow + dt : Math.max(0, slow - dt * 0.5);
    if (slow > 2.5 && renderer.resolution > 0.55) { renderer.resolution *= 0.82; slow = 0; }
    tick(dt, now / 1000);
  });
  await playSplash($('#splash'), ready, () => { body.dataset.screen = 'menu'; });
}

async function go(screen) {
  $('#wipe').classList.add('on');
  await wait(560);
  stop(); keys.clear(); setTool('block');
  body.dataset.screen = screen;
  $('#wipe').classList.remove('on');
}

// ---------- saving and undo ----------
function readSave() { try { return localStorage.getItem(SAVE_KEY); } catch { return null; } }
function store() { try { localStorage.setItem(SAVE_KEY, machine.serialize()); } catch { /* private mode: play on without saving */ } }
function commit() {
  const now = machine.serialize();
  if (now === history.at(-1)) return;
  history.push(now); if (history.length > 100) history.shift();
  future = [];
  store();
}
function undo() {
  if (sim) return;
  if (stamp) return cancelStamp();
  if (history.length < 2) return toast('Geri alınacak bir şey yok');
  future.push(history.pop());
  restore();
}
function redo() {
  if (sim || stamp) return;
  if (!future.length) return toast('Yinelenecek bir şey yok');
  history.push(future.pop());
  restore();
}
function restore() { machine.load(JSON.parse(history.at(-1))); select([]); store(); }
function replaceMachine(parts) { stop(); stamp = null; setTool('block'); machine.load(parts); commit(); }

// ---------- frame ----------
function tick(dt, time) {
  const screen = screenName();
  if (screen === 'splash' && warmed && !$('#splash.leave')) return; // leave the GPU to the logo
  warmed = true;
  renderer.beginDynamic();
  if (screen !== 'game') {
    const wide = canvas.clientWidth > canvas.clientHeight;
    const view = cameraBasis(205 + Math.sin(time * 0.15) * 22, 16);
    // Slide the view so the car sits beside the title rather than under it.
    const focus = wide ? mad([0, 1, 0], view.r, -2.3) : mad([0, 1, 0], view.u, -1);
    drawMachine();
    stage.drawLoose(renderer, SCENERY.loose.map((item) => ({ item, pos: item.pos, quat: [0, 0, 0, 1] })));
    return renderer.render(stage, { ...view, pos: mad(focus, view.f, wide ? -7 : -9.5), fov: 50 }, [0, 0, 0]);
  }
  const paused = dialogOpen();
  if (!paused) {
    if (sim) { sim.update(dt, driveInput()); followMachine(dt); }
    else panWithKeys(dt);
  }
  updateCamera();
  drawMachine();
  stage.drawLoose(renderer, sim ? sim.loose : SCENERY.loose.map((item) => ({ item, pos: item.pos, quat: [0, 0, 0, 1] })));
  if (!sim && !paused) drawTool();
  renderer.render(stage, camera, camera.target);
}

function drawMachine() {
  if (sim) for (const b of sim.bodies) for (const p of b.parts) drawPart(renderer, p, b, sim.slides.get(p)?.value);
  else for (const p of machine.parts) drawPart(renderer, p);
}
function drawTool() {
  for (const p of selection) drawHighlight(renderer, p, GHOST.select);
  hover = pointer.inside && !gesture?.moved ? pick(pointer.x, pointer.y) : null;
  if (!hover) return;
  if (stamp) { const s = stampAt(hover); for (const p of s.parts) drawGhost(renderer, p, s.ok ? GHOST.ok : GHOST.bad); }
  else if (tool === 'delete') { if (hover.part) drawHighlight(renderer, hover.part, GHOST.bad); }
  else if (tool === 'select' || tool === 'paint') { if (hover.part && !selection.includes(hover.part)) drawHighlight(renderer, hover.part, GHOST.select); }
  else { const p = proposal(hover); drawGhost(renderer, p.part, p.ok ? GHOST.ok : GHOST.bad); }
}

// ---------- camera ----------
function updateCamera() {
  camera.fov = canvas.clientWidth < canvas.clientHeight ? 74 : 50; // upright phones need a wider view
  Object.assign(camera, cameraBasis(camera.yaw, camera.pitch));
  camera.pos = mad(camera.target, camera.f, -camera.distance);
  camera.pos[1] = Math.max(0.25, camera.pos[1]);
}
function moveTarget(delta) {
  const t = add(camera.target, delta), r = REACH * CELL;
  camera.target = [clamp(t[0], -r, r), clamp(t[1], 0, MAX_HEIGHT * CELL), clamp(t[2], -r, r)];
}
function axes() {
  const on = (...c) => c.some((k) => keys.has(k));
  return {
    x: clamp(stick.x + on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), -1, 1),
    y: clamp(stick.y + on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), -1, 1),
  };
}
function panWithKeys(dt) {
  const { x, y } = axes();
  if (!x && !y) return;
  const flat = cameraBasis(camera.yaw, 0), s = dt * camera.distance * 0.7;
  moveTarget(add(scale(flat.r, x * s), scale(flat.f, y * s)));
}
function driveInput() {
  const { x, y } = axes();
  const input = { drive: y, steer: x };
  for (const c in CHANNELS) input[c] = clamp(pads[c] + keys.has(CHANNELS[c][0]) - keys.has(CHANNELS[c][1]), -1, 1);
  return input;
}
function followMachine(dt) {
  if (!sim.main) return;
  const v = sim.velocity(sim.main), speed = Math.hypot(v[0], v[2]);
  camera.target = lerp3(camera.target, add(sim.main.pos, [0, 0.5, 0]), 1 - Math.exp(-9 * dt));
  if (speed > 1.5 && !gesture) {
    // Swing in behind the direction of travel, but stay put while backing up.
    const off = deltaAngle(camera.yaw, Math.atan2(v[0], v[2]) / RAD);
    if (Math.abs(off) < 120) camera.yaw += off * (1 - Math.exp(-1.6 * dt));
  }
  $('#speed').textContent = `${Math.round(len(v) * 3.6)} km/sa`;
}

// ---------- building ----------
function pick(x, y) {
  const w = canvas.clientWidth, hh = canvas.clientHeight, t = Math.tan(camera.fov * RAD / 2);
  const dir = add(camera.f, add(scale(camera.r, (x / w * 2 - 1) * t * w / hh), scale(camera.u, (1 - y / hh * 2) * t)));
  const origin = [camera.pos[0] / CELL, camera.pos[1] / CELL - 0.5, camera.pos[2] / CELL];
  const ground = dir[1] < -1e-4 ? (-0.5 - origin[1]) / dir[1] : Infinity;
  const hit = machine.raycast(origin, dir, ground);
  if (hit) return hit;
  if (!Number.isFinite(ground)) return null;
  const p = mad(origin, dir, ground), cell = [Math.round(p[0]), 0, Math.round(p[2])];
  return Math.abs(cell[0]) <= PAD && Math.abs(cell[2]) <= PAD ? { cell, normal: 2, ground: true } : null;
}
function proposal(hit) {
  const cell = hit.ground ? hit.cell : add(hit.cell, DIRS[hit.normal]);
  const p = machine.propose(tool, cell, hit.normal, turn, !!hit.ground);
  p.ok &&= inReach(p.part);
  return p;
}
const inReach = (part) => cellsOf(part).every((c) => Math.abs(c[0]) <= REACH && Math.abs(c[2]) <= REACH && c[1] < MAX_HEIGHT);
function stampAt(hit) {
  const parts = arrange(stamp.parts, hit.ground ? hit.cell : add(hit.cell, DIRS[hit.normal]), hit.normal);
  return { parts, ok: parts.every((p) => machine.fits(p) && inReach(p)) };
}
function liftMachine() {
  const lift = machine.liftAboveGround();
  if (lift) { moveTarget([0, lift * CELL, 0]); toast('Yer açmak için makine yükseldi'); }
}

// ---------- selection, copying and paint ----------
function pickUp(moving) {
  if (!selection.length) return toast('Önce parça seç');
  stamp = { parts: selection.map((p) => ({ ...p })), moving };
  if (moving) for (const p of selection) machine.remove(p); // committed only once it is put down again
  select([]); refreshContext();
}
function cancelStamp() {
  if (!stamp) return;
  if (stamp.moving) machine.load(JSON.parse(history.at(-1)));
  stamp = null; refreshContext();
}
function putDown(hit) {
  const { parts, ok } = stampAt(hit);
  if (!ok) return toast('Buraya sığmıyor');
  const placed = parts.map((p) => machine.add(p));
  liftMachine(); commit(); bell(620, 0, 0.04, 0.35); bell(780, 0.07, 0.04, 0.35);
  if (stamp.moving) { stamp = null; select(placed); }
}
function mirrorStamp() {
  if (!stamp) return;
  // Flip along whichever ground axis runs across the screen, so left and right trade places.
  stamp.parts = mirrorParts(stamp.parts, Math.abs(camera.r[0]) >= Math.abs(camera.r[2]) ? 0 : 2);
}
function removeSelection() { for (const p of selection) machine.remove(p); select([]); commit(); bell(330, 0, 0.04, 0.3); }
function colour(parts, color) {
  for (const p of parts) { if (color === null) delete p.color; else p.color = color; }
  commit(); bell(880, 0, 0.03, 0.25);
}
function removePart(part) {
  select(selection.filter((p) => p !== part));
  machine.remove(part); commit(); bell(330, 0, 0.04, 0.3);
}
function useTool(x, y, forceDelete) {
  const hit = pick(x, y);
  if (stamp) return forceDelete ? cancelStamp() : hit && putDown(hit);
  const many = adding || keys.has('ShiftLeft') || keys.has('ShiftRight');
  if (!hit) return many || select([]);
  if (forceDelete || tool === 'delete') return hit.part && removePart(hit.part);
  if (tool === 'paint') return hit.part && colour([hit.part], paint);
  if (tool === 'select') {
    if (!many) return select(hit.part ? [hit.part] : []);
    return hit.part && select(selection.includes(hit.part) ? selection.filter((p) => p !== hit.part) : [...selection, hit.part]);
  }
  const { part, ok } = proposal(hit);
  if (!ok) return toast('Buraya sığmıyor');
  const placed = machine.add(part);
  liftMachine();
  commit(); bell(620 + Math.random() * 120, 0, 0.04, 0.35);
  select(SETTINGS[placed.type] ? [placed] : []);
}

// ---------- running ----------
function start() {
  if (sim) return;
  cancelStamp();
  if (!machine.parts.length) return toast('Önce birkaç parça yerleştir');
  select([]);
  buildView = { target: camera.target, yaw: camera.yaw, pitch: camera.pitch, distance: camera.distance };
  sim = new Simulation(machine, SCENERY);
  camera.distance = Math.max(camera.distance, 9);
  buildPad();
  if (sim.jammed.length) toast(`${PARTS[sim.jammed[0].type].name} kilitli: hareket ettireceği parça gövdeye de bağlı`);
  else if (sim.idle.length) toast(`${PARTS[sim.idle[0].type].name} boşta: ucuna bir parça tak`);
  else if (sim.looseGears.length) toast('Dişliler birbirini çevirmiyor: ikisinin mili de aynı gövdeye bağlı olmalı');
  bell(523, 0, 0.05, 0.5); bell(784, 0.09, 0.05, 0.6);
  modeChanged();
}
function stop() {
  if (!sim) return;
  sim.dispose(); sim = null;
  Object.assign(camera, buildView);
  bell(784, 0, 0.04, 0.4); bell(523, 0.09, 0.04, 0.5);
  modeChanged();
}
function modeChanged() {
  body.classList.toggle('running', !!sim);
  $('#run').textContent = sim ? 'Durdur' : 'Çalıştır';
  releaseControls(); refreshContext();
}
function releaseControls() { stick.x = stick.y = pads.keys = pads.rf = pads.tg = 0; $('#stick i').style.transform = ''; }
const toggleRun = () => (sim ? stop() : start());

// ---------- interface ----------
let toastTimer = 0;
function toast(text, time = 2600) {
  const e = $('#toast'); e.textContent = text; e.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove('on'), time);
}
function refreshKeys() {
  const run = ['Boşluk', 'Çalıştır'];
  const uses = (...c) => machine.parts.some((p) => c.includes(p.control));
  const list = sim ? [...(uses('left', 'right', 'drive', 'steer') ? [['WASD', 'Sür']] : []), ...usedChannels().map((c) => [CONTROLS[c], channelNames(c)]), ['Boşluk', 'Durdur']]
    : stamp ? [['Sol tık', 'Koy'], ['R', 'Döndür'], ['M', 'Aynala'], ['Esc', 'Vazgeç']]
      : tool === 'select' ? [['Shift', 'Birden fazla seç'], ['C', 'Kopyala'], ['G', 'Taşı'], ['Delete', 'Sil'], run]
        : tool === 'paint' ? [['Sol tık', 'Boya'], run]
          : tool === 'delete' ? [['Sol tık', 'Sil'], run]
            : [['Sol tık', 'Yerleştir'], ['R', 'Döndür'], ['Sağ tık', 'Sil'], run];
  $('#keys').replaceChildren(...list.flatMap(([k, t]) => { const e = document.createElement('kbd'); e.textContent = k; return [e, ` ${t} `]; }));
}

const svg = (inner) => `<svg viewBox="0 0 32 32" fill="none" stroke="#59381f" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${inner}</svg>`;
const ICONS = {
  block: '<rect x="6" y="6" width="20" height="20" rx="3" fill="#a9c6e2"/><circle cx="16" cy="16" r="4.5"/>',
  beam: '<rect x="1.5" y="11" width="29" height="10" rx="3" fill="#f5d08a"/><path d="M7 16h.01M13 16h.01M19 16h.01M25 16h.01" stroke-width="4"/>',
  motor: '<rect x="3" y="7" width="18" height="18" rx="3" fill="#eba9b2"/><path d="M8.500 7v18M14 7v18"/><path d="M21 13h8v6h-8z" fill="#ef7f36"/>',
  gear: '<path d="M16 6v-3M16 29v-3M6 16H3M29 16h-3M9 9L7 7M25 25l-2-2M9 23l-2 2M25 7l-2 2" stroke-width="4.500"/><circle cx="16" cy="16" r="8.500" fill="#fab86b"/><circle cx="16" cy="16" r="2.500" fill="#ef7f36"/>',
  bigGear: '<circle cx="16" cy="16" r="13" stroke-width="4" stroke-dasharray="3.400 3.400" stroke-linecap="butt"/><circle cx="16" cy="16" r="11.500" fill="#fab86b"/><path d="M16 9h.01M16 23h.01M9 16h.01M23 16h.01" stroke-width="4"/><circle cx="16" cy="16" r="2.500" fill="#ef7f36"/>',
  lock: '<rect x="6" y="6" width="20" height="20" rx="3" fill="#ccbdae"/><path d="M16 11v10M11 16h10" stroke-width="4"/>',
  servo: '<rect x="4" y="12" width="24" height="16" rx="3" fill="#8cd1bd"/><path d="M16 12V8M16 8l9-4" stroke-width="3.500" stroke="#ef7f36"/><path d="M4 20h24"/>',
  piston: '<rect x="9" y="14" width="14" height="15" rx="2" fill="#b8b3e0"/><path d="M13 14V7h6v7" fill="#dcd6d2"/><path d="M8 5h16" stroke-width="4"/>',
  spring: '<path d="M7 4h18M7 28h18" stroke-width="3.500"/><path d="M10 7l12 3.500-12 3.500 12 3.500-12 3.500 12 3.500" stroke="#c94f55"/>',
  ball: '<circle cx="16" cy="16" r="12" fill="#f79a6b"/><path d="M4.500 13c7 4 16 4 23 0" stroke="#fff" stroke-width="3"/>',
  axle: '<path d="M5 27L27 5" stroke-width="8"/><path d="M5 27L27 5" stroke="#dcd6d2" stroke-width="4"/>',
  wheel: '<circle cx="16" cy="16" r="13" fill="#6b5a60"/><circle cx="16" cy="16" r="7.500" fill="#faedd1"/><circle cx="16" cy="16" r="2" fill="#ef7f36"/>',
  select: '<path d="M8 4l17 12-8 1.500L13 26z" fill="#fff"/>',
  paint: '<path d="M19 13l-4-4L26 3c2 0 3 1 3 3z" fill="#f5d08a"/><path d="M15 9l8 8-3 3-8-8z" fill="#fff"/><path d="M12 12l8 8c-1 6-8 9-16 8 3-3 2-6 3-10 1-3 3-5 5-6z" fill="#eba9b2"/>',
  delete: '<path d="M8 10h16l-1.500 17h-13zM5 10h22M12.500 10V5.500h7V10" fill="#eda78d"/>',
  turn: '<path d="M26 16a10 10 0 1 1-3.200-7.300M23.500 3v6h-6"/>',
  undo: '<path d="M10 5L4 11l6 6M4 11h14a8 8 0 0 1 0 16h-6"/>',
};
function buildTools() {
  const nav = $('#tools');
  const button = (id, name, key, action, mode) => {
    const b = document.createElement('button');
    b.className = 'tool'; b.innerHTML = `${svg(ICONS[id])}<span>${name}</span><small>${key}</small>`;
    if (mode) { b.dataset.tool = id; b.setAttribute('aria-pressed', id === tool); }
    b.onclick = action; nav.append(b);
  };
  Object.entries(PARTS).forEach(([id, p], i) => button(id, p.name, i < 10 ? (i + 1) % 10 : '', () => setTool(id), true));
  nav.append(document.createElement('hr'));
  button('select', 'Seç', 'V', () => setTool('select'), true);
  button('paint', 'Boya', 'B', () => setTool('paint'), true);
  button('delete', 'Sil', 'X', () => setTool('delete'), true);
  button('turn', 'Döndür', 'R', rotatePart);
  button('undo', 'Geri al', '', undo);
}
function setTool(id) {
  cancelStamp();
  tool = id; turn = 0; adding = false;
  if (id !== 'select') selection = [];
  select(selection);
  document.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === id));
  $(`[data-tool=${id}]`).scrollIntoView({ block: 'nearest', inline: 'center' });
}
function rotatePart() {
  if (stamp) { stamp.parts = rotateParts(stamp.parts); return; }
  if (!PARTS[tool]) return toast('Döndürmek için önce bir parça seç');
  if (['block', 'lock', 'ball'].includes(tool)) return toast('Bu parça her yönden aynı');
  turn++;
  if (body.classList.contains('touch')) toast('Sonraki parça döndürüldü');
}

let panelType = null;
function buildSettings(type) {
  if (panelType === type) return; // rebuilding would interrupt a slider being dragged
  panelType = type;
  const { sliders, controls, switches } = SETTINGS[type];
  const change = (key, value) => { for (const p of tuned()) p[key] = value; refreshSettings(); };
  const chip = (text, action) => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = text; b.onclick = () => { action(); commit(); }; return b; };
  $('#sliders').replaceChildren(...Object.entries(sliders).map(([key, [name, min, max, step]]) => {
    const row = document.createElement('label'), input = document.createElement('input');
    Object.assign(input, { type: 'range', min, max, step }); input.dataset.key = key;
    input.oninput = () => change(key, +input.value);
    input.onchange = () => { commit(); input.blur(); };
    row.append(name, input, document.createElement('output'));
    return row;
  }));
  $('#controls').replaceChildren(...controls.map((id) => { const b = chip(CONTROLS[id], () => change('control', id)); b.dataset.control = id; return b; }));
  $('#switches').replaceChildren(...Object.entries(switches).map(([key, name]) => { const b = chip(name, () => change(key, !tuned().every((p) => p[key]))); b.dataset.switch = key; return b; }));
}
$('#close-motor').onclick = () => select([]);
// The adjustable parts being edited; a mixed selection edits the kind that was picked first.
const tuned = () => { const first = selection.find((p) => SETTINGS[p.type]); return first ? selection.filter((p) => p.type === first.type) : []; };
function select(parts) {
  selection = parts;
  const n = tuned().length;
  $('#motor').hidden = !n;
  if (n) refreshSettings();
  refreshContext();
}
function refreshContext() {
  const bar = $('#context'), items = [];
  const chip = (text, action, on) => {
    const b = document.createElement('button');
    b.className = 'chip'; b.textContent = text; b.onclick = action;
    if (on !== undefined) b.setAttribute('aria-pressed', on);
    items.push(b); return b;
  };
  const label = (text) => { const e = document.createElement('span'); e.textContent = text; items.push(e); };
  const swatches = (current, choose) => [...COLORS.keys(), null].forEach((i) => {
    const b = document.createElement('button');
    b.className = 'swatch'; b.ariaLabel = b.title = i === null ? 'Kendi rengi' : COLORS[i].name;
    if (i === null) b.classList.add('original'); else b.style.background = `rgb(${COLORS[i].rgb.map((v) => Math.round(v * 255))})`;
    if (current !== undefined) b.setAttribute('aria-pressed', i === current);
    b.onclick = () => choose(i); items.push(b);
  });
  if (stamp) {
    label(stamp.moving ? 'Yeni yerine tıkla' : 'Kopyayı koymak için tıkla');
    chip('Döndür', rotatePart); chip('Aynala', mirrorStamp); chip(stamp.moving ? 'Vazgeç' : 'Bitti', cancelStamp);
  } else if (tool === 'paint') swatches(paint, (i) => { paint = i; refreshContext(); });
  else if (tool === 'select') {
    chip('Çoklu seçim', () => { adding = !adding; refreshContext(); }, adding);
    if (!selection.length) label('Bir parçaya tıkla');
    else {
      chip('Bağlı olanlar', () => select(machine.connected(selection)));
      chip('Kopyala', () => pickUp(false)); chip('Taşı', () => pickUp(true)); chip('Sil', removeSelection);
      swatches(undefined, (i) => colour(selection, i));
    }
  }
  refreshKeys();
  bar.hidden = !items.length;
  bar.replaceChildren(...items);
}
function refreshSettings() {
  const parts = tuned(), [p] = parts, { sliders } = SETTINGS[p.type], name = PARTS[p.type].name;
  buildSettings(p.type);
  $('#motor h2').textContent = parts.length > 1 ? `${parts.length} ${name.toLocaleLowerCase('tr')}` : name;
  for (const input of document.querySelectorAll('#sliders input')) { const k = input.dataset.key; input.value = p[k]; input.nextElementSibling.textContent = sliders[k][5](p[k]); }
  for (const b of document.querySelectorAll('[data-control]')) b.setAttribute('aria-pressed', parts.every((x) => x.control === b.dataset.control));
  for (const b of document.querySelectorAll('[data-switch]')) b.setAttribute('aria-pressed', parts.every((x) => x[b.dataset.switch]));
}

const pause = $('#pause');
function openPause(fromMenu) {
  $('#machine-actions').hidden = $('#to-menu').hidden = fromMenu;
  $('#resume').textContent = fromMenu ? 'Kapat' : 'Devam et';
  keys.clear(); releaseControls(); pause.showModal();
}
const dialogOpen = () => !!$('dialog[open]');

// ---------- saved machines ----------
const garage = $('#garage');
function takePicture() {
  const cells = machine.parts.flatMap(cellsOf), lo = [0, 1, 2].map((a) => Math.min(...cells.map((c) => c[a]))), hi = [0, 1, 2].map((a) => Math.max(...cells.map((c) => c[a])));
  const focus = [0, 1, 2].map((a) => ((lo[a] + hi[a]) / 2 + (a === 1 ? 0.5 : 0)) * CELL), size = Math.hypot(...hi.map((v, a) => v - lo[a] + 1)) * CELL;
  const view = cameraBasis(215, 22);
  renderer.beginDynamic(); drawMachine();
  renderer.render(stage, { ...view, pos: mad(focus, view.f, -size * 1.35), fov: 45 }, focus);
  // Read back straight away: the drawing buffer is only valid until this task ends.
  const small = document.createElement('canvas'), w = canvas.width, hh = canvas.height, crop = Math.min(w / 1.5, hh);
  small.width = 192; small.height = 128;
  small.getContext('2d').drawImage(canvas, (w - crop * 1.5) / 2, (hh - crop) / 2, crop * 1.5, crop, 0, 0, 192, 128);
  return small.toDataURL('image/jpeg', 0.8);
}
function openGarage() {
  stop(); cancelStamp(); select([]); keys.clear();
  $('#save-name').value = openName; $('#garage-note').textContent = '';
  listMachines(); garage.showModal();
}
function refreshSave() { $('#save').textContent = readGarage().some((m) => sameName(m.name, $('#save-name').value)) ? 'Üzerine kaydet' : 'Kaydet'; }
function listMachines() {
  const list = readGarage(), make = (tag, text = '') => { const e = document.createElement(tag); e.textContent = text; return e; };
  if (!list.length && !$('#garage-note').textContent) $('#garage-note').textContent = 'Henüz kayıtlı makinen yok.';
  $('#machines').replaceChildren(...list.map((m) => {
    const row = make('li'), picture = make('img'), actions = make('div'), open = make('button', 'Aç'), remove = make('button', 'Sil');
    picture.alt = ''; if (m.picture) picture.src = m.picture;
    open.className = remove.className = 'chip';
    open.onclick = () => { garage.close(); replaceMachine(m.parts); openName = m.name; toast(`${m.name} açıldı`); };
    remove.onclick = () => {
      if (!remove.dataset.sure) { remove.dataset.sure = 1; remove.textContent = 'Emin misin?'; return; }
      const ok = writeGarage(readGarage().filter((x) => !sameName(x.name, m.name)));
      if (ok && sameName(openName, m.name)) openName = '';
      $('#garage-note').textContent = ok ? `${m.name} silindi` : 'Silinemedi: tarayıcı kayda izin vermiyor.';
      listMachines();
    };
    actions.append(open, remove);
    row.append(picture, make('strong', m.name), actions, make('small', `${m.parts.length} parça`));
    return row;
  }));
  refreshSave();
}
$('#save-name').oninput = refreshSave;
$('#save-form').onsubmit = (e) => {
  e.preventDefault();
  const name = $('#save-name').value.trim(), note = $('#garage-note');
  if (!name) return;
  if (!machine.parts.length) { note.textContent = 'Kaydedecek bir makine yok, önce birkaç parça yerleştir.'; return; }
  const list = readGarage().filter((m) => !sameName(m.name, name));
  const ok = writeGarage([{ name, parts: JSON.parse(machine.serialize()), picture: takePicture() }, ...list]);
  if (ok) openName = name;
  note.textContent = ok ? `${name} kaydedildi` : 'Kaydedilemedi: tarayıcının kayıt alanı dolu ya da kapalı.';
  listMachines();
};
$('#open-garage').onclick = openGarage;
$('#close-garage').onclick = () => garage.close();

$('#start').onclick = () => { sound(); go('game'); };
$('#menu-help').onclick = () => openPause(true);
$('#open-pause').onclick = () => openPause(false);
$('#resume').onclick = () => pause.close();
$('#to-menu').onclick = () => { pause.close(); go('menu'); };
function buildSamples() {
  $('#samples').append(...SAMPLES.map((s) => {
    const b = document.createElement('button');
    b.className = 'chip'; b.textContent = s.name; b.dataset.sample = s.name;
    b.onclick = () => { pause.close(); replaceMachine(s.parts()); openName = ''; toast(`${s.name}: ${s.hint}`, 5000); };
    return b;
  }));
}
$('#clear').onclick = () => { pause.close(); replaceMachine([]); openName = ''; toast('Alan temiz. Geri al ile makinen döner'); };
$('#run').onclick = toggleRun;
// Mouse users keep Space for running the machine, not for re-pressing the last button.
addEventListener('click', (e) => { if (e.detail) e.target.closest?.('button')?.blur(); });

// ---------- keyboard ----------
addEventListener('keydown', (e) => {
  if (screenName() !== 'game' || dialogOpen()) return;
  if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.code === 'KeyY')) { e.preventDefault(); return e.code === 'KeyY' || e.shiftKey ? redo() : undo(); }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const control = e.target.closest?.('button, input');
  if (control && (e.code === 'Space' || e.code === 'Enter' || e.code.startsWith('Arrow'))) return;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'Space') return toggleRun();
  if (e.code === 'Escape') { e.preventDefault(); return stamp ? cancelStamp() : openPause(false); }
  if (sim) return;
  const part = e.code.startsWith('Digit') && Object.keys(PARTS)[(+e.code[5] + 9) % 10];
  if (part) setTool(part);
  else if (e.code === 'KeyR') rotatePart();
  else if (e.code === 'Delete' && selection.length) removeSelection();
  else if (e.code === 'KeyX' || e.code === 'Delete') setTool('delete');
  else if (e.code === 'KeyB') setTool('paint');
  else if (e.code === 'KeyC' && !stamp) pickUp(false);
  else if (e.code === 'KeyG' && !stamp) pickUp(true);
  else if (e.code === 'KeyM') mirrorStamp();
  else if (e.code === 'KeyV') setTool('select');
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); releaseControls(); });

// ---------- pointer: click uses the tool, drag looks around ----------
const zoom = (factor) => { camera.distance = clamp(camera.distance * factor, 2.5, 30); };
const pan = (dx, dy) => { const s = camera.distance * 2 * Math.tan(camera.fov * RAD / 2) / canvas.clientHeight; moveTarget(add(scale(camera.r, -dx * s), scale(camera.u, dy * s))); };
const middle = () => { const [a, b] = [...pointers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }; };

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (screenName() !== 'game') return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) gesture = { x: e.clientX, y: e.clientY, button: e.button, moved: false };
  else if (pointers.size === 2) { gesture.moved = true; gesture.pinch = middle(); }
});
canvas.addEventListener('pointermove', (e) => {
  Object.assign(pointer, { x: e.clientX, y: e.clientY, inside: e.pointerType === 'mouse' });
  const p = pointers.get(e.pointerId);
  if (!p || !gesture) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (!gesture.moved && Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < CLICK_SLOP) return;
  gesture.moved = true;
  p.x = e.clientX; p.y = e.clientY;
  if (pointers.size >= 2) {
    const m = middle(), was = gesture.pinch ?? m;
    zoom(was.d / Math.max(m.d, 1)); if (!sim) pan(m.x - was.x, m.y - was.y);
    gesture.pinch = m;
  } else if (gesture.button === 0 || sim) {
    camera.yaw += dx * 0.28; camera.pitch = clamp(camera.pitch + dy * 0.24, -8, 88);
  } else pan(dx, dy);
});
function endPointer(e) {
  if (!pointers.delete(e.pointerId) || !gesture) return;
  if (pointers.size) { gesture.pinch = null; return; }
  const g = gesture; gesture = null;
  if (e.type === 'pointerup' && !g.moved && !sim && g.button !== 1) useTool(e.clientX, e.clientY, g.button === 2);
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => { pointer.inside = false; });
canvas.addEventListener('wheel', (e) => { if (screenName() === 'game') { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0012)); } }, { passive: false });

// ---------- touch driving ----------
const stickBox = $('#stick');
function moveStick(e) {
  const r = stickBox.getBoundingClientRect(), reach = r.width * 0.36;
  let x = (e.clientX - r.left - r.width / 2) / reach, y = (e.clientY - r.top - r.height / 2) / reach;
  const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l;
  stick.x = Math.abs(x) < 0.15 ? 0 : x; stick.y = Math.abs(y) < 0.15 ? 0 : -y;
  $('#stick i').style.transform = `translate(${x * reach}px, ${y * reach}px)`;
}
stickBox.addEventListener('pointerdown', (e) => { stickBox.setPointerCapture(e.pointerId); moveStick(e); });
stickBox.addEventListener('pointermove', (e) => { if (stickBox.hasPointerCapture(e.pointerId)) moveStick(e); });
for (const type of ['pointerup', 'pointercancel']) stickBox.addEventListener(type, () => { stick.x = stick.y = 0; $('#stick i').style.transform = ''; });
const usedChannels = () => Object.keys(CHANNELS).filter((c) => machine.parts.some((p) => p.control === c));
const channelNames = (c) => [...new Set(machine.parts.filter((p) => p.control === c).map((p) => PARTS[p.type].name))].join(', ');
function buildPad() {
  $('#pad').replaceChildren(...usedChannels().flatMap((c) => CHANNELS[c].map((code, i) => {
    const b = document.createElement('button');
    b.className = 'btn blue'; b.textContent = code.slice(3);
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); pads[c] = i ? -1 : 1; });
    for (const type of ['pointerup', 'pointercancel']) b.addEventListener(type, () => { pads[c] = 0; });
    return b;
  })));
}

boot();
