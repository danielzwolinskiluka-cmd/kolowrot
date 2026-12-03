// Service worker: działanie offline (najpierw sieć, potem kopia) + powiadomienia push.
const CACHE = 'kolowrot-v1';
const SHELL = [
  './', 'index.html', 'config.js', 'css/style.css', 'manifest.webmanifest',
  'js/app.js', 'js/api.js', 'js/ui.js', 'js/push.js', 'js/holidays.js',
  'js/views/today.js', 'js/views/calendar.js', 'js/views/tasks.js', 'js/views/chat.js', 'js/views/more.js', 'js/views/shared.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

// Zawsze próbujemy pobrać najnowszą wersję; kopia tylko, gdy nie ma internetu.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // 'no-cache' = zawsze pytaj serwer, czy plik się zmienił (po wgraniu poprawek telefon od razu je widzi)
  const fresh = e.request.mode === 'navigate' ? fetch(e.request) : fetch(e.request, { cache: 'no-cache' });
  e.respondWith(
    fresh
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});

self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(data.title || 'Kołowrot', {
    body: data.body || '',
    icon: 'icons/icon-192.png',
    badge: 'icons/badge-96.png',
    tag: data.tag,
    renotify: !!data.tag,
    data: { url: data.url || './' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (c.url.startsWith(self.registration.scope)) {
        await c.focus();
        return c.navigate ? c.navigate(target).catch(() => {}) : undefined;
      }
    }
    return self.clients.openWindow(target);
  })());
});
