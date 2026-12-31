// Knocks and thuds of the block mode, made on the spot rather than loaded.
import { sound } from './splash.js';

// tone: pitch of the body, noise: pitch and share of the click, ring: seconds it lasts, drop: how far the pitch falls.
const VOICES = {
  wood: { tone: 310, noise: 1500, click: 0.55, ring: 0.09, drop: 0.8 }, stone: { tone: 125, noise: 2600, click: 0.75, ring: 0.12, drop: 0.7 },
  ice: { tone: 1500, noise: 5200, click: 0.3, ring: 0.2, drop: 1 }, rubber: { tone: 150, noise: 500, click: 0.12, ring: 0.18, drop: 0.45 },
};
const GAP = 0.03, PER_FRAME = 3;
let noise = null, last = 0;

function knock(ctx, { material, volume }, at, rate) {
  const { tone, noise: pitch, click, ring, drop } = VOICES[material], t = ctx.currentTime + at, shift = rate * (0.88 + Math.random() * 0.24), long = ring / rate;
  const out = ctx.createGain(); out.gain.value = volume; out.connect(ctx.destination);
  const body = ctx.createOscillator(), swell = ctx.createGain();
  body.frequency.setValueAtTime(tone * shift, t); body.frequency.exponentialRampToValueAtTime(tone * shift * drop, t + long);
  swell.gain.setValueAtTime(1, t); swell.gain.exponentialRampToValueAtTime(0.001, t + long);
  body.connect(swell).connect(out); body.start(t); body.stop(t + long);
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate);
    const data = noise.getChannelData(0); for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  }
  const tick = ctx.createBufferSource(), band = ctx.createBiquadFilter(), level = ctx.createGain();
  tick.buffer = noise; tick.playbackRate.value = rate; band.type = 'bandpass'; band.frequency.value = pitch * shift; level.gain.value = click;
  tick.connect(band).connect(level).connect(out); tick.start(t);
  tick.onended = () => setTimeout(() => out.disconnect(), 400 / rate);
}
// The loudest few of the given impacts as {material, volume}: a collapse has hundreds, more would only be noise.
export function loudest(impacts, ear) {
  return impacts.map(({ strength, pos, material }) => ({ material, volume: Math.min(0.32, strength * 0.035) / (1 + Math.hypot(...pos.map((v, i) => v - ear[i])) / 14) }))
    .filter((k) => k.volume > 0.008).sort((a, b) => b.volume - a.volume).slice(0, PER_FRAME);
}
// Plays and forgets the impacts since the last call. `rate` below 1 sounds slowed down.
export function playImpacts(impacts, ear, rate = 1) {
  if (!impacts.length) return;
  const ctx = sound(), heard = loudest(impacts.splice(0), ear);
  if (!heard.length || !ctx || ctx.state !== 'running' || ctx.currentTime - last < GAP) return;
  last = ctx.currentTime;
  heard.forEach((k, i) => knock(ctx, k, i * 0.012, rate));
}
