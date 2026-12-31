import { clamp, lerp, norm, add, sub, scale, mad, len, lerp3, cameraBasis, deltaAngle, RAD } from './math.js';
import { Renderer } from './render.js';
import { Machine, PARTS, MATERIALS, SETTINGS, CELL, COLORS, DIRS, CONTROLS, cellsOf, boundsOf, isLego, modeOf, rotateParts, mirrorParts, arrange } from './machine.js';
import { Simulation, loadPhysics, BALLS } from './sim.js';
import { Stage, PAD_SIZES } from './stage.js';
import { drawPart, drawGhost, drawHighlight, loadLego, legoPicture, GHOST } from './draw.js';
import { LEGO, KINDS, partLinks, officialLink } from './lego.js';
import { SAMPLES, LEGO_SAMPLES, BLOCK_SAMPLES, CRASH_SAMPLES } from './samples.js';
import { readGarage, writeGarage, parseGarage, sameName, freeName, mergeGarage, encodeMachine, decodeMachine } from './garage.js';
import { playSplash, bell, sound } from './splash.js';
import { playImpacts } from './knock.js';

const $ = (s) => document.querySelector(s);
const body = document.body, canvas = $('#view');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_HEIGHT = 60, CLICK_SLOP = 7;

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
if (matchMedia('(pointer: coarse)').matches) body.classList.add('touch');

let renderer, stage, sim = null, tool = 'block', turn = 0, selection = [], hover = null, history = [], future = [], warmed = false;
const machine = new Machine();
const partsOf = (id) => Object.keys(PARTS).filter((type) => modeOf({ type }) === id);
// Parts of each mode connect in different ways (plain blocks not at all), so each mode has its own workshop and save.
const MODES = {
  classic: { save: 'brianna.machine', area: 'brianna.area', samples: SAMPLES, kinds: { all: partsOf('classic') } },
  // Crash mode builds with the classic parts, but hard knocks tear them apart.
  crash: { save: 'brianna.crash', area: 'brianna.crash.area', samples: CRASH_SAMPLES, kinds: { all: partsOf('classic') } },
  blocks: { save: 'brianna.blocks', area: 'brianna.blocks.area', samples: BLOCK_SAMPLES, kinds: { all: partsOf('blocks') } },
  lego: { save: 'brianna.lego', area: 'brianna.lego.area', samples: LEGO_SAMPLES, kinds: Object.fromEntries(Object.keys(KINDS).map((k) => [k, Object.keys(LEGO).filter((id) => LEGO[id].kind === k)])) },
};
let mode = 'classic', kind = 'all';
let slide = 0;             // Lego: which hole of the new part, or how deep a pin goes
const lego = () => mode === 'lego', loose = () => mode === 'blocks', crashing = () => mode === 'crash', partIds = () => MODES[mode].kinds[kind], firstPart = () => Object.values(MODES[mode].kinds)[0][0];
const keys = new Set(), stick = { x: 0, y: 0 }, pointers = new Map(), pointer = { x: 0, y: 0, inside: false };
// Key pairs for motors, servos and pistons: [forward, backward].
const CHANNELS = { keys: ['KeyQ', 'KeyE'], rf: ['KeyR', 'KeyF'], tg: ['KeyT', 'KeyG'] };
const pads = { keys: 0, rf: 0, tg: 0 }; // the same pairs as on-screen buttons
let gesture = null;
let stamp = null;          // {parts, moving}: an assembly waiting to be put down
let paint = 0;             // index into COLORS, or null for a part's own colour
let material = 'wood';     // block mode: what new blocks are made of
let ballKind = 'normal', slow = false, launch = 0;
// A knock this many times past breaking slows time for a moment and turns the camera to it.
const CRASH = { hard: 2.5, time: 1.6, fade: 0.5, rest: 1.5 }; // seconds: slowed, of which easing back, then none
let crash = null, calmUntil = 0, best = 0;
const LAUNCH = [0, 30, 60, 90]; // km/h that chosen cars set off at in a crash; 0: they drive by motor
const SLOW = 0.2, HOLD = { wait: 250, full: 1000 }; // ms a press lasts before a throw gets stronger, and until it is twice as fast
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
  openWorkshop();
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

