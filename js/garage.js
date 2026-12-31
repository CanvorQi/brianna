// Named machines kept in the browser, and sharing them as text codes or a backup file.
import { Machine, cellsOf, modeOf } from './machine.js';
import { PAD_SIZES } from './stage.js';

const KEY = 'brianna.garage';

export function parseGarage(text) {
  let list;
  try { list = JSON.parse(text); } catch { return []; }
  if (!Array.isArray(list)) return [];
  return list.filter((m) => m && typeof m.name === 'string' && m.name.trim()).map((m) => ({
    name: m.name, parts: Machine.parse(JSON.stringify(m.parts ?? null)),
    picture: typeof m.picture === 'string' && m.picture.startsWith('data:image/') ? m.picture : '',
  })).filter((m) => m.parts?.length);
}
export const sameName = (a, b) => a.trim().toLocaleLowerCase('tr') === b.trim().toLocaleLowerCase('tr');

export function readGarage() { try { return parseGarage(localStorage.getItem(KEY)); } catch { return []; } }
// False when the browser refuses (storage full or blocked), so the player can be told.
export function writeGarage(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; } }

// ---------- sharing ----------
const CODE = 'BR1-', MAX_NAME = 40, MAX_TEXT = 4e6, MAX_PARTS = 5000;
const pipe = (bytes, stream) => new Blob([bytes]).stream().pipeThrough(stream);

// A machine as one line of text: compressed JSON, safe to paste into any chat.
export async function encodeMachine(name, parts) {
  const text = JSON.stringify({ name, parts: JSON.parse(new Machine(parts).serialize()) });
  const bytes = new Uint8Array(await new Response(pipe(new TextEncoder().encode(text), new CompressionStream('deflate'))).arrayBuffer());
  let raw = '';
  for (const b of bytes) raw += String.fromCharCode(b);
  return CODE + btoa(raw).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
// {name, parts, lost} or null when the code is damaged. lost: parts this version cannot place.
export async function decodeMachine(code) {
  const text = code.replace(/\s+/g, '');
  if (!text.startsWith(CODE)) return null;
  try {
    const raw = atob(text.slice(CODE.length).replaceAll('-', '+').replaceAll('_', '/'));
    const reader = pipe(Uint8Array.from(raw, (c) => c.charCodeAt(0)), new DecompressionStream('deflate')).getReader(), decoder = new TextDecoder();
    let json = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      json += decoder.decode(value, { stream: true });
      if (json.length > MAX_TEXT) { reader.cancel().catch(() => {}); return null; } // a tiny code can unpack to gigabytes
    }
    const data = JSON.parse(json + decoder.decode());
    const parts = placeable(Machine.parse(JSON.stringify(data.parts)) ?? []);
    return parts.length ? { name: typeof data.name === 'string' ? data.name.trim().slice(0, MAX_NAME) : '', parts, lost: data.parts.length - parts.length } : null;
  } catch { return null; }
}
// Codes and files come from other people: keep one kind of parts, all within the largest field.
function placeable(parts) {
  const far = PAD_SIZES.max + 6;
  return parts.slice(0, MAX_PARTS).filter((p) => modeOf(p) === modeOf(parts[0]) && cellsOf(p).every(([x, y, z]) => Math.abs(x) <= far && Math.abs(z) <= far && y > -2 && y < 60));
}

const sameParts = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// The name itself, or "name (2)" when another machine already uses it.
export function freeName(list, name, parts) {
  let free = name;
  for (let i = 2; list.some((m) => sameName(m.name, free) && !sameParts(m.parts, parts)); i++) free = `${name.slice(0, MAX_NAME - 5)} (${i})`;
  return free;
}
// Adds a backup to the saved machines without replacing any of them.
export function mergeGarage(list, incoming) {
  const out = [...list];
  for (const m of incoming) {
    const parts = placeable(m.parts);
    if (!parts.length) continue;
    const name = freeName(out, m.name.trim().slice(0, MAX_NAME), parts);
    if (!out.some((x) => sameName(x.name, name))) out.push({ ...m, name, parts });
  }
  return out;
}
