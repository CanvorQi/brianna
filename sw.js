// Offline support. Online players always get the newest upload (network first);
// the cache is only used when there is no connection, so no version bump is needed per release.
// Add new files to FILES so they work offline too.
const PREFIX = 'brianna-';
const CACHE = PREFIX + 'v1';
const FILES = [
  './', 'index.html', 'style.css', 'manifest.webmanifest',
  'js/main.js', 'js/math.js', 'js/render.js', 'js/machine.js', 'js/sim.js', 'js/stage.js', 'js/draw.js', 'js/garage.js', 'js/samples.js', 'js/lego.js', 'js/splash.js', 'js/knock.js',
  'vendor/rapier.mjs',
  'assets/logo.png', 'assets/icon.svg', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/Sora-Light.ttf', 'assets/lego.bin', 'assets/lego-authors.txt',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // github.io shares one origin between all your repos: only touch this game's caches.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(request.mode === 'navigate' ? request : new Request(request, { cache: 'no-cache' }));
      if (fresh.ok) e.waitUntil(cache.put(request, fresh.clone()));
      return fresh;
    } catch (err) {
      const saved = await cache.match(request, { ignoreSearch: true });
      if (saved) return saved;
      throw err;
    }
  })());
});