// Shows the machine last worked on in the current mode.
function openWorkshop() {
  body.dataset.mode = mode; kind = Object.keys(MODES[mode].kinds)[0]; openName = ''; stamp = null; paint = lego() ? COLORS.findIndex((c) => c.lego) : 0;
  machine.load(Machine.parse(readSave()) ?? MODES[mode].samples[0].parts());
  history = [machine.serialize()]; future = [];
  buildSamples(); setTool(firstPart()); fitArea(); frameMachine();
}
// ---------- size of the build area, remembered for each mode ----------
function chosenArea() {
  let saved = NaN;
  try { saved = parseInt(localStorage.getItem(MODES[mode].area), 10); } catch { /* use the usual size */ }
  return Number.isFinite(saved) ? clamp(saved, PAD_SIZES.min, PAD_SIZES.max) : PAD_SIZES.usual;
}
// The smallest area the machine still stands on.
function neededArea() {
  if (!machine.parts.length) return PAD_SIZES.min;
  const [lo, hi] = wholeBox(), out = Math.max(-lo[0], -lo[2], hi[0], hi[2]) - 0.5;
  return clamp(Math.ceil(out - 0.01), PAD_SIZES.min, PAD_SIZES.max);
}
// Uses the chosen size, or more when an opened machine does not fit on it.
function fitArea() { stage.setPad(Math.max(chosenArea(), neededArea()), crashing()); lastProposal = {}; }
function refreshArea() {
  const input = $('#area'), needed = neededArea();
  Object.assign(input, { min: PAD_SIZES.min, max: PAD_SIZES.max }); input.value = stage.pad;
  $('#area-size').textContent = `${stage.pad * 2 + 1} x ${stage.pad * 2 + 1} kare`;
  $('#area-note').textContent = needed > PAD_SIZES.min && stage.pad <= needed ? 'Makinen daha küçük alana sığmaz.' : '';
}
$('#area').oninput = () => {
  stop();
  try { localStorage.setItem(MODES[mode].area, $('#area').value); } catch { /* lasts until the page closes */ }
  stage.setPad(Math.max(+$('#area').value, neededArea())); lastProposal = {};
  moveTarget([0, 0, 0]); refreshArea();
};
const wholeBox = () => { const all = machine.parts.map(boundsOf); return [0, 1].map((i) => [0, 1, 2].map((a) => Math[i ? 'max' : 'min'](...all.map((b) => b[i][a])))); };
// Lego machines are many more cells across, so the camera steps back to fit them.
function frameMachine() {
  if (mode === 'classic') return;
  const [low, high] = machine.parts.length ? wholeBox() : [[-6, 0, -6], [6, 3, 6]];
  const box = low.map((v, a) => [v, high[a]]), size = Math.hypot(...box.map(([lo, hi]) => hi - lo)) * CELL;
  // Aim a little low: the tool bar covers the bottom of the screen.
  camera.target = box.map(([lo, hi], a) => (a === 1 ? Math.max(0, (lo + hi) / 2 - 2) : (lo + hi) / 2) * CELL);
  camera.distance = clamp(size * 1.35, 9, 40); camera.pitch = 30;
}
// False when the Lego parts could not be loaded.
async function enterMode(next) {
  if (next === mode) return true;
  if (next === 'lego') try { await loadLego(renderer); } catch (e) { console.error(e); return false; }
  stop(); cancelStamp(); select([]); mode = next;
  Object.assign(camera, { target: [0, 0.8, 0], yaw: 40, pitch: 24, distance: 8 }); openWorkshop();
  return true;
}
// empty: opens the mode with nothing on the field instead of the machine last worked on.
async function go(screen, next = mode, empty = false) {
  $('#wipe').classList.add('on');
  await wait(560);
  stop(); keys.clear();
  if (await enterMode(next)) setTool(firstPart()); else { $('#wipe').classList.remove('on'); $('#menu-note').textContent = 'Lego parçaları yüklenemedi. Bağlantını kontrol edip tekrar dene.'; return; }
  $('#menu-note').textContent = '';
  if (empty && machine.parts.length) { replaceMachine([]); openName = ''; toast('Alan boş. Geri al ile önceki makinen döner', 5000); }
  body.dataset.screen = screen;
  $('#wipe').classList.remove('on');
}

// ---------- saving and undo ----------
function readSave() { try { return localStorage.getItem(MODES[mode].save); } catch { return null; } }
function store() { try { localStorage.setItem(MODES[mode].save, machine.serialize()); } catch { /* private mode: play on without saving */ } }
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
function restore() { machine.load(JSON.parse(history.at(-1))); select([]); store(); fitArea(); }
function replaceMachine(parts) { stop(); stamp = null; setTool(firstPart()); machine.load(parts); commit(); fitArea(); frameMachine(); }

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
    stage.drawLoose(renderer, stage.scenery.loose.map((item) => ({ item, pos: item.pos, quat: [0, 0, 0, 1] })));
    return renderer.render(stage, { ...view, pos: mad(focus, view.f, wide ? -7 : -9.5), fov: 50 }, [0, 0, 0]);
  }
  const paused = dialogOpen();
  if (!paused) {
    if (sim) sim.update(dt * (slow ? SLOW : crash ? lerp(1, SLOW, clamp(crash.left / CRASH.fade, 0, 1)) : 1), driveInput());
    if (sim && (loose() || sim.crashes)) playImpacts(sim.impacts, camera.pos, slow || crash ? 0.6 : 1);
    if (sim && loose()) showPower();
    if (sim?.crashes) watchCrashes(dt);
    // Loose blocks have nothing to drive, so the player looks around instead.
    if (sim && !loose()) followMachine(dt); else panWithKeys(dt);
  }
  updateCamera();
  drawMachine();
  stage.drawLoose(renderer, sim ? sim.loose : stage.scenery.loose.map((item) => ({ item, pos: item.pos, quat: [0, 0, 0, 1] })));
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
  const t = add(camera.target, delta), r = reach() * CELL;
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
// Slows time after a hard crash and keeps the damage counter up to date.
function watchCrashes(dt) {
  const hardest = sim.crashes.splice(0).reduce((m, c) => (!m || c.overload > m.overload ? c : m), null);
  if (crash && (crash.left -= dt) <= 0) crash = null;
  if (hardest?.overload > CRASH.hard && !crash && !slow && performance.now() > calmUntil) {
    crash = { pos: hardest.pos, left: CRASH.time }; calmUntil = performance.now() + (CRASH.time + CRASH.rest) * 1000;
  }
  const e = $('#damage'), text = `Hasar: ${sim.damage}`;
  if (e.textContent !== text) { e.textContent = text; e.classList.remove('pop'); void e.offsetWidth; if (sim.damage) e.classList.add('pop'); }
}
function followMachine(dt) {
  if (!sim.main) return;
  const v = sim.velocity(sim.main), speed = Math.hypot(v[0], v[2]);
  camera.target = lerp3(camera.target, add(crash ? lerp3(sim.focus(), crash.pos, 0.7) : sim.focus(), [0, 0.5, 0]), 1 - Math.exp(-9 * dt));
  if (speed > 1.5 && !gesture && !crash) {
    // Swing in behind the direction of travel, but stay put while backing up.
    const off = deltaAngle(camera.yaw, Math.atan2(v[0], v[2]) / RAD);
    if (Math.abs(off) < 120) camera.yaw += off * (1 - Math.exp(-1.6 * dt));
  }
  $('#speed').textContent = `${Math.round(len(v) * 3.6)} km/sa`;
}

