const CACHE_NAME = 'calcount-cache-v2';
const urlsToCache = [
  './index.html',
  './css/style.css',
  './js/app.js',
  './data/food_db.json'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(urlsToCache);
    })
  );
});

self.addEventListener('fetch', event => {
  event.respondWith(
    caches.match(event.request).then(response => {
      // Add a strategy to fetch network first during dev, but for now just clear cache.
      return fetch(event.request).catch(() => response);
    })
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.filter(name => name !== CACHE_NAME)
          .map(name => caches.delete(name))
      );
    })
  );
});
