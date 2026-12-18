// Service Worker: שומר את קבצי המשחק במכשיר כדי שיעבוד גם בלי אינטרנט.
// כשמשנים קובץ במשחק — מעלים את מספר הגרסה כדי שהמכשירים יתעדכנו.
const CACHE = 'hamitchaze-v19';
const ASSETS = [
  './', 'index.html', 'style.css', 'app.js', 'words.js', 'icons.js', 'panto-words.js', 'panto.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
  'fonts/karantina-hebrew-400-normal.woff2', 'fonts/karantina-hebrew-700-normal.woff2',
  'fonts/karantina-latin-400-normal.woff2', 'fonts/karantina-latin-700-normal.woff2',
  'fonts/heebo-hebrew-400-normal.woff2', 'fonts/heebo-hebrew-700-normal.woff2', 'fonts/heebo-hebrew-900-normal.woff2',
  'fonts/heebo-latin-400-normal.woff2', 'fonts/heebo-latin-700-normal.woff2', 'fonts/heebo-latin-900-normal.woff2'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// מגישים מהמטמון מיד, ומרעננים אותו ברקע כשיש רשת
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(cache =>
      cache.match(req, { ignoreSearch: true }).then(hit => {
        const fresh = fetch(req).then(res => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        }).catch(() => hit);
        return hit || fresh;
      })
    )
  );
});