// ---------- building ----------
function rayTo(x, y) {
  const w = canvas.clientWidth, hh = canvas.clientHeight, t = Math.tan(camera.fov * RAD / 2);
  return add(camera.f, add(scale(camera.r, (x / w * 2 - 1) * t * w / hh), scale(camera.u, (1 - y / hh * 2) * t)));
}
function pick(x, y) {
  const dir = rayTo(x, y);
  const origin = [camera.pos[0] / CELL, camera.pos[1] / CELL - 0.5, camera.pos[2] / CELL];
  const ground = dir[1] < -1e-4 ? (-0.5 - origin[1]) / dir[1] : Infinity;
  const hit = machine.raycast(origin, dir, ground);
  if (hit) return hit;
  if (!Number.isFinite(ground)) return null;
  const p = mad(origin, dir, ground), cell = [Math.round(p[0]), 0, Math.round(p[2])];
  return Math.abs(cell[0]) <= stage.pad && Math.abs(cell[2]) <= stage.pad ? { cell, normal: 2, ground: true, point: p } : null;
}
let lastProposal = {};
function proposal(hit) {
  if (lego()) {
    // Trying every hole in every orientation is too much work to repeat each frame.
    const key = [tool, turn, slide, hit.point.map((v) => v.toFixed(1)), hit.normal, hit.ground, machine.nextId, machine.parts.length, history.length, future.length].join();
    if (lastProposal.key !== key) { const p = machine.proposeLego(tool, hit, turn, slide); lastProposal = { key, part: p.part, ok: p.ok && inReach(p.part) }; }
    return lastProposal;
  }
  const cell = hit.ground ? hit.cell : add(hit.cell, DIRS[hit.normal]);
  const p = machine.propose(tool, cell, hit.normal, turn, !!hit.ground);
  p.ok &&= inReach(p.part);
  if (loose() && material !== 'wood') p.part.material = material;
  return p;
}
const reach = () => stage.pad + 6; // parts may stick out a little
const inReach = (part) => cellsOf(part).every((c) => Math.abs(c[0]) <= reach() && Math.abs(c[2]) <= reach() && c[1] < MAX_HEIGHT);
function stampAt(hit) {
  const parts = lego() ? machine.arrangeLego(stamp.parts, hit) : arrange(stamp.parts, hit.ground ? hit.cell : add(hit.cell, DIRS[hit.normal]), hit.normal);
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
function makeOf(parts, id) {
  for (const p of parts) { if (id === 'wood') delete p.material; else p.material = id; }
  commit(); bell(700, 0, 0.03, 0.25); refreshContext();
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
  const chosen = crashing() ? selection : [];
  select([]);
  buildView = { target: camera.target, yaw: camera.yaw, pitch: camera.pitch, distance: camera.distance };
  sim = new Simulation(machine, stage.scenery, { breakable: crashing(), auto: chosen, launch: LAUNCH[launch] / 3.6 });
  camera.distance = Math.max(camera.distance, 9);
  buildPad();
  if (loose()) toast(`${body.classList.contains('touch') ? 'Dokun' : 'Tıkla'}, top fırlat. Basılı tutarsan daha hızlı gider`);
  else if (sim.jammed.length) toast(`${PARTS[sim.jammed[0].type].name} kilitli: hareket ettireceği parça gövdeye de bağlı`);
  else if (sim.idle.length) toast(`${PARTS[sim.idle[0].type].name} boşta: ucuna bir parça tak`);
  else if (sim.looseGears.length) toast('Dişliler birbirini çevirmiyor: ikisinin mili de aynı gövdeye bağlı olmalı');
  else if (chosen.length) toast(`${sim.machines.filter((m) => m.auto).length} makine kendi gidiyor${sim.watching ? '' : ', sen ötekini sür'}`);
  else if (crashing() && sim.machines.length > 1) toast('Seç aracıyla arabaları seçip çalıştırırsan kendi başlarına giderler');
  bell(523, 0, 0.05, 0.5); bell(784, 0.09, 0.05, 0.6);
  modeChanged();
}
function stop() {
  if (!sim) return;
  if (sim.damage) { toast(sim.damage > best ? `Hasar: ${sim.damage}. Yeni rekor!` : `Hasar: ${sim.damage}. Rekor: ${best}`); best = Math.max(best, sim.damage); }
  sim.dispose(); sim = null; setSlow(false); crash = null; $('#power').hidden = true;
  Object.assign(camera, buildView); lastProposal = {};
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
function setSlow(on) { slow = on; $('#slow').setAttribute('aria-pressed', on); }
// How hard the ball would be thrown after holding this long: 1 for a click, up to 2.
const powerOf = (press) => 1 + clamp((performance.now() - press.at - HOLD.wait) / HOLD.full, 0, 1);
function showPower() {
  const power = gesture && !gesture.moved && gesture.button === 0 ? powerOf(gesture) : 1, bar = $('#power');
  bar.hidden = power <= 1;
  if (power > 1) { bar.style.left = `${gesture.x}px`; bar.style.top = `${gesture.y}px`; bar.firstElementChild.style.width = `${(power - 1) * 100}%`; }
}
function chooseBall(id) { ballKind = id; refreshContext(); }
function throwBall(x, y, power) {
  const dir = norm(rayTo(x, y));
  sim.throwBall(mad(camera.pos, dir, 0.6), dir, { kind: ballKind, power, color: Math.floor(Math.random() * 6) }); bell(440, 0, 0.04, 0.25);
}
function recover() { if (sim && !loose()) { sim.recover(); bell(660, 0, 0.04, 0.35); } }

// ---------- interface ----------
let toastTimer = 0;
function toast(text, time = 2600) {
  const e = $('#toast'); e.textContent = text; e.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove('on'), time);
}
function refreshKeys() {
  const run = ['Boşluk', 'Çalıştır'];
  const uses = (...c) => machine.parts.some((p) => c.includes(p.control));
  const list = sim && loose() ? [['Sol tık', 'Top fırlat'], ['Basılı tut', 'Güçlü at'], ['F', 'Ağır çekim'], ['WASD', 'Gezin'], ['Boşluk', 'Durdur']] : sim ? [...(uses('left', 'right', 'drive', 'steer') ? [['WASD', 'Sür']] : []), ...usedChannels().map((c) => [CONTROLS[c], channelNames(c)]), ['Z', 'Düzelt'], ['Boşluk', 'Durdur']]
    : stamp ? [['Sol tık', 'Koy'], ['R', 'Döndür'], ['M', 'Aynala'], ['Esc', 'Vazgeç']]
      : tool === 'select' ? [['Shift', 'Birden fazla seç'], ['C', 'Kopyala'], ['G', 'Taşı'], ['Delete', 'Sil'], run]
        : tool === 'paint' ? [['Sol tık', 'Boya'], run]
          : tool === 'delete' ? [['Sol tık', 'Sil'], run]
            : [['Sol tık', 'Yerleştir'], ['R', 'Döndür'], ...(lego() ? [['T', 'Kaydır']] : []), ['Sağ tık', 'Sil'], run];
  $('#keys').replaceChildren(...list.flatMap(([k, t]) => { const e = document.createElement('kbd'); e.textContent = k; return [e, ` ${t} `]; }));
}

const svg = (inner) => `<svg viewBox="0 0 32 32" fill="none" stroke="#59381f" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${inner}</svg>`;
const ICONS = {
  cube: '<rect x="6" y="6" width="20" height="20" rx="3" fill="#a9c6e2"/>',
  longBlock: '<rect x="3" y="10" width="26" height="13" rx="3" fill="#f2b899"/>',
  plank: '<rect x="1.5" y="12" width="29" height="8" rx="2.500" fill="#f5d08a"/>',
  cylinder: '<path d="M7 8v16c0 5 18 5 18 0V8" fill="#b8d199"/><ellipse cx="16" cy="8" rx="9" ry="4" fill="#b8d199"/>',
  ramp: '<path d="M4 8v17h25z" fill="#eda6ad"/>',
  roof: '<path d="M16 7L3 25h26z" fill="#f08f70"/>',
  arch: '<path d="M3 7h26v19h-6v-6a7 7 0 0 0-14 0v6H3z" fill="#ccbde6"/>',
  domino: '<rect x="11" y="3" width="10" height="26" rx="2" fill="#faf2e0"/><path d="M11 16h10M16 9.500h.01M16 22.500h.01" stroke-width="3"/>',
  block: '<rect x="6" y="6" width="20" height="20" rx="3" fill="#a9c6e2"/><circle cx="16" cy="16" r="4.5"/>',
  beam: '<rect x="1.5" y="11" width="29" height="10" rx="3" fill="#f5d08a"/><path d="M7 16h.01M13 16h.01M19 16h.01M25 16h.01" stroke-width="4"/>',
  motor: '<rect x="3" y="7" width="18" height="18" rx="3" fill="#eba9b2"/><path d="M8.500 7v18M14 7v18"/><path d="M21 13h8v6h-8z" fill="#ef7f36"/>',
  gear: '<path d="M16 6v-3M16 29v-3M6 16H3M29 16h-3M9 9L7 7M25 25l-2-2M9 23l-2 2M25 7l-2 2" stroke-width="4.500"/><circle cx="16" cy="16" r="8.500" fill="#fab86b"/><circle cx="16" cy="16" r="2.500" fill="#ef7f36"/>',
  bigGear: '<circle cx="16" cy="16" r="13" stroke-width="4" stroke-dasharray="3.400 3.400" stroke-linecap="butt"/><circle cx="16" cy="16" r="11.500" fill="#fab86b"/><path d="M16 9h.01M16 23h.01M9 16h.01M23 16h.01" stroke-width="4"/><circle cx="16" cy="16" r="2.500" fill="#ef7f36"/>',
  lock: '<rect x="6" y="6" width="20" height="20" rx="3" fill="#ccbdae"/><path d="M16 11v10M11 16h10" stroke-width="4"/>',
  servo: '<rect x="4" y="12" width="24" height="16" rx="3" fill="#8cd1bd"/><path d="M16 12V8M16 8l9-4" stroke-width="3.500" stroke="#ef7f36"/><path d="M4 20h24"/>',
  piston: '<rect x="9" y="14" width="14" height="15" rx="2" fill="#b8b3e0"/><path d="M13 14V7h6v7" fill="#dcd6d2"/><path d="M8 5h16" stroke-width="4"/>',
  spring: '<path d="M7 4h18M7 28h18" stroke-width="3.500"/><path d="M10 7l12 3.500-12 3.500 12 3.500-12 3.500 12 3.500" stroke="#c94f55"/>',
  steering: '<rect x="4" y="4" width="24" height="12" rx="3" fill="#99bdf2"/><path d="M16 16v5" stroke-width="4" stroke="#ef7f36"/><path d="M5 27c5-6 17-6 22 0M5 27l0-5M5 27l5 0M27 27l0-5M27 27l-5 0"/>',
  shock: '<path d="M16 3v26" stroke-width="5"/><path d="M9 4h14M9 28h14" stroke-width="3.500"/><path d="M10 8l12 3-12 3.500 12 3.500-12 3.500 12 2.500" stroke="#e0a02c" stroke-width="3"/>',
  ball: '<circle cx="16" cy="16" r="12" fill="#f79a6b"/><path d="M4.500 13c7 4 16 4 23 0" stroke="#fff" stroke-width="3"/>',
  axle: '<path d="M5 27L27 5" stroke-width="8"/><path d="M5 27L27 5" stroke="#dcd6d2" stroke-width="4"/>',
  wheel: '<circle cx="16" cy="16" r="13" fill="#6b5a60"/><circle cx="16" cy="16" r="7.500" fill="#faedd1"/><circle cx="16" cy="16" r="2" fill="#ef7f36"/>',
  select: '<path d="M8 4l17 12-8 1.500L13 26z" fill="#fff"/>',
  paint: '<path d="M19 13l-4-4L26 3c2 0 3 1 3 3z" fill="#f5d08a"/><path d="M15 9l8 8-3 3-8-8z" fill="#fff"/><path d="M12 12l8 8c-1 6-8 9-16 8 3-3 2-6 3-10 1-3 3-5 5-6z" fill="#eba9b2"/>',
  delete: '<path d="M8 10h16l-1.500 17h-13zM5 10h22M12.500 10V5.500h7V10" fill="#eda78d"/>',
  turn: '<path d="M26 16a10 10 0 1 1-3.200-7.300M23.500 3v6h-6"/>',
  slide: '<path d="M3 16h26M8 10l-6 6 6 6M24 10l6 6-6 6"/>',
  undo: '<path d="M10 5L4 11l6 6M4 11h14a8 8 0 0 1 0 16h-6"/>',
};
function buildTools() {
  const nav = $('#tools'); nav.replaceChildren();
  $('#kinds').replaceChildren(...(lego() ? Object.keys(KINDS) : []).map((id) => {
    const b = document.createElement('button');
    b.className = 'chip'; b.textContent = KINDS[id]; b.setAttribute('aria-pressed', id === kind);
    b.onclick = () => setTool(MODES.lego.kinds[id][0]);
    return b;
  }));
  $('#kinds [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  const button = (id, name, key, action, mode) => {
    const b = document.createElement('button');
    b.className = 'tool'; b.innerHTML = `${LEGO[id] ? `<img src="${legoPicture(id)}" alt="">` : svg(ICONS[id])}<span>${name}</span><small>${key}</small>`;
    if (mode) { b.dataset.tool = id; b.setAttribute('aria-pressed', id === tool); }
    b.onclick = action; nav.append(b);
  };
  partIds().forEach((id, i) => button(id, PARTS[id].name, i < 10 ? (i + 1) % 10 : '', () => setTool(id), true));
  nav.append(document.createElement('hr'));
  button('select', 'Seç', 'V', () => setTool('select'), true);
  button('paint', 'Boya', 'B', () => setTool('paint'), true);
  button('delete', 'Sil', 'X', () => setTool('delete'), true);
  button('turn', 'Döndür', 'R', rotatePart);
  if (lego()) button('slide', 'Kaydır', 'T', slidePart);
  button('undo', 'Geri al', '', undo);
}
function setTool(id) {
  cancelStamp();
  if (LEGO[id]) kind = LEGO[id].kind;
  if (body.dataset.kind !== mode + kind) { body.dataset.kind = mode + kind; buildTools(); }
  tool = id; turn = slide = 0; adding = false;
  if (id !== 'select') selection = [];
  select(selection);
  document.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === id));
  $(`[data-tool=${id}]`).scrollIntoView({ block: 'nearest', inline: 'center' });
}
function slidePart() {
  if (stamp || !PARTS[tool]) return toast('Kaydırmak için önce bir parça seç');
  slide++;
  if (body.classList.contains('touch')) toast('Sonraki parça bir delik kaydırıldı');
}
function rotatePart() {
  if (stamp) { stamp.parts = rotateParts(stamp.parts); return; }
  if (!PARTS[tool]) return toast('Döndürmek için önce bir parça seç');
  if (['block', 'lock', 'ball', 'cube'].includes(tool)) return toast('Bu parça her yönden aynı');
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
  const swatches = (current, choose) => [...[...COLORS.keys()].filter((i) => !!COLORS[i].lego === lego()), null].forEach((i) => {
    const b = document.createElement('button');
    b.className = 'swatch'; b.ariaLabel = b.title = i === null ? 'Kendi rengi' : COLORS[i].name;
    if (i === null) b.classList.add('original'); else b.style.background = `rgb(${COLORS[i].rgb.map((v) => Math.round(v * 255))})`;
    if (current !== undefined) b.setAttribute('aria-pressed', i === current);
    b.onclick = () => choose(i); items.push(b);
  });
  const materials = (current, choose) => Object.keys(MATERIALS).forEach((id) => chip(MATERIALS[id].name, () => choose(id), id === current));
  if (sim && loose()) Object.keys(BALLS).forEach((id) => chip(BALLS[id].name, () => chooseBall(id), id === ballKind));
  else if (stamp) {
    label(stamp.moving ? 'Yeni yerine tıkla' : 'Kopyayı koymak için tıkla');
    chip('Döndür', rotatePart); chip('Aynala', mirrorStamp); chip(stamp.moving ? 'Vazgeç' : 'Bitti', cancelStamp);
  } else if (tool === 'paint') swatches(paint, (i) => { paint = i; refreshContext(); });
  else if (tool === 'select') {
    chip('Çoklu seçim', () => { adding = !adding; refreshContext(); }, adding);
    if (!selection.length) label('Bir parçaya tıkla');
    else {
      if (!loose()) chip('Bağlı olanlar', () => select(machine.connected(selection)));
      chip('Kopyala', () => pickUp(false)); chip('Taşı', () => pickUp(true)); chip('Sil', removeSelection);
      if (loose()) materials(selection.every((p) => p.material === selection[0].material) ? selection[0].material ?? 'wood' : null, (id) => makeOf(selection, id));
      swatches(undefined, (i) => colour(selection, i));
    }
  } else if (loose() && PARTS[tool]) materials(material, (id) => { material = id; refreshContext(); });
  // What the part is called in real life, and where to find it.
  const real = LEGO[selection[0]?.type ?? tool];
  if (real && !stamp) { label(`LEGO ${real.ids.join(' + ')} · ${real.real}`); items.push(...realLinks(real)); }
  refreshKeys();
  bar.hidden = !items.length;
  bar.replaceChildren(...items);
}
function realLinks(part) {
  const shops = partLinks(part), list = shops.map(({ id, url }) => [shops.length > 1 ? `BrickLink ${id}` : 'BrickLink', url]);
  return [...list, ['LEGO.com', officialLink(part)]].map(([text, url]) => {
    const a = document.createElement('a');
    a.className = 'chip'; a.textContent = `${text} ↗`; a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  });
}
// Everything needed to build the machine on a real table.
function openPartList() {
  const count = new Map(), order = Object.keys(LEGO), make = (tag, text = '') => { const e = document.createElement(tag); e.textContent = text; return e; };
  for (const p of machine.parts) if (isLego(p)) count.set(p.type, (count.get(p.type) ?? 0) + 1);
  $('#parts-note').textContent = machine.parts.length ? `Toplam ${machine.parts.length} parça. Renkler ve gerçek motorların kumandası ile pil kutusu listede yok.` : 'Makinede henüz parça yok.';
  $('#part-list').replaceChildren(...[...count].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([type, n]) => {
    const row = make('li'), picture = make('img'), links = make('div'), part = LEGO[type];
    picture.src = legoPicture(type); picture.alt = '';
    links.append(...realLinks(part));
    row.append(picture, make('strong', `${n} × ${part.name}`), make('small', `${part.ids.join(' + ')} · ${part.real}`), links);
    return row;
  }));
  pause.close(); $('#parts').showModal();
}
$('#open-parts').onclick = openPartList;
$('#close-parts').onclick = () => $('#parts').close();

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
  keys.clear(); releaseControls(); refreshArea(); pause.showModal();
}
const dialogOpen = () => !!$('dialog[open]');

