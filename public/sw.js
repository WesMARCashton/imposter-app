const CACHE = 'undercover-v31';
const ASSETS = ['/', '/style.css', '/app.js', '/offmap-questions.js', '/offmap.js', '/clue.js', '/target.js', '/werewolf.js', '/calledshot.js', '/codenames.js', '/coup.js', '/liarsdice.js', '/scatter.js', '/help.js', '/manifest.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (e.request.url.includes('/socket.io/')) return; // never cache realtime traffic
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request))
  );
});
