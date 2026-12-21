// Vite emits this local asset inventory alongside each production release.
importScripts('/sw-assets.js');
const CACHE_NAME = 'budgetlens-' + self.releaseId;
const shell = ['/index.html', '/manifest.json', '/icon-192.png', '/icon-512.jpg',
  '/sample_bank_statement.csv', ...self.releaseAssets];

self.addEventListener('install', event => {
  // A failed download must leave the previous working version in control.
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(shell)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('budgetlens-') && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request.mode === 'navigate' ? '/index.html' : request);
    if (cached) return cached;
    // No runtime caching of user files, requests or data.
    try { return await fetch(request); }
    catch { return new Response('Offline - Asset unavailable', {status: 503}); }
  })());
});