// ---------- saved machines ----------
const garage = $('#garage');
function takePicture() {
  const [lo, hi] = wholeBox();
  const focus = [0, 1, 2].map((a) => ((lo[a] + hi[a]) / 2 + (a === 1 ? 0.5 : 0)) * CELL), size = Math.hypot(...hi.map((v, a) => v - lo[a])) * CELL;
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
  $('#save-name').value = openName; $('#code').value = ''; $('#garage-note').textContent = '';
  listMachines(); garage.showModal();
}
// False when the Lego parts could not be loaded.
async function openMachine(name, parts) {
  // Classic machines open in crash mode too, to be wrecked.
  if (!await enterMode(crashing() && modeOf(parts[0]) === 'classic' ? 'crash' : modeOf(parts[0]))) { $('#garage-note').textContent = 'Lego parçaları yüklenemedi. Bağlantını kontrol edip tekrar dene.'; return false; }
  garage.close(); replaceMachine(parts); openName = name; toast(`${name || 'Makine'} açıldı`);
  return true;
}
function refreshSave() { $('#save').textContent = readGarage().some((m) => sameName(m.name, $('#save-name').value)) ? 'Üzerine kaydet' : 'Kaydet'; }
function listMachines() {
  const list = readGarage(), make = (tag, text = '') => { const e = document.createElement(tag); e.textContent = text; return e; };
  if (!list.length && !$('#garage-note').textContent) $('#garage-note').textContent = 'Henüz kayıtlı makinen yok.';
  $('#machines').replaceChildren(...list.map((m) => {
    const row = make('li'), picture = make('img'), actions = make('div'), open = make('button', 'Aç'), remove = make('button', 'Sil');
    picture.alt = ''; if (m.picture) picture.src = m.picture;
    open.className = remove.className = 'chip';
    open.onclick = () => openMachine(m.name, m.parts);
    remove.onclick = () => {
      if (!remove.dataset.sure) { remove.dataset.sure = 1; remove.textContent = 'Emin misin?'; return; }
      const ok = writeGarage(readGarage().filter((x) => !sameName(x.name, m.name)));
      if (ok && sameName(openName, m.name)) openName = '';
      $('#garage-note').textContent = ok ? `${m.name} silindi` : 'Silinemedi: tarayıcı kayda izin vermiyor.';
      listMachines();
    };
    actions.append(open, remove);
    row.append(picture, make('strong', m.name), actions, make('small', `${{ lego: 'Lego, ', blocks: 'Blok, ' }[modeOf(m.parts[0])] ?? ''}${m.parts.length} parça`));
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
// ---------- sharing ----------
$('#copy-code').onclick = async () => {
  const note = $('#garage-note'), field = $('#code');
  if (!machine.parts.length) { note.textContent = 'Paylaşacak bir makine yok, önce birkaç parça yerleştir.'; return; }
  try { field.value = await encodeMachine($('#save-name').value.trim(), machine.parts); } catch (e) { console.error(e); note.textContent = 'Kod oluşturulamadı. Tarayıcını güncelleyip tekrar dene.'; return; }
  try { await navigator.clipboard.writeText(field.value); note.textContent = 'Kod kopyalandı. İstediğin yere yapıştırabilirsin.'; } catch {
    // No clipboard access, for example on a plain http address.
    field.focus(); field.select(); note.textContent = 'Kod hazır: seçili metni kopyala.';
  }
};
async function openCode(text) {
  const found = await decodeMachine(text);
  if (!found) { $('#garage-note').textContent = 'Bu kod açılamadı. Eksik kopyalanmış olabilir, tamamını yapıştır.'; return; }
  const name = found.name && freeName(readGarage(), found.name, found.parts);
  if (await openMachine(name, found.parts)) toast(found.lost ? `${name || 'Makine'} açıldı, ${found.lost} parça bu sürümde yok` : `${name || 'Makine'} açıldı. Saklamak için kaydet`, 5000);
}
$('#open-code').onclick = () => {
  if ($('#code').value.trim()) openCode($('#code').value);
  else { $('#garage-note').textContent = 'Önce kodu kutuya yapıştır.'; $('#code').focus(); }
};
$('#export').onclick = () => {
  const list = readGarage(), note = $('#garage-note');
  if (!list.length) { note.textContent = 'Yedeklenecek kayıtlı makinen yok, önce kaydet.'; return; }
  const link = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify(list)], { type: 'application/json' }));
  link.href = url; link.download = 'brianna-makinelerim.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  note.textContent = `${list.length} makine dosyaya aktarıldı`;
};
$('#import').onclick = () => $('#import-file').click();
$('#import-file').onchange = async (e) => {
  const file = e.target.files[0], note = $('#garage-note');
  if (!file) return;
  let text = '';
  try { text = await file.text(); } catch { /* reported below as unreadable */ }
  e.target.value = ''; // so the same file can be chosen again
  const incoming = parseGarage(text), before = readGarage(), list = mergeGarage(before, incoming), added = list.length - before.length;
  note.textContent = !incoming.length ? 'Bu dosyada Brianna makinesi bulunamadı.'
    : !added ? 'Bu makineler zaten kayıtlı.'
      : writeGarage(list) ? `${added} makine eklendi` : 'Eklenemedi: tarayıcının kayıt alanı dolu ya da kapalı.';
  listMachines();
};
$('#open-garage').onclick = openGarage;
$('#close-garage').onclick = () => garage.close();

$('#start').onclick = () => { sound(); go('game', 'classic'); };
$('#start-lego').onclick = () => { sound(); go('game', 'lego'); };
$('#empty').onclick = () => { sound(); go('game', 'classic', true); };
$('#empty-lego').onclick = () => { sound(); go('game', 'lego', true); };
$('#start-blocks').onclick = () => { sound(); go('game', 'blocks'); };
$('#empty-blocks').onclick = () => { sound(); go('game', 'blocks', true); };
$('#start-crash').onclick = () => { sound(); go('game', 'crash'); };
$('#empty-crash').onclick = () => { sound(); go('game', 'crash', true); };
$('#menu-help').onclick = () => openPause(true);
$('#open-pause').onclick = () => openPause(false);
$('#resume').onclick = () => pause.close();
$('#to-menu').onclick = () => { pause.close(); go('menu'); };
function buildSamples() {
  $('#samples').replaceChildren(...MODES[mode].samples.map((s) => {
    const b = document.createElement('button');
    b.className = 'chip'; b.textContent = s.name; b.dataset.sample = s.name;
    b.onclick = () => { pause.close(); replaceMachine(s.parts()); openName = ''; toast(`${s.name}: ${s.hint}`, 5000); };
    return b;
  }));
}
$('#clear').onclick = () => { pause.close(); replaceMachine([]); openName = ''; toast('Alan temiz. Geri al ile makinen döner'); };
$('#run').onclick = toggleRun;
$('#recover').onclick = recover;
$('#slow').onclick = () => setSlow(!slow);
$('#launch').onclick = () => { launch = (launch + 1) % LAUNCH.length; $('#launch').textContent = `Hız: ${LAUNCH[launch] ? `${LAUNCH[launch]} km/sa` : 'motor'}`; };
// Mouse users keep Space for running the machine, not for re-pressing the last button.
addEventListener('click', (e) => { if (e.detail) e.target.closest?.('button')?.blur(); });

// ---------- keyboard ----------
addEventListener('keydown', (e) => {
  if (screenName() !== 'game' || dialogOpen()) return;
  if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.code === 'KeyY')) { e.preventDefault(); return e.code === 'KeyY' || e.shiftKey ? redo() : undo(); }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const control = e.target.closest?.('button, input, a');
  if (control && (e.code === 'Space' || e.code === 'Enter' || e.code.startsWith('Arrow'))) return;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'Space') return toggleRun();
  if (e.code === 'Escape') { e.preventDefault(); return stamp ? cancelStamp() : openPause(false); }
  if (e.code === 'KeyZ') return recover();
  if (sim && loose()) {
    if (e.code === 'KeyF') setSlow(!slow);
    const ball = e.code.startsWith('Digit') && Object.keys(BALLS)[+e.code[5] - 1];
    if (ball) chooseBall(ball);
  }
  if (sim) return;
  const part = e.code.startsWith('Digit') && partIds()[(+e.code[5] + 9) % 10];
  if (part) setTool(part);
  else if (e.code === 'KeyR') rotatePart();
  else if (e.code === 'KeyT' && lego()) slidePart();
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
const zoom = (factor) => { camera.distance = clamp(camera.distance * factor, 2.5, 60); };
const pan = (dx, dy) => { const s = camera.distance * 2 * Math.tan(camera.fov * RAD / 2) / canvas.clientHeight; moveTarget(add(scale(camera.r, -dx * s), scale(camera.u, dy * s))); };
const middle = () => { const [a, b] = [...pointers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }; };

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (screenName() !== 'game') return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) gesture = { x: e.clientX, y: e.clientY, button: e.button, moved: false, at: performance.now() };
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
  if (e.type !== 'pointerup' || g.moved || dialogOpen()) return;
  if (sim) { if (loose() && g.button === 0) throwBall(e.clientX, e.clientY, powerOf(g)); }
  else if (g.button !== 1) useTool(e.clientX, e.clientY, g.button === 2);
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
