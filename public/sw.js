const CACHE = 'undercover-v48';
const ASSETS = ['/', '/style.css', '/themes.js', '/app.js', '/offmap-questions.js', '/offmap.js', '/clue.js', '/target.js', '/werewolf.js', '/calledshot.js', '/codenames.js', '/coup.js', '/liarsdice.js', '/scatter.js', '/lying.js', '/sketchy.js', '/leaderboard.js', '/help.js', '/manifest.json'];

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
  const u = e.request.url;
  if (u.includes('/socket.io/') || u.includes('/api/') || u.includes('/auth/') || u.includes('accounts.google.com')) return; // never cache live or sign-in traffic
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request))
  );
});
