// Ashley Games logo opening. The visuals live in style.css; this file fills the stage,
// plays the chime when the browser allows sound, and hands over once the game is ready.
const NOTES = [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.51]; // one per letter, C major 9

let audio = null;
export function sound() {
  if (!audio) try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
  if (audio.state === 'suspended' && navigator.userActivation?.hasBeenActive !== false) audio.resume().catch(() => {});
  return audio;
}
export function bell(freq, at = 0, volume = 0.09, decay = 1.6) {
  const ctx = sound();
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + at;
  for (const [ratio, level] of [[1, 1], [2, 0.35], [3.01, 0.12]]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = freq * ratio;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(volume * level, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay / ratio);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + decay);
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function playSplash(root, ready, onReveal) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const air = root.querySelector('.splash-air'), rand = (a, b) => a + Math.random() * (b - a);
  if (!reduced) {
    for (let i = 0; i < 26; i++) {
      const e = document.createElement('i'), petal = i % 2;
      e.className = petal ? 'petal' : 'bubble';
      e.style.cssText = `left:${rand(-4, 100)}%;--size:${petal ? rand(10, 22) : rand(8, 46)}px;--drift:${rand(-90, 90)}px;--spin:${rand(-300, 300)}deg;--time:${rand(5, 9)}s;--delay:${rand(-3, 2.2)}s`;
      air.append(e);
    }
    const burst = root.querySelector('.splash-burst');
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rand(-0.15, 0.15), r = rand(13, 23);
      const e = document.createElement('i');
      e.style.cssText = `--x:${(Math.cos(a) * r).toFixed(1)}cqw;--y:${(Math.sin(a) * r).toFixed(1)}cqw;--s:${rand(0.5, 1.15).toFixed(2)};--r:${rand(-50, 50) | 0}deg`;
      burst.append(e);
    }
  }
  await root.querySelector('img').decode().catch(() => {});
  root.classList.add('play');
  bell(392, 0.62, 0.06, 1.2);
  NOTES.forEach((f, i) => bell(f, 1.28 + i * 0.13));
  bell(1567.98, 2.7, 0.05, 2.4);

  let skip;
  const skipped = new Promise((r) => { skip = r; });
  const onKey = () => skip();
  root.addEventListener('pointerdown', onKey); addEventListener('keydown', onKey);
  await Promise.race([wait(reduced ? 1600 : 4700), skipped]);
  removeEventListener('keydown', onKey);
  root.classList.add('waiting'); // heart keeps beating if the town is still loading
  await ready;
  root.classList.add('leave');
  await wait(reduced ? 300 : 1000);
  onReveal();
  root.classList.add('reveal');
  await wait(700);
  root.remove();
}
