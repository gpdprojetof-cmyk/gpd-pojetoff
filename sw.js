const CACHE_NAME = 'gpd-projeto-f-v1';

self.addEventListener('install', (event) => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(clients.claim());
});

self.addEventListener('fetch', (event) => {
    // Mantém sempre os dados em tempo real do Supabase sem travar em cache antigo
    event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
});
