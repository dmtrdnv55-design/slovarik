// Meowcabulary: service worker — reminders + offline mode.
// Страница и наборы: сначала сеть (чтобы обновления приходили сразу), без сети — копия из кэша.
// Картинки, шрифты, иконки: сначала кэш, в фоне обновляются.
const CACHE = 'meow-v1';
const SHELL = [
  './', 'index.html', 'manifest.json', 'presets.json',
  'icon.png', 'icon-192.png', 'icon-512.png', 'cat.png', 'cat-head.png',
  'tile_bg.png', 'tile_hdr.png', 'Pixellari.ttf',
];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const NET_WAIT = 4000; // при плохой связи не ждём дольше 4 с — показываем сохранённую версию

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('meow-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;                       // синхронизация с таблицей (POST) идёт мимо
  const url = new URL(req.url);
  const own = url.origin === self.location.origin;
  if (!own && !FONT_HOSTS.includes(url.hostname)) return; // словари, Apps Script и пр. — без кэша
  if (own && (req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('.json'))) {
    e.respondWith(networkFirst(req));
  } else {
    e.respondWith(cacheFirst(e, req));
  }
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  const net = fetch(req, { cache: 'no-cache' }).then(r => {
    if (r.ok) cache.put(req.mode === 'navigate' ? './' : req, r.clone());
    return r;
  });
  const timeout = new Promise(res => setTimeout(res, NET_WAIT));
  try {
    const r = await Promise.race([net, timeout]);
    if (r) return r;
  } catch (x) { /* нет сети */ }
  const hit = await cache.match(req.mode === 'navigate' ? './' : req, { ignoreSearch: true })
    || (req.mode === 'navigate' && await cache.match('index.html'));
  if (hit) return hit;
  return net; // кэша нет — ждём сеть до конца
}

async function cacheFirst(e, req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, { ignoreSearch: !FONT_HOSTS.includes(new URL(req.url).hostname) });
  const net = fetch(req).then(r => {
    if (r.ok || r.type === 'opaque') cache.put(req, r.clone());
    return r;
  });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  return net;
}

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data && e.data.text() }; }
  const due = Number(d.due) || 0;
  const jobs = [self.registration.showNotification(d.title || 'Meowcabulary', {
    body: d.body || 'Мяу! Пора повторить слова.',
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    tag: 'meow-due',
    data: { url: self.registration.scope },
  })];
  if (self.navigator.setAppBadge) jobs.push((due ? self.navigator.setAppBadge(due) : self.navigator.clearAppBadge()).catch(() => {}));
  e.waitUntil(Promise.all(jobs));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});
