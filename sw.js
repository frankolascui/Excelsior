// Excelsior sin internet. Con conexión manda siempre la red para la página (nunca te quedas en una versión vieja);
// la copia solo se usa si la red falla. Los archivos de /assets/ llevan su huella en el nombre: no cambian.
// No toca Supabase ni nada que no sea de la app.
const CACHE = 'excelsior-app-1';
const MAX_FILES = 200;
const ROOT = new URL('./', self.location).href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(ROOT, { cache: 'reload' }))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('excelsior-app-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const isAsset = (u) => u.href.startsWith(`${ROOT}assets/`);
const isFont = (u) => u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';
/** Solo se guarda lo que llegó bien (y no una página de error con forma de archivo). */
const good = (r, u) => (r.ok && !(isAsset(u) && (r.headers.get('content-type') || '').includes('text/html'))) || (isFont(u) && r.type === 'opaque');

async function keep(key, res) {
  const c = await caches.open(CACHE);
  await c.put(key, res);
}
async function trim() {
  const c = await caches.open(CACHE);
  const ks = (await c.keys()).filter((r) => r.url !== ROOT);
  await Promise.all(ks.slice(0, Math.max(0, ks.length - MAX_FILES)).map((r) => c.delete(r)));
}

async function page(e) {
  try {
    const res = await fetch(e.request);
    if (res.ok) {
      // Solo se guarda si es la app de verdad (no el aviso de una wifi pública).
      const copy = res.clone();
      e.waitUntil(copy.clone().text().then((t) => (t.includes('id="root"') ? keep(ROOT, copy) : null)));
    }
    if (res.status < 500) return res;
    return (await caches.match(ROOT, { cacheName: CACHE, ignoreVary: true })) || res;
  } catch (err) {
    const saved = await caches.match(ROOT, { cacheName: CACHE, ignoreVary: true });
    if (saved) return saved;
    throw err;
  }
}
async function file(e, u) {
  const saved = await caches.match(e.request, { cacheName: CACHE, ignoreVary: true });
  if (saved) return saved;
  const res = await fetch(e.request);
  if (good(res, u)) e.waitUntil(keep(e.request, res.clone()).then(trim));
  return res;
}
async function other(e) {
  try {
    const res = await fetch(e.request);
    if (res.ok) e.waitUntil(keep(e.request, res.clone()));
    return res;
  } catch (err) {
    const saved = await caches.match(e.request, { cacheName: CACHE, ignoreVary: true });
    if (saved) return saved;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || r.headers.has('range')) return;
  const u = new URL(r.url);
  if (isFont(u)) return e.respondWith(file(e, u));
  if (!u.href.startsWith(ROOT) || u.href.startsWith(`${ROOT}optimizar`)) return;
  if (r.mode === 'navigate') {
    if (u.origin + u.pathname === ROOT || u.pathname.endsWith('/index.html')) e.respondWith(page(e));
    return;
  }
  if (isAsset(u)) return e.respondWith(file(e, u));
  if (!u.pathname.endsWith('/sw.js')) e.respondWith(other(e));
});

self.addEventListener('message', (e) => {
  if (e.data?.type !== 'keep' || !Array.isArray(e.data.urls)) return;
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    for (const url of e.data.urls) {
      try {
        const u = new URL(url);
        if (!(isAsset(u) || isFont(u)) || await c.match(url, { ignoreVary: true })) continue;
        const res = await fetch(url, isFont(u) ? { mode: 'cors' } : undefined);
        if (good(res, u)) await c.put(url, res);
      } catch { /* se guardará la próxima vez */ }
    }
  })());
});
