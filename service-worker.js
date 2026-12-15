// Versione del service worker: cambiandola, alla prossima apertura il telefono
// scarta tutte le copie vecchie dell'app salvate in memoria.
const CACHE_NAME = 'crm-clienti-v3';
const ASSET_STATICI = ['./manifest.json', './icon.png', './icon-512.png'];
// Tutte le pagine dell'app (/, /index.html, /index.html?…) si salvano sotto UNA sola
// chiave: così, se manca la rete, si riapre sempre l'ULTIMA versione scaricata e
// mai una copia vecchia rimasta sotto un altro indirizzo.
const CHIAVE_PAGINA = './index.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(ASSET_STATICI.map((url) => cache.add(url).catch(() => {})))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((nomi) => Promise.all(nomi.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Le chiamate all'API Apps Script vanno sempre in rete, senza cache.
  if (request.url.includes('script.google.com') || request.url.includes('googleusercontent.com')) return;
  // Solo le richieste GET passano dalla cache.
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isPagina = request.mode === 'navigate'
    || (url.origin === self.location.origin && (url.pathname.endsWith('/index.html') || url.pathname.endsWith('/')));

  if (isPagina) {
    // NETWORK-FIRST senza passare dalla cache del browser (no-cache = chiede sempre
    // al server se c'è una versione nuova). Offline: l'ultima versione salvata.
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const risposta = await fetch(url.origin + url.pathname, { cache: 'no-cache', credentials: 'same-origin' });
        if (risposta && risposta.ok) {
          await cache.put(CHIAVE_PAGINA, risposta.clone());
          return risposta;
        }
        throw new Error('risposta non valida');
      } catch (e) {
        return (await cache.match(CHIAVE_PAGINA)) || (await caches.match(request)) || Response.error();
      }
    })());
    return;
  }

  // Icone, manifest, librerie: copia in cache, aggiornata in background.
  event.respondWith(
    caches.match(request).then((inCache) => {
      const aggiornamento = fetch(request)
        .then((risposta) => {
          if (risposta && risposta.ok) caches.open(CACHE_NAME).then((cache) => cache.put(request, risposta.clone()));
          return risposta;
        })
        .catch(() => inCache);
      return inCache || aggiornamento;
    })
  );
});
