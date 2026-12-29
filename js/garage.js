// Named machines kept in the browser.
import { Machine } from './machine.js';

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
