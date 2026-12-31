// Local server for playing on this computer. Usage: node tools/serve.mjs [--no-open]
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5173; // keep fixed: the browser stores saved machines per address, port included
const URL_ = `http://localhost:${PORT}/`;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json',
};
const open = () => { if (!process.argv.includes('--no-open')) exec(`start "" "${URL_}"`); };

const server = http.createServer(async (req, res) => {
  try {
    const name = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(ROOT, name.endsWith('/') ? name + 'index.html' : name);
    if (!file.startsWith(ROOT + path.sep)) throw new Error('outside');
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(data);
  } catch { res.writeHead(404); res.end(); }
});
server.on('error', async (e) => {
  if (e.code !== 'EADDRINUSE') throw e;
  const page = await fetch(URL_).then((r) => r.text()).catch(() => '');
  if (page.includes('<title>Brianna</title>')) { console.log('Brianna zaten açık, tarayıcı açılıyor.'); return open(); }
  console.error(`${PORT} numaralı bağlantı noktasını başka bir program kullanıyor. Onu kapatıp tekrar dene.`);
  process.exitCode = 1;
});
server.listen(PORT, 'localhost', () => {
  console.log(`Brianna çalışıyor: ${URL_}\nOyunu kapatmak için bu pencereyi kapat.`);
  open();
});
