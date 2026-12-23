/* Guarda solo la interfaz, para que abra al instante y sin red. El audio y /api nunca pasan por la caché. */
const VERSION = 'bd9ea482b0';
const CACHE = 'djdoof-' + VERSION;
const ESPERA_RED_NAVEGACION_MS = 2500;
const ARCHIVOS = ['./', 'index.html', 'radiodoof.css?v=' + VERSION, 'offline_db.js?v=' + VERSION, 'radiodoof.js?v=' + VERSION, 'manifest.webmanifest',
  'iconos/icono-192.png', 'iconos/icono-512.png', 'iconos/favicon.png'];

function poblarCache() {
  return caches.open(CACHE).then((c) => Promise.all(ARCHIVOS.map((ruta) =>
    fetch(new Request(ruta, { cache: 'reload' })).then((r) => {
      if (!r.ok) throw new Error('no pude bajar ' + ruta);
      return c.put(ruta, r);
    }))));
}

self.addEventListener('install', (e) => {
  e.waitUntil(poblarCache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('djdoof-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;

  if (e.request.mode === 'navigate') {
    // La red primero con timeout corto: con mala señal abre la copia guardada en vez de colgarse.
    e.respondWith(
      Promise.race([
        fetch(e.request, { cache: 'no-cache' }).then((r) => {
          if (!r.ok) return Promise.reject(new Error('http ' + r.status));
          const copia = r.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put('./', copia)
            .then(() => c.match('radiodoof.js?v=' + VERSION))
            .then((ok) => (ok ? null : poblarCache()))).catch(() => {}));
          return r;
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('lenta')), ESPERA_RED_NAVEGACION_MS)),
      ]).catch(() => caches.open(CACHE).then((c) =>
        c.match('./').then((r) => r || c.match('index.html')).then((r) => r || caches.match('./')).then((r) => r || caches.match('index.html'))
      ).then((r) => r || Response.error()))
    );
    return;
  }

  // Recursos estáticos (JS, CSS, iconos): red primero; sin red, caché exacta o ignorando ?v=.
  e.respondWith(
    fetch(e.request).then((r) => {
      if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
      return r;
    }).catch(() => caches.open(CACHE).then((c) =>
      c.match(e.request, { ignoreSearch: false }).then((r) => r || c.match(e.request, { ignoreSearch: true }))
    ).then((r) => r || caches.match(e.request, { ignoreSearch: true })).then((r) => r || Response.error()))
  );
});
