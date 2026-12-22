// Service worker del visor (4.1): fa l'aplicació instal·lable i, sense xarxa, obre l'última versió de la pàgina.
// Sempre primer la xarxa (cap versió vella si hi ha connexió). Mai toca l'Apps Script ni cap altre origen: les
// dades de l'arbre no passen mai per aquí.
const CAU = 'arbre-visor-v3';
const BASE = ['./', 'app.js', 'worker.js', 'mapa.js', 'manifest.webmanifest', 'icones/logo.svg', 'icones/icona-192.png', 'icones/favicon-32.png'];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CAU).then((c) => c.addAll(BASE)).catch(() => {}));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CAU).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(
    // «no-cache»: es demana sempre al servidor si ha canviat. GitHub Pages deixa els fitxers 10 minuts a la memòria del
    // navegador i, acabada de publicar una versió, es podia barrejar la pàgina nova amb l'app.js vell.
    fetch(r.url, { cache: 'no-cache', credentials: 'same-origin' })
      .then((resp) => {
        if (resp.ok && resp.type === 'basic') {
          const copia = resp.clone();
          caches.open(CAU).then((c) => c.put(r.mode === 'navigate' ? './' : r, copia));
        }
        return resp;
      })
      .catch(() =>
        caches.match(r.mode === 'navigate' ? './' : r, { ignoreSearch: true }).then((m) => m || Response.error()),
      ),
  );
});
