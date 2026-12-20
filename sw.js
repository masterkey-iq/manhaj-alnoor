/* Offline application shell and bundled books. */
'use strict';

const CACHE = 'manhaj-alnoor-mobile-v8-static';
const SHELL = [
  'index.html', 'sejo.html', 'manifest.json', 'mobile.css', 'mobile-ui.js',
  'app.js', 'library-data.js', 'library-search-worker.js', 'ai-config.js', 'favicon.png',
  'icon-192.png', 'icon-512.png', 'ABO-THAR.TTF', 'amiri.ttf', 'lotus-linotype-light.ttf',
  'lotus-linotype-bold.ttf', 'ai-explain.js', 'ai-explain.css',
  'noor-assistant/assistant.js', 'noor-assistant/assistant.css',
  'noor-assistant/ai-service.js', 'noor-assistant/copy-utils.js',
  'noor-assistant/intent.js', 'noor-assistant/sources.js', 'noor-assistant/search-worker.js'
];
const LIBRARY = ['Namebooks.json', 'headers.json', 'texts.json'];
const INDEX = 'noor-assistant/search-index.json';
const ASSETS = new Set([...SHELL, ...LIBRARY, INDEX]);
const bookAsset = /^(?:Books\/part[1-9]\d*\.json|covers\/[1-9]\d*\.png)$/;
const scope = new URL(self.registration.scope);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([...SHELL, ...LIBRARY].map(path => new Request(new URL(path, scope), { cache: 'reload' })));
    const catalog = await cache.match(new URL('Namebooks.json', scope).href).then(response => response.json());
    const ids = [...new Set(catalog.filter(book => book.visible !== false).map(book => String(book.id)))]
      .filter(id => /^[1-9]\d*$/.test(id));
    const files = ids.flatMap(id => ['Books/part' + id + '.json', 'covers/' + id + '.png']);
    for (let i = 0; i < files.length; i += 8) {
      await cache.addAll(files.slice(i, i + 8).map(path => new URL(path, scope).href));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('manhaj-alnoor-') && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  let path = url.pathname.slice(scope.pathname.length);
  if (request.mode === 'navigate' && !path) path = 'index.html';

  if (path === 'ai-config.js') {
    event.respondWith(fetch(request, { cache: 'no-store' }).catch(() => new Response(
      'window.MANHAJ_AI_CONFIG = {};',
      { headers: { 'Content-Type': 'application/javascript; charset=utf-8' } }
    )));
    return;
  }
  if (!ASSETS.has(path) && !bookAsset.test(path)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const asset = new URL(path, scope).href;
    const cached = await cache.match(asset);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) {
      try { await cache.put(asset, response.clone()); } catch {}
    }
    return response;
  })());
});
